"""Clothsy AI, the virtual try-on service: the real one, a stand-in for local use, or none, as CLOTHSY_MODE says."""

from functools import cache

from app.platform import config
from app.platform.clothsy.client import Client
from app.platform.clothsy.errors import Refused, Temporary
from app.platform.clothsy.mock import Mock

__all__ = ["Client", "Mock", "Refused", "Temporary", "engine"]


def engine() -> Client | Mock | None:
    settings = config.current()
    if settings.clothsy_mode == "live":
        return _client(settings.clothsy_api_key)
    return _mock() if settings.clothsy_mode == "mock" else None


@cache
def _client(key: str) -> Client:
    return Client(key)


@cache
def _mock() -> Mock:
    return Mock()
