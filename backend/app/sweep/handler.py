from fastapi import APIRouter, Request

from app.platform import config, signing
from app.platform.apperr import ProblemError
from app.sweep import service
from app.sweep.model import SweepReport

router = APIRouter()


@router.get("/internal/sweep")
def run_sweep(request: Request) -> SweepReport:
    if not signing.same(signing.bearer(request), config.current().cron_secret):
        raise ProblemError("unauthorized", "Only the scheduler may do this.")
    return service.run()
