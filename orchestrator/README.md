# UNDEXT Local Orchestrator

Session brain that runs on your machine. Bridges the desktop client to remote STT and Bedrock.

## Quick start

```bash
cd orchestrator
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
copy .env.example .env

# Terminal 1 — STT (Whisper fallback on port 8001)
cd ..
docker compose -f docker-compose.local.yml up stt-whisper

# Terminal 2 — orchestrator
cd orchestrator
python server.py
```

Health check: http://127.0.0.1:8000/health

WebSocket: `ws://127.0.0.1:8000/ws/session`

## Environment

| Variable | Default | Description |
|----------|---------|-------------|
| `STT_URL` | `ws://127.0.0.1:8001/ws/stream` | Remote STT (local Whisper or AWS Parakeet) |
| `LLM_STUB` | `true` | Use stub suggestions/finalize without Bedrock |
| `AWS_REGION` | `us-east-1` | Bedrock region when stub disabled |
| `STT_API_KEY` | — | Optional bearer token for AWS STT ALB |

## Client

Set in `client/.env` (optional):

```
VITE_ORCHESTRATOR_URL=ws://127.0.0.1:8000/ws/session
```

Run `npm run tauri dev` in `client/`, press **Alt+U** to start, **Enter** to finalize and copy prompt to clipboard.
