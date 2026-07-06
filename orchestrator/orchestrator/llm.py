from __future__ import annotations

import json
import logging
import uuid

from config import settings

logger = logging.getLogger(__name__)


async def suggest(transcript: str, target_app: str = "chatgpt") -> list[str]:
    if settings.llm_stub:
        return _stub_suggest(transcript)
    return await _bedrock_suggest(transcript, target_app)


async def finalize_prompt(transcript: str, target_app: str = "chatgpt") -> str:
    if settings.llm_stub:
        return _stub_finalize(transcript)
    return await _bedrock_finalize(transcript, target_app)


def _stub_suggest(transcript: str) -> list[str]:
    t = transcript.lower()
    suggestions: list[str] = []
    if "backend" in t or "api" in t:
        suggestions.append("Want to add more detail about the backend architecture?")
    if "paris" in t or "city" in t:
        suggestions.append("Did you mean Paris, France — or a different Paris?")
    if not suggestions:
        suggestions.append("What specific outcome do you want from this prompt?")
    return suggestions[:2]


def _stub_finalize(transcript: str) -> str:
    cleaned = " ".join(transcript.split()).strip()
    if not cleaned:
        return ""
    return (
        f"Please help me with the following:\n\n"
        f"{cleaned}\n\n"
        f"Structure your answer clearly with actionable steps."
    )


async def _bedrock_suggest(transcript: str, target_app: str) -> list[str]:
    body = {
        "anthropic_version": "bedrock-2023-05-31",
        "max_tokens": 256,
        "messages": [
            {
                "role": "user",
                "content": (
                    "The user is dictating a prompt for "
                    f"{target_app}. They seem stuck mid-thought.\n\n"
                    f"Transcript so far:\n{transcript}\n\n"
                    "Reply with exactly 1-2 short conversational nudges (not full prompts). "
                    "Return JSON: {\"suggestions\": [\"...\", \"...\"]}"
                ),
            }
        ],
    }
    raw = await _invoke_bedrock(json.dumps(body))
    try:
        parsed = json.loads(raw)
        items = parsed.get("suggestions", [])
        return [str(x) for x in items][:2]
    except json.JSONDecodeError:
        return [raw[:120]] if raw else _stub_suggest(transcript)


async def _bedrock_finalize(transcript: str, target_app: str) -> str:
    body = {
        "anthropic_version": "bedrock-2023-05-31",
        "max_tokens": 2048,
        "messages": [
            {
                "role": "user",
                "content": (
                    f"Turn this spoken dictation into a clean, paste-ready prompt for {target_app}. "
                    "Use markdown. No meta commentary.\n\n"
                    f"Dictation:\n{transcript}"
                ),
            }
        ],
    }
    raw = await _invoke_bedrock(json.dumps(body))
    return raw.strip() or _stub_finalize(transcript)


async def _invoke_bedrock(body: str) -> str:
    import asyncio

    def _call() -> str:
        import boto3

        client = boto3.client("bedrock-runtime", region_name=settings.aws_region)
        response = client.invoke_model(
            modelId=settings.bedrock_model_id,
            body=body,
            contentType="application/json",
            accept="application/json",
        )
        payload = json.loads(response["body"].read())
        content = payload.get("content", [])
        if content and isinstance(content, list):
            return content[0].get("text", "")
        return payload.get("completion", "")

    try:
        return await asyncio.to_thread(_call)
    except Exception:
        logger.exception("Bedrock invoke failed; falling back to stub")
        return ""
