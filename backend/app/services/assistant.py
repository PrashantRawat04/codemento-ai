import asyncio
import httpx

from app.config import get_settings
from app.services.rag import retrieve_context

async def ask_gemini(message: str, code: str, language: str, problem: str, history: list[dict[str, str]]) -> str:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError("Gemini help is not configured yet. Add GEMINI_API_KEY to backend/.env.")
    context = retrieve_context(f"{message} {problem} {language}")
    system = (
        "You are CodeMento, a patient programming tutor. Explain the idea in beginner-friendly steps. "
        "When helping with a problem, give a hint before a full solution unless the learner explicitly asks for the full answer. "
        "Use the supplied programming context when relevant. Never claim code was executed unless execution output is provided."
    )
    prompt = f"{system}\n\nLearning context:\n{context or 'No matching local notes; answer from general programming knowledge.'}\n\nProblem: {problem or 'Open coding workspace'}\nLanguage: {language or 'unspecified'}\nCode:\n```\n{code[:12000]}\n```\n\nLearner question: {message}"
    contents = []
    for turn in history[-8:]:
        role = "model" if turn.get("role") == "assistant" else "user"
        text = turn.get("content", "")[:3000]
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})
    contents.append({"role": "user", "parts": [{"text": prompt}]})
    url = f"{settings.gemini_api_url.rstrip('/')}/{settings.gemini_model}:generateContent"
    async with httpx.AsyncClient(timeout=httpx.Timeout(45, connect=10)) as client:
        response = None
        for attempt in range(3):
            try:
                response = await client.post(
                    url,
                    headers={"x-goog-api-key": settings.gemini_api_key},
                    json={"contents": contents},
                )
            except httpx.TimeoutException:
                if attempt == 2:
                    raise
                await asyncio.sleep(0.7 * (2 ** attempt))
                continue
            if response.status_code != 503 or attempt == 2:
                break
            # Google recommends exponential backoff for transient 503 errors.
            await asyncio.sleep(0.7 * (2 ** attempt))

        if response is None:
            raise RuntimeError("Gemini did not return a response. Please try again shortly.")
        if response.is_error:
            try:
                upstream_message = response.json().get("error", {}).get("message", "")
            except (ValueError, AttributeError):
                upstream_message = ""
            if response.status_code == 503:
                raise RuntimeError("Gemini is temporarily busy after a few retries. Please try again shortly.")
            if response.status_code == 429:
                raise RuntimeError("Gemini's request limit was reached. Check your AI Studio usage limits or try again later.")
            if response.status_code in (400, 401, 403):
                detail = upstream_message[:220] or "The API key, model, or project settings were rejected."
                raise RuntimeError(f"Gemini configuration error (HTTP {response.status_code}): {detail}")
            detail = upstream_message[:220]
            raise RuntimeError(f"Gemini returned HTTP {response.status_code}. {detail or 'Please try again shortly.'}")
        data = response.json()
    candidates = data.get("candidates", [])
    parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
    answer = "\n".join(part.get("text", "") for part in parts).strip()
    if not answer:
        raise RuntimeError("Gemini did not return a text answer. Try rephrasing your question.")
    return answer
