"""
Parakeet STT service scaffold.

TODO: Replace Whisper stub with NeMo Parakeet TDT 0.6B v3 streaming inference.
Protocol matches `services/stt-whisper` for drop-in use with the local orchestrator.
"""

import asyncio
import json
import os
import re

import numpy as np
import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI(title="UNDEXT Parakeet STT", version="0.1.0")

# Placeholder until NeMo model is wired
USE_WHISPER_FALLBACK = os.getenv("USE_WHISPER_FALLBACK", "1") == "1"
model = None

if USE_WHISPER_FALLBACK:
    from faster_whisper import WhisperModel

    print("Loading Whisper fallback (set USE_WHISPER_FALLBACK=0 for Parakeet)...")
    model = WhisperModel(
        "large-v3-turbo",
        device=os.getenv("WHISPER_DEVICE", "cuda"),
        compute_type=os.getenv("WHISPER_COMPUTE", "float16"),
    )


def clean_raw_text(text: str) -> str:
    return text.strip()


async def transcribe_buffer(pcm: bytearray) -> str:
    audio_np = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
    if model is None:
        return ""
    segments, _ = model.transcribe(audio_np, language="en")
    return clean_raw_text("".join(s.text for s in segments))


@app.get("/health")
async def health():
    return {"status": "ok", "fallback_whisper": USE_WHISPER_FALLBACK}


@app.websocket("/ws/stream")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    cumulative = ""
    buffer = bytearray()

    try:
        while True:
            data = await websocket.receive_bytes()

            if data == b"PAUSE":
                if buffer:
                    sentence = await transcribe_buffer(buffer)
                    buffer.clear()
                    if sentence:
                        cumulative = (cumulative + " " + sentence).strip()
                    await websocket.send_json(
                        {"type": "transcript.commit", "text": cumulative}
                    )
                continue

            if data == b"END_OF_SPEECH":
                if buffer:
                    sentence = await transcribe_buffer(buffer)
                    buffer.clear()
                    if sentence:
                        cumulative = (cumulative + " " + sentence).strip()
                await websocket.send_json({"type": "final", "text": cumulative})
                break

            buffer.extend(data)

    except WebSocketDisconnect:
        pass


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
