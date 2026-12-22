"""The outermost layer: request id, who may call, body size, security headers, one log line, last-resort errors.

Plain ASGI instead of Starlette's BaseHTTPMiddleware, so even an unexpected 500 leaves with every header."""

import json
import logging
import re
import time
import uuid
from typing import Any

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.platform import config, signing
from app.platform.apperr import ProblemError

log = logging.getLogger("seethensend")
if not log.handlers:
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(message)s"))
    log.addHandler(_handler)
    log.setLevel(logging.INFO)

_BODY_MAX, _PHOTO_BODY_MAX = 64 * 1024, config.UPLOAD_MAX_BYTES + 64 * 1024  # room for the form around the file
_OPEN_PATHS = re.compile(r"^/api/v1/(health|internal/sweep|images/.*|catalog/images/.*)$")
_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
}


def event(name: str, level: int = logging.INFO, **fields: Any) -> None:
    """One JSON log line. Callers pass ids, codes, numbers and what Clothsy says about a failure: never names,
    addresses, tokens or photos."""
    log.log(level, json.dumps({"event": name, **{k: v for k, v in fields.items() if v is not None}}, default=str))


class Envelope:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        settings, headers = config.current(), Headers(scope=scope)
        request_id = f"req_{uuid.uuid4().hex[:12]}"
        started, status, sent = time.perf_counter(), 500, False

        async def send_with_headers(message: Message) -> None:
            nonlocal status, sent
            if message["type"] == "http.response.start":
                status, sent = message["status"], True
                out = MutableHeaders(scope=message)
                out["X-Request-Id"] = request_id
                for name, value in _HEADERS.items():
                    out[name] = value
                out.setdefault("Cache-Control", "private, no-store")
                if settings.hosted:
                    out["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
            await send(message)

        try:
            trusted = bool(settings.proxy_secret) and signing.same(
                headers.get("x-proxy-secret", ""), settings.proxy_secret
            )
            if settings.proxy_secret and not trusted and not _OPEN_PATHS.match(scope["path"]):
                raise ProblemError("direct-access", "Please use the SeeThenSend website.")
            scope.setdefault("state", {})["client_ip"] = headers.get("x-client-ip") if trusted else None
            limit = _PHOTO_BODY_MAX if scope["path"].endswith("/shopper/photo") else _BODY_MAX
            await self.app(scope, _limited(receive, limit), send_with_headers)
        except ProblemError as err:
            await err.response()(scope, receive, send_with_headers)
        except Exception as err:
            log.exception(json.dumps({"request_id": request_id, "error": type(err).__name__}))
            if sent:
                raise
            detail = f"Something went wrong on our side. Reference: {request_id}."
            await ProblemError("internal", detail, request_id=request_id).response()(scope, receive, send_with_headers)
        finally:
            route = getattr(scope.get("route"), "path_format", None)  # without the prefix it is mounted under
            line = {
                "request_id": request_id,
                "route": f"{scope['method']} {config.API + route if route else 'unknown'}",
                "status": status,
                "duration_ms": int((time.perf_counter() - started) * 1000),
            }
            log.info(json.dumps(line))


def _limited(receive: Receive, limit: int) -> Receive:
    """FastAPI has max_body_size, but it answers in plain text and without the headers above."""
    seen = 0

    async def wrapped() -> Message:
        nonlocal seen
        message = await receive()
        if message["type"] == "http.request":
            seen += len(message.get("body", b""))
            if seen > limit:
                raise ProblemError("payload-too-large", "Photos can be up to 4 MB; other requests up to 64 KB.")
        return message

    return wrapped
