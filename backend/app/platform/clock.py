"""The one place that reads the time, so tests can move it. Call `clock.now()`, never import `now`."""

from datetime import UTC, datetime


def now() -> datetime:
    return datetime.now(UTC)
