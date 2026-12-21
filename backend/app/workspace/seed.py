"""Six example orders, one in every state the board can show. They pass through the real rules, at times in the past."""

from datetime import datetime, timedelta
from typing import Any

from psycopg import Connection

from app.catalog import service as catalog
from app.order import service
from app.order.rules import Answer, Open, PrepareMessage, decide
from app.platform import db, signing

# Minutes ago, colour, and what happened how many minutes after the order. Oldest first.
STORY = (
    (28 * 60, "dress-mustard", ((9, PrepareMessage()), (31, Open()), (33, Answer("cancel")))),
    (
        26 * 60,
        "pullover-plum",
        ((6, PrepareMessage()), (14, Open()), (17, Answer("send", "pullover-sage", frozenset({"pullover-sage"})))),
    ),
    (25 * 60, "kurta-maroon", ((20, PrepareMessage()),)),  # nobody answered in time
    (5 * 60, "tee-rust", ((12, PrepareMessage()), (55, Open()), (58, Answer("address_wrong")))),
    (3 * 60, "kurta-teal", ((60, PrepareMessage()), (72, Open()))),
    (35, "dress-cobalt", ()),  # the message has not been sent yet
)


def fill(c: Connection, workspace: dict[str, Any], now: datetime) -> None:
    items, first = catalog.load().items, workspace["next_order_number"]
    orders, events = [], []
    for number, (minutes_ago, variant_id, steps) in enumerate(STORY, first):
        at = placed = now - timedelta(minutes=minutes_ago)
        order, change = service.draft(workspace, number, items[variant_id], "cod", signing.new_id(), placed)
        events += service.event_rows(order["id"], change, placed)
        for minutes, command in steps:
            at = placed + timedelta(minutes=minutes)
            change = decide(order, command, at)
            order.update(change.columns, updated_at=at)
            events += service.event_rows(order["id"], change, at)
        orders.append(order)
    db.insert(c, "orders", orders)
    db.insert(c, "order_event", events)
    c.execute("UPDATE workspace SET next_order_number = %s WHERE id = %s", (first + len(STORY), workspace["id"]))
