from datetime import UTC, datetime, timedelta

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.order.rules import NOTHING, Answer, Decide, Event, Open, Overdue, PrepareMessage, decide, opening
from app.platform.apperr import ProblemError

NOW = datetime(2026, 12, 23, 12, 0, tzinfo=UTC)
LATE = NOW + timedelta(days=2)
OFFERED = frozenset({"teal", "maroon"})
FINAL_EVENT = {"released": "released", "cancelled": "cancelled"}


def held(**changes) -> dict:
    empty = dict.fromkeys(("message_sent_at", "opened_at", "answered_at"))
    order = {"current_variant_id": "teal", "attention": "none", **empty, **opening("cod", 1299, 0, 1440, NOW).columns}
    return {**order, **changes}


def after(order: dict, command, now=NOW) -> dict:
    return {**order, **decide(order, command, now).columns}


# --- placing an order ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("payment", "total", "minimum", "status"),
    [
        ("cod", 1299, 0, "on_hold"),
        ("cod", 1299, 1299, "on_hold"),
        ("cod", 1298, 1299, "released"),
        ("prepaid", 1299, 0, "released"),
    ],
)
def test_only_cash_orders_at_or_above_the_threshold_wait(payment, total, minimum, status):
    change = opening(payment, total, minimum, 60, NOW)
    assert change.columns["status"] == status
    if status == "on_hold":
        assert change.columns["hold_until"] == NOW + timedelta(minutes=60)
        assert [e.type for e in change.events] == ["created", "held"]
    else:
        assert (change.columns["resolution"], change.columns["resolved_at"]) == ("not_held", NOW)
        assert [e.type for e in change.events] == ["created", "released"]


# --- what the shopper may do ----------------------------------------------------------------------------------------


def test_sending_the_same_colour_releases_the_order():
    change = decide(held(), Answer("send"), NOW)
    assert (change.columns["status"], change.columns["resolution"]) == ("released", "shopper_send")
    assert change.columns["answered_at"] == change.columns["resolved_at"] == NOW
    assert (change.events, change.expire_images) == ((Event("released", "shopper"),), True)


def test_sending_another_colour_records_the_swap_first():
    change = decide(held(), Answer("send", "maroon", OFFERED), NOW)
    assert change.columns["current_variant_id"] == "maroon"
    assert change.events == (Event("swapped", "shopper", "teal", "maroon"), Event("released", "shopper"))


def test_a_colour_that_is_not_offered_is_refused():
    with pytest.raises(ProblemError) as err:
        decide(held(), Answer("send", "crimson", OFFERED), NOW)
    assert err.value.slug == "variant-unavailable"


def test_the_ordered_colour_can_be_sent_even_when_it_sold_out_since():
    assert decide(held(), Answer("send", "teal", frozenset({"maroon"})), NOW).columns["status"] == "released"


def test_a_wrong_address_keeps_the_order_and_flags_it_once():
    first = decide(held(), Answer("address_wrong"), NOW)
    assert (first.columns, first.events) == ({"attention": "address"}, (Event("address_flagged", "shopper"),))
    again = decide(held(attention="address"), Answer("address_wrong"), NOW)
    assert (again.columns, again.events, again.expire_images) == ({}, (), True)


def test_repeating_the_recorded_answer_changes_nothing():
    sent = after(held(), Answer("send", "maroon", OFFERED))
    assert decide(sent, Answer("send", "maroon", OFFERED), LATE) == NOTHING
    assert decide(sent, Answer("send"), LATE) == NOTHING


@pytest.mark.parametrize("other", [Answer("cancel"), Answer("address_wrong"), Answer("send", "teal", OFFERED)])
def test_another_answer_on_a_finished_order_is_refused_with_its_status(other):
    sent = after(held(), Answer("send", "maroon", OFFERED))
    with pytest.raises(ProblemError) as err:
        decide(sent, other, LATE)
    assert (err.value.slug, err.value.extra) == ("order-already-resolved", {"order_status": "released"})


@pytest.mark.parametrize("decided_by", [Overdue("release"), Decide("release")])
def test_the_shopper_is_told_when_someone_else_decided_the_same(decided_by):
    released = after(held(), decided_by, LATE)
    with pytest.raises(ProblemError):
        decide(released, Answer("send"), LATE)


def test_opening_the_link_counts_once_and_only_while_the_order_waits():
    opened = after(held(), Open())
    assert opened["opened_at"] == NOW
    assert decide(opened, Open(), LATE) == NOTHING
    assert decide(after(held(), Answer("cancel")), Open(), LATE) == NOTHING


# --- what the store may do ----------------------------------------------------------------------------------------


def test_the_message_is_recorded_once():
    sent = after(held(), PrepareMessage())
    assert sent["message_sent_at"] == NOW
    assert decide(sent, PrepareMessage(), LATE) == NOTHING
    with pytest.raises(ProblemError):
        decide(after(held(), Answer("cancel")), PrepareMessage(), NOW)


@pytest.mark.parametrize(("action", "status"), [("release", "released"), ("cancel", "cancelled")])
def test_the_store_decides_and_may_repeat_itself(action, status):
    done = after(held(attention="address"), Decide(action))
    assert (done["status"], done["resolution"], done["attention"]) == (status, f"store_{action}", "none")
    assert done["answered_at"] is None
    assert decide(done, Decide(action), LATE) == NOTHING
    with pytest.raises(ProblemError):
        decide(done, Decide("cancel" if action == "release" else "release"), LATE)


# --- what happens without an answer -------------------------------------------------------------------------------


def test_nothing_happens_before_the_deadline():
    assert decide(held(), Overdue("cancel"), NOW + timedelta(minutes=1439)) == NOTHING


@pytest.mark.parametrize(
    ("action", "status", "attention", "event"),
    [
        ("keep", "on_hold", "no_answer", "no_answer_flagged"),
        ("release", "released", "none", "released"),
        ("cancel", "cancelled", "none", "cancelled"),
    ],
)
def test_the_waiting_rule_applies_at_the_deadline(action, status, attention, event):
    order = held()
    change = decide(order, Overdue(action), order["hold_until"])
    done = {**order, **change.columns}
    assert (done["status"], done["attention"]) == (status, attention)
    assert change.events == (Event(event, "rule"),)
    assert change.expire_images == (status != "on_hold")


def test_a_changed_rule_also_reaches_orders_that_were_kept():
    kept = after(held(), Overdue("keep"), LATE)
    assert decide(kept, Overdue("keep"), LATE) == NOTHING
    assert after(kept, Overdue("cancel"), LATE)["resolution"] == "rule_cancel"


# --- any order of events -------------------------------------------------------------------------------------------

COMMANDS = st.one_of(
    st.builds(Overdue, st.sampled_from(["keep", "release", "cancel"])),
    st.just(PrepareMessage()),
    st.just(Open()),
    st.builds(Decide, st.sampled_from(["release", "cancel"])),
    st.builds(
        Answer,
        st.sampled_from(["send", "cancel", "address_wrong"]),
        st.sampled_from([None, "teal", "maroon", "crimson"]),
        st.just(OFFERED),
    ),
)


@settings(max_examples=200, deadline=None)
@given(st.lists(st.tuples(COMMANDS, st.integers(0, 900)), max_size=25))
def test_no_sequence_of_commands_breaks_an_order(steps):
    order, now, events = held(), NOW, ["created", "held"]
    for command, minutes in steps:
        now += timedelta(minutes=minutes)
        before = dict(order)
        try:
            change = decide(order, command, now)
        except ProblemError:
            continue
        order = {**order, **change.columns}
        events += [e.type for e in change.events]
        if before["status"] != "on_hold":
            assert (order, change.events) == (before, ())
        if isinstance(command, Overdue) and before["attention"] == "address":
            assert change == NOTHING

        final = order["status"] != "on_hold"
        assert [e for e in events if e in FINAL_EVENT] == ([FINAL_EVENT[order["status"]]] if final else [])
        assert final == (order["resolution"] is not None) == (order["resolved_at"] is not None)
        assert not (final and order["attention"] != "none")
        assert (order["answered_at"] is not None) == (order["resolution"] in ("shopper_send", "shopper_cancel"))
        assert all(events.count(once) <= 1 for once in ("message_sent", "opened"))
