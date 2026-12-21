"""Errors as RFC 9457 problem+json. Every slug is declared here and in api/openapi.yaml."""

import logging
from typing import Any
from uuid import UUID

import psycopg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

log = logging.getLogger("seethensend")

KINDS = {
    "invalid-request": (400, "Invalid request"),
    "unsupported-image": (400, "This picture cannot be read"),
    "unauthorized": (401, "Not signed in"),
    "access-code-invalid": (403, "Access code needed"),
    "direct-access": (403, "Use the website"),
    "not-found": (404, "Not found"),
    "order-already-resolved": (409, "This order is already decided"),
    "variant-unavailable": (409, "This colour is not available"),
    "client-ref-reused": (409, "This reference belongs to another order"),
    "order-limit": (409, "This demo store is full"),
    "photo-missing": (409, "Add a photo first"),
    "live-tryon-unavailable": (409, "Live try-on is not available"),
    "experiment-not-ready": (409, "The study has not started"),
    "payload-too-large": (413, "Too large"),
    "unsupported-media": (415, "This file type is not supported"),
    "consent-required": (422, "Consent is needed"),
    "photo-too-small": (422, "This photo is too small"),
    "rate-limited": (429, "Too many requests"),
    "internal": (500, "Something went wrong"),
    "database-unavailable": (503, "Temporarily unavailable"),
}


class ProblemError(HTTPException):
    """An HTTPException, because FastAPI turns any other error raised while it reads a body into a plain 400."""

    def __init__(self, slug: str, detail: str, **extra: Any):
        status, self.title = KINDS[slug]
        super().__init__(status, detail)
        self.slug, self.extra = slug, extra

    def response(self) -> JSONResponse:
        body = {
            "type": f"/problems/{self.slug}",
            "title": self.title,
            "status": self.status_code,
            "detail": self.detail,
        }
        headers = {"Retry-After": str(self.extra["retry_after"])} if "retry_after" in self.extra else None
        return JSONResponse(
            {**body, **self.extra}, status_code=self.status_code, headers=headers, media_type="application/problem+json"
        )


def not_found() -> ProblemError:
    """The same answer for "does not exist", "expired" and "belongs to someone else"."""
    return ProblemError("not-found", "This does not exist or is no longer available.")


def path_id(text: str) -> UUID:
    """An id from an address. A malformed one is as unknown as any other."""
    try:
        return UUID(text)
    except ValueError:
        raise not_found() from None


def unauthorized() -> ProblemError:
    return ProblemError("unauthorized", "This demo store does not exist any more. Start a new one.")


def _field(error: dict[str, Any]) -> str:
    # For broken JSON the location is a position in the text, not a field.
    path = () if error["type"] == "json_invalid" else error["loc"][1:]
    return ".".join(map(str, path)) or "body"


def install(app: FastAPI) -> None:
    @app.exception_handler(ProblemError)
    async def _problem(_: Request, exc: ProblemError) -> JSONResponse:
        return exc.response()

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [{"field": _field(e), "problem": e["msg"]} for e in exc.errors()]
        return ProblemError("invalid-request", "Some fields are missing or wrong.", errors=errors).response()

    @app.exception_handler(HTTPException)
    async def _http(_: Request, exc: HTTPException) -> JSONResponse:
        if exc.status_code in (404, 405):
            return not_found().response()
        return ProblemError("invalid-request", "The request could not be read.").response()

    @app.exception_handler(psycopg.OperationalError)
    async def _database(_: Request, exc: psycopg.OperationalError) -> JSONResponse:
        log.error('{"event": "database.unavailable", "error": "%s"}', type(exc).__name__)
        return ProblemError("database-unavailable", "The service is waking up. Please try again shortly.").response()
