"""Moves one try-on from queued to ready.

There is no worker process: whoever asks about a try-on does its next step, and the sweep does what nobody asks for.
A step holds a lease, not a transaction, so no database connection waits for Clothsy. Every write names the state and
the lease it expects. Whoever does not find them any more was overtaken, or the photo is gone, and stops."""

import hashlib
import io
import logging
from contextlib import suppress
from datetime import datetime, timedelta
from typing import Any, NamedTuple
from uuid import UUID

from PIL import Image
from psycopg import Connection, sql

from app.catalog import service as catalog
from app.order import service as orders
from app.order.rules import Change, Event
from app.platform import clock, clothsy, config, db, middleware, signing
from app.tryon.quality import Quality, measure

Row = orders.Row
Engine = clothsy.Client | clothsy.Mock

REFUSALS = {  # every other refusal is a mistake of ours: engine-error
    "PERSON_PHOTO_REJECTED": "photo-rejected",
    "IMAGE_REJECTED": "photo-rejected",
    "GARMENT_REJECTED": "garment-unsupported",
    "INSUFFICIENT_CREDITS": "no-credits",
}
_DUE = sql.SQL("""
  status IN ('queued', 'rendering') AND lease_until <= %(now)s AND next_poll_at <= %(now)s
  AND EXISTS (SELECT 1 FROM image i WHERE i.id = person_image_id AND i.expires_at > %(now)s)
""")
_LEASE = sql.SQL("UPDATE tryon SET lease_until = %(until)s WHERE id = %(id)s AND {} RETURNING *").format(_DUE)
_OVERDUE = sql.SQL("SELECT id FROM tryon WHERE {} ORDER BY lease_until LIMIT %(limit)s").format(_DUE)


class _Overtaken(Exception):
    """This try-on is not ours any more, so nothing may be written."""


class _Picture(NamedTuple):
    data: bytes
    mime: str
    width: int
    height: int


def overdue(limit: int) -> list[UUID]:
    """Try-ons that could have moved on, those that nobody touched for the longest time first."""
    with db.tx() as c:
        return [t["id"] for t in c.execute(_OVERDUE, {"now": clock.now(), "limit": limit}).fetchall()]


def advance(tryon_id: UUID) -> bool:
    """Do the next step, if it is time for it and nobody else is doing it. False when there was nothing to do."""
    engine = clothsy.engine()
    row = _lease(tryon_id) if engine else None
    if engine is None or row is None:
        return False
    with suppress(_Overtaken):
        try:
            if row["status"] == "queued":
                _start(engine, row)
            else:
                _collect(engine, row)
        except clothsy.Temporary as err:
            _later(row, err)
        except clothsy.Refused as err:
            _refused(row, err)
    return True


def _lease(tryon_id: UUID) -> Row | None:
    now = clock.now()
    with db.tx() as c:
        until = now + timedelta(seconds=config.WORK_LEASE_S)
        return c.execute(_LEASE, {"id": tryon_id, "now": now, "until": until}).fetchone()


def _write(c: Connection, row: Row, **columns: Any) -> None:
    """Change the try-on if it is still ours. This gives the lease back, unless it is among the columns."""
    columns.setdefault("lease_until", clock.now())
    sets = sql.SQL(", ").join(sql.SQL("{} = {}").format(sql.Identifier(k), sql.Placeholder(k)) for k in columns)
    query = sql.SQL("UPDATE tryon SET {} WHERE id = %(id)s AND status = %(was)s AND lease_until = %(lease)s")
    names = {"id": row["id"], "was": row["status"], "lease": row["lease_until"]}
    if c.execute(query.format(sets), {**columns, **names}).rowcount == 0:
        raise _Overtaken
    row.update(columns)


def _age(row: Row, since: str) -> float:
    return (clock.now() - row[since]).total_seconds()


def _in(seconds: float) -> datetime:
    return clock.now() + timedelta(seconds=seconds)


# --- queued ---------------------------------------------------------------------------------------------------------


def _start(engine: Engine, row: Row) -> None:
    item = catalog.load().items[row["variant_id"]]
    if row["started_at"] is None:  # otherwise this start was sent before, and is repeated exactly as it was
        if _age(row, "queued_at") > config.QUEUE_GIVE_UP_S:
            _fail(row, "start-timeout")
            return
        _send_pictures(engine, row, item)
    clothsy_id = engine.start(
        row["person_upload_id"], row["garment_upload_id"], item.clothsy_title, row["idempotency_key"]
    )
    with db.tx() as c:
        _write(
            c,
            row,
            status="rendering",
            clothsy_tryon_id=clothsy_id,
            accepted_at=clock.now(),
            next_poll_at=_in(config.POLL_BASE_S),
        )
        if row["source"] == "live":
            c.execute("UPDATE engine_state SET credits = GREATEST(credits - 1, 0)")
    middleware.event("tryon.started", tryon_id=row["id"], attempt=row["attempt"])


def _send_pictures(engine: Engine, row: Row, item: catalog.Item) -> None:
    photo, garment = _photo(row), item.garment_file
    person_id = _uploaded(engine, photo["sha256"], photo["bytes"], photo["mime"], of_shopper=row)
    try:
        garment_id = _uploaded(engine, garment.sha256, garment.data, garment.mime)
    except clothsy.Refused as err:
        if err.code == "IMAGE_REJECTED":
            raise clothsy.Refused(err.status, "GARMENT_REJECTED") from err
        raise
    with db.tx() as c:
        _write(
            c,
            row,
            lease_until=row["lease_until"],
            started_at=clock.now(),
            person_upload_id=person_id,
            garment_upload_id=garment_id,
        )


def _photo(row: Row) -> Row:
    with db.tx() as c:
        photo = c.execute(
            "SELECT bytes, mime, sha256 FROM image WHERE id = %s AND expires_at > %s",
            (row["person_image_id"], clock.now()),
        ).fetchone()
    if photo is None:
        raise _Overtaken
    return photo


def _uploaded(engine: Engine, sha256: str, data: bytes, mime: str, of_shopper: Row | None = None) -> str:
    """The id Clothsy knows this picture by. An earlier upload is used again while it lives long enough."""
    enough = clock.now() + timedelta(hours=config.UPLOAD_MIN_LEFT_HOURS)
    with db.tx() as c:
        known = c.execute(
            "SELECT clothsy_image_id AS id FROM clothsy_upload WHERE sha256 = %s AND expires_at >= %s", (sha256, enough)
        ).fetchone()
    if known:
        return known["id"]
    made = engine.upload(data, mime)
    with db.tx() as c:
        if of_shopper:  # she may have deleted the photo while it was on its way, and then its id must not stay
            _photo_until(c, of_shopper)
        c.execute(
            "INSERT INTO clothsy_upload (sha256, clothsy_image_id, expires_at) VALUES (%s, %s, %s) ON CONFLICT (sha256)"
            " DO UPDATE SET clothsy_image_id = EXCLUDED.clothsy_image_id, expires_at = EXCLUDED.expires_at",
            (sha256, made.id, made.expires_at),
        )
    return made.id


def drop_expired_uploads() -> int:
    """Clothsy has deleted these pictures, so their ids are worth nothing."""
    with db.tx() as c:
        return c.execute("DELETE FROM clothsy_upload WHERE expires_at <= %s", (clock.now(),)).rowcount


# --- rendering ------------------------------------------------------------------------------------------------------


def _collect(engine: Engine, row: Row) -> None:
    asked_before, seen = row["last_polled_at"] or row["accepted_at"], None
    if row["result_url"] is None:
        found, seen = engine.status(row["clothsy_tryon_id"]), clock.now()
        if found.state == "pending":
            _wait(row, seen)
            return
        if found.state == "failed":
            _fail(row, "engine-failed", found.message)
            return
        with db.tx() as c:  # on its own, so that a failing download never has to ask again
            _write(c, row, lease_until=row["lease_until"], result_url=found.result_url)
    result = fetch(engine, row["result_url"])
    quality = _measured(row, _photo(row)["bytes"], result.data)
    _finish(row, result, quality, asked_before, seen)


def _wait(row: Row, asked: datetime) -> None:
    age = _age(row, "accepted_at")
    if age > config.RENDER_GIVE_UP_S:
        _fail(row, "render-timeout")
        return
    with db.tx() as c:
        running = c.execute(
            "SELECT count(*) AS n FROM tryon WHERE status = 'rendering' AND source = %s", (row["source"],)
        ).fetchone()["n"]
        shared = max(config.POLL_BASE_S, config.POLL_PER_INFLIGHT_S * running)
        pause = config.SLOW_POLL_S if age > config.SLOW_AFTER_S else shared
        _write(c, row, last_polled_at=asked, next_poll_at=_in(pause))


def fetch(engine: Engine, url: str) -> _Picture:
    """The finished picture, in a form that can be stored and served."""
    data = engine.download(url)
    try:
        return _servable(data)
    except Exception as err:  # for a broken file Pillow raises almost anything
        raise clothsy.Temporary(f"unusable result, {type(err).__name__}") from err


def _servable(data: bytes) -> _Picture:
    """The result byte for byte, because its metadata says that AI made it. If it cannot be served like that, a smaller
    JPEG that says the same."""
    with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as im:
        if im.width * im.height > config.PHOTO_MAX_PIXELS:
            raise ValueError("too many pixels")
        im.load()  # a file that breaks off fails here and not on the shopper's screen
        if im.format in ("JPEG", "PNG") and len(data) <= config.SERVE_MAX_BYTES:
            return _Picture(data, Image.MIME[im.format], im.width, im.height)
        small, label, profile = im.convert("RGB"), im.info.get("xmp"), im.info.get("icc_profile")
    small.thumbnail((config.PHOTO_LONG_SIDE, config.PHOTO_LONG_SIDE), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    small.save(out, "JPEG", quality=config.PHOTO_JPEG_QUALITY, xmp=label, icc_profile=profile)
    return _Picture(out.getvalue(), "image/jpeg", small.width, small.height)


def _measured(row: Row, person: bytes, result: bytes) -> Quality:
    try:
        return measure(catalog.load().items[row["variant_id"]].garment_file.data, person, result)
    except Exception as err:  # the picture matters more than its measurement
        middleware.event("tryon.unmeasured", logging.ERROR, tryon_id=row["id"], error=type(err).__name__)
        return Quality("unmeasured", None)


# --- the end, one way or the other ------------------------------------------------------------------------------------


def _finish(row: Row, result: _Picture, quality: Quality, asked_before: datetime, seen: datetime | None) -> None:
    now, image_id = clock.now(), signing.new_id()
    numbers = {
        "latency_ms": (now - row["queued_at"]) // timedelta(milliseconds=1),
        # The picture was ready somewhere in this gap. After a failed download only its upper limit is known.
        "poll_gap_ms": ((seen or now) - asked_before) // timedelta(milliseconds=1),
        "verdict": quality.verdict,
        "drift_de00": quality.drift_de00,
    }
    with db.tx() as c:
        expires_at = _photo_until(c, row)
        _write(
            c,
            row,
            status="ready",
            result_image_id=image_id,
            result_url=None,
            verdict=quality.verdict,
            drift_de00=quality.drift_de00,
            finished_at=now,
        )
        render = {
            "id": image_id,
            "order_id": row["order_id"],
            "kind": "render",
            "sha256": hashlib.sha256(result.data).hexdigest(),
            "mime": result.mime,
            "width": result.width,
            "height": result.height,
            "bytes": result.data,
            "created_at": now,
            "expires_at": expires_at,
        }
        db.insert(c, "image", [render])
        _record(c, row, "ready", now, **numbers)
    middleware.event("tryon.ready", tryon_id=row["id"], **numbers)


def _fail(row: Row, code: str, trouble: Exception | str | None = None) -> None:
    now = clock.now()
    with db.tx() as c:
        _lock_order(c, row)
        _write(c, row, status="failed", error_code=code, finished_at=now, result_url=None)
        _record(c, row, "failed", now, error_code=code)
        if code == "no-credits":
            c.execute("UPDATE engine_state SET credits = 0")
        elif code == "engine-failed" and row["source"] == "live":  # Clothsy gives this credit back
            c.execute("UPDATE engine_state SET credits = credits + 1")
    level = logging.ERROR if code in ("engine-error", "result-lost") else logging.INFO
    middleware.event("tryon.failed", level, tryon_id=row["id"], code=code, clothsy=str(trouble) if trouble else None)


def _lock_order(c: Connection, row: Row) -> None:
    """The order comes first in every transaction that also touches its try-ons, so no two can block each other."""
    c.execute("SELECT 1 FROM orders WHERE id = %s FOR KEY SHARE", (row["order_id"],))


def _photo_until(c: Connection, row: Row) -> datetime:
    """How long the shopper's photo lives. Nobody can delete it before this transaction ends."""
    _lock_order(c, row)
    query = "SELECT expires_at FROM image WHERE id = %s AND expires_at > %s"
    photo = c.execute(query, (row["person_image_id"], clock.now())).fetchone()
    if photo is None:
        raise _Overtaken
    return photo["expires_at"]


def _record(c: Connection, row: Row, outcome: str, now: datetime, **numbers: Any) -> None:
    orders.write(c, {"id": row["order_id"]}, Change(events=(Event(f"tryon_{outcome}", "system"),)), now)
    if row["source"] == "live":
        # Without an order id: these numbers stay when everything about the shopper is gone.
        db.insert(c, "tryon_metric", [{"outcome": outcome, "finished_at": now, **numbers}])


def _later(row: Row, trouble: clothsy.Temporary) -> None:
    """The same step again after a pause, or the end when that has gone on for too long."""
    if row["status"] == "queued":
        since, limit, code, pause = "started_at", config.START_GIVE_UP_S, "start-timeout", config.RETRY_S
    else:
        slow = row["result_url"] or _age(row, "accepted_at") > config.SLOW_AFTER_S
        since, limit, code = "accepted_at", config.RESULT_GIVE_UP_S, "result-lost"
        pause = config.SLOW_POLL_S if slow else config.RETRY_S
    if row[since] and _age(row, since) > limit:
        _fail(row, code, trouble)
        return
    with db.tx() as c:
        _write(c, row, next_poll_at=_in(trouble.retry_after or pause))
    middleware.event("tryon.delayed", tryon_id=row["id"], why=str(trouble))


def _refused(row: Row, refusal: clothsy.Refused) -> None:
    if row["status"] == "rendering":  # it is paid for, so even a refusal is worth another try
        _later(row, clothsy.Temporary(str(refusal)))
    elif refusal.code == "INVALID_IMAGE_ID" and row["attempt"] == 1:
        _send_again(row)
    else:
        _fail(row, REFUSALS.get(refusal.code, "engine-error"), refusal)


def _send_again(row: Row) -> None:
    """Clothsy forgot a picture. It started nothing, so a second key cannot cost a second credit."""
    forgotten = [row["person_upload_id"], row["garment_upload_id"]]
    with db.tx() as c:
        _write(
            c,
            row,
            attempt=2,
            idempotency_key=row["idempotency_key"][:-1] + "2",
            started_at=None,
            person_upload_id=None,
            garment_upload_id=None,
        )
        c.execute("DELETE FROM clothsy_upload WHERE clothsy_image_id = ANY(%s)", (forgotten,))
