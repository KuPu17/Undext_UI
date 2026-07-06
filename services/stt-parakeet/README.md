# UNDEXT Parakeet STT (AWS GPU)

Streaming speech-to-text service using NVIDIA Parakeet TDT 0.6B v3.

## Protocol

WebSocket `GET /ws/stream`:

- **Client → server:** raw PCM int16 mono @ 16 kHz chunks
- **Client → server:** `PAUSE` / `END_OF_SPEECH` control bytes (legacy compatible)
- **Server → client:** JSON events

```json
{ "type": "transcript.partial", "text": "..." }
{ "type": "transcript.commit", "text": "..." }
{ "type": "final", "text": "..." }
```

## Local dev

Use `services/stt-whisper` (Whisper on port 8001) until Parakeet image is built:

```bash
docker compose -f docker-compose.local.yml up stt-whisper
```

Point orchestrator `STT_URL=ws://127.0.0.1:8001/ws/stream`.

## AWS deploy (TODO)

1. Build and push image to ECR
2. ECS service on `g5.xlarge` with GPU
3. ALB HTTPS listener → WSS
4. Set `STT_API_KEY` and orchestrator `STT_URL=wss://...`

See `app.py` for the FastAPI entrypoint scaffold.
