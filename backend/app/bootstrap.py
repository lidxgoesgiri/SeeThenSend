from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.catalog import service as catalog
from app.platform import apperr, config, db
from app.platform.api import api
from app.platform.middleware import Envelope


@asynccontextmanager
async def _lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    db.close()


def create_app() -> FastAPI:
    settings = config.current()
    if found := config.problems(settings):
        raise RuntimeError("Fix these environment variables: " + "; ".join(found) + ".")
    catalog.load()
    docs = {} if not settings.hosted else {"docs_url": None, "redoc_url": None, "openapi_url": None}
    app = FastAPI(title="SeeThenSend API", version=config.VERSION, lifespan=_lifespan, **docs)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Request-Id", "Retry-After"],
    )
    app.add_middleware(Envelope)  # added last, so it is the outermost
    apperr.install(app)
    app.include_router(api)
    return app
