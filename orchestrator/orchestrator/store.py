from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

from config import settings


class SessionStore:
    def __init__(self, output_dir: str | None = None):
        base = Path(output_dir or settings.output_dir)
        self.sessions_dir = base / "sessions"
        self.sessions_dir.mkdir(parents=True, exist_ok=True)

    def _path(self, session_id: str) -> Path:
        return self.sessions_dir / f"{session_id}.jsonl"

    def append(self, session_id: str, record: dict) -> None:
        record.setdefault("timestamp", datetime.now(timezone.utc).isoformat())
        path = self._path(session_id)
        with path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record) + "\n")

    def load_transcript(self, session_id: str) -> str:
        path = self._path(session_id)
        if not path.exists():
            return ""
        parts: list[str] = []
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if row.get("kind") == "transcript.commit":
                parts.append(row.get("text", ""))
        return " ".join(parts).strip()
