from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import pytest

from app.catalog import service as catalog
from app.order import message
from app.platform import config
from app.testkit import db as testdb
from app.testkit.app import problem

NOBODY = "3f0e8f3e-0000-4000-8000-000000000000"


def types(store, order) -> list[str]:
    return [e["type"] for e in store.get(f"/store/orders/{order['id']}").json()["events"]]


def rules(store, **changes) -> None:
    store.put("/store/settings", json={**store.get("/store/settings").json(), **changes})


# --- placing orders -----------------------------------------------------------------------------------------------


def test_a_cash_order_waits_and_shows_the_store_what_it_needs(store, time, shelf):
    order = store.place("kurta-teal")
    assert (order["status"], order["number"], order["total_inr"]) == ("on_hold", 1007, 1299)
    assert order["product"] == {"id": "kurta", "title": "Festive cotton kurta"}
    assert order["ordered_variant"] == order["current_variant"] == {"id": "kurta-teal", "color_name": "Teal"}
    assert (order["hold_until"], order["created_at"]) == ("2026-12-24T12:00:00Z", "2026-12-23T12:00:00Z")
    assert (order["picture"]["kind"], order["shopper_tried_on"]) == ("garment", False)
    detail = store.get(f"/store/orders/{order['id']}").json()
    assert {k: detail[k] for k in order} == order
    assert [(e["type"], e["actor"]) for e in detail["events"]] == [("created", "store"), ("held", "rule")]


def test_the_board_prefers_the_recorded_tryon_as_picture(store, shelf):
    shelf.record("kurta-teal")
    assert store.place("kurta-teal")["picture"]["kind"] == "on_model"


def test_prepaid_and_small_orders_are_not_held(store):
    assert store.place("kurta-teal", "prepaid")["resolution"] == "not_held"
    rules(store, hold_min_total_inr=600)
    assert store.place("tee-rust")["status"] == "released"
    assert store.place("kurta-teal")["status"] == "on_hold"


def test_repeating_a_request_never_places_a_second_order(store):
    body = {"client_ref": str(uuid4()), "variant_id": "tee-rust", "payment_method": "cod"}
    first, again = store.post("/store/orders", json=body), store.post("/store/orders", json=body)
    assert (first.status_code, again.status_code) == (201, 200)
    assert first.json() == again.json()
    changed = store.post("/store/orders", json={**body, "variant_id": "tee-forest"})
    assert problem(changed) == "client-ref-reused"
    assert len(store.get("/store/orders").json()["orders"]) == 7


def test_a_double_click_places_one_order(store):
    body = {"client_ref": str(uuid4()), "variant_id": "tee-rust", "payment_method": "cod"}
    with ThreadPoolExecutor(2) as pool:
        with testdb.meanwhile("SELECT 1 FROM workspace FOR NO KEY UPDATE"):
            clicks = [pool.submit(store.post, "/store/orders", json=body) for _ in range(2)]
            testdb.wait_until_blocked(2)
        answers = [c.result() for c in clicks]
    assert sorted(a.status_code for a in answers) == [200, 201]
    assert answers[0].json() == answers[1].json()


def test_two_orders_at_once_get_two_numbers(store):
    with ThreadPoolExecutor(4) as pool:
        numbers = list(pool.map(lambda _: store.place("tee-rust")["number"], range(4)))
    assert sorted(numbers) == [1007, 1008, 1009, 1010]


def test_a_demo_store_holds_a_limited_number_of_orders(store, monkeypatch):
    monkeypatch.setattr(config, "MAX_ORDERS_PER_WORKSPACE", 7)
    store.place("tee-rust")
    refused = store.post(
        "/store/orders", json={"client_ref": str(uuid4()), "variant_id": "tee-rust", "payment_method": "cod"}
    )
    assert problem(refused) == "order-limit"


def test_sold_out_and_unknown_colours_cannot_be_ordered(store, shelf):
    shelf.sold_out("tee-rust")
    for variant in ("tee-rust", "tee-pink"):
        body = {"client_ref": str(uuid4()), "variant_id": variant, "payment_method": "cod"}
        assert problem(store.post("/store/orders", json=body)) == "variant-unavailable"


@pytest.mark.parametrize(
    ("body", "fields"),
    [
        (b"{", ["body"]),
        (b"[]", ["body"]),
        (
            b'{"client_ref": "x", "variant_id": 1, "payment_method": "card", "z": 1}',
            ["client_ref", "variant_id", "payment_method", "z"],
        ),
    ],
)
def test_unreadable_orders_are_refused_field_by_field(store, body, fields):
    r = store.post("/store/orders", content=body, headers={"content-type": "application/json"})
    assert (problem(r), [e["field"] for e in r.json()["errors"]]) == ("invalid-request", fields)


def test_oversized_json_is_refused_before_anything_else(api):
    r = api.post("/store/orders", content=b"[" * 70_000, headers={"content-type": "application/json"})
    assert problem(r) == "payload-too-large"


# --- who may see what ---------------------------------------------------------------------------------------------


def test_another_store_sees_nothing(store, api):
    order = store.place()
    other = api.as_(api.post("/workspaces").json()["workspace_token"])
    for order_id in (order["id"], NOBODY, "not-an-id"):
        path = f"/store/orders/{order_id}"
        assert other.get(path).status_code == 404
        assert other.post(f"{path}/message").status_code == 404
        assert other.post(f"{path}/decision", json={"action": "cancel"}).status_code == 404
    assert store.get(f"/store/orders/{order['id']}").json()["status"] == "on_hold"


def test_wrong_tokens_open_nothing(store, api, time):
    order = store.place()
    shopper = store.shopper(order)
    changed = store.token[:-1] + ("A" if store.token[-1] != "A" else "B")
    for token in (changed, shopper.token, "", "x"):
        assert problem(api.as_(token).get("/store/orders")) == "unauthorized"
    assert problem(api.get("/store/orders")) == "unauthorized"
    changed = shopper.token[:-1] + ("A" if shopper.token[-1] != "A" else "B")
    for token in (changed, store.token, "", "x"):
        assert problem(api.as_(token).get("/shopper/order")) == "not-found"
    time.forward(days=15)
    assert problem(store.get("/store/orders")) == "unauthorized"
    for call in (shopper.get("/shopper/order"), shopper.post("/shopper/open"), shopper.answer("send")):
        assert problem(call) == "not-found"


# --- the message ----------------------------------------------------------------------------------------------------


def test_the_whatsapp_link_carries_the_same_text_and_no_number(store):
    order = store.place("dress-cobalt")
    sent = store.post(f"/store/orders/{order['id']}/message").json()
    first_name = order["customer"]["name"].split()[0]
    assert sent["text"] == (
        f"Hi {first_name}, your A-line midi dress in cobalt is ready to go. See it on before we send it:\n"
        f"{order['shopper_url']}\n"
        "Pakka? Tap to send it, change the colour or cancel."
    )
    address = urlsplit(sent["whatsapp_url"])
    assert (address.netloc, address.path, address.fragment) == ("wa.me", "/", "")
    assert parse_qs(address.query) == {"text": [sent["text"]]}


def test_only_the_first_message_is_recorded(store, time):
    order = store.place()
    path = f"/store/orders/{order['id']}/message"
    first = store.post(path).json()
    time.forward(minutes=5)
    assert store.post(path).json() == first
    assert store.get(f"/store/orders/{order['id']}").json()["message_sent_at"] == "2026-12-23T12:00:00Z"
    assert types(store, order) == ["created", "held", "message_sent"]
    store.shopper(order).answer("cancel")
    refused = store.post(path)
    assert (problem(refused), refused.json()["order_status"]) == ("order-already-resolved", "cancelled")


@pytest.mark.parametrize(
    ("title", "phrase"),
    [("Festive cotton kurta", "festive cotton kurta in teal"), ("A-line midi dress", "A-line midi dress in teal")],
)
def test_names_read_naturally_inside_a_sentence(title, phrase):
    assert catalog.phrase(title, "Teal") == phrase


def test_the_message_text_is_pure():
    assert message.text("Asha", "festive cotton kurta in teal", "https://x/o#t").startswith("Hi Asha, your festive")


# --- the shopper's page -------------------------------------------------------------------------------------------


def test_the_shopper_sees_her_order_and_the_colours_in_stock(store, shelf):
    shelf.record("kurta-teal")
    shelf.record("kurta-teal", "sample")
    order = store.place("kurta-teal")
    page = store.shopper(order).get("/shopper/order").json()
    assert (page["number"], page["store_name"], page["total_inr"]) == (order["number"], "Loom & Lane", 1299)
    assert page["first_name"] == order["customer"]["name"].split()[0]
    assert page["address"] == {"line": order["customer"]["address_line"], "city": order["customer"]["city"]}
    assert [o["variant_id"] for o in page["options"]] == ["kurta-teal", "kurta-maroon"]
    assert [o["picture"]["kind"] for o in page["options"]] == ["on_model", "garment"]
    assert page["options"][0]["sample"]["kind"] == "on_sample"
    assert (page["photo"], page["can_answer"]) == (None, True)
    assert page["consent"]["version"] == config.CONSENT_VERSION
    assert "18 or older" in page["consent"]["text"]


def test_the_ordered_colour_stays_on_the_page_when_it_sold_out(store, shelf):
    order = store.place("kurta-maroon")
    shelf.sold_out("kurta-maroon")
    page = store.shopper(order).get("/shopper/order").json()
    assert [o["variant_id"] for o in page["options"]] == ["kurta-maroon", "kurta-teal"]
    other = store.place("kurta-teal")
    page = store.shopper(other).get("/shopper/order").json()
    assert [o["variant_id"] for o in page["options"]] == ["kurta-teal"]
    refused = store.shopper(other).answer("send", "kurta-maroon")
    assert problem(refused) == "variant-unavailable"


def test_reading_the_page_does_not_count_as_opening_it(store):
    order = store.place()
    shopper = store.shopper(order)
    shopper.get("/shopper/order")
    assert types(store, order) == ["created", "held"]
    for _ in range(2):
        assert shopper.post("/shopper/open").status_code == 204
    assert types(store, order) == ["created", "held", "opened"]


def test_the_shopper_swaps_the_colour_and_it_is_sent(store):
    order = store.place("kurta-teal")
    shopper = store.shopper(order)
    page = shopper.answer("send", "kurta-maroon").json()
    assert (page["status"], page["current_variant_id"], page["can_answer"]) == ("released", "kurta-maroon", False)
    detail = store.get(f"/store/orders/{order['id']}").json()
    assert (detail["swapped"], detail["resolution"], detail["total_inr"]) == (True, "shopper_send", 1299)
    assert [(e["type"], e["from_color"], e["to_color"]) for e in detail["events"][2:]] == [
        ("swapped", "Teal", "Maroon"),
        ("released", None, None),
    ]
    assert shopper.answer("send", "kurta-maroon").status_code == 200
    refused = shopper.answer("cancel")
    assert (problem(refused), refused.json()["order_status"]) == ("order-already-resolved", "released")
    assert "on its way" in refused.json()["detail"]
    assert len(types(store, order)) == 4


def test_the_page_says_who_decided(store, time):
    mine, theirs, late = (store.place() for _ in range(3))
    assert store.shopper(mine).page()["resolution"] is None
    store.shopper(mine).answer("send")
    store.post(f"/store/orders/{theirs['id']}/decision", json={"action": "cancel"})
    rules(store, no_answer_action="release")
    time.forward(hours=25)
    decided = [store.shopper(o).page()["resolution"] for o in (mine, theirs, late)]
    assert decided == ["shopper_send", "store_cancel", "rule_release"]
    assert "cancelled" in store.shopper(theirs).answer("send").json()["detail"]


def test_a_wrong_address_waits_for_the_store_however_long_it_takes(store, time):
    rules(store, no_answer_action="cancel")
    order = store.place()
    assert store.shopper(order).answer("address_wrong").json()["attention"] == "address"
    time.forward(days=3)
    assert store.get(f"/store/orders/{order['id']}").json()["status"] == "on_hold"
    done = store.post(f"/store/orders/{order['id']}/decision", json={"action": "release"}).json()
    assert (done["status"], done["resolution"], done["attention"]) == ("released", "store_release", "none")


@pytest.mark.parametrize(
    "body",
    [{"answer": "maybe"}, {"answer": "cancel", "variant_id": "kurta-teal"}, {"answer": "send", "note": "x"}, {}],
)
def test_answers_outside_the_contract_are_refused(store, body):
    assert problem(store.shopper(store.place()).post("/shopper/answer", json=body)) == "invalid-request"


# --- races ----------------------------------------------------------------------------------------------------------


def test_the_shopper_and_the_store_cannot_both_win(store):
    for _ in range(5):
        order = store.place()
        shopper = store.shopper(order)
        calls = [
            lambda s=shopper: s.answer("send"),
            lambda o=order: store.post(f"/store/orders/{o['id']}/decision", json={"action": "cancel"}),
        ]
        with ThreadPoolExecutor(2) as pool:
            codes = sorted(r.status_code for r in pool.map(lambda call: call(), calls))
        assert codes == [200, 409]
        assert len([t for t in types(store, order) if t in ("released", "cancelled")]) == 1


def test_ten_first_looks_at_an_overdue_order_flag_it_once(store, time):
    order = store.place()
    time.forward(hours=25)
    with ThreadPoolExecutor(10) as pool:
        seen = list(pool.map(lambda _: store.get(f"/store/orders/{order['id']}").json()["attention"], range(10)))
    assert seen == ["no_answer"] * 10
    assert types(store, order) == ["created", "held", "no_answer_flagged"]


def test_a_wrong_address_at_the_deadline_ends_one_of_two_ways(store, time):
    rules(store, no_answer_action="cancel")
    order = store.place()
    shopper = store.shopper(order)
    time.forward(hours=24)
    with ThreadPoolExecutor(2) as pool:
        answer = pool.submit(shopper.answer, "address_wrong")
        pool.submit(store.get, "/store/orders").result()
    now = store.get(f"/store/orders/{order['id']}").json()
    assert (answer.result().status_code, now["status"], now["attention"]) == (409, "cancelled", "none")


def test_the_waiting_rule_does_not_overwrite_a_decision_of_the_same_moment(store, time):
    rules(store, no_answer_action="cancel")
    order = store.place()
    time.forward(hours=25)
    release = "UPDATE orders SET status = 'released', resolution = 'store_release', resolved_at = now() WHERE id = %s"
    with ThreadPoolExecutor(1) as pool:
        with testdb.meanwhile(release, order["id"]):
            board = pool.submit(store.get, "/store/orders")
            testdb.wait_until_blocked()
        assert board.result().json()["orders"][0]["resolution"] == "store_release"


# --- without an answer --------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("action", "status", "attention"),
    [("keep", "on_hold", "no_answer"), ("release", "released", "none"), ("cancel", "cancelled", "none")],
)
def test_the_waiting_rule_has_its_say_before_anyone_reads(store, time, action, status, attention):
    rules(store, no_answer_action=action, answer_window_minutes=60)
    order = store.place()
    time.forward(minutes=59)
    assert store.get(f"/store/orders/{order['id']}").json()["attention"] == "none"
    time.forward(minutes=1)
    board = {o["id"]: o for o in store.get("/store/orders").json()["orders"]}
    assert (board[order["id"]]["status"], board[order["id"]]["attention"]) == (status, attention)


def test_what_the_rule_did_stays_even_when_the_answer_is_refused(store, time):
    rules(store, no_answer_action="cancel")
    order = store.place()
    time.forward(hours=25)
    refused = store.shopper(order).answer("send")
    assert (problem(refused), refused.json()["order_status"]) == ("order-already-resolved", "cancelled")
    rules(store, no_answer_action="keep")
    assert store.get(f"/store/orders/{order['id']}").json()["resolution"] == "rule_cancel"


def test_changing_the_rule_reaches_orders_that_are_already_late(store, time):
    order = store.place()
    time.forward(hours=25)
    store.get("/store/orders")
    rules(store, no_answer_action="release")
    assert store.get(f"/store/orders/{order['id']}").json()["resolution"] == "rule_release"


# --- the summary ------------------------------------------------------------------------------------------------------


def test_the_summary_adds_up_by_hand(store, time):
    testdb.rows("DELETE FROM orders")
    empty = store.get("/store/summary").json()
    assert (empty["answer_rate"], empty["median_minutes_to_answer"], empty["demo_data"]) == (None, None, True)

    rules(store, rto_cost_inr=200)
    orders = [store.place("kurta-teal") for _ in range(6)]
    for order in orders[:5]:
        store.post(f"/store/orders/{order['id']}/message")
    time.forward(minutes=10)
    store.shopper(orders[0]).answer("send")
    time.forward(minutes=10)
    store.shopper(orders[1]).answer("send", "kurta-maroon")
    time.forward(minutes=40)
    store.shopper(orders[2]).answer("cancel")
    store.shopper(orders[3]).answer("address_wrong")
    store.post(f"/store/orders/{orders[5]['id']}/decision", json={"action": "cancel"})
    assert store.get("/store/summary").json() == {
        "on_hold": 2,
        "released": 2,
        "cancelled": 2,
        "needs_attention": 1,
        "messages_sent": 5,
        "answered": 3,
        "answer_rate": 0.6,
        "median_minutes_to_answer": 20.0,
        "swaps": 1,
        "dispatches_avoided": 2,
        "avoided_cost_inr": 400,
        "rto_cost_inr": 200,
        "live_tryons": 0,
        "demo_data": True,
    }


def test_an_answer_without_a_recorded_message_does_not_raise_the_rate(store):
    testdb.rows("DELETE FROM orders")
    silent, asked = store.place(), store.place()
    store.shopper(silent).answer("send")
    store.post(f"/store/orders/{asked['id']}/message")
    summary = store.get("/store/summary").json()
    assert (summary["answered"], summary["answer_rate"]) == (1, 0.0)
