import asyncio
import logging
import random
import re
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone

import httpx

from app.config import get_settings
from app.services.rag import retrieve_context

logger = logging.getLogger(__name__)


def _retry_delay(response: httpx.Response, retry_number: int) -> float:
    """Use Google's retry hint when present, otherwise use jittered backoff."""
    retry_after = response.headers.get("Retry-After", "")
    if retry_after:
        try:
            seconds = float(retry_after)
        except ValueError:
            try:
                retry_at = parsedate_to_datetime(retry_after)
                if retry_at.tzinfo is None:
                    retry_at = retry_at.replace(tzinfo=timezone.utc)
                seconds = (retry_at - datetime.now(timezone.utc)).total_seconds()
            except (TypeError, ValueError, OverflowError):
                seconds = 0
        if seconds > 0:
            return min(seconds, 8.0) + random.uniform(0.05, 0.35)

    try:
        details = response.json().get("error", {}).get("details", [])
    except (ValueError, AttributeError):
        details = []
    for detail in details:
        if not isinstance(detail, dict) or not detail.get("@type", "").endswith("RetryInfo"):
            continue
        match = re.match(r"\s*(\d+(?:\.\d+)?)s", str(detail.get("retryDelay", "")))
        if match:
            return min(float(match.group(1)), 8.0) + random.uniform(0.05, 0.35)

    return min(1.0 * (2 ** retry_number), 8.0) + random.uniform(0.05, 0.35)


async def _generate_with_model(
    client: httpx.AsyncClient,
    api_url: str,
    api_key: str,
    model: str,
    contents: list[dict],
) -> httpx.Response:
    url = f"{api_url.rstrip('/')}/{model}:generateContent"
    response = await client.post(
        url,
        headers={"x-goog-api-key": api_key},
        json={"contents": contents},
    )
    if response.status_code == 503:
        logger.warning("Gemini model %s returned HTTP 503; retrying once with backoff", model)
        await asyncio.sleep(_retry_delay(response, 0))
        response = await client.post(
            url,
            headers={"x-goog-api-key": api_key},
            json={"contents": contents},
        )
    return response


def _raise_provider_error(response: httpx.Response) -> None:
    try:
        upstream_message = response.json().get("error", {}).get("message", "")
    except (ValueError, AttributeError):
        upstream_message = ""

    status = response.status_code
    logger.warning("Gemini request failed after model fallback; HTTP %s", status)
    if status == 503:
        raise RuntimeError(
            "Gemini is temporarily unavailable on the primary and backup models. "
            "This is a Google service-capacity error; wait briefly and try again."
        )
    if status == 429:
        raise RuntimeError(
            "Gemini's request limit was reached. Check the project's AI Studio usage limits, "
            "or try again after the limit resets."
        )
    if status in (400, 401, 403, 404):
        detail = upstream_message[:220] or "Check the API key, model name, and project access."
        raise RuntimeError(f"Gemini configuration error (HTTP {status}): {detail}")
    detail = upstream_message[:220]
    raise RuntimeError(f"Gemini returned HTTP {status}. {detail or 'Please try again shortly.'}")


async def ask_gemini(message: str, code: str, language: str, problem: str, history: list[dict[str, str]], error_output: str = "") -> str:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError("Gemini help is not configured yet. Add GEMINI_API_KEY to backend/.env.")

    context = retrieve_context(f"{message} {problem} {language} {code[:1200]} {error_output[:1200]}")
    system = (
        "You are CodeMento, a patient programming tutor. Explain the idea in beginner-friendly steps. "
        "When helping with a problem, give a hint before a full solution unless the learner explicitly asks for the full answer. "
        "Use the supplied programming context when relevant. Never claim code was executed unless execution output is provided."
    )
    prompt = f"{system}\n\nLearning context:\n{context or 'No matching local notes; answer from general programming knowledge.'}\n\nProblem: {problem or 'Open coding workspace'}\nLanguage: {language or 'unspecified'}\nCompiler or runtime output:\n{error_output[:12000] or 'No execution error was supplied.'}\n\nCode:\n```\n{code[:12000]}\n```\n\nLearner question: {message}"
    contents = []
    for turn in history[-8:]:
        role = "model" if turn.get("role") == "assistant" else "user"
        text = turn.get("content", "")[:3000]
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})
    contents.append({"role": "user", "parts": [{"text": prompt}]})

    models = list(dict.fromkeys((settings.gemini_model, settings.gemini_fallback_model)))
    response = None
    async with httpx.AsyncClient(timeout=httpx.Timeout(45, connect=10)) as client:
        for index, model in enumerate(models):
            response = await _generate_with_model(
                client,
                settings.gemini_api_url,
                settings.gemini_api_key,
                model,
                contents,
            )
            if not response.is_error:
                break

            if response.status_code in (429, 503) and index + 1 < len(models):
                logger.warning(
                    "Gemini model %s returned HTTP %s; switching to configured backup model",
                    model,
                    response.status_code,
                )
                continue
            _raise_provider_error(response)

    if response is None:
        raise RuntimeError("Gemini did not return a response. Please try again shortly.")
    data = response.json()
    candidates = data.get("candidates", [])
    parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
    answer = "\n".join(part.get("text", "") for part in parts).strip()
    if not answer:
        raise RuntimeError("Gemini did not return a text answer. Try rephrasing your question.")
    return answer
