import io
import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from random import Random

import httpx2
import pytest
from PIL import Image, PngImagePlugin

from app.catalog import service as catalog
from app.platform import config
from app.testkit import db as testdb
from app.testkit import images
from app.testkit.app import Shopper, Store, photo, problem
from app.testkit.fake_clothsy import AI_LABEL, XMP, error

KEPT = config.load({}).live_reserved_credits


def started(shopper) -> dict:
    """The try-on of a new photo."""
    r = shopper.add_photo()
    assert r.status_code == 202, r.text
    return r.json()["tryon"]


def option(shopper, variant_id: str = "kurta-teal") -> dict:
    return next(o for o in shopper.page()["options"] if o["variant_id"] == variant_id)


def killed():
    raise RuntimeError("the process was killed here")


def refusal(response) -> str:
    assert problem(response) == "live-tryon-unavailable"
    return response.json()["reason"]


def offer(shopper) -> dict:
    return shopper.page()["live_tryon"]


def somebody_else(api) -> Shopper:
    """The shopper of another store."""
    store = Store(api)
    return store.shopper(store.place())


# --- the whole way --------------------------------------------------------------------------------------------------


def test_a_photo_becomes_a_picture_of_the_shopper_in_the_ordered_colour(shopper, clothsy, time):
    clothsy.result = images.jpeg(images.worn(images.person(), "#1F6F78"), xmp=XMP)
    r = shopper.add_photo()
    accepted, first = r.json(), r.json()["tryon"]
    assert (r.status_code, accepted["photo"]) == (202, {"delete_after": "2026-12-30T12:00:00Z"})
    assert (first["variant_id"], first["status"], first["poll_after_ms"]) == ("kurta-teal", "rendering", 2500)
    assert (first["elapsed_ms"], first["image"], first["verdict"], first["error"]) == (0, None, None, None)

    done = shopper.wait_for(first, time)
    assert (done["status"], done["verdict"], done["elapsed_ms"], done["error"]) == ("ready", "match", 5000, None)
    assert 0 <= done["drift_de00"] <= config.DRIFT_MAX_DE00
    assert (done["image"]["width"], done["image"]["height"], done["image"]["ai_generated"]) == (900, 1200, True)
    assert done["image"]["alt"] == "AI-generated try-on: the festive cotton kurta in teal on your photo"
    picture = shopper.api.get(done["image"]["url"])
    assert (picture.content, picture.headers["cache-control"]) == (clothsy.result, "private, no-store")

    [start] = clothsy.sent("start")
    sent = json.loads(start.read())
    assert (sent["title"], sent["consent"]) == (catalog.load().items["kurta-teal"].clothsy_title, True)
    assert re.fullmatch(r"sts-[0-9a-f]{40}-1", start.headers["idempotency-key"])
    assert clothsy.images[sent["garmentImageId"]] == catalog.load().items["kurta-teal"].garment_file.data
    assert [name for name, _ in clothsy.calls] == [
        *("account", "upload", "upload", "start"),
        *("status", "status", "download"),
    ]


def test_the_page_shows_the_shopper_first_and_the_store_never_sees_it(shopper, store, time, shelf):
    shelf.record("kurta-teal")
    shelf.record("kurta-maroon")
    done = shopper.wait_for(started(shopper), time)
    teal, maroon = shopper.page()["options"]
    assert (teal["picture"]["kind"], teal["picture"]["note"]) == ("on_you", None)
    assert teal["picture"]["image"]["url"].split("?")[0] == done["image"]["url"].split("?")[0]
    assert teal["tryon"] == {"id": done["id"], "status": "ready"}
    assert (maroon["picture"]["kind"], maroon["tryon"]) == ("on_model", None)

    image_id = done["image"]["url"].split("/")[-1].split("?")[0]
    order = store.get("/store/orders").json()["orders"][0]
    answers = [store.get(p).text for p in ("/store/orders", f"/store/orders/{order['id']}", "/store/summary")]
    assert not [text for text in answers if image_id in text or "/api/v1/images/" in text or "on_you" in text]
    assert (order["shopper_tried_on"], order["picture"]["kind"]) == (True, "on_model")
    events = [e["type"] for e in store.get(f"/store/orders/{order['id']}").json()["events"]]
    assert events == ["created", "held", "photo_added", "tryon_ready"]
    assert store.get("/store/summary").json()["live_tryons"] == 1


def test_a_second_colour_uses_the_stored_photo_without_a_code(shopper, clothsy, time):
    shopper.wait_for(started(shopper), time)
    r = shopper.try_on("kurta-maroon")
    assert (r.status_code, r.json()["variant_id"], r.json()["status"]) == (202, "kurta-maroon", "rendering")
    shopper.wait_for(r.json(), time)
    assert clothsy.count("upload") == 3  # the photo once, and two garments
    assert [o["picture"]["kind"] for o in shopper.page()["options"]] == ["on_you", "on_you"]


def test_asking_again_for_a_colour_returns_the_same_tryon_even_when_the_service_is_down(shopper, clothsy, time):
    first = started(shopper)
    clothsy.next("account", "UNAVAILABLE", "UNAVAILABLE")
    assert shopper.try_on("kurta-teal").json()["id"] == first["id"]
    done = shopper.wait_for(first, time)
    again = shopper.try_on("kurta-teal").json()
    assert (again["id"], again["status"], again["elapsed_ms"]) == (done["id"], "ready", done["elapsed_ms"])
    assert (clothsy.count("start"), len(clothsy.tryons)) == (1, 1)


def test_uploads_are_repeated_only_when_they_are_about_to_expire(shopper, store, clothsy, time, monkeypatch):
    monkeypatch.setattr(config, "TRYON_MAX_PER_WORKSPACE_DAY", 3)
    started(shopper)
    time.forward(hours=21, minutes=59)
    shopper.try_on("kurta-maroon")
    assert clothsy.count("upload") == 3
    time.forward(minutes=2)
    store.shopper(store.place("kurta-teal")).add_photo()
    assert clothsy.count("upload") == 5


def test_every_shopper_is_shown_on_her_own_photo(shopper, store, clothsy, time):
    other = store.shopper(store.place("kurta-teal"))
    for who, skin in ((shopper, "#B98A68"), (other, "#8A5A3C")):
        who.wait_for(who.add_photo(photo(skin)).json()["tryon"], time)
    sent = [clothsy.images[json.loads(start.read())["personImageId"]] for start in clothsy.sent("start")]
    stored = testdb.rows("SELECT bytes FROM image WHERE kind = 'person' ORDER BY created_at")
    assert sent == [i["bytes"] for i in stored]
    assert sent[0] != sent[1]


def test_a_tryon_belongs_to_one_order(shopper, store, time):
    mine = started(shopper)
    other = store.shopper(store.place("kurta-teal"))
    for tryon_id in (mine["id"], "3f0e8f3e-0000-4000-8000-000000000000", "not-an-id"):
        assert problem(other.get(f"/shopper/tryons/{tryon_id}")) == "not-found"


def test_only_colours_of_the_order_can_be_tried(shopper, shelf):
    started(shopper)
    for variant_id in ("tee-rust", "kurta-pink"):
        assert problem(shopper.try_on(variant_id)) == "variant-unavailable"
    shelf.sold_out("kurta-maroon")
    assert problem(shopper.try_on("kurta-maroon")) == "variant-unavailable"
    shelf.sold_out("kurta-teal")  # the order keeps the piece it reserved
    assert shopper.add_photo(photo("#8A5A3C")).json()["tryon"]["variant_id"] == "kurta-teal"


def test_a_tryon_needs_a_stored_photo_and_an_open_order(shopper, time):
    assert problem(shopper.try_on("kurta-teal")) == "photo-missing"
    running = started(shopper)
    shopper.answer("send")
    for refused in (shopper.try_on("kurta-maroon"), shopper.add_photo()):
        assert (problem(refused), refused.json()["order_status"]) == ("order-already-resolved", "released")
    assert shopper.wait_for(running, time)["status"] == "ready"  # it was paid for, so the shopper still gets it
    assert offer(shopper) == {"available": False, "reason": None, "needs_code": False, "remaining": 0}


# --- colour -----------------------------------------------------------------------------------------------------------


def test_a_picture_in_the_wrong_colour_is_not_the_one_we_show(shopper, clothsy, time, shelf):
    shelf.record("kurta-teal")
    clothsy.paint = "#C9962B"
    done = shopper.wait_for(started(shopper), time)
    assert (done["status"], done["verdict"]) == ("ready", "shifted")
    assert done["drift_de00"] > config.DRIFT_MAX_DE00
    assert done["image"]  # still there for whoever wants to look
    shown = option(shopper)["picture"]
    assert (shown["kind"], shown["note"]) == ("on_model", "color_shifted")


def test_a_picture_with_sleeves_that_are_too_short_is_not_the_one_we_show(store, clothsy, time, shelf):
    shelf.record("pullover-plum")
    plum, shopper = catalog.load().items["pullover-plum"].color_hex, store.shopper(store.place("pullover-plum"))
    clothsy.result = images.jpeg(images.posed(plum, sleeves=0.5))
    done = shopper.wait_for(shopper.add_photo(images.jpeg(images.posed("#F4F4F2", 0.35))).json()["tryon"], time)
    assert (done["status"], done["verdict"]) == ("ready", "shortened")
    assert done["drift_de00"] <= config.DRIFT_MAX_DE00
    assert done["image"]
    shown = option(shopper, "pullover-plum")["picture"]
    assert (shown["kind"], shown["note"]) == ("on_model", "sleeves_shortened")
    [metric] = testdb.rows("SELECT verdict FROM tryon_metric")
    assert metric["verdict"] == "shortened"


def test_a_failing_colour_check_never_loses_the_picture(shopper, time, monkeypatch):
    def broken(*_):
        raise ArithmeticError("no")

    monkeypatch.setattr("app.tryon.advance.measure", broken)
    done = shopper.wait_for(started(shopper), time)
    assert (done["status"], done["verdict"], done["drift_de00"]) == ("ready", "unmeasured", None)
    shown = option(shopper)["picture"]
    assert (shown["kind"], shown["note"]) == ("on_you", "color_unchecked")


# --- what the service may answer ------------------------------------------------------------------------------------


def test_every_refusal_reaches_the_shopper_as_words_and_a_next_step(shopper, store, clothsy, time):
    expected = {
        "PERSON_PHOTO_REJECTED": ("photo-rejected", "new_photo"),
        "IMAGE_REJECTED": ("photo-rejected", "new_photo"),
        "GARMENT_REJECTED": ("garment-unsupported", "none"),
        "INVALID_API_KEY": ("engine-error", "none"),
        "NOT_FOUND": ("engine-error", "none"),
        "INSUFFICIENT_CREDITS": ("no-credits", "none"),
    }
    seen = {}
    for number, code in enumerate(expected):
        clothsy.next("start", code)
        tryon = shopper.add_photo().json()["tryon"] if number == 0 else shopper.try_on("kurta-teal").json()
        assert (tryon["status"], tryon["poll_after_ms"], tryon["image"]) == ("failed", None, None)
        assert len(tryon["error"]["message"]) > 20
        seen[code] = tryon["error"]["code"], tryon["error"]["action"]
    assert seen == expected
    assert testdb.one("SELECT credits FROM engine_state")["credits"] == 0
    assert option(shopper)["tryon"]["status"] == "failed"
    assert refusal(shopper.try_on("kurta-teal")) == "order_cap"  # nothing was used, but six attempts are enough
    failures = testdb.rows("SELECT outcome, error_code, latency_ms FROM tryon_metric ORDER BY id")
    assert [(m["outcome"], m["error_code"], m["latency_ms"]) for m in failures] == [
        ("failed", code, None) for code, _ in expected.values()
    ]
    events = store.get(f"/store/orders/{store.get('/store/orders').json()['orders'][0]['id']}").json()["events"]
    assert [e["type"] for e in events].count("tryon_failed") == 6


@pytest.mark.parametrize(
    ("answer", "code"), [("IMAGE_REJECTED", "garment-unsupported"), ("IMAGE_TOO_LARGE", "engine-error")]
)
def test_a_garment_that_is_refused_is_not_blamed_on_the_photo(shopper, clothsy, answer, code):
    clothsy.next("upload", clothsy.received, answer)
    assert started(shopper)["error"]["code"] == code


def test_a_tryon_the_service_gave_up_on_may_be_repeated_for_free(shopper, clothsy, time):
    clothsy.outcome, clothsy.credits = "failed", 1
    failed = shopper.wait_for(started(shopper), time)
    assert (failed["error"]["code"], failed["error"]["action"]) == ("engine-failed", "retry")
    assert offer(shopper) == {"available": True, "reason": None, "needs_code": False, "remaining": 1}  # credit is back
    clothsy.outcome = "success"
    again = shopper.try_on("kurta-teal").json()
    assert again["id"] != failed["id"]
    assert shopper.wait_for(again, time)["status"] == "ready"
    assert option(shopper)["tryon"] == {"id": again["id"], "status": "ready"}


def test_why_the_service_gave_up_is_in_the_log_and_not_on_the_page(shopper, clothsy, time, caplog):
    clothsy.outcome = "failed"
    with caplog.at_level(logging.INFO, "seethensend"):
        failed = shopper.wait_for(started(shopper), time)
    assert "Words for people." in caplog.text
    assert "Words for people." not in failed["error"]["message"]  # they are for the shop, and speak of its credits


def test_a_requested_pause_is_kept(shopper, clothsy, time):
    clothsy.next("start", error("RATE_LIMITED", **{"Retry-After": "20"}))
    waiting = started(shopper)
    assert (waiting["status"], waiting["poll_after_ms"]) == ("queued", 20_000)
    time.forward(seconds=19)
    assert shopper.tryon(waiting["id"])["poll_after_ms"] == 2500
    assert clothsy.count("start") == 1
    assert shopper.wait_for(waiting, time)["status"] == "ready"
    first, second = clothsy.sent("start")
    assert first.headers["idempotency-key"] == second.headers["idempotency-key"]


def test_a_start_that_is_still_being_worked_on_is_repeated_and_not_given_up(shopper, clothsy, time):
    clothsy.next("start", lambda: httpx2.Response(500), "CONFLICT")  # accepted, but the answer never arrived
    tryon = started(shopper)
    time.forward(seconds=10)
    assert shopper.tryon(tryon["id"])["status"] == "queued"
    assert shopper.wait_for(tryon, time)["status"] == "ready"
    assert (len(clothsy.tryons), clothsy.credits) == (1, 19)


def test_a_long_outage_at_the_start_does_not_count_against_the_rendering_time(shopper, clothsy, time):
    clothsy.next("start", *[error("UNAVAILABLE", **{"Retry-After": "360"})] * 2)
    tryon = started(shopper)
    for _ in range(2):
        assert (tryon["status"], tryon["poll_after_ms"]) == ("queued", 60_000)
        time.forward(minutes=6)
        tryon = shopper.tryon(tryon["id"])
    done = shopper.wait_for(tryon, time)
    assert (done["status"], done["elapsed_ms"], len(clothsy.tryons)) == ("ready", 725_000, 1)


def test_an_upload_the_service_forgot_is_sent_again_once(shopper, clothsy, time):
    clothsy.next("start", "INVALID_IMAGE_ID")
    tryon = started(shopper)
    assert (tryon["status"], testdb.rows("SELECT * FROM clothsy_upload")) == ("queued", [])
    assert shopper.wait_for(tryon, time)["status"] == "ready"
    first, second = (r.headers["idempotency-key"] for r in clothsy.sent("start"))
    assert (first[:-1], first[-1], second[-1]) == (second[:-1], "1", "2")
    assert clothsy.count("upload") == 4


def test_an_upload_the_service_forgets_twice_ends_the_tryon(shopper, clothsy, time):
    clothsy.next("start", "INVALID_IMAGE_ID", "INVALID_IMAGE_ID")
    assert shopper.wait_for(started(shopper), time)["error"]["code"] == "engine-error"


# --- time limits ------------------------------------------------------------------------------------------------------


def test_an_unreachable_service_ends_the_wait_after_three_minutes(shopper, clothsy, time):
    clothsy.next("upload", *[error("UNAVAILABLE", **{"Retry-After": "45"})] * 5)
    failed = shopper.wait_for(started(shopper), time)
    assert (failed["error"]["code"], failed["error"]["action"]) == ("start-timeout", "retry")
    assert (failed["elapsed_ms"], clothsy.count("upload"), clothsy.count("start")) == (225_000, 5, 0)
    assert offer(shopper)["remaining"] == 2


def test_a_start_that_never_gets_an_answer_ends_after_an_hour_and_counts_as_used(shopper, clothsy, time):
    clothsy.next("start", *[httpx2.ReadTimeout("slow")] * 3)
    tryon = started(shopper)
    time.forward(minutes=59)
    assert shopper.tryon(tryon["id"])["status"] == "queued"
    time.forward(minutes=2)
    assert shopper.tryon(tryon["id"])["error"]["code"] == "start-timeout"
    assert offer(shopper)["remaining"] == 1


def test_a_slow_rendering_is_asked_less_often_and_ends_after_ten_minutes(shopper, clothsy, time):
    clothsy.pending = 1000
    tryon = started(shopper)
    pauses = []
    while tryon["poll_after_ms"]:
        pauses.append((tryon["elapsed_ms"] // 1000, tryon["poll_after_ms"]))
        time.forward(milliseconds=tryon["poll_after_ms"])
        tryon = shopper.tryon(tryon["id"])
        if len(pauses) == 3:
            time.forward(seconds=170)
    assert (tryon["error"]["code"], tryon["error"]["action"]) == ("render-timeout", "retry")
    assert {pause for age, pause in pauses if age <= 180} == {2500}
    assert {pause for age, pause in pauses if age > 180} == {15_000}
    assert 600_000 < tryon["elapsed_ms"] <= 620_000
    assert testdb.one("SELECT credits FROM engine_state")["credits"] == 19  # only a failed one is given back


def test_many_tryons_at_once_share_the_account_limit(shopper, store, clothsy, time, settings, monkeypatch):
    settings(live_daily_cap=10)
    monkeypatch.setattr(config, "TRYON_MAX_PER_WORKSPACE_DAY", 10)
    earlier = store.shopper(store.place("kurta-teal"))
    earlier.wait_for(started(earlier), time)
    clothsy.pending = 1000
    tryon = started(shopper)
    for _ in range(4):
        store.shopper(store.place("kurta-teal")).add_photo()
    time.forward(seconds=3)
    assert shopper.tryon(tryon["id"])["poll_after_ms"] == 6000  # 5 x 1.2 s: 50 questions a minute in all


def test_a_result_is_downloaded_again_without_asking_for_its_status(shopper, clothsy, time):
    broken = httpx2.Response(200, content=b"\xff\xd8\xff not a picture")
    cut_off = httpx2.Response(200, content=photo()[:-9000])
    huge = httpx2.Response(200, content=images.png(Image.new("1", (8000, 5001))))
    clothsy.next("download", "UNAVAILABLE", broken, cut_off, huge, httpx2.ReadTimeout("slow"))
    done = shopper.wait_for(started(shopper), time)
    assert (done["status"], clothsy.count("status"), clothsy.count("download")) == ("ready", 2, 6)
    metric = testdb.one("SELECT * FROM tryon_metric")
    assert (metric["latency_ms"], metric["poll_gap_ms"]) == (80_000, 77_500)  # too uncertain for the evidence


def test_a_result_that_cannot_be_fetched_for_a_day_is_lost(shopper, clothsy, time, caplog):
    tryon = started(shopper)
    for seconds in (3, 3, 15):
        clothsy.next("download", "NOT_FOUND")
        time.forward(seconds=seconds)
        tryon = shopper.tryon(tryon["id"])
        assert tryon["status"] == "rendering"
    assert tryon["poll_after_ms"] == 15_000
    time.forward(hours=22)
    clothsy.next("download", "NOT_FOUND", "NOT_FOUND")
    assert shopper.tryon(tryon["id"])["status"] == "rendering"  # it is paid for, and Clothsy keeps it for 24 hours
    time.forward(hours=1)
    with caplog.at_level(logging.ERROR, "seethensend"):
        lost = shopper.tryon(tryon["id"])
    assert (lost["error"]["code"], lost["error"]["action"], lost["poll_after_ms"]) == ("result-lost", "retry", None)
    assert "404 NOT_FOUND" in caplog.text


@pytest.mark.parametrize("answer", ["INTERNAL_ERROR", "NOT_FOUND", "INVALID_API_KEY"])
def test_a_status_that_cannot_be_read_is_asked_again(shopper, clothsy, time, answer):
    tryon = started(shopper)
    clothsy.next("status", answer)
    time.forward(seconds=3)
    assert shopper.tryon(tryon["id"])["poll_after_ms"] == 10_000
    assert shopper.wait_for(tryon, time)["status"] == "ready"


# --- large and unusual results ----------------------------------------------------------------------------------------


def big_png() -> bytes:
    noise = Image.frombytes("RGB", (1200, 1700), Random(1).randbytes(1200 * 1700 * 3))
    label = PngImagePlugin.PngInfo()
    label.add_itxt("XML:com.adobe.xmp", XMP.decode())
    return images.png(noise, pnginfo=label, compress_level=0)


def webp() -> bytes:
    out = io.BytesIO()
    images.worn(images.person(), "#1F6F78").save(out, "WEBP", quality=80, xmp=XMP)
    return out.getvalue()


@pytest.mark.parametrize("make", [big_png, webp])
def test_a_result_we_cannot_serve_as_it_is_is_saved_again_with_its_ai_label(shopper, clothsy, time, make):
    clothsy.result = make()
    assert len(clothsy.result) > 6_000_000 or make is webp
    done = shopper.wait_for(started(shopper), time)
    data = shopper.api.get(done["image"]["url"]).content
    assert len(data) < config.SERVE_MAX_BYTES
    with Image.open(io.BytesIO(data)) as im:
        assert (im.format, im.size) == ("JPEG", (done["image"]["width"], done["image"]["height"]))
        assert max(im.size) <= config.PHOTO_LONG_SIDE
        assert AI_LABEL in im.info["xmp"]


# --- crashes and races ------------------------------------------------------------------------------------------------


def test_a_process_that_dies_after_the_start_loses_and_repeats_nothing(shopper, clothsy, time):
    clothsy.pending = 0
    clothsy.next("start", killed)
    assert problem(shopper.add_photo()) == "internal"
    tryon_id = option(shopper)["tryon"]["id"]
    assert shopper.tryon(tryon_id)["poll_after_ms"] == 2500
    assert clothsy.count("start") == 1  # someone may still be working on it
    assert offer(shopper)["remaining"] == 1
    time.forward(minutes=20)
    assert shopper.tryon(tryon_id)["status"] == "rendering"
    time.forward(minutes=15)
    assert shopper.tryon(tryon_id)["status"] == "ready"
    first, second = clothsy.sent("start")
    assert (first.read(), first.headers["idempotency-key"]) == (second.read(), second.headers["idempotency-key"])
    assert (len(clothsy.tryons), clothsy.credits, clothsy.count("upload")) == (1, 19, 2)


def test_a_double_click_starts_one_tryon(shopper, clothsy):
    with ThreadPoolExecutor(3) as pool:
        answers = [r.json()["tryon"]["id"] for r in pool.map(lambda _: shopper.add_photo(), range(3))]
    assert (len(set(answers)), clothsy.count("start"), len(clothsy.tryons)) == (1, 1, 1)


def test_only_one_request_at_a_time_works_on_a_tryon(shopper, clothsy, time):
    tryon, meanwhile = started(shopper), []
    clothsy.next("status", lambda: meanwhile.append(shopper.tryon(tryon["id"])))
    time.forward(seconds=3)
    shopper.tryon(tryon["id"])
    assert [(t["status"], t["poll_after_ms"]) for t in meanwhile] == [("rendering", 2500)]
    assert clothsy.count("status") == 1


def test_a_worker_that_was_overtaken_changes_nothing(shopper, clothsy, time):
    tryon = started(shopper)

    def overtaken():
        time.forward(seconds=61)
        assert shopper.wait_for(shopper.tryon(tryon["id"]), time)["status"] == "ready"
        return error("NOT_FOUND")

    clothsy.next("status", overtaken)
    time.forward(seconds=3)
    assert shopper.tryon(tryon["id"])["status"] == "ready"
    assert testdb.one("SELECT count(*) AS n FROM image WHERE kind = 'render'")["n"] == 1
    assert [m["outcome"] for m in testdb.rows("SELECT outcome FROM tryon_metric")] == ["ready"]


def test_a_worker_that_was_overtaken_while_saving_leaves_no_second_picture(shopper, clothsy, time):
    tryon = started(shopper)
    time.forward(seconds=3)
    shopper.tryon(tryon["id"])

    def overtaken():
        time.forward(seconds=61)
        shopper.wait_for(shopper.tryon(tryon["id"]), time)

    clothsy.next("download", overtaken)
    time.forward(seconds=3)
    assert shopper.tryon(tryon["id"])["status"] == "ready"
    assert testdb.one("SELECT count(*) AS n FROM image WHERE kind = 'render'")["n"] == 1
    assert testdb.one("SELECT count(*) AS n FROM tryon_metric")["n"] == 1


def test_two_shoppers_cannot_both_use_the_last_credit(shopper, store, clothsy):
    clothsy.credits = 1
    other = store.shopper(store.place("kurta-teal"))
    with ThreadPoolExecutor(2) as pool:
        answers = list(pool.map(lambda s: s.add_photo(), (shopper, other)))
    assert (len(clothsy.tryons), clothsy.credits) == (1, 0)
    running = [a for a in answers if a.status_code == 202 and a.json()["tryon"]["status"] == "rendering"]
    assert len(running) == 1


# --- who may use the credits -----------------------------------------------------------------------------------------


def test_an_order_and_a_store_get_two_live_tryons(shopper, store, clothsy, time):
    assert offer(shopper) == {"available": True, "reason": None, "needs_code": False, "remaining": 2}
    started(shopper)
    assert offer(shopper)["remaining"] == 1
    second = store.shopper(store.place("tee-rust"))
    started(second)
    third = store.shopper(store.place("tee-rust"))
    assert refusal(third.add_photo()) == "workspace_cap"
    assert offer(third) == {"available": False, "reason": "workspace_cap", "needs_code": False, "remaining": 0}
    assert (third.page()["photo"], testdb.one("SELECT count(*) AS n FROM image")["n"]) == (None, 2)
    time.forward(hours=24, seconds=1)
    assert offer(third)["remaining"] == 2


def test_an_order_keeps_its_own_limit_forever(shopper, clothsy, time, monkeypatch):
    monkeypatch.setattr(config, "TRYON_MAX_PER_ORDER", 1)
    started(shopper)
    time.forward(hours=30)
    assert refusal(shopper.try_on("kurta-maroon")) == "order_cap"


def test_a_used_up_limit_is_told_without_asking_the_service(shopper, clothsy, monkeypatch):
    monkeypatch.setattr(config, "TRYON_MAX_PER_ORDER", 1)
    started(shopper)
    asked = len(clothsy.calls)
    assert refusal(shopper.try_on("kurta-maroon")) == "order_cap"
    assert len(clothsy.calls) == asked


def test_anyone_may_use_the_credits_that_are_not_kept_for_the_code(shopper, api, clothsy):
    clothsy.credits = KEPT + 1
    assert offer(shopper)["needs_code"] is False
    assert shopper.add_photo(access_code=None).status_code == 202
    late = somebody_else(api)
    assert offer(late) == {"available": True, "reason": None, "needs_code": True, "remaining": 2}
    assert problem(late.add_photo(access_code=None)) == "access-code-invalid"
    assert (late.page()["photo"], clothsy.count("start")) == (None, 1)
    assert late.add_photo().status_code == 202
    assert shopper.try_on("kurta-maroon").status_code == 202  # whoever was let in may see the other colour too


def test_the_code_also_works_when_the_open_tryons_of_the_day_are_used_up(shopper, api, clothsy, settings, time):
    settings(live_daily_cap=1)
    assert shopper.add_photo(access_code=None).status_code == 202
    late = somebody_else(api)
    assert offer(late)["needs_code"] is True
    assert problem(late.add_photo(access_code=None)) == "access-code-invalid"
    assert late.add_photo().status_code == 202
    time.forward(hours=24, seconds=1)
    assert offer(somebody_else(api))["needs_code"] is False


def test_a_page_that_is_older_than_the_credits_is_told_to_ask_for_the_code(shopper, clothsy):
    clothsy.credits = KEPT
    assert offer(shopper)["needs_code"] is False  # nobody has asked Clothsy yet
    assert problem(shopper.add_photo(access_code=None)) == "access-code-invalid"
    assert offer(shopper) == {"available": True, "reason": None, "needs_code": True, "remaining": 2}
    assert (testdb.rows("SELECT id FROM image"), clothsy.count("upload")) == ([], 0)


def test_the_code_is_asked_for_once_per_order(shopper, clothsy, time):
    clothsy.credits, clothsy.outcome = KEPT, "failed"
    assert shopper.wait_for(started(shopper), time)["error"]["action"] == "retry"  # and it cost nothing
    clothsy.outcome = "success"
    assert offer(shopper)["needs_code"] is False
    assert shopper.try_on("kurta-teal").status_code == 202
    assert shopper.add_photo(photo("#8A5A3C"), access_code=None).status_code == 202


def test_no_credits_or_no_service_means_no_photo_is_stored(shopper, clothsy, settings):
    clothsy.credits = 0
    assert refusal(shopper.add_photo()) == "no_credits"
    assert offer(shopper)["reason"] == "no_credits"
    clothsy.credits = 5
    clothsy.next("account", "UNAVAILABLE", "INVALID_API_KEY")
    assert refusal(shopper.add_photo()) == "engine_down"
    assert refusal(shopper.add_photo()) == "engine_down"
    settings(clothsy_mode="off")
    assert refusal(shopper.add_photo()) == "off"
    assert offer(shopper) == {"available": False, "reason": "off", "needs_code": False, "remaining": 0}
    assert (testdb.rows("SELECT id FROM image"), clothsy.count("upload")) == ([], 0)


def test_the_page_stops_offering_when_the_last_credit_is_used(shopper, clothsy):
    clothsy.credits = 1
    started(shopper)
    assert offer(shopper) == {"available": False, "reason": "no_credits", "needs_code": False, "remaining": 0}
    clothsy.credits = 1  # someone bought more, which shows as soon as anyone asks
    assert shopper.try_on("kurta-maroon").status_code == 202


def test_a_deleted_photo_does_not_give_the_credit_back(shopper, clothsy, time):
    clothsy.next("start", killed)
    shopper.add_photo()
    shopper.delete("/shopper/photo")
    assert offer(shopper)["remaining"] == 1
    started(shopper)
    assert offer(shopper)["reason"] == "order_cap"


def test_nobody_can_guess_the_access_code(shopper, clothsy, settings):
    settings(proxy_secret="s" * 32)
    shopper.api.headers.update({"X-Proxy-Secret": "s" * 32, "X-Client-Ip": "203.0.113.7"})
    for code in ("wrong", "code-for-testinG", "é"):
        assert problem(shopper.add_photo(access_code=code)) == "access-code-invalid"
    for _ in range(7):
        shopper.add_photo(access_code="wrong")
    blocked = shopper.add_photo()
    assert (problem(blocked), blocked.json()["retry_after"] > 3500) == ("rate-limited", True)
    assert clothsy.calls == []
    shopper.api.headers.update({"X-Client-Ip": "203.0.113.8"})
    assert shopper.add_photo(access_code=" code-for-testing\n").status_code == 202  # copied from an e-mail


def test_the_stand_in_works_without_code_credits_or_traces_in_the_evidence(store, time):
    shopper = store.shopper(store.place("kurta-teal"))
    assert offer(shopper) == {"available": True, "reason": None, "needs_code": False, "remaining": 6}
    r = shopper.add_photo(photo("#8A5A3C"), access_code=None)
    done = shopper.wait_for(r.json()["tryon"], time)
    assert done["status"] == "ready"
    assert shopper.api.get(done["image"]["url"]).status_code == 200
    assert testdb.rows("SELECT * FROM tryon_metric") + testdb.rows("SELECT * FROM engine_state") == []
    assert store.get("/store/summary").json()["live_tryons"] == 0


def test_the_measured_time_survives_the_store(shopper, clothsy, time):
    shopper.wait_for(started(shopper), time)
    testdb.rows("DELETE FROM workspace")
    metric = testdb.one("SELECT * FROM tryon_metric")
    assert (metric["outcome"], metric["latency_ms"], metric["poll_gap_ms"]) == ("ready", 5000, 2500)
    assert (metric["verdict"], metric["finished_at"]) == ("match", time.now)
