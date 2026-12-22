"""Try-ons on the shopper's own photo: who may start one, and what is shown of it. advance.py does the work."""

import hashlib
from datetime import datetime, timedelta
from uuid import UUID

from psycopg import Connection

from app.catalog import service as catalog
from app.catalog.model import ImageRef
from app.order import rules
from app.order import service as orders
from app.order.model import LiveTryOn
from app.photo import service as photos
from app.photo.ingest import Photo
from app.platform import clock, clothsy, config, db, middleware, signing
from app.platform.apperr import ProblemError, not_found
from app.tryon.advance import advance
from app.tryon.model import Failure, TryOn

Row = orders.Row

_LOCK = 727274  # any number that nothing else uses
_REASONS = {
    "off": "Live try-on is switched off.",
    "order_cap": "This order has used its live try-ons.",
    "workspace_cap": "This demo store has used its live try-ons for today.",
    "no_credits": "The live try-ons are used up.",
    "engine_down": "The try-on service does not answer right now. Please try again in a few minutes.",
}
_FAILURES = {  # what the shopper reads, and what she can do about it
    "photo-rejected": ("This photo did not work. Please use a clear photo of one standing person.", "new_photo"),
    "garment-unsupported": ("This item cannot be tried on yet. The other pictures show how it looks.", "none"),
    "engine-error": ("The try-on service refused this request. That is our mistake, not your photo's.", "none"),
    "no-credits": ("The live try-ons are used up. The other pictures show how the item looks.", "none"),
    "engine-failed": ("This preview did not work out. Please try again.", "retry"),
    "start-timeout": ("The try-on service is too busy. Please try again in a few minutes.", "retry"),
    "render-timeout": ("This preview took too long. Please try again.", "retry"),
    "result-lost": ("The finished preview could not be fetched. Please try again.", "retry"),
}

# What cost a credit, or still may: refused starts and try-ons that Clothsy gave back are not in here.
_USED = """
  SELECT (SELECT count(*) FROM tryon WHERE order_id = %(order)s) AS attempts,
         count(*) FILTER (WHERE t.order_id = %(order)s) AS by_order,
         count(*) FILTER (WHERE o.workspace_id = %(workspace)s AND t.queued_at > %(day_ago)s) AS by_workspace,
         count(*) FILTER (WHERE t.queued_at > %(day_ago)s) AS by_everyone,
         count(*) FILTER (WHERE t.status = 'queued') AS waiting,
         (SELECT credits FROM engine_state) AS credits
    FROM tryon t JOIN orders o ON o.id = t.order_id
   WHERE t.source = 'live'
     AND (t.status = 'queued'
          OR (t.clothsy_tryon_id IS NOT NULL AND t.error_code IS DISTINCT FROM 'engine-failed')
          OR (t.started_at IS NOT NULL AND (t.status = 'deleted' OR t.error_code = 'start-timeout')))
"""
_SHOWN = """
  SELECT t.*, p.id IS NOT NULL AS has_photo, r.width, r.height
    FROM tryon t
    LEFT JOIN image p ON p.id = t.person_image_id AND p.expires_at > %(now)s
    LEFT JOIN image r ON r.id = t.result_image_id
   WHERE t.order_id = %(order)s AND (%(id)s::uuid IS NULL OR t.id = %(id)s)
   ORDER BY t.status <> 'failed', t.queued_at
"""


def begin(
    order_id: UUID, variant_id: str | None = None, new_photo: Photo | None = None, *, has_code: bool = False
) -> tuple[UUID, datetime]:
    """The try-on of this colour, or of the ordered one, and when its photo will be deleted.

    One that is running or ready is returned as it is. Otherwise a new one is queued, if the limits allow it."""
    with orders.transaction(order_id) as (c, order, now):
        _, photo, known = _plan(c, order, variant_id, new_photo, now)
        if photo and known:
            return known, photo["expires_at"]
        reason = offer(c, order, now).reason
        if reason and reason != "no_credits":  # that number may be old, so Clothsy is asked again
            raise _unavailable(reason)
    if not learn_credits():
        raise _unavailable("engine_down")
    with orders.transaction(order_id) as (c, order, now):
        c.execute("SELECT pg_advisory_xact_lock(%s)", (_LOCK,))  # the limits count the try-ons of every order
        item, photo, known = _plan(c, order, variant_id, new_photo, now)  # again, because time has passed
        if known is None:
            offered = offer(c, order, now)
            if offered.reason:
                raise _unavailable(offered.reason)
            if offered.needs_code and not has_code:
                raise ProblemError("access-code-invalid", "The open live try-ons are used up. This one needs the code.")
            if photo is None:
                photos.forget(c, [order_id], now)
                photo = photos.keep(c, order, new_photo, now)
            known = _queue(c, order, item, photo, now)
        return known, photo["expires_at"]


def _plan(
    c: Connection, order: Row, variant_id: str | None, new_photo: Photo | None, now: datetime
) -> tuple[catalog.Item, Row | None, UUID | None]:
    """The colour, the stored photo if that is the one to use, and the try-on that already shows both."""
    if order["status"] != "on_hold":
        raise rules.resolved(order)
    current = order["current_variant_id"]
    item = catalog.load().items.get(variant_id or current)
    # The order keeps the piece it reserved, even when it was the last one.
    if item is None or item.product_id != order["product_id"] or not (item.in_stock or item.id == current):
        raise rules.unavailable()
    photo = photos.current(c, order["id"], now)
    if photo is None and new_photo is None:
        raise ProblemError("photo-missing", "Please add a photo of yourself first.")
    if photo is None or (new_photo and new_photo.sha256 != photo["sha256"]):
        return item, None, None
    known = c.execute(
        "SELECT id FROM tryon WHERE order_id = %s AND variant_id = %s AND status IN ('queued', 'rendering', 'ready')",
        (order["id"], item.id),
    ).fetchone()
    return item, photo, known["id"] if known else None


def _queue(c: Connection, order: Row, item: catalog.Item, photo: Row, now: datetime) -> UUID:
    tryon_id = signing.new_id()
    request = f"{tryon_id}{photo['sha256']}{item.garment_file.sha256}{item.clothsy_title}"
    tryon = {
        "id": tryon_id,
        "order_id": order["id"],
        "variant_id": item.id,
        "person_image_id": photo["id"],
        "source": config.current().clothsy_mode,
        "attempt": 1,
        "idempotency_key": f"sts-{hashlib.sha256(request.encode()).hexdigest()[:40]}-1",
        "status": "queued",
        "lease_until": now,
        "next_poll_at": now,
        "queued_at": now,
    }
    db.insert(c, "tryon", [tryon])
    return tryon_id


def learn_credits() -> bool:
    """Ask Clothsy how many credits are left, when try-ons are live. False if it does not say."""
    engine = clothsy.engine()
    if not isinstance(engine, clothsy.Client):
        return True
    try:
        credits = engine.account()
    except (clothsy.Temporary, clothsy.Refused) as err:
        middleware.event("clothsy.unavailable", why=str(err))
        return False
    with db.tx() as c:
        c.execute(
            "INSERT INTO engine_state (credits, checked_at) VALUES (%(credits)s, %(now)s)"
            " ON CONFLICT (id) DO UPDATE SET credits = %(credits)s, checked_at = %(now)s",
            {"credits": credits, "now": clock.now()},
        )
    return True


def _unavailable(reason: str) -> ProblemError:
    return ProblemError("live-tryon-unavailable", _REASONS[reason], reason=reason)


def offer(c: Connection, order: Row, now: datetime) -> LiveTryOn:
    """What the shopper's page may promise: how many try-ons are left, and what stops the next one, if anything."""
    settings = config.current()
    if order["status"] != "on_hold" or settings.clothsy_mode == "off":
        reason = "off" if order["status"] == "on_hold" else None
        return LiveTryOn(available=False, reason=reason, needs_code=False, remaining=0)
    used = c.execute(
        _USED, {"order": order["id"], "workspace": order["workspace_id"], "day_ago": now - timedelta(days=1)}
    ).fetchone()
    left, needs_code = {"order_cap": config.TRYON_MAX_ROWS_PER_ORDER - used["attempts"]}, False
    if settings.clothsy_mode == "live":
        left["order_cap"] = min(left["order_cap"], config.TRYON_MAX_PER_ORDER - used["by_order"])
        left["workspace_cap"] = config.TRYON_MAX_PER_WORKSPACE_DAY - used["by_workspace"]
        open_to_all = settings.live_daily_cap - used["by_everyone"]
        if used["credits"] is not None:
            left["no_credits"] = used["credits"] - used["waiting"]
            open_to_all = min(open_to_all, left["no_credits"] - settings.live_reserved_credits)
        # shortcut: the second colour of an order that was let in may use what is kept for the code. Count those orders
        # too when the number has to be exact.
        needs_code = open_to_all < 1 and not used["attempts"]
    reason, remaining = next((reason for reason, n in left.items() if n < 1), None), max(0, min(left.values()))
    return LiveTryOn(
        available=remaining > 0, reason=reason, needs_code=needs_code and reason is None, remaining=remaining
    )


def follow(order_id: UUID, tryon_id: UUID) -> TryOn:
    """One try-on of this order. Asking is also what moves it forward."""
    with orders.transaction(order_id) as (c, _, now):
        row = _shown(c, order_id, tryon_id, now)
    if row["status"] in ("queued", "rendering"):
        advance(tryon_id)
        with db.tx() as c:
            now = clock.now()
            row = _shown(c, order_id, tryon_id, now)
    return _view(row, now)


def of_order(c: Connection, order_id: UUID, now: datetime) -> dict[str, TryOn]:
    """What there is to show per colour for the present photo: the running or finished one, else the last failure."""
    rows = c.execute(_SHOWN, {"order": order_id, "now": now, "id": None}).fetchall()  # the best of a colour comes last
    return {row["variant_id"]: _view(row, now) for row in rows if row["has_photo"]}


def _shown(c: Connection, order_id: UUID, tryon_id: UUID, now: datetime) -> Row:
    row = c.execute(_SHOWN, {"order": order_id, "now": now, "id": tryon_id}).fetchone()
    if row is None:
        raise not_found()
    return row


def _view(row: Row, now: datetime) -> TryOn:
    status = row["status"]
    if status != "failed" and not row["has_photo"]:
        status = "deleted"  # also when the photo has expired and nobody has cleaned up yet
    ready, error = status == "ready", None
    if status == "failed":
        message, action = _FAILURES[row["error_code"]]
        error = Failure(code=row["error_code"], message=message, action=action)
    return TryOn(
        id=row["id"],
        variant_id=row["variant_id"],
        status=status,
        elapsed_ms=_ms((row["finished_at"] or now) - row["queued_at"]),
        poll_after_ms=_pause(row, now) if status in ("queued", "rendering") else None,
        image=_image(row, now) if ready else None,
        verdict=row["verdict"] if ready else None,
        drift_de00=row["drift_de00"] if ready else None,
        error=error,
    )


def _image(row: Row, now: datetime) -> ImageRef:
    phrase = catalog.load().items[row["variant_id"]].phrase
    return ImageRef(
        url=signing.image_url(row["result_image_id"], now),
        width=row["width"],
        height=row["height"],
        alt=f"AI-generated try-on: the {phrase} on your photo",
        ai_generated=True,
    )


def _pause(row: Row, now: datetime) -> int:
    soonest, latest = int(config.POLL_BASE_S * 1000), config.POLL_MAX_S * 1000
    if row["lease_until"] > now:  # someone is at work on it this moment
        return soonest
    return min(max(_ms(row["next_poll_at"] - now), soonest), latest)


def _ms(span: timedelta) -> int:
    return span // timedelta(milliseconds=1)
