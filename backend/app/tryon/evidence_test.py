from statistics import median

import pytest

from app.platform import config


def attempt(**fields) -> dict:
    """An entry of renders.json that another one has replaced."""
    return {"status": "failed", "idempotency_key": "cat-1", "attempt": 1, "input_sha256": "0" * 64, **fields}


def evidence(api) -> dict:
    r = api.get("/evidence/tryons")
    assert r.status_code == 200, r.text
    return r.json()


def test_without_tryons_there_are_no_numbers(api, shelf):
    assert evidence(api) == {
        "latency": {"n": 0, "excluded": 0, "p50_ms": None, "p95_ms": None, "min_ms": None, "max_ms": None},
        "colour": {
            "n": 0,
            "median_de00": None,
            "match": 0,
            "shifted": 0,
            "shortened": 0,
            "unmeasured": 0,
            "threshold_de00": 8.0,
        },
        "outcomes": {"ready": 0, "failed": {}},
        "updated_at": None,
    }


def test_recorded_and_live_tryons_count_together_and_none_is_hidden(api, shelf, shopper, clothsy, time):
    shelf.record("kurta-teal", latency_ms=20_000, drift_de00=1.0)
    shelf.record("kurta-maroon", latency_ms=21_000, drift_de00=2.0)
    shelf.record("tee-rust", latency_ms=22_000, drift_de00=3.0)
    shelf.record("tee-forest", latency_ms=23_000, drift_de00=14.2, verdict="shifted")
    shelf.record("dress-mustard", latency_ms=24_000, verdict="unmeasured")
    shelf.record("dress-cobalt", status="failed", error_code="engine-failed")
    failed = attempt(error_code="engine-failed")
    shelf.record("pullover-plum", latency_ms=25_000, drift_de00=4.0, verdict="shortened", earlier=[failed])
    replaced = attempt(status="ready", verdict="shifted", drift_de00=20.0, latency_ms=26_000, poll_gap_ms=2_500)
    shelf.record("pullover-sage", status="pending", earlier=[attempt(error_code="photo-rejected"), replaced])
    live = shopper.wait_for(shopper.add_photo().json()["tryon"], time)
    clothsy.outcome = "failed"
    assert shopper.wait_for(shopper.try_on("kurta-maroon").json(), time)["status"] == "failed"

    assert evidence(api) == {
        "latency": {
            "n": 8,
            "excluded": 0,
            "p50_ms": 22_500,
            "p95_ms": 25_650,
            "min_ms": live["elapsed_ms"],
            "max_ms": 26_000,
        },
        "colour": {
            "n": 7,
            "median_de00": round(median([1.0, 2.0, 3.0, 14.2, 4.0, 20.0, live["drift_de00"]]), 2),
            "match": 5,  # the plum one kept its colour too
            "shifted": 2,
            "shortened": 1,
            "unmeasured": 1,
            "threshold_de00": config.DRIFT_MAX_DE00,
        },
        "outcomes": {"ready": 8, "failed": {"engine-failed": 3, "photo-rejected": 1}},
        "updated_at": time.now.isoformat().replace("+00:00", "Z"),
    }


def test_a_percentile_needs_five_try_ons(api, shelf):
    for n, variant in enumerate(("kurta-teal", "kurta-maroon", "tee-rust", "tee-forest", "dress-mustard"), start=1):
        before = evidence(api)
        shelf.record(variant, latency_ms=n * 10_000, drift_de00=float(n))
    assert (before["latency"]["p50_ms"], before["colour"]["median_de00"]) == (None, None)
    now = evidence(api)
    assert (now["latency"]["p50_ms"], now["latency"]["p95_ms"], now["colour"]["median_de00"]) == (30_000, 48_000, 3.0)


def test_a_time_that_is_known_too_roughly_is_counted_but_not_used(api, shelf):
    shelf.record("kurta-teal", latency_ms=21_000, poll_gap_ms=7_500)
    shelf.record("kurta-maroon", latency_ms=30_000, poll_gap_ms=7_501)
    shelf.record("tee-rust", latency_ms=300_000, poll_gap_ms=30_000)  # a slow one, which was asked less often
    shelf.record("tee-forest", latency_ms=300_000, poll_gap_ms=30_001)
    shelf.record("dress-cobalt", latency_ms=20_000, poll_gap_ms=None)
    found = evidence(api)
    assert found["latency"] == {
        "n": 2,
        "excluded": 3,
        "p50_ms": None,  # two are too few for a percentile
        "p95_ms": None,
        "min_ms": 21_000,
        "max_ms": 300_000,
    }
    assert (found["colour"]["n"], found["outcomes"]["ready"]) == (5, 5)


@pytest.mark.release
def test_the_recorded_try_ons_are_enough_for_a_speed(api):
    assert evidence(api)["latency"]["p50_ms"]


def test_the_numbers_stay_when_the_store_is_gone(api, shelf, shopper, time):
    shopper.wait_for(shopper.add_photo().json()["tryon"], time)
    before = evidence(api)
    time.forward(days=15)
    assert api.as_(config.current().cron_secret).get("/internal/sweep").json()["workspaces_deleted"] == 1
    assert (before["outcomes"]["ready"], evidence(api)) == (1, before)
