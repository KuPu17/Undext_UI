from __future__ import annotations

import asyncio
import json
import logging
from typing import AsyncIterator, Callable, Awaitable

import websockets
from websockets.exceptions import ConnectionClosed

from config import settings

logger = logging.getLogger(__name__)

SttEventHandler = Callable[[dict], Awaitable[None]]


class SttBridge:
    """Forwards PCM to remote STT and parses transcript events."""

    def __init__(self, on_event: SttEventHandler):
        self._on_event = on_event
        self._ws: websockets.ClientConnection | None = None
        self._recv_task: asyncio.Task | None = None
        self._closed = False

    async def connect(self) -> None:
        headers = {}
        if settings.stt_api_key:
            headers["Authorization"] = f"Bearer {settings.stt_api_key}"

        logger.info("Connecting to STT at %s", settings.stt_url)
        self._ws = await websockets.connect(
            settings.stt_url,
            additional_headers=headers or None,
            max_size=None,
        )
        self._recv_task = asyncio.create_task(self._receive_loop())

    async def _receive_loop(self) -> None:
        assert self._ws is not None
        try:
            async for message in self._ws:
                if isinstance(message, bytes):
                    continue
                try:
                    payload = json.loads(message)
                except json.JSONDecodeError:
                    logger.warning("STT sent non-JSON: %s", message[:200])
                    continue
                await self._on_event(payload)
        except ConnectionClosed:
            logger.info("STT connection closed")
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("STT receive loop error")

    async def send_pcm(self, chunk: bytes) -> None:
        if self._ws is None or self._closed:
            return
        await self._ws.send(chunk)

    async def send_pause(self) -> None:
        if self._ws is None or self._closed:
            return
        await self._ws.send(b"PAUSE")

    async def send_end(self) -> None:
        if self._ws is None or self._closed:
            return
        await self._ws.send(b"END_OF_SPEECH")

    async def close(self) -> None:
        self._closed = True
        if self._recv_task:
            self._recv_task.cancel()
            try:
                await self._recv_task
            except asyncio.CancelledError:
                pass
        if self._ws:
            await self._ws.close()
            self._ws = None


def normalize_stt_event(raw: dict) -> tuple[str, str] | None:
    """Map STT container output to (event_type, text). Supports legacy + v1 shapes."""
    event_type = raw.get("type", "")
    text = raw.get("text", "").strip()

    if event_type in ("partial", "transcript.partial") and text:
        return "transcript.partial", text
    if event_type in ("commit", "transcript.commit") and text:
        return "transcript.commit", text
    if event_type in ("final", "session.final_transcript"):
        return "session.final_transcript", text

    return None
