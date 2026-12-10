import asyncio

import httpx

from app.config import get_settings


def _headers() -> dict[str, str]:
    settings = get_settings()
    headers = {"Content-Type": "application/json"}
    if settings.judge0_api_key:
        headers[settings.judge0_auth_header] = settings.judge0_api_key
    if settings.judge0_rapidapi_host:
        headers["X-RapidAPI-Key"] = settings.judge0_api_key
        headers["X-RapidAPI-Host"] = settings.judge0_rapidapi_host
    return headers


async def list_languages() -> list[dict]:
    settings = get_settings()
    if not settings.judge0_base_url:
        return []
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.get(f"{settings.judge0_base_url.rstrip('/')}/languages", headers=_headers())
        response.raise_for_status()
        return response.json()


async def run_code(payload: dict) -> dict:
    settings = get_settings()
    if not settings.judge0_base_url:
        raise RuntimeError("Code execution is not configured yet. Set JUDGE0_BASE_URL in backend/.env.")
    base = settings.judge0_base_url.rstrip("/")
    params = {"base64_encoded": "false", "wait": "true" if settings.judge0_wait else "false"}
    async with httpx.AsyncClient(timeout=settings.judge0_timeout_seconds) as client:
        response = await client.post(f"{base}/submissions", params=params, headers=_headers(), json=payload)
        response.raise_for_status()
        result = response.json()
        token = result.get("token")
        if token and not result.get("status", {}).get("id"):
            for _ in range(8):
                await asyncio.sleep(0.75)
                poll = await client.get(f"{base}/submissions/{token}", params={"base64_encoded": "false"}, headers=_headers())
                poll.raise_for_status()
                result = poll.json()
                if result.get("status", {}).get("id", 1) not in (1, 2):
                    break
        return result
