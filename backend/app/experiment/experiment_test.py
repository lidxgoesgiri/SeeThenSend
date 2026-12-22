from collections import Counter
from datetime import timedelta
from pathlib import Path
from random import Random
from statistics import NormalDist
from uuid import UUID, uuid4

import numpy as np
import pytest

from app.experiment import service, stats
from app.platform import config, signing
from app.testkit import db as testdb
from app.testkit.app import Bearer, problem

EIGHT = [
    "kurta-teal",
    "kurta-maroon",
    "tee-rust",
    "tee-forest",
    "dress-mustard",
    "dress-cobalt",
    "pullover-plum",
    "pullover-sage",
]
AGREED = {"adult": True, "consent_version": config.EXPERIMENT_CONSENT_VERSION}


@pytest.fixture
def study(api, shelf):
    """The study as it opens: every garment in it has a recorded try-on in the right colour."""
    for variant in EIGHT:
        shelf.record(variant)
    shelf.change("catalog.json", lambda book: book.update(experiment_variants=EIGHT))
    return api


class Person(Bearer):
    """Someone who takes part, and sees nothing but what the page sees."""

    def __init__(self, api):
        joined = api.post("/experiment/sessions", json=AGREED)
        assert joined.status_code == 201, joined.text
        self.session = joined.json()
        super().__init__(api, self.session["session_token"])

    def answer(self, trial: int, decision: str = "send", sureness: int = 4, elapsed_ms: int = 9000):
        body = {"trial": trial, "decision": decision, "sureness": sureness, "elapsed_ms": elapsed_ms}
        return self.post("/experiment/answers", json=body)

    def finish(self, orders: int = 6, **sureness: int) -> "Person":
        for t in self.session["trials"][:orders]:
            assert self.answer(t["trial"], sureness=sureness[kind(t)]).status_code == 201
        return self


def kind(trial: dict) -> str:
    if trial["picture"] is None:
        return "text"
    return "worn" if trial["picture"]["alt"].startswith("AI-generated try-on: a model wearing") else "listing"


def results(api) -> dict:
    return api.get("/experiment/results").json()


# --- taking part ----------------------------------------------------------------------------------------------------


def test_six_pretend_orders_with_the_same_words_and_two_for_each_kind_of_picture(study):
    person = Person(study)
    trials = person.session["trials"]
    assert ([t["trial"] for t in trials], person.session["answered"]) == ([1, 2, 3, 4, 5, 6], [])
    assert Counter(map(kind, trials)) == {"text": 2, "listing": 2, "worn": 2}
    assert len({(t["product_title"], t["color_name"]) for t in trials}) == 6
    for t in trials:
        name = t["product_title"] if t["product_title"][1] == "-" else t["product_title"].lower()
        assert t["message_text"] == (
            f"Your {name} in {t['color_name'].lower()} (₹{t['price_inr']:,}, cash on delivery) is ready to go."
            " Should we send it?"
        )


def test_a_reload_shows_the_same_orders_and_what_is_already_answered(study):
    person = Person(study)
    assert person.get("/experiment/session").json() == person.session
    person.answer(5)
    person.answer(2)
    assert person.get("/experiment/session").json() == {**person.session, "answered": [2, 5]}


def test_only_the_first_answer_counts(study):
    person = Person(study)
    first = person.answer(3, "send", 6, 4000)
    again = person.answer(3, "cancel", 1, 9000)
    assert (first.status_code, again.status_code) == (201, 200)
    assert first.json() == again.json() == {"trial": 3, "decision": "send", "sureness": 6, "elapsed_ms": 4000}
    stored = testdb.one("SELECT * FROM experiment_answer")
    shown = person.session["trials"][2]
    assert (stored["decision"], stored["sureness"], stored["arm"]) == ("send", 6, kind(shown))
    assert stored["variant_id"].endswith(shown["color_name"].lower())


def test_a_repeated_answer_is_not_mixed_up_with_another_one(study):
    someone, person = Person(study), Person(study)
    someone.answer(3, "cancel", 1)
    person.answer(2, "swap", 2)
    first = person.answer(3, "send", 6)
    assert person.answer(3, "cancel", 7).json() == first.json()


def test_joining_needs_an_adult_who_agreed_to_the_present_text(study):
    for wrong in ({**AGREED, "adult": False}, {**AGREED, "consent_version": "2020-01-01"}):
        assert problem(study.post("/experiment/sessions", json=wrong)) == "consent-required"
    for wrong in ({}, {"adult": True}, {**AGREED, "adult": "true"}, {**AGREED, "name": "Asha"}):
        assert problem(study.post("/experiment/sessions", json=wrong)) == "invalid-request"
    assert testdb.rows("SELECT id FROM experiment_session") == []


@pytest.mark.parametrize(
    "change",
    [
        {"trial": 0},
        {"trial": 7},
        {"trial": "1"},
        {"sureness": 0},
        {"sureness": 8},
        {"sureness": True},
        {"decision": "maybe"},
        {"elapsed_ms": -1},
        {"elapsed_ms": 3_600_001},
        {"arm": "worn"},
    ],
)
def test_an_answer_outside_the_scale_is_refused(study, change):
    body = {"trial": 1, "decision": "send", "sureness": 4, "elapsed_ms": 9000, **change}
    assert problem(Person(study).post("/experiment/answers", json=body)) == "invalid-request"
    assert testdb.rows("SELECT trial FROM experiment_answer") == []


def test_only_the_token_of_a_session_opens_it(study, store):
    unknown = signing.token("experiment", uuid4())
    for token in ("", "wrong", unknown, store.token):
        assert problem(study.as_(token).get("/experiment/session")) == "not-found"
        answer = {"trial": 1, "decision": "send", "sureness": 4, "elapsed_ms": 1}
        assert problem(study.as_(token).post("/experiment/answers", json=answer)) == "not-found"


def test_nobody_can_flood_the_study(study, settings, monkeypatch, time):
    monkeypatch.setattr(config, "STUDY_SESSIONS_PER_VISITOR_HOUR", 2)
    settings(proxy_secret="s" * 32)
    study.headers.update({"X-Proxy-Secret": "s" * 32, "X-Client-Ip": "203.0.113.7"})
    Person(study), Person(study)
    assert problem(study.post("/experiment/sessions", json=AGREED)) == "rate-limited"
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_HOUR", 2)
    study.headers.update({"X-Client-Ip": "203.0.113.8"})
    full = study.post("/experiment/sessions", json=AGREED)
    assert (problem(full), full.json()["retry_after"]) == ("rate-limited", 3600)
    time.forward(hours=1)
    Person(study)
    monkeypatch.setattr(config, "REQUESTS_PER_TOKEN_MINUTE", 1)
    person = Person(study)
    assert person.answer(1).status_code == 201
    assert problem(person.answer(2)) == "rate-limited"


# --- when it opens --------------------------------------------------------------------------------------------------


def test_there_is_no_study_without_six_garments_in_their_right_colour(api, shelf):
    def is_open() -> bool:
        joined = api.post("/experiment/sessions", json=AGREED)
        assert results(api)["ready"] == (joined.status_code == 201)
        return joined.status_code == 201 or problem(joined) != "experiment-not-ready"

    assert not is_open()
    for variant in EIGHT[:6]:
        shelf.record(variant)
    shelf.change("catalog.json", lambda book: book.update(experiment_variants=EIGHT[:5]))
    assert not is_open()
    shelf.change("catalog.json", lambda book: book.update(experiment_variants=EIGHT[:6]))
    assert is_open()
    for verdict in ("shifted", "shortened", "unmeasured"):
        shelf.record(EIGHT[2], verdict=verdict)
        assert not is_open()
    shelf.record(EIGHT[2])
    assert is_open()
    shelf.change("catalog.json", lambda book: book.update(experiment_variants=EIGHT[:7]))
    assert not is_open()  # the seventh has no recorded try-on


def test_a_session_waits_while_the_study_is_closed(study, shelf):
    person = Person(study)
    shelf.record(EIGHT[0], verdict="shifted")
    assert problem(person.get("/experiment/session")) == "experiment-not-ready"
    assert problem(person.answer(1)) == "experiment-not-ready"


def test_chance_decides_the_order_and_nothing_else_does():
    ids = [UUID(int=Random(n).getrandbits(128)) for n in range(1200)]
    plans = [service.plan(i, EIGHT) for i in ids]
    assert plans == [service.plan(i, EIGHT) for i in ids]
    for place in range(6):
        assert all(320 < n < 480 for n in Counter(p[place][0] for p in plans).values())
    shown = Counter(pair for p in plans for pair in p)  # 24 pairs of message and garment, 300 times each
    assert (len(shown), min(shown.values()) > 220, max(shown.values()) < 380) == (24, True, True)


# --- what comes out of it -------------------------------------------------------------------------------------------


def test_the_results_before_anyone_took_part(study):
    nobody = {"answers": 0, "send": 0, "swap": 0, "cancel": 0, "mean_sureness": None}
    assert results(study) == {
        "ready": True,
        "consent": {"version": config.EXPERIMENT_CONSENT_VERSION, "text": config.EXPERIMENT_CONSENT_TEXT},
        "ends_at": "2026-12-29T12:00:00Z",
        "people_started": 0,
        "people_completed": 0,
        "arms": {"text": nobody, "listing": nobody, "worn": nobody},
        "comparisons": [],
        "enough_people": False,
    }


def test_only_people_who_finished_are_compared_and_only_from_ten_on(study):
    for _ in range(9):
        Person(study).finish(worn=6, listing=4, text=3)
    Person(study).finish(orders=5, worn=1, listing=7, text=7)
    Person(study)
    early = results(study)
    assert (early["people_started"], early["people_completed"], early["comparisons"]) == (11, 9, [])
    assert early["enough_people"] is False
    assert sum(arm["answers"] for arm in early["arms"].values()) == 9 * 6 + 5

    Person(study).finish(worn=4, listing=4, text=5)
    found = results(study)
    assert (found["people_started"], found["people_completed"], found["enough_people"]) == (12, 10, True)
    listing, text = found["comparisons"]
    assert (listing["a"], listing["b"], listing["mean_difference"], listing["people"]) == ("worn", "listing", 1.8, 10)
    assert (text["a"], text["b"], text["mean_difference"], text["people"]) == ("worn", "text", 2.6, 10)
    assert listing["ci95"][0] < 1.8 < listing["ci95"][1] == 2.0
    assert results(study) == found


def test_every_kind_of_answer_is_counted_where_it_belongs(study):
    person = Person(study)
    decisions = {"text": ["cancel", "swap"], "listing": ["swap", "send"], "worn": ["send", "send"]}
    sureness = {"text": [1, 2], "listing": [3, 5], "worn": [6, 7]}
    for t in person.session["trials"]:
        person.answer(t["trial"], decisions[kind(t)].pop(), sureness[kind(t)].pop())
    assert results(study)["arms"] == {
        "text": {"answers": 2, "send": 0, "swap": 1, "cancel": 1, "mean_sureness": 1.5},
        "listing": {"answers": 2, "send": 1, "swap": 1, "cancel": 0, "mean_sureness": 4.0},
        "worn": {"answers": 2, "send": 2, "swap": 0, "cancel": 0, "mean_sureness": 6.5},
    }


def test_after_the_end_the_study_can_be_tried_but_not_changed(study, time):
    for _ in range(10):
        Person(study).finish(worn=6, listing=4, text=3)
    time.now = config.EXPERIMENT_ENDS_AT - timedelta(seconds=1)
    late = Person(study)
    time.forward(seconds=1)
    before = results(study)
    Person(study).finish(worn=1, listing=7, text=7)
    assert (before["people_started"], results(study)) == (11, before)
    late.finish(worn=1, listing=7, text=7)  # it began in time, but these answers did not come in time
    assert results(study) == before


def test_a_changed_consent_text_starts_the_count_again(study, monkeypatch):
    person = Person(study).finish(worn=6, listing=4, text=3)
    monkeypatch.setattr(config, "EXPERIMENT_CONSENT_VERSION", "2027-01-01")
    found = results(study)
    assert (found["people_started"], found["people_completed"]) == (0, 0)
    assert sum(arm["answers"] for arm in found["arms"].values()) == 0
    assert problem(person.get("/experiment/session")) == "not-found"


def test_the_protocol_quotes_the_text_people_agree_to():
    protocol = Path(__file__).parents[3] / "docs/experiment-protocol.md"
    written = " ".join(line.removeprefix("> ") for line in protocol.read_text("utf-8").splitlines())
    assert f"version {config.EXPERIMENT_CONSENT_VERSION}:" in written
    assert config.EXPERIMENT_CONSENT_TEXT in written


def test_the_interval_holds_zero_without_an_effect_and_not_with_a_large_one():
    answers = np.random.default_rng(7).normal(0, 1.5, 60)
    _, low, high = stats.mean_with_interval(answers)
    assert low < 0 < high
    _, low, high = stats.mean_with_interval(answers + 2)
    assert 0 < low < high


def test_the_interval_is_the_textbook_one_and_the_same_every_time():
    answers = np.random.default_rng(3).normal(0.8, 1.5, 200)
    mean, low, high = stats.mean_with_interval(answers)
    half = NormalDist().inv_cdf(0.975) * answers.std(ddof=1) / 200**0.5
    assert (mean, low, high) == pytest.approx((answers.mean(), answers.mean() - half, answers.mean() + half), abs=0.03)
    assert stats.mean_with_interval(answers) == (mean, low, high)
