from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class SessionStart(BaseModel):
    type: Literal["session.start"] = "session.start"
    session_id: str
    target_app: str = "chatgpt"
    locale: str = "en"


class SessionControl(BaseModel):
    type: Literal["session.end", "session.abandon"]


class TranscriptEvent(BaseModel):
    type: Literal["transcript.partial", "transcript.commit"]
    text: str
    timestamp: str = Field(default_factory=utc_now_iso)


class SuggestionItem(BaseModel):
    id: str
    text: str


class SuggestionShow(BaseModel):
    type: Literal["suggestion.show"] = "suggestion.show"
    items: list[SuggestionItem]


class FinalPrompt(BaseModel):
    type: Literal["session.final_prompt"] = "session.final_prompt"
    text: str
    format: str = "markdown"


class ErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    message: str


class SessionClosed(BaseModel):
    type: Literal["session.closed"] = "session.closed"
    reason: str = "complete"


ServerEvent = TranscriptEvent | SuggestionShow | FinalPrompt | ErrorEvent | SessionClosed


def parse_client_message(raw: dict[str, Any]) -> SessionStart | SessionControl:
    msg_type = raw.get("type")
    if msg_type == "session.start":
        return SessionStart.model_validate(raw)
    if msg_type in ("session.end", "session.abandon"):
        return SessionControl.model_validate(raw)
    raise ValueError(f"unknown client message type: {msg_type}")
