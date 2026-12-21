"""What may happen to an order. Pure: an order and a command go in, the change comes out or the command is refused.

An order waits (`on_hold`) until the shopper answers, the store decides, or the deadline passes. `released` and
`cancelled` are final."""

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Literal

from app.platform.apperr import ProblemError


@dataclass(frozen=True)
class Event:
    type: str
    actor: Literal["shopper", "store", "rule", "system"]
    from_variant_id: str | None = None
    to_variant_id: str | None = None


@dataclass(frozen=True)
class Change:
    columns: dict[str, Any] = field(default_factory=dict)
    events: tuple[Event, ...] = ()
    expire_images: bool = False  # the shopper's pictures are no longer needed


NOTHING = Change()


@dataclass(frozen=True)
class Overdue:
    """The deadline may have passed. `action` is what the store wants to happen then."""

    action: Literal["keep", "release", "cancel"]


@dataclass(frozen=True)
class PrepareMessage:
    pass


@dataclass(frozen=True)
class Open:
    pass


@dataclass(frozen=True)
class Answer:
    kind: Literal["send", "cancel", "address_wrong"]
    variant_id: str | None = None  # only for "send"; None keeps the colour
    offered: frozenset[str] = frozenset()  # colours of this product that are in stock


@dataclass(frozen=True)
class Decide:
    action: Literal["release", "cancel"]


Command = Overdue | PrepareMessage | Open | Answer | Decide


def opening(payment_method: str, total_inr: int, hold_min_total_inr: int, window_minutes: int, now: datetime) -> Change:
    created = Event("created", "store")
    if payment_method == "cod" and total_inr >= hold_min_total_inr:
        columns = {"status": "on_hold", "resolution": None, "resolved_at": None}
        return Change(
            {**columns, "hold_until": now + timedelta(minutes=window_minutes)}, (created, Event("held", "rule"))
        )
    columns = {"status": "released", "resolution": "not_held", "resolved_at": now, "hold_until": None}
    return Change(columns, (created, Event("released", "rule")))


def decide(order: Mapping[str, Any], command: Command, now: datetime) -> Change:
    waiting = order["status"] == "on_hold"
    match command:
        case Overdue(action):
            return _overdue(order, action, now) if waiting else NOTHING
        case Open():
            if not waiting or order["opened_at"]:
                return NOTHING
            return Change({"opened_at": now}, (Event("opened", "shopper"),))
        case PrepareMessage():
            if not waiting:
                raise resolved(order)
            if order["message_sent_at"]:
                return NOTHING
            return Change({"message_sent_at": now}, (Event("message_sent", "store"),))
        case Decide(action):
            if waiting:
                return _finish(f"store_{action}", "store", now)
            if order["resolution"] == f"store_{action}":
                return NOTHING
            raise resolved(order)
        case Answer():
            return _answer(order, command, now)


def _overdue(order: Mapping[str, Any], action: str, now: datetime) -> Change:
    # An order with a wrong address waits for the store, never for the clock.
    if now < order["hold_until"] or order["attention"] == "address":
        return NOTHING
    if action != "keep":
        return _finish(f"rule_{action}", "rule", now)
    if order["attention"] == "no_answer":
        return NOTHING
    return Change({"attention": "no_answer"}, (Event("no_answer_flagged", "rule"),))


def _answer(order: Mapping[str, Any], answer: Answer, now: datetime) -> Change:
    current = order["current_variant_id"]
    wanted = answer.variant_id or current
    if order["status"] != "on_hold":
        if order["resolution"] == f"shopper_{answer.kind}" and wanted == current:
            return NOTHING  # the same answer again, for example after a lost response
        raise resolved(order)
    if answer.kind == "address_wrong":
        if order["attention"] == "address":
            return Change(expire_images=True)
        return Change({"attention": "address"}, (Event("address_flagged", "shopper"),), expire_images=True)
    done = _finish(f"shopper_{answer.kind}", "shopper", now)
    if answer.kind == "cancel" or wanted == current:
        return done
    if wanted not in answer.offered:
        raise unavailable()
    swapped = Event("swapped", "shopper", current, wanted)
    return Change({**done.columns, "current_variant_id": wanted}, (swapped, *done.events), expire_images=True)


def _finish(resolution: str, actor: Literal["shopper", "store", "rule"], now: datetime) -> Change:
    status = "cancelled" if resolution.endswith("_cancel") else "released"
    columns = {"status": status, "resolution": resolution, "resolved_at": now, "attention": "none"}
    if actor == "shopper":
        columns["answered_at"] = now
    return Change(columns, (Event(status, actor),), expire_images=True)


def resolved(order: Mapping[str, Any]) -> ProblemError:
    words = "it is on its way" if order["status"] == "released" else "it was cancelled"
    return ProblemError(
        "order-already-resolved", f"This order is already decided: {words}.", order_status=order["status"]
    )


def unavailable() -> ProblemError:
    return ProblemError("variant-unavailable", "This colour is not available any more.")
