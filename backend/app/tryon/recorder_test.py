import json
from collections import Counter

import httpx2
import pytest

from app.catalog import service as catalog
from app.platform import clothsy as engines
from app.testkit import images
from app.tryon import recorder

FIRST = "kurta-teal--model"


@pytest.fixture(autouse=True)
def real_pictures(shelf):
    """Every try-on costs money, so the recorder refuses the placeholders that a copy of the catalogue may hold."""
    for picture in (shelf.folder / "images").iterdir():
        picture.write_bytes(picture.read_bytes().replace(images.PLACEHOLDER, b"REAL_PHOTO_"))
    catalog.load.cache_clear()


@pytest.fixture
def record(clothsy, time):
    """Run the recorder. Waiting only moves the clock."""

    def run(only: int | None = None, max_credits: int = 12, retry: tuple[str, ...] = ()) -> list[str]:
        jobs = recorder.plan(retry)[:only]
        return list(recorder.run(engines.engine(), jobs, max_credits, lambda s: time.forward(seconds=s)))

    return run


def entries(shelf) -> dict[str, dict]:
    return json.loads((shelf.folder / "renders.json").read_text(encoding="utf-8"))


def stop():
    raise KeyboardInterrupt


def evidence(api) -> dict:
    return api.get("/evidence/tryons").json()


def test_every_colour_is_made_on_the_model_and_two_products_on_the_example_shopper(record, clothsy, api):
    record()
    variants = [v for p in api.get("/catalog").json()["products"] for v in p["variants"]]
    assert all(v["on_model"] for v in variants)
    assert [v["id"] for v in variants if v["on_sample"]] == ["kurta-teal", "kurta-maroon", "tee-rust", "tee-forest"]
    assert (clothsy.count("start"), clothsy.credits) == (12, 8)
    sent = Counter(clothsy.images[json.loads(start.read())["personImageId"]] for start in clothsy.sent("start"))
    people = catalog.load().people
    assert sent == {people["model"].data: 8, people["sample"].data: 4}
    record()
    assert clothsy.count("start") == 12


def test_the_first_three_show_three_products(record, shelf):
    record(only=3)
    assert list(entries(shelf)) == [FIRST, "tee-rust--model", "dress-mustard--model"]


def test_a_picture_is_kept_as_it_came_together_with_what_was_measured(record, shelf, clothsy):
    clothsy.result = images.png(images.worn(images.person(), "#1F6F78"))
    record(only=1)
    entry = entries(shelf)[FIRST]
    assert (shelf.folder / "images" / f"{FIRST}.png").read_bytes() == clothsy.result
    [start] = clothsy.sent("start")
    assert start.headers["idempotency-key"] == entry["idempotency_key"] == f"cat-{entry['input_sha256'][:40]}-1"
    assert json.loads(start.read())["title"] == catalog.load().items["kurta-teal"].clothsy_title
    measured = ("status", "attempt", "file", "width", "height", "verdict", "latency_ms", "poll_gap_ms", "rendered_at")
    assert {k: entry[k] for k in measured} == {
        "status": "ready",
        "attempt": 1,
        "file": f"{FIRST}.png",
        "width": 900,
        "height": 1200,
        "verdict": "match",
        "latency_ms": 5_000,
        "poll_gap_ms": 2_500,
        "rendered_at": "2026-12-23T12:00:05Z",
    }
    assert not [k for k in entry if "upload" in k]


@pytest.mark.parametrize("moment", ["upload", "start", "status", "download"])
def test_a_run_that_was_stopped_goes_on_with_the_same_try_on(record, clothsy, shelf, moment):
    clothsy.next(moment, stop)  # when Clothsy has done its part, but nobody has heard of it
    with pytest.raises(KeyboardInterrupt):
        record(only=1)
    record(only=1, retry=(FIRST,))  # it is not finished, so there is nothing to make again
    assert entries(shelf)[FIRST]["status"] == "ready"
    assert (len(clothsy.tryons), clothsy.credits) == (1, 19)


def test_the_time_of_a_try_on_that_was_left_alone_is_not_used(record, clothsy, time, api):
    clothsy.next("status", stop)
    with pytest.raises(KeyboardInterrupt):
        record(only=1)
    time.forward(hours=2)
    record(only=1)
    latency = evidence(api)["latency"]
    assert (latency["n"], latency["excluded"]) == (0, 1)


def test_the_time_of_a_try_on_is_used_although_clothsy_answers_slowly(record, clothsy, time, api):
    clothsy.next("status", clothsy.received, lambda: time.forward(seconds=5) and None)  # the client waits no longer
    record(only=1)
    latency = evidence(api)["latency"]
    assert (latency["n"], latency["excluded"]) == (1, 0)


def test_no_more_credits_are_spent_than_allowed(record, clothsy, shelf):
    record(max_credits=2)
    assert clothsy.count("start") == 2
    clothsy.next("status", stop)
    with pytest.raises(KeyboardInterrupt):
        record(max_credits=1)
    record(max_credits=0)  # the third one is paid for, so finishing it costs nothing
    assert clothsy.count("start") == 3
    assert [e["status"] for e in entries(shelf).values()] == ["ready"] * 3


def test_nothing_is_started_without_credits(record, clothsy, shelf):
    clothsy.credits = 0
    record()
    assert (clothsy.count("start"), entries(shelf)) == (0, {})


def test_a_failed_one_is_counted_and_made_again_only_on_request(record, clothsy, api):
    clothsy.outcome = "failed"
    assert record(only=1)[-1] == f"{FIRST}: failed, engine-failed. Words for people."
    clothsy.outcome = "success"
    record(only=1)
    assert clothsy.count("start") == 1
    record(only=1, retry=(FIRST,))
    before, after = (r.headers["idempotency-key"] for r in clothsy.sent("start"))
    assert (before[:-1], before[-1], after[-1]) == (after[:-1], "1", "2")
    assert evidence(api)["outcomes"] == {"ready": 1, "failed": {"engine-failed": 1}}


def test_a_new_product_picture_means_a_new_try_on_and_the_old_numbers_stay(record, clothsy, shelf, api):
    clothsy.paint = "#C9962B"
    record(only=1)
    clothsy.paint = None
    (shelf.folder / "images" / "kurta-teal.jpg").write_bytes(images.jpeg(images.garment("#1F6F78", "tee")))
    catalog.load.cache_clear()
    record(only=1)
    assert clothsy.count("start") == 2
    colour = evidence(api)["colour"]
    assert (colour["n"], colour["match"], colour["shifted"]) == (2, 1, 1)


def test_a_picture_at_an_unknown_address_stops_the_run_and_is_fetched_by_the_next(record, clothsy, shelf):
    elsewhere = {"id": "1", "status": "success", "resultUrl": "https://pictures.example/i/secret"}
    clothsy.next("status", httpx2.Response(200, json=elsewhere))
    with pytest.raises(engines.Refused, match=r"UNKNOWN_PICTURE_HOST pictures\.example$"):
        record()
    record(only=1)
    assert (clothsy.count("start"), entries(shelf)[FIRST]["status"]) == (1, "ready")


def test_a_refused_picture_is_counted_and_stops_the_run(record, clothsy, api):
    clothsy.next("start", "GARMENT_REJECTED")
    with pytest.raises(engines.Refused):
        record()
    assert clothsy.count("start") == 1
    assert evidence(api)["outcomes"] == {"ready": 0, "failed": {"garment-unsupported": 1}}


def test_a_call_without_an_answer_is_made_again(record, clothsy, shelf):
    for call in ("account", "upload", "start", "status", "download"):
        clothsy.next(call, "UNAVAILABLE")
    record(only=1)
    assert (entries(shelf)[FIRST]["status"], len(clothsy.tryons)) == ("ready", 1)


def test_a_service_that_never_answers_stops_the_run(record, clothsy, shelf):
    clothsy.next("start", *["UNAVAILABLE"] * 50)
    with pytest.raises(engines.Temporary):
        record()
    assert list(entries(shelf)) == [FIRST]
    assert entries(shelf)[FIRST]["status"] == "pending"


def test_a_try_on_that_runs_for_more_than_ten_minutes_has_failed(record, clothsy, shelf):
    clothsy.pending = 1_000
    record(only=1)
    assert entries(shelf)[FIRST]["error_code"] == "render-timeout"
    assert clothsy.count("status") == 241  # every 2.5 seconds


def test_a_try_on_that_clothsy_has_forgotten_is_given_up_after_a_day(record, clothsy, shelf, time):
    clothsy.next("status", stop)
    with pytest.raises(KeyboardInterrupt):
        record(only=1)
    clothsy.tryons.clear()
    with pytest.raises(engines.Refused):  # it is paid for, so one refusal is not the end
        record(only=1)
    assert entries(shelf)[FIRST]["status"] == "pending"
    time.forward(hours=24)
    record(only=1)
    assert entries(shelf)[FIRST]["error_code"] == "result-lost"


def test_a_placeholder_is_never_sent(record, clothsy, shelf):
    (shelf.folder / "images" / "tee-rust.jpg").unlink()
    images.fill_catalogue(shelf.folder)
    catalog.load.cache_clear()
    with pytest.raises(ValueError, match=r"tee-rust\.jpg"):
        record()
    assert clothsy.calls == []
    record(only=1)
    assert clothsy.count("start") == 1


def test_it_says_whether_the_picture_is_labelled_as_made_by_ai(record, clothsy):
    assert "labelled as made by AI" in record(only=1)[-1]
    clothsy.result = images.jpeg(images.worn(images.person(), "#B5532A"))
    assert "NO LABEL" in record(only=2)[-1]
