"""Sliding windows in memory, per instance. shortcut: they reset on a cold start and are not shared between
instances; every limit that protects credits lives in the database instead."""

from collections import defaultdict, deque
from threading import Lock

from app.platform import clock
from app.platform.apperr import ProblemError

_hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
_lock = Lock()
_MAX_KEYS = 10_000


def reset() -> None:
    _hits.clear()


def _full(q: deque[float], limit: int, window_s: int, now: float) -> None:
    while q and now - q[0] >= window_s:
        q.popleft()
    if len(q) >= limit:
        wait = int(window_s - (now - q[0])) + 1
        raise ProblemError("rate-limited", f"Please try again in {_words(wait)}.", retry_after=wait)


def _words(seconds: int) -> str:
    return f"{seconds} seconds" if seconds < 90 else f"{round(seconds / 60)} minutes"


def check(bucket: str, key: str | None, limit: int, window_s: int = 3600) -> None:
    """Refuse when the window is full, without counting this call."""
    if key is not None:
        with _lock:
            _full(_hits[bucket, key], limit, window_s, clock.now().timestamp())


def hit(bucket: str, key: str | None, limit: int, window_s: int = 3600) -> None:
    """Count this call, or refuse it when the window is full. An unknown visitor (None) is not limited."""
    if key is None:
        return
    now = clock.now().timestamp()
    with _lock:
        if len(_hits) > _MAX_KEYS:
            for k in [k for k, q in _hits.items() if not q or now - q[-1] > 3600]:
                del _hits[k]
        q = _hits[bucket, key]
        _full(q, limit, window_s, now)
        q.append(now)
