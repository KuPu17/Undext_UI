from __future__ import annotations

import re
import time
from dataclasses import dataclass, field


FILLER_RE = re.compile(r"\b(uh|um|hmm|ah|like|you know)\b", re.IGNORECASE)


@dataclass
class StruggleState:
    last_commit_at: float = field(default_factory=time.monotonic)
    last_suggestion_at: float = 0.0
    suggestion_count: int = 0
    committed_words: list[str] = field(default_factory=list)
    session_start_at: float = field(default_factory=time.monotonic)

    pause_threshold_s: float = 2.5
    cooldown_s: float = 10.0
    max_suggestions: int = 3
    filler_burst_threshold: int = 3


def count_fillers(text: str) -> int:
    return len(FILLER_RE.findall(text))


def words_per_minute(word_count: int, elapsed_s: float) -> float:
    if elapsed_s <= 0:
        return 0.0
    return (word_count / elapsed_s) * 60.0


def should_suggest(state: StruggleState, latest_text: str, now: float | None = None) -> bool:
    """Conservative struggle detector — returns True when a Bedrock suggest call is warranted."""
    now = now or time.monotonic()

    if state.suggestion_count >= state.max_suggestions:
        return False

    if now - state.last_suggestion_at < state.cooldown_s:
        return False

    pause = now - state.last_commit_at
    fillers = count_fillers(latest_text)
    elapsed = max(now - state.session_start_at, 1.0)
    wpm = words_per_minute(len(state.committed_words), elapsed)

    # Baseline: expect at least ~40 wpm once user has spoken a few words
    wpm_drop = len(state.committed_words) >= 8 and wpm < 25
    filler_burst = fillers >= state.filler_burst_threshold
    long_pause = pause >= state.pause_threshold_s and len(state.committed_words) >= 3

    score = 0.0
    if long_pause:
        score += pause / state.pause_threshold_s
    if filler_burst:
        score += 1.5
    if wpm_drop:
        score += 1.0

    return score >= 1.5


def record_commit(state: StruggleState, text: str, now: float | None = None) -> None:
    now = now or time.monotonic()
    state.last_commit_at = now
    words = text.split()
    state.committed_words.extend(words)


def record_suggestion(state: StruggleState, now: float | None = None) -> None:
    now = now or time.monotonic()
    state.last_suggestion_at = now
    state.suggestion_count += 1
