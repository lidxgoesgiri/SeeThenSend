import json
import logging
from urllib.parse import parse_qs, urlsplit

import pytest

from app.catalog import service as catalog
from app.photo import service as photos
from app.platform import config, signing
from app.testkit import db as testdb
from app.testkit.app import CODE, photo, problem

OTHER = photo("#8A5A3C")


def stored(kind: str = "person") -> list[dict]:
    return testdb.rows("SELECT * FROM image WHERE kind = %s", kind)


def ready(shopper, time) -> dict:
    return shopper.wait_for(shopper.add_photo().json()["tryon"], time)


# --- the form -------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "missing",
    [{"consent": None}, {"consent": "false"}, {"adult": None}, {"adult": "on"}, {"consent_version": "2020-01-01"}],
)
def test_nothing_is_read_or_stored_without_full_consent(shopper, clothsy, missing):
    assert problem(shopper.add_photo(b"not even a picture", **missing)) == "consent-required"
    assert (stored(), clothsy.calls) == ([], [])


def test_the_consent_is_stored_with_the_photo(shopper, time):
    shopper.add_photo()
    [image] = stored()
    assert (image["consent_version"], image["consented_at"]) == (config.CONSENT_VERSION, time.now)
    assert (image["mime"], image["width"], image["height"]) == ("image/jpeg", 900, 1200)


def test_unusable_files_are_refused(shopper, clothsy):
    slugs = {
        b"text in a file called me.jpg": "unsupported-media",
        b"\xff\xd8\xff" + b"broken" * 50: "unsupported-image",
        b"\xff\xd8\xff" + b"\x00" * config.UPLOAD_MAX_BYTES: "payload-too-large",
        b"\xff\xd8\xff" + b"\x00" * 5_000_000: "payload-too-large",
    }
    assert [problem(shopper.add_photo(data)) for data in slugs] == list(slugs.values())
    assert (stored(), clothsy.count("upload")) == ([], 0)


def test_a_form_without_a_file_or_with_two_is_refused(shopper):
    form = {"consent": "true", "adult": "true", "consent_version": config.CONSENT_VERSION, "access_code": CODE}
    without = shopper.post("/shopper/photo", data=form)
    assert (problem(without), [e["field"] for e in without.json()["errors"]]) == ("invalid-request", ["file"])
    text = shopper.post("/shopper/photo", data=form | {"file": "me.jpg"})
    assert problem(text) == "invalid-request"
    two = shopper.post("/shopper/photo", data=form, files=[("file", photo()), ("file", OTHER)])
    assert problem(two) == "invalid-request"
    assert problem(shopper.post("/shopper/photo", json=form)) == "consent-required"


def test_six_photos_an_hour_are_enough(shopper, time):
    for _ in range(6):
        assert problem(shopper.add_photo(b"no picture")) == "unsupported-media"
    assert problem(shopper.add_photo()) == "rate-limited"
    time.forward(hours=1, seconds=1)
    assert shopper.add_photo().status_code == 202


def test_the_photo_is_tried_on_in_the_colour_she_is_looking_at(shopper, clothsy):
    assert shopper.add_photo(variant_id="kurta-maroon").json()["tryon"]["variant_id"] == "kurta-maroon"
    assert (len(stored()), clothsy.count("start")) == (1, 1)
    assert shopper.add_photo(variant_id="").json()["tryon"]["variant_id"] == "kurta-teal"  # the ordered one
    assert (len(stored()), clothsy.count("start")) == (1, 2)


def test_a_photo_for_a_colour_we_do_not_offer_is_not_stored(shopper, clothsy):
    assert problem(shopper.add_photo(variant_id="tee-rust")) == "variant-unavailable"
    assert (stored(), clothsy.calls) == ([], [])


# --- the same photo, another photo ----------------------------------------------------------------------------------


def test_sending_the_same_photo_again_changes_nothing(shopper, clothsy, time):
    first = shopper.add_photo().json()
    time.forward(seconds=1)
    again = shopper.add_photo().json()
    assert (again["tryon"]["id"], again["photo"]) == (first["tryon"]["id"], first["photo"])
    assert (len(stored()), clothsy.count("start")) == (1, 1)


def test_another_photo_replaces_the_first_and_its_pictures(shopper, store, clothsy, time):
    first = ready(shopper, time)
    second = shopper.add_photo(OTHER).json()["tryon"]
    assert second["id"] != first["id"]
    assert (len(stored()), stored("render")) == (1, [])
    assert problem(shopper.api.get(first["image"]["url"])) == "not-found"
    gone = shopper.tryon(first["id"])
    assert (gone["status"], gone["image"], gone["verdict"], gone["poll_after_ms"]) == ("deleted", None, None, None)
    assert shopper.wait_for(second, time)["status"] == "ready"
    order = store.get("/store/orders").json()["orders"][0]
    events = [(e["type"], e["actor"]) for e in store.get(f"/store/orders/{order['id']}").json()["events"]]
    assert events[2:] == [
        ("photo_added", "shopper"),
        ("tryon_ready", "system"),
        ("photo_deleted", "shopper"),
        ("photo_added", "shopper"),
        ("tryon_ready", "system"),
    ]


def test_a_refused_photo_leaves_the_first_one_alone(shopper, clothsy, time, monkeypatch):
    monkeypatch.setattr(config, "TRYON_MAX_PER_ORDER", 1)
    first = ready(shopper, time)
    refused = shopper.add_photo(OTHER)
    assert (problem(refused), refused.json()["reason"]) == ("live-tryon-unavailable", "order_cap")
    assert shopper.api.get(first["image"]["url"]).status_code == 200
    assert shopper.tryon(first["id"])["status"] == "ready"


def test_a_failure_leaves_the_page_together_with_its_photo(shopper, clothsy):
    clothsy.next("start", "PERSON_PHOTO_REJECTED")
    rejected = shopper.add_photo().json()["tryon"]
    assert shopper.page()["options"][0]["tryon"] == {"id": rejected["id"], "status": "failed"}
    shopper.delete("/shopper/photo")
    assert shopper.page()["options"][0]["tryon"] is None
    assert shopper.tryon(rejected["id"])["error"]["code"] == "photo-rejected"


# --- deleting -------------------------------------------------------------------------------------------------------


def nothing_left(shopper) -> None:
    page = shopper.page()
    assert (page["photo"], [o["tryon"] for o in page["options"]]) == (None, [None, None])
    assert page["options"][0]["picture"]["kind"] != "on_you"
    assert testdb.rows("SELECT id FROM image") == []
    traces = ("person_image_id", "person_upload_id", "result_image_id", "result_url")
    assert not [t for t in testdb.rows("SELECT * FROM tryon") if any(t[name] for name in traces)]
    garments = {i.garment_file.sha256 for i in catalog.load().items.values()}
    assert {u["sha256"] for u in testdb.rows("SELECT sha256 FROM clothsy_upload")} <= garments


def test_deleting_removes_the_photo_and_every_picture_made_from_it(shopper, store, time):
    done = ready(shopper, time)
    assert shopper.delete("/shopper/photo").status_code == 204
    nothing_left(shopper)
    assert problem(shopper.api.get(done["image"]["url"])) == "not-found"
    assert shopper.tryon(done["id"])["status"] == "deleted"
    assert shopper.delete("/shopper/photo").status_code == 204
    order = store.get("/store/orders").json()["orders"][0]
    events = [e["type"] for e in store.get(f"/store/orders/{order['id']}").json()["events"]]
    assert events.count("photo_deleted") == 1


@pytest.mark.parametrize("state", ["queued", "rendering"])
def test_a_photo_deleted_between_two_questions_ends_the_tryon(shopper, clothsy, time, state):
    if state == "queued":
        clothsy.next("start", "UNAVAILABLE")
    tryon = shopper.add_photo().json()["tryon"]
    assert tryon["status"] == state
    shopper.delete("/shopper/photo")
    nothing_left(shopper)
    assert testdb.one("SELECT actor FROM order_event WHERE type = 'photo_deleted'")["actor"] == "shopper"
    calls = len(clothsy.calls)
    time.forward(minutes=1)
    assert (shopper.tryon(tryon["id"])["status"], len(clothsy.calls)) == ("deleted", calls)


@pytest.mark.parametrize("moment", ["upload", "start", "status", "download"])
def test_a_photo_deleted_while_we_work_on_it_stays_deleted(shopper, clothsy, time, moment):
    def deleted():
        assert shopper.delete("/shopper/photo").status_code == 204

    clothsy.pending = 0
    clothsy.next(moment, deleted)
    tryon = shopper.add_photo().json()["tryon"]
    if tryon["poll_after_ms"]:
        time.forward(milliseconds=tryon["poll_after_ms"])
        tryon = shopper.tryon(tryon["id"])
    assert (tryon["status"], tryon["image"]) == ("deleted", None)
    nothing_left(shopper)
    assert clothsy.count("start") == (0 if moment == "upload" else 1)
    assert testdb.rows("SELECT * FROM tryon_metric") == []


def test_a_photo_deleted_during_an_upload_that_fails_leaves_no_trace(shopper, clothsy):
    clothsy.next("upload", lambda: shopper.delete("/shopper/photo") and None, "UNAVAILABLE")
    assert shopper.add_photo().json()["tryon"]["status"] == "deleted"
    nothing_left(shopper)


def test_what_happens_to_one_photo_leaves_the_others_alone(shopper, store, clothsy, time):
    ready(shopper, time)
    other = store.shopper(store.place("tee-rust"))
    theirs = other.wait_for(other.add_photo(OTHER).json()["tryon"], time)
    until = other.page()["photo"]["delete_after"]
    shopper.answer("send")
    assert other.page()["photo"]["delete_after"] == until
    shopper.delete("/shopper/photo")
    assert works(other, theirs["id"])
    known = "SELECT 1 FROM clothsy_upload JOIN image USING (sha256) WHERE kind = 'person'"
    assert len(testdb.rows(known)) == 1


def test_a_photo_can_be_deleted_after_the_order_is_finished(shopper, time):
    ready(shopper, time)
    shopper.answer("cancel")
    assert shopper.delete("/shopper/photo").status_code == 204
    nothing_left(shopper)


# --- how long pictures live -----------------------------------------------------------------------------------------


def works(shopper, tryon_id: str) -> bool:
    """Whether a link made now opens the picture."""
    image = shopper.tryon(tryon_id)["image"]
    return image is not None and shopper.api.get(image["url"]).status_code == 200


@pytest.mark.parametrize("answer", [("send",), ("send", "kurta-maroon"), ("cancel",), ("address_wrong",)])
def test_pictures_are_gone_a_day_after_the_answer(shopper, time, answer):
    done = ready(shopper, time)
    assert shopper.answer(*answer).status_code == 200
    time.forward(hours=23, minutes=59)
    assert works(shopper, done["id"])
    link = shopper.tryon(done["id"])["image"]["url"]
    time.forward(minutes=1)
    assert problem(shopper.api.get(link)) == "not-found"  # although the link itself is still valid
    assert shopper.tryon(done["id"])["status"] == "deleted"
    assert (shopper.page()["photo"], shopper.page()["options"][0]["tryon"]) == (None, None)


def test_without_an_answer_everything_is_gone_after_a_week(shopper, store, time):
    store.put("/store/settings", json={**store.get("/store/settings").json(), "answer_window_minutes": 10_080})
    waiting = store.shopper(store.place("kurta-teal"))
    assert waiting.add_photo().json()["photo"]["delete_after"] == "2026-12-30T12:00:00Z"
    time.forward(days=6, hours=23)
    late = waiting.wait_for(waiting.try_on("kurta-maroon").json(), time)
    assert works(waiting, late["id"])
    time.forward(hours=1)
    assert not works(waiting, late["id"])
    assert problem(waiting.try_on("kurta-maroon")) == "photo-missing"


def test_a_photo_added_after_reporting_the_address_lives_for_a_day(shopper):
    shopper.answer("address_wrong")
    assert shopper.add_photo().json()["photo"]["delete_after"] == "2026-12-24T12:00:00Z"


def test_an_expired_photo_cannot_be_used_and_is_replaced_by_a_new_one(shopper, clothsy, time):
    shopper.answer("address_wrong")
    first = shopper.add_photo().json()["tryon"]
    time.forward(hours=24)
    assert problem(shopper.try_on("kurta-maroon")) == "photo-missing"
    assert shopper.tryon(first["id"])["status"] == "deleted"
    assert clothsy.count("status") == 0
    again = shopper.add_photo().json()
    assert again["tryon"]["id"] != first["id"]
    assert again["photo"]["delete_after"] == "2026-12-25T12:00:00Z"
    assert len(stored()) == 1


def test_new_visitors_clean_up_what_has_expired(shopper, api, time):
    ready(shopper, time)
    shopper.answer("send")
    time.forward(hours=24)
    assert len(stored() + stored("render")) == 2
    api.post("/workspaces")
    assert testdb.rows("SELECT id FROM image") == []
    assert testdb.one("SELECT status FROM tryon")["status"] == "deleted"
    assert testdb.one("SELECT actor FROM order_event WHERE type = 'photo_deleted'")["actor"] == "system"


def test_an_order_in_use_is_cleaned_up_later(shopper, time):
    ready(shopper, time)
    shopper.answer("send")
    time.forward(hours=24)
    with testdb.meanwhile("SELECT 1 FROM orders FOR UPDATE"):
        assert photos.drop_expired(200) == 0
    assert photos.drop_expired(200) == 2


# --- links to pictures ----------------------------------------------------------------------------------------------


def test_a_link_opens_one_picture_for_ten_minutes(shopper, time):
    done = ready(shopper, time)
    url = done["image"]["url"]
    assert shopper.api.get(url).headers["content-type"] == "image/jpeg"
    parts, query = urlsplit(url), {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}
    person_id = stored()[0]["id"]
    for path, params in (
        (parts.path, {**query, "sig": query["sig"][:-1] + ("A" if query["sig"][-1] != "A" else "B")}),
        (parts.path, {**query, "exp": str(int(query["exp"]) + 60)}),
        (f"/api/v1/images/{person_id}", query),
        ("/api/v1/images/not-an-id", query),
    ):
        assert problem(shopper.api.get(path, params=params)) == "not-found"
    assert problem(shopper.api.get(parts.path)) == "invalid-request"
    time.forward(seconds=config.IMAGE_URL_TTL_S)
    assert problem(shopper.api.get(url)) == "not-found"


def test_a_valid_link_to_nothing_answers_the_same(api, time):
    assert problem(api.get(signing.image_url(signing.new_id(), time.now))) == "not-found"


def test_the_log_of_a_whole_visit_holds_no_secret_and_no_person(shopper, store, clothsy, time, caplog):
    with caplog.at_level(logging.INFO):
        done = ready(shopper, time)
        shopper.api.get(done["image"]["url"])
        shopper.answer("send")
        store.get("/store/orders")
    order = store.get("/store/orders").json()["orders"][0]
    signature = done["image"]["url"].split("sig=")[1]
    private = [shopper.token, store.token, signature, config.current().clothsy_api_key, CODE, "fabricvton.com"]
    private += order["customer"].values()
    everything = [r.getMessage() for r in caplog.records]
    assert not [(p, text) for p in private for text in everything if p in text]
    lines = [json.loads(r.getMessage()) for r in caplog.records if r.name == "seethensend"]
    assert "GET /api/v1/images/{image_id}" in [line.get("route") for line in lines]
    [ready_line] = [line for line in lines if line.get("event") == "tryon.ready"]
    assert (ready_line["latency_ms"], ready_line["verdict"]) == (5000, "match")
    assert [line["event"] for line in lines if "event" in line] == ["tryon.started", "tryon.ready"]
