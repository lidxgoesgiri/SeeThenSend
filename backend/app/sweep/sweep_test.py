import json
import logging
from itertools import count
from pathlib import Path

import pytest

from app.photo import service as photos
from app.platform import config, db
from app.sweep import service
from app.testkit import contract
from app.testkit import db as testdb
from app.testkit.app import Store, problem


@pytest.fixture
def sweep(api):
    """What the scheduler does every quarter of an hour."""

    def run() -> dict:
        r = api.as_(config.current().cron_secret).get("/internal/sweep")
        assert r.status_code == 200, r.text
        return r.json()

    return run


def state(order: dict) -> tuple:
    """Straight from the database, because reading an order applies the waiting rule as well."""
    o = testdb.one("SELECT status, attention, resolution FROM orders WHERE id = %s", order["id"])
    return o["status"], o["attention"], o["resolution"]


def ready(shopper, time) -> dict:
    return shopper.wait_for(shopper.add_photo().json()["tryon"], time)


def test_only_the_scheduler_may_sweep(api, store):
    for given in ("", "wrong", store.token, config.current().cron_secret + "x"):
        assert problem(api.as_(given).get("/internal/sweep")) == "unauthorized"
    assert problem(api.get("/internal/sweep")) == "unauthorized"


def test_pictures_are_deleted_when_their_time_is_over(sweep, shopper, time):
    ready(shopper, time)
    shopper.answer("send")
    time.forward(hours=23)
    assert sweep()["images_deleted"] == 0
    time.forward(hours=1)
    first, second = sweep(), sweep()
    assert (first["images_deleted"], first["uploads_deleted"]) == (2, 1)  # photo and result; the garment's upload
    assert (second["images_deleted"], second["uploads_deleted"]) == (0, 0)
    assert 0 <= second["duration_ms"] < 60_000
    assert testdb.rows("SELECT id FROM image") + testdb.rows("SELECT sha256 FROM clothsy_upload") == []
    assert testdb.one("SELECT status FROM tryon")["status"] == "deleted"


def test_a_store_that_nobody_uses_is_deleted_with_everything_in_it(sweep, api, shopper, store, time):
    ready(shopper, time)
    time.forward(days=7)
    other = Store(api)
    time.forward(days=7)
    assert sweep()["workspaces_deleted"] == 1
    assert problem(store.get("/store/orders")) == "unauthorized"
    assert problem(shopper.get("/shopper/order")) == "not-found"
    assert len(other.get("/store/orders").json()["orders"]) == 6
    assert testdb.one("SELECT count(*) AS n FROM orders")["n"] == 6
    assert testdb.rows("SELECT id FROM tryon") == []
    assert testdb.one("SELECT count(*) AS n FROM tryon_metric")["n"] == 1


def test_one_sweep_deletes_only_as_many_stores_as_it_has_time_for(sweep, api, time, monkeypatch):
    monkeypatch.setattr(service, "_ROWS", 2)
    for _ in range(3):
        Store(api)
    time.forward(days=14)
    assert [sweep()["workspaces_deleted"] for _ in range(3)] == [2, 1, 0]


@pytest.mark.parametrize(
    ("action", "expected"),
    [
        ("keep", ("on_hold", "no_answer", None)),
        ("release", ("released", "none", "rule_release")),
        ("cancel", ("cancelled", "none", "rule_cancel")),
    ],
)
def test_the_waiting_rule_applies_although_nobody_looks(sweep, store, time, action, expected):
    store.put("/store/settings", json={**store.get("/store/settings").json(), "no_answer_action": action})
    order, wrong_address = store.place(), store.place()
    store.shopper(wrong_address).answer("address_wrong")
    time.forward(hours=23, minutes=59)
    sweep()
    assert state(order) == ("on_hold", "none", None)
    time.forward(minutes=1)
    assert sweep()["rules_applied"] > 0
    assert (state(order), state(wrong_address)) == (expected, ("on_hold", "address", None))
    assert sweep()["rules_applied"] == 0


def test_a_process_that_died_after_the_start_is_finished_by_two_sweeps(sweep, shopper, clothsy, time):
    def killed():
        raise RuntimeError("the process was killed here")

    clothsy.pending = 0
    clothsy.next("start", killed)
    assert problem(shopper.add_photo()) == "internal"
    time.forward(minutes=20)
    assert sweep()["advanced"] == 1
    time.forward(minutes=15)
    assert sweep()["advanced"] == 1
    assert testdb.one("SELECT status FROM tryon")["status"] == "ready"
    first, second = clothsy.sent("start")
    assert (first.read(), first.headers["idempotency-key"]) == (second.read(), second.headers["idempotency-key"])
    assert (len(clothsy.tryons), clothsy.credits) == (1, 19)
    assert sweep()["advanced"] == 0


def test_a_sweep_moves_five_tryons_but_only_one_when_it_is_late(sweep, store, time, monkeypatch):
    for _ in range(3):
        shopper = store.shopper(store.place("kurta-teal"))
        shopper.add_photo()
        shopper.try_on("kurta-maroon")
    time.forward(seconds=5)
    with monkeypatch.context() as slow:
        slow.setattr(service, "monotonic", count(step=11).__next__)
        assert sweep()["advanced"] == 1
    assert [sweep()["advanced"], sweep()["advanced"]] == [5, 0]
    assert testdb.one("SELECT count(*) AS n FROM tryon WHERE status = 'ready'")["n"] == 6


def test_without_live_tryon_nothing_is_moved(sweep, shopper, clothsy, time, settings):
    shopper.add_photo()
    time.forward(minutes=5)
    settings(clothsy_mode="off")
    calls = len(clothsy.calls)
    assert (sweep()["advanced"], len(clothsy.calls)) == (0, calls)


def test_new_credits_are_noticed(sweep, shopper, clothsy):
    clothsy.credits = 1
    shopper.add_photo()
    clothsy.credits = 100
    assert shopper.page()["live_tryon"]["reason"] == "no_credits"
    clothsy.next("account", "UNAVAILABLE")
    sweep()
    assert shopper.page()["live_tryon"]["reason"] == "no_credits"
    sweep()
    assert shopper.page()["live_tryon"]["available"] is True


def test_a_failing_step_does_not_stop_the_others(sweep, store, time, monkeypatch, caplog):
    def broken(_limit):
        raise RuntimeError("cannot delete")

    monkeypatch.setattr(photos, "drop_expired", broken)
    time.forward(hours=25)
    with caplog.at_level(logging.INFO, "seethensend"):
        report = sweep()
    assert report["images_deleted"] == 0
    assert report["rules_applied"] > 0
    lines = [json.loads(r.getMessage()) for r in caplog.records]
    assert [(line["event"], line.get("step")) for line in lines if "event" in line] == [
        ("sweep.step_failed", "images_deleted"),
        ("sweep.done", None),
    ]
    assert "cannot delete" in caplog.text  # with the traceback
    [done] = [line for line in lines if line.get("event") == "sweep.done"]
    assert {**report, "event": "sweep.done"} == done


def test_without_a_database_the_sweep_says_so(api, settings, monkeypatch):
    monkeypatch.setattr(db, "WAIT_S", 0.3)
    settings(database_url="postgresql://postgres:postgres@127.0.0.1:1/none")
    assert problem(api.as_(config.current().cron_secret).get("/internal/sweep")) == "database-unavailable"


def test_the_schedule_and_the_time_limit_fit_the_code():
    hosting = json.loads((Path(__file__).resolve().parents[2] / "vercel.json").read_text(encoding="utf-8"))
    [plan] = hosting["schedules"].values()
    assert (plan["requestMethod"], plan["path"]) in contract.operations()
    assert hosting["functions"]["app/main.py"]["maxDuration"] == config.WORK_LEASE_S
