"""Every router under /api/v1, plus the health check."""

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from app.catalog import handler as catalog
from app.experiment import handler as experiment
from app.order import handler as store
from app.order import shopper
from app.photo import handler as photo
from app.platform import config, db
from app.sweep import handler as sweep
from app.tryon import handler as tryon
from app.workspace import handler as workspace


class Health(BaseModel):
    status: Literal["ok"]
    version: str
    database: Literal["ok"]
    live_tryon: Literal["on", "off"]


router = APIRouter()


def database_ok() -> None:
    with db.tx(wait_s=db.HEALTH_TIMEOUT_S) as c:
        c.execute("SELECT 1")


@router.get("/health")
def health() -> Health:
    database_ok()
    live = config.current().clothsy_mode == "live"
    return Health(status="ok", version=config.VERSION, database="ok", live_tryon="on" if live else "off")


api = APIRouter(prefix=config.API)
for part in (catalog, workspace, store, shopper, photo, tryon, experiment, sweep):
    api.include_router(part.router)
api.include_router(router)
