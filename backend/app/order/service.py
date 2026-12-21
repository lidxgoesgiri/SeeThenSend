"""Orders in the database. rules.py decides; this module locks the row, lets the waiting rule speak first, and writes.

Lock order, everywhere: the order row first, then anything that hangs on it. Several orders are locked by id."""

from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from dataclasses import asdict, replace
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

from psycopg import Connection, sql

from app.catalog import service as catalog
from app.order.model import Customer, Order, OrderCreate, PaymentMethod, ProductName, VariantName
from app.order.rules import Answer, Change, Command, Overdue, decide, opening, unavailable
from app.platform import clock, config, db, signing
from app.platform.apperr import ProblemError, not_found, unauthorized

Row = dict[str, Any]

CUSTOMERS = (  # made up
    ("Asha Verma", "Jaipur", "14 Lotus Lane, behind the clock tower"),
    ("Meera Iyer", "Chennai", "7 Second Temple Street, first floor"),
    ("Sana Shaikh", "Pune", "Flat 302, Maple Court, Hill Road"),
    ("Divya Nair", "Kochi", "22 Harbour View, near the old jetty"),
    ("Priya Das", "Kolkata", "5B Banyan Row, opposite the library"),
    ("Neha Kulkarni", "Nashik", "18 Orchard Colony, lane 4"),
    ("Ritu Chawla", "Ludhiana", "House 61, Mill Side Avenue"),
    ("Farah Ansari", "Lucknow", "9 Rose Garden Road, ground floor"),
)

# An order of an expired workspace does not exist, for the store and the shopper alike.
_ROWS = sql.SQL("""
  SELECT o.*, w.no_answer_action,
         EXISTS (SELECT 1 FROM order_event e WHERE e.order_id = o.id AND e.type = 'tryon_ready') AS shopper_tried_on
    FROM orders o JOIN workspace w ON w.id = o.workspace_id AND w.expires_at > %(now)s
""")
_ONE = _ROWS + sql.SQL("""
   WHERE o.id = %(id)s AND (%(owner)s::uuid IS NULL OR o.workspace_id = %(owner)s)
     FOR UPDATE OF o
""")
_DUE = _ROWS + sql.SQL("""
   WHERE o.status = 'on_hold' AND o.hold_until <= %(now)s AND o.attention <> 'address'
     AND (o.attention = 'none' OR w.no_answer_action <> 'keep')
     AND (%(owner)s::uuid IS NULL OR o.workspace_id = %(owner)s)
   ORDER BY o.id LIMIT %(limit)s
     FOR UPDATE OF o
""")
_BOARD = _ROWS + sql.SQL("WHERE o.workspace_id = %(owner)s ORDER BY o.created_at DESC, o.number DESC")


def locked(c: Connection, order_id: UUID, now: datetime, workspace_id: UUID | None = None) -> Row:
    """The order, locked until the transaction ends, after the waiting rule has been applied."""
    order = c.execute(_ONE, {"id": order_id, "now": now, "owner": workspace_id}).fetchone()
    if order is None:
        raise not_found()
    return _tick(c, order, now)


def tick_due(c: Connection, now: datetime, workspace_id: UUID | None = None, limit: int = 200) -> int:
    """Apply the waiting rule to every order that needs it, in one workspace or in all of them."""
    due = c.execute(_DUE, {"now": now, "owner": workspace_id, "limit": limit}).fetchall()
    for order in due:
        _tick(c, order, now)
    return len(due)


def _tick(c: Connection, order: Row, now: datetime) -> Row:
    return write(c, order, decide(order, Overdue(order["no_answer_action"]), now), now)


def write(c: Connection, order: Row, change: Change, now: datetime) -> Row:
    """Store what rules.py decided about a locked order. Returns the order as it is now."""
    if change.columns:
        columns = {**change.columns, "updated_at": now}
        sets = sql.SQL(", ").join(sql.SQL("{} = {}").format(sql.Identifier(k), sql.Placeholder(k)) for k in columns)
        c.execute(sql.SQL("UPDATE orders SET {} WHERE id = %(id)s").format(sets), {**columns, "id": order["id"]})
    if change.events:
        db.insert(c, "order_event", event_rows(order["id"], change, now))
    if change.expire_images:
        soon = now + timedelta(hours=config.PHOTO_TTL_AFTER_ANSWER_HOURS)
        c.execute(
            "UPDATE image SET expires_at = %(soon)s WHERE order_id = %(id)s AND expires_at > %(soon)s",
            {"soon": soon, "id": order["id"]},
        )
    return {**order, **change.columns}


def event_rows(order_id: UUID, change: Change, at: datetime) -> list[Row]:
    return [{"order_id": order_id, "at": at, **asdict(e)} for e in change.events]


@contextmanager
def transaction(order_id: UUID, workspace_id: UUID | None = None) -> Iterator[tuple[Connection, Row, datetime]]:
    """One locked order. What the waiting rule did to it stays even when the body refuses, so refuse before writing."""
    now, refused = clock.now(), None
    with db.tx() as c:
        order = locked(c, order_id, now, workspace_id)
        try:
            yield c, order, now
        except ProblemError as err:
            refused = err
    if refused:
        raise refused


def act(order_id: UUID, command: Command, workspace_id: UUID | None = None) -> Row:
    with transaction(order_id, workspace_id) as (c, order, now):
        if isinstance(command, Answer):
            colours = catalog.load().colours_of(order["product_id"])
            command = replace(command, offered=frozenset(i.id for i in colours if i.in_stock))
        return write(c, order, decide(order, command, now), now)


def read_with_events(order_id: UUID, workspace_id: UUID) -> tuple[Row, list[Row]]:
    with transaction(order_id, workspace_id) as (c, order, _):
        events = c.execute(
            "SELECT type, actor, from_variant_id, to_variant_id, at FROM order_event WHERE order_id = %s ORDER BY id",
            (order_id,),
        ).fetchall()
    return order, events


def board(c: Connection, workspace_id: UUID, now: datetime) -> list[Row]:
    tick_due(c, now, workspace_id)
    return c.execute(_BOARD, {"owner": workspace_id, "now": now}).fetchall()


def create(workspace_id: UUID, wanted: OrderCreate) -> tuple[Row, bool]:
    """The new order and True, or the order this client_ref already made and False."""
    now = clock.now()
    with db.tx() as c:
        workspace = c.execute(  # locked, so two requests cannot take the same client_ref or number
            "SELECT * FROM workspace WHERE id = %s FOR NO KEY UPDATE", (workspace_id,)
        ).fetchone()
        if workspace is None:
            raise unauthorized()
        known = c.execute(
            "SELECT id, ordered_variant_id, payment_method FROM orders WHERE workspace_id = %s AND client_ref = %s",
            (workspace_id, wanted.client_ref),
        ).fetchone()
        if known:
            if (known["ordered_variant_id"], known["payment_method"]) != (wanted.variant_id, wanted.payment_method):
                raise ProblemError("client-ref-reused", "This reference was already used for a different order.")
            return locked(c, known["id"], now, workspace_id), False
        item = catalog.load().items.get(wanted.variant_id)
        if item is None or not item.in_stock:
            raise unavailable()
        placed = c.execute("SELECT count(*) AS n FROM orders WHERE workspace_id = %s", (workspace_id,)).fetchone()
        if placed["n"] >= config.MAX_ORDERS_PER_WORKSPACE:
            raise ProblemError(
                "order-limit", f"A demo store holds up to {config.MAX_ORDERS_PER_WORKSPACE} orders. Start a new one."
            )
        number = c.execute(
            "UPDATE workspace SET next_order_number = next_order_number + 1 WHERE id = %s"
            " RETURNING next_order_number - 1 AS number",
            (workspace_id,),
        ).fetchone()["number"]
        order, change = draft(workspace, number, item, wanted.payment_method, wanted.client_ref, now)
        db.insert(c, "orders", [order])
        db.insert(c, "order_event", event_rows(order["id"], change, now))
        return locked(c, order["id"], now, workspace_id), True


def draft(
    workspace: Mapping[str, Any], number: int, item: catalog.Item, payment: PaymentMethod, ref: UUID, now: datetime
) -> tuple[Row, Change]:
    """A new order that is not stored yet, with every column, and the change that opened it."""
    name, city, address_line = CUSTOMERS[number % len(CUSTOMERS)]
    change = opening(payment, item.price_inr, workspace["hold_min_total_inr"], workspace["answer_window_minutes"], now)
    order = {
        "id": signing.new_id(),
        "workspace_id": workspace["id"],
        "number": number,
        "client_ref": ref,
        "product_id": item.product_id,
        "ordered_variant_id": item.id,
        "current_variant_id": item.id,
        "payment_method": payment,
        "total_inr": item.price_inr,
        "customer_name": name,
        "customer_city": city,
        "address_line": address_line,
        "attention": "none",
        "message_sent_at": None,
        "opened_at": None,
        "answered_at": None,
        "created_at": now,
        "updated_at": now,
    }
    return {**order, **change.columns}, change


def shopper_url(order_id: UUID) -> str:
    """The token sits behind the #, so browsers never send it to a server as part of an address."""
    return f"{config.current().public_app_url}/o#{signing.token('order', order_id)}"


def first_name(o: Row) -> str:
    return o["customer_name"].split()[0]


def view(o: Row) -> Order:
    items = catalog.load().items
    ordered, current = items[o["ordered_variant_id"]], items[o["current_variant_id"]]
    same_name = ("id", "number", "status", "attention", "resolution", "payment_method", "total_inr", "hold_until")
    times = ("message_sent_at", "opened_at", "answered_at", "resolved_at", "created_at")
    return Order(
        **{k: o[k] for k in same_name + times},
        product=ProductName(id=current.product_id, title=current.title),
        ordered_variant=VariantName(id=ordered.id, color_name=ordered.color_name),
        current_variant=VariantName(id=current.id, color_name=current.color_name),
        swapped=ordered.id != current.id,
        customer=Customer(name=o["customer_name"], city=o["customer_city"], address_line=o["address_line"]),
        shopper_url=shopper_url(o["id"]),
        shopper_tried_on=o["shopper_tried_on"],
        picture=current.best,
    )
