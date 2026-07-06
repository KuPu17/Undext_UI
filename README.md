# UNDEXT

Voice-first desktop assistant: speak naturally, get live suggestions when you're stuck, paste a clean prompt into ChatGPT.

## Repository layout

```
UNDEXT/
├── client/                 # Tauri + React desktop app
├── orchestrator/           # Local session brain (FastAPI + WebSocket)
├── services/
│   ├── stt-whisper/        # Local dev STT (Docker, port 8001)
│   └── stt-parakeet/       # Cloud GPU STT (AWS deploy)
├── schemas/v1/             # WebSocket protocol schemas
├── scripts/                # Dev utilities (mic tester, pipeline sim)
├── infra/                  # Future AWS IaC
├── docker-compose.local.yml
└── config.example.json
```

## Quick start

### 1. STT (Docker)

```bash
docker compose -f docker-compose.local.yml up stt-whisper
```

### 2. Orchestrator

```bash
cd orchestrator
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
python server.py
```

### 3. Desktop client

```bash
cd client
npm install
npm run tauri dev
```

**Alt+U** — start/stop session · **Enter** — finalize & copy to clipboard · **Esc** — abandon

## Configuration

| Component | Config |
|-----------|--------|
| Orchestrator | `orchestrator/.env` — `STT_URL`, `LLM_STUB`, Bedrock |
| Client | `client/.env` — `VITE_ORCHESTRATOR_URL` (optional) |

See [orchestrator/README.md](orchestrator/README.md) and [client/README.md](client/README.md) for details.
