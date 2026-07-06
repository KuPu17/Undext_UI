import base64
import logging
import os

from fastapi import FastAPI, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from config import settings
from orchestrator.store import SessionStore
from orchestrator.ws_handler import SessionHandler

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

app = FastAPI(title="UNDEXT Orchestrator", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

store = SessionStore()

os.makedirs(settings.output_dir, exist_ok=True)
os.makedirs(os.path.join(settings.output_dir, "images"), exist_ok=True)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "stt_url": settings.stt_url,
        "llm_stub": settings.llm_stub,
    }


@app.post("/upload")
async def upload_image(request: Request):
    """Screen captures and selection crops (phase 2)."""
    try:
        data = await request.json()
        payload_id = data.get("payload_id", "unknown_snip")
        b64_image = data.get("image", "")

        if b64_image:
            img_data = base64.b64decode(b64_image)
            filepath = os.path.join(settings.output_dir, "images", f"{payload_id}.png")
            with open(filepath, "wb") as f:
                f.write(img_data)

        return {"status": "success", "id": payload_id}
    except Exception as exc:
        logging.exception("upload failed")
        return {"status": "error", "message": str(exc)}


@app.websocket("/ws/session")
async def session_ws(websocket: WebSocket):
    handler = SessionHandler(websocket, store)
    await handler.run()


if __name__ == "__main__":
    print(f"UNDEXT orchestrator on http://{settings.host}:{settings.port}")
    print(f"STT bridge -> {settings.stt_url}")
    print(f"LLM stub mode: {settings.llm_stub}")
    uvicorn.run(
        "server:app",
        host=settings.host,
        port=settings.port,
        reload=False,
    )
