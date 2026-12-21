"""The photos of shoppers and every picture made from them.

A photo never goes alone: whatever removes it also removes its try-ons' pictures and the id Clothsy knows it by."""

from datetime import datetime, timedelta
from uuid import UUID

from psycopg import Connection

from app.order import service as orders
from app.order.rules import Change, Event
from app.photo.ingest import Photo
from app.platform import clock, config, db, signing

Row = orders.Row

_FORGET_TRYONS = """
  UPDATE tryon SET status = CASE status WHEN 'failed' THEN 'failed' ELSE 'deleted' END,
         person_image_id = NULL, person_upload_id = NULL, result_image_id = NULL, result_url = NULL
   WHERE order_id = ANY(%s) AND person_image_id IS NOT NULL
"""
_FORGET_UPLOADS = """
  DELETE FROM clothsy_upload
   WHERE sha256 IN (SELECT sha256 FROM image WHERE order_id = ANY(%s) AND kind = 'person')
"""
_EXPIRED_ORDERS = """
  SELECT id FROM orders
   WHERE id IN (SELECT order_id FROM image WHERE expires_at <= %s ORDER BY expires_at LIMIT %s)
   ORDER BY id FOR UPDATE SKIP LOCKED
"""


def current(c: Connection, order_id: UUID, now: datetime) -> Row | None:
    """The photo of this order, without its bytes. An expired one does not exist any more."""
    return c.execute(
        "SELECT id, sha256, expires_at FROM image WHERE order_id = %s AND kind = 'person' AND expires_at > %s",
        (order_id, now),
    ).fetchone()


def keep(c: Connection, order: Row, photo: Photo, now: datetime) -> Row:
    # Reporting a wrong address was an answer, and after an answer pictures live for a day.
    answered = order["attention"] == "address"
    ttl = timedelta(hours=config.PHOTO_TTL_AFTER_ANSWER_HOURS) if answered else timedelta(days=config.PHOTO_TTL_DAYS)
    stored = {
        "id": signing.new_id(),
        "order_id": order["id"],
        "kind": "person",
        "sha256": photo.sha256,
        "mime": "image/jpeg",
        "width": photo.width,
        "height": photo.height,
        "bytes": photo.data,
        "consent_version": config.CONSENT_VERSION,
        "consented_at": now,
        "created_at": now,
        "expires_at": now + ttl,
    }
    db.insert(c, "image", [stored])
    orders.write(c, order, Change(events=(Event("photo_added", "shopper"),)), now)
    return stored


def forget(c: Connection, order_ids: list[UUID], now: datetime) -> int:
    """Remove every picture of these orders, which the caller has locked."""
    c.execute(_FORGET_TRYONS, (order_ids,))
    c.execute(_FORGET_UPLOADS, (order_ids,))
    gone = c.execute("DELETE FROM image WHERE order_id = ANY(%s) RETURNING order_id, kind, expires_at", (order_ids,))
    pictures = gone.fetchall()
    for p in pictures:
        if p["kind"] == "person":
            event = Event("photo_deleted", "shopper" if p["expires_at"] > now else "system")
            orders.write(c, {"id": p["order_id"]}, Change(events=(event,)), now)
    return len(pictures)


def delete(order_id: UUID) -> None:
    with orders.transaction(order_id) as (c, _, now):
        forget(c, [order_id], now)


def drop_expired(limit: int) -> int:
    """Remove pictures whose time is over. Nobody could open them any more; now they are gone."""
    now = clock.now()
    with db.tx() as c:
        locked = [o["id"] for o in c.execute(_EXPIRED_ORDERS, (now, limit)).fetchall()]
        if not locked:
            return 0
        # Read again under the lock: a new photo may have taken the place of the expired one.
        late = c.execute(
            "SELECT DISTINCT order_id FROM image WHERE order_id = ANY(%s) AND expires_at <= %s", (locked, now)
        ).fetchall()
        return forget(c, [i["order_id"] for i in late], now) if late else 0


def picture(image_id: UUID, now: datetime) -> Row | None:
    with db.tx() as c:
        return c.execute("SELECT bytes, mime FROM image WHERE id = %s AND expires_at > %s", (image_id, now)).fetchone()
