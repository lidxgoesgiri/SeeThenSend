import pytest

from app.platform import config
from app.testkit import db as testdb
from app.testkit.app import problem


def test_a_new_workspace_shows_every_kind_of_order(store):
    seen = [(o["status"], o["attention"], o["resolution"], o["swapped"]) for o in store.orders]
    assert seen == [
        ("on_hold", "none", None, False),
        ("on_hold", "none", None, False),
        ("on_hold", "address", None, False),
        ("on_hold", "no_answer", None, False),
        ("released", "none", "shopper_send", True),
        ("cancelled", "none", "shopper_cancel", False),
    ]
    assert [o["number"] for o in store.orders] == [1006, 1005, 1004, 1003, 1002, 1001]
    unsent, opened = store.orders[:2]
    assert unsent["message_sent_at"] is None
    assert opened["message_sent_at"] and opened["opened_at"]
    assert store.get("/store/orders").json()["orders"] == store.orders


def test_times_are_utc_and_the_example_orders_lie_in_the_past(store, time):
    created = [o["created_at"] for o in store.orders]
    assert all(c.endswith("Z") for c in created)
    assert max(created) < time.now.isoformat()
    assert created == sorted(created, reverse=True)


def test_using_a_workspace_keeps_it_alive(store, time):
    for _ in range(3):
        time.forward(days=10)
        assert store.get("/store/settings").status_code == 200
    time.forward(days=14, seconds=1)
    assert problem(store.get("/store/settings")) == "unauthorized"


def test_the_expiry_is_not_written_on_every_request(store, time):
    before = testdb.one("SELECT expires_at FROM workspace")["expires_at"]
    time.forward(minutes=9)
    store.get("/store/settings")
    assert testdb.one("SELECT expires_at FROM workspace")["expires_at"] == before
    time.forward(minutes=2)
    store.get("/store/settings")
    assert testdb.one("SELECT expires_at FROM workspace")["expires_at"] > before


def test_a_full_server_drops_the_workspace_that_would_expire_first(api, time, monkeypatch):
    monkeypatch.setattr(config, "MAX_WORKSPACES", 3)
    tokens = []
    for _ in range(3):
        tokens.append(api.post("/workspaces").json()["workspace_token"])
        time.forward(hours=2)
    assert api.as_(tokens[0]).get("/store/settings").status_code == 200  # used again, so no longer the oldest
    assert api.post("/workspaces").status_code == 201
    assert [api.as_(t).get("/store/settings").status_code for t in tokens] == [200, 401, 200]
    assert testdb.one("SELECT count(*) AS n FROM workspace")["n"] == 3


def test_everyone_together_is_limited_per_hour(api, time, monkeypatch):
    monkeypatch.setattr(config, "MAX_WORKSPACES_PER_HOUR", 2)
    api.post("/workspaces")
    time.forward(minutes=20)
    api.post("/workspaces")
    refused = api.post("/workspaces")
    assert (problem(refused), refused.json()["retry_after"]) == ("rate-limited", 40 * 60)
    time.forward(minutes=40, seconds=1)
    assert api.post("/workspaces").status_code == 201


def test_settings_are_stored_and_returned(store):
    assert store.get("/store/settings").json() == {
        "answer_window_minutes": 1440,
        "no_answer_action": "keep",
        "hold_min_total_inr": 0,
        "rto_cost_inr": 160,
    }
    new = {"answer_window_minutes": 60, "no_answer_action": "release", "hold_min_total_inr": 700, "rto_cost_inr": 210}
    assert store.put("/store/settings", json=new).json() == new
    assert store.get("/store/settings").json() == new


@pytest.mark.parametrize(
    "change",
    [
        {"answer_window_minutes": 4},
        {"answer_window_minutes": 10_081},
        {"answer_window_minutes": "60"},
        {"no_answer_action": "ship"},
        {"hold_min_total_inr": -1},
        {"rto_cost_inr": 10_001},
        {"expires_at": "2030-01-01T00:00:00Z"},
    ],
)
def test_settings_outside_the_contract_are_refused(store, change):
    body = {**store.get("/store/settings").json(), **change}
    refused = store.put("/store/settings", json=body)
    assert (problem(refused), refused.json()["errors"][0]["field"]) == ("invalid-request", next(iter(change)))


def test_one_token_may_not_ask_without_end(store, time, monkeypatch):
    monkeypatch.setattr(config, "REQUESTS_PER_TOKEN_MINUTE", 3)
    assert [store.get("/store/settings").status_code for _ in range(3)] == [200, 200, 200]
    assert problem(store.get("/store/settings")) == "rate-limited"
    time.forward(seconds=61)
    assert store.get("/store/settings").status_code == 200
