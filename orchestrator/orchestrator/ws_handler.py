from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect

from orchestrator.llm import finalize_prompt, suggest
from orchestrator.models import (
    ErrorEvent,
    FinalPrompt,
    SessionClosed,
    SessionControl,
    SessionStart,
    SuggestionItem,
    SuggestionShow,
    TranscriptEvent,
    parse_client_message,
)
from orchestrator.store import SessionStore
from orchestrator.struggle import StruggleState, record_commit, record_suggestion, should_suggest
from orchestrator.stt_bridge import SttBridge, normalize_stt_event

logger = logging.getLogger(__name__)

PAUSE_FLUSH_INTERVAL_S = 3.0


class SessionHandler:
    def __init__(self, websocket: WebSocket, store: SessionStore):
        self.ws = websocket
        self.store = store
        self.session_id: str | None = None
        self.target_app = "chatgpt"
        self.cumulative = ""
        self.struggle = StruggleState()
        self.stt: SttBridge | None = None
        self._last_pcm_at = time.monotonic()
        self._pause_task: asyncio.Task | None = None
        self._active = False

    async def send(self, event: Any) -> None:
        if hasattr(event, "model_dump"):
            payload = event.model_dump()
        else:
            payload = event
        await self.ws.send_json(payload)

    async def run(self) -> None:
        await self.ws.accept()
        logger.info("Client connected")

        try:
            while True:
                message = await self.ws.receive()
                if message.get("type") == "websocket.disconnect":
                    break

                if "bytes" in message and message["bytes"] is not None:
                    await self._on_pcm(message["bytes"])
                    continue

                if "text" in message and message["text"]:
                    await self._on_text(message["text"])

        except WebSocketDisconnect:
            logger.info("Client disconnected")
        finally:
            await self._cleanup(abandon=True)

    async def _on_text(self, raw: str) -> None:
        try:
            data = json.loads(raw)
            msg = parse_client_message(data)
        except Exception as exc:
            await self.send(ErrorEvent(message=str(exc)))
            return

        if isinstance(msg, SessionStart):
            await self._start(msg)
        elif isinstance(msg, SessionControl):
            if msg.type == "session.end":
                await self._end_session()
            else:
                await self._cleanup(abandon=True)

    async def _start(self, msg: SessionStart) -> None:
        if self._active:
            await self.send(ErrorEvent(message="session already active"))
            return

        self.session_id = msg.session_id
        self.target_app = msg.target_app
        self.cumulative = ""
        self.struggle = StruggleState()
        self._active = True

        self.store.append(self.session_id, {"kind": "session.start", "target_app": self.target_app})

        handler = self

        async def on_stt_event(raw: dict) -> None:
            await handler._handle_stt_event(raw)

        self.stt = SttBridge(on_stt_event)
        try:
            await self.stt.connect()
        except Exception as exc:
            self._active = False
            await self.send(ErrorEvent(message=f"STT connect failed: {exc}"))
            return

        self._pause_task = asyncio.create_task(self._pause_watchdog())
        logger.info("Session started: %s", self.session_id)

    async def _on_pcm(self, chunk: bytes) -> None:
        if not self._active or not self.stt:
            return
        self._last_pcm_at = time.monotonic()
        await self.stt.send_pcm(chunk)

    async def _pause_watchdog(self) -> None:
        """Send PAUSE to STT after silence so phrase boundaries are detected."""
        while self._active:
            await asyncio.sleep(0.5)
            silence = time.monotonic() - self._last_pcm_at
            if silence >= PAUSE_FLUSH_INTERVAL_S and self.stt:
                await self.stt.send_pause()
                self._last_pcm_at = time.monotonic()

    async def _handle_stt_event(self, raw: dict) -> None:
        normalized = normalize_stt_event(raw)
        if not normalized:
            return

        event_type, text = normalized

        if event_type == "transcript.partial" and text:
            await self.send(TranscriptEvent(type="transcript.partial", text=text))
            return

        if event_type == "transcript.commit" and text:
            self.cumulative = text
            record_commit(self.struggle, text)
            await self.send(TranscriptEvent(type="transcript.commit", text=text))
            if self.session_id:
                self.store.append(self.session_id, {"kind": "transcript.commit", "text": text})

            if should_suggest(self.struggle, text):
                await self._emit_suggestions()
            return

        if event_type == "session.final_transcript":
            self.cumulative = text or self.cumulative

    async def _emit_suggestions(self) -> None:
        items_raw = await suggest(self.cumulative, self.target_app)
        record_suggestion(self.struggle)
        items = [
            SuggestionItem(id=str(uuid.uuid4())[:8], text=t)
            for t in items_raw
        ]
        await self.send(SuggestionShow(items=items))
        if self.session_id:
            self.store.append(
                self.session_id,
                {"kind": "suggestion.show", "items": [i.model_dump() for i in items]},
            )

    async def _end_session(self) -> None:
        if not self._active:
            return

        if self.stt:
            await self.stt.send_end()
            await asyncio.sleep(1.0)

        final_text = await finalize_prompt(self.cumulative, self.target_app)
        await self.send(FinalPrompt(text=final_text))
        if self.session_id:
            self.store.append(self.session_id, {"kind": "session.final_prompt", "text": final_text})

        await self.send(SessionClosed(reason="complete"))
        await self._cleanup(abandon=False)

    async def _cleanup(self, abandon: bool) -> None:
        self._active = False
        if self._pause_task:
            self._pause_task.cancel()
            try:
                await self._pause_task
            except asyncio.CancelledError:
                pass
            self._pause_task = None

        if self.stt:
            await self.stt.close()
            self.stt = None

        if self.session_id and abandon:
            self.store.append(self.session_id, {"kind": "session.abandon"})

        self.session_id = None
