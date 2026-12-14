"""Cliente mínimo da API REST do Google Gemini (executado apenas no backend)."""
import json
import logging

import httpx

from ..config import get_settings

log = logging.getLogger("helpia.gemini")
API_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
MAX_RESPONSE_CHARS = 20_000  # respostas esperadas são pequenas (JSON curto)


class GeminiError(RuntimeError):
    pass


async def generate_json(system_prompt: str, user_prompt: str, *, temperature: float = 0.2) -> dict:
    """Chama o Gemini pedindo uma resposta em JSON e devolve o objeto decodificado."""
    settings = get_settings()
    if not settings.gemini_api_key:
        raise GeminiError("GEMINI_API_KEY não configurada")

    body = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {"temperature": temperature, "responseMimeType": "application/json"},
    }
    url = API_URL.format(model=settings.gemini_model)
    try:
        async with httpx.AsyncClient(timeout=settings.gemini_timeout) as client:
            resp = await client.post(url, json=body, headers={"x-goog-api-key": settings.gemini_api_key})
    except httpx.HTTPError as exc:
        raise GeminiError(f"falha de rede ao chamar o Gemini: {exc.__class__.__name__}") from exc

    if resp.status_code != 200:
        # Nunca registrar a chave; apenas status e mensagem de erro da API.
        try:
            msg = str(resp.json().get("error", {}).get("message", ""))
        except (ValueError, AttributeError):
            msg = resp.text[:200]
        raise GeminiError(f"Gemini respondeu {resp.status_code}: {msg[:200]}")

    try:
        data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        if len(text) > MAX_RESPONSE_CHARS:
            raise GeminiError("resposta do Gemini grande demais")
        out = json.loads(text)
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise GeminiError("resposta do Gemini em formato inesperado") from exc
    if not isinstance(out, dict):
        raise GeminiError("resposta do Gemini em formato inesperado")
    return out
