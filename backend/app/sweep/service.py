"""What has to happen although nobody asks for it. The scheduler calls this every 15 minutes.

Every step can be repeated safely, and one that fails does not stop the others."""

import json
from collections.abc import Callable
from functools import partial
from time import monotonic

from psycopg_pool import PoolTimeout

from app.order import service as orders
from app.photo import service as photos
from app.platform import clock, db, middleware
from app.sweep.model import SweepReport
from app.tryon import advance as worker
from app.tryon import service as tryons
from app.workspace import service as workspaces

_ROWS = 200  # per step, so that each stays far below the statement timeout
_TRYONS, _LATE_S = 5, 10  # one step of a try-on may take 50 seconds, and the whole sweep has 60


def run() -> SweepReport:
    started = monotonic()
    report = SweepReport(
        images_deleted=_safely("images_deleted", partial(photos.drop_expired, _ROWS)),
        workspaces_deleted=_safely("workspaces_deleted", partial(workspaces.drop_expired, _ROWS)),
        uploads_deleted=_safely("uploads_deleted", worker.drop_expired_uploads),
        rules_applied=_safely("rules_applied", _apply_waiting_rules),
        advanced=_safely("advanced", partial(_move_tryons, started)),
        duration_ms=int((monotonic() - started) * 1000),
    )
    middleware.event("sweep.done", **report.model_dump())
    return report


def _safely(step: str, work: Callable[[], int]) -> int:
    try:
        return work()
    except PoolTimeout:  # without a database no step can work
        raise
    except Exception as err:
        middleware.log.exception(json.dumps({"event": "sweep.step_failed", "step": step, "error": type(err).__name__}))
        return 0


def _apply_waiting_rules() -> int:
    with db.tx() as c:
        return orders.tick_due(c, clock.now(), limit=_ROWS)


def _move_tryons(started: float) -> int:
    tryons.learn_credits()  # the shopper's page offers nothing while the last known number is 0
    waiting = enumerate(worker.overdue(_TRYONS))  # the first one gets its turn however late it is
    return sum(
        _safely("advanced", partial(worker.advance, t)) for n, t in waiting if n == 0 or monotonic() - started < _LATE_S
    )
