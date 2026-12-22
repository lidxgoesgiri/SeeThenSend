"""A study with pretend orders: is someone surer about a parcel after seeing the garment worn?

Everyone gets six orders with the same words. Two show no picture, two the listing photo and two the recorded try-on
on a model. docs/experiment-protocol.md says what is measured, and it was written before the first answer."""

from collections.abc import Sequence
from random import Random
from uuid import UUID

from psycopg import Connection

from app.catalog import service as catalog
from app.catalog.model import ImageRef
from app.experiment import stats
from app.experiment.model import Arm, Comparison, StudyAnswer, StudyArm, StudyResults, StudySession, StudyTrial
from app.order.model import Consent
from app.platform import clock, config, db, ratelimit, signing
from app.platform.apperr import ProblemError, not_found

_ARMS: tuple[Arm, ...] = ("text", "listing", "worn")

# What comes in after the end can be played through, but it does not change what was found.
_PEOPLE = """
  SELECT count(*) AS n FROM experiment_session WHERE consent_version = %(version)s AND created_at < %(end)s
"""
_COUNTS = """
  SELECT arm, count(*) AS answers,
         count(*) FILTER (WHERE decision = 'send')   AS send,
         count(*) FILTER (WHERE decision = 'swap')   AS swap,
         count(*) FILTER (WHERE decision = 'cancel') AS cancel,
         round(avg(sureness), 2)                     AS mean_sureness
    FROM experiment_answer a JOIN experiment_session s ON s.id = a.session_id
   WHERE consent_version = %(version)s AND a.created_at < %(end)s
   GROUP BY arm
"""
_DIFFERENCES = """
  SELECT avg(sureness) FILTER (WHERE arm = 'worn') - avg(sureness) FILTER (WHERE arm = 'listing') AS listing,
         avg(sureness) FILTER (WHERE arm = 'worn') - avg(sureness) FILTER (WHERE arm = 'text')    AS text
    FROM experiment_answer a JOIN experiment_session s ON s.id = a.session_id
   WHERE consent_version = %(version)s AND a.created_at < %(end)s
   GROUP BY s.id HAVING count(*) = %(orders)s
   ORDER BY s.id
"""


def plan(session_id: UUID, garments: Sequence[str]) -> list[tuple[Arm, str]]:
    """The kind of message and the garment of each order. Only the session id decides, so nobody can choose."""
    chance = Random(session_id.int)  # noqa: S311, a fair draw and not a secret
    arms = [*_ARMS] * (config.EXPERIMENT_TRIALS // len(_ARMS))
    chance.shuffle(arms)
    return list(zip(arms, chance.sample(garments, config.EXPERIMENT_TRIALS), strict=True))


def join() -> StudySession:
    _require_open()
    with db.tx() as c:
        ratelimit.everyone(c, "experiment_session", config.MAX_SESSIONS_PER_HOUR)
        made = c.execute(
            "INSERT INTO experiment_session (consent_version, created_at) VALUES (%s, %s) RETURNING id",
            (config.EXPERIMENT_CONSENT_VERSION, clock.now()),
        ).fetchone()
    return _session(made["id"], [])


def resume(session_id: UUID) -> StudySession:
    with db.tx() as c:
        _require_session(c, session_id)
        given = c.execute("SELECT trial FROM experiment_answer WHERE session_id = %s ORDER BY trial", (session_id,))
        answered = [a["trial"] for a in given.fetchall()]
    _require_open()
    return _session(session_id, answered)


def record(session_id: UUID, answer: StudyAnswer) -> tuple[StudyAnswer, bool]:
    """The answer that counts for this order, and whether it is this one. Only the first does."""
    with db.tx() as c:
        _require_session(c, session_id)
        _require_open()
        arm, variant_id = plan(session_id, catalog.load().study)[answer.trial - 1]
        new = c.execute(
            "INSERT INTO experiment_answer (session_id, trial, arm, variant_id, decision, sureness, elapsed_ms,"
            " created_at) VALUES (%(session)s, %(trial)s, %(arm)s, %(variant)s, %(decision)s, %(sureness)s,"
            " %(elapsed_ms)s, %(now)s) ON CONFLICT (session_id, trial) DO NOTHING",
            {
                **answer.model_dump(),
                "session": session_id,
                "arm": arm,
                "variant": variant_id,
                "now": clock.now(),
            },
        ).rowcount
        if new:
            return answer, True
        first = c.execute(
            "SELECT trial, decision, sureness, elapsed_ms FROM experiment_answer WHERE session_id = %s AND trial = %s",
            (session_id, answer.trial),
        ).fetchone()
        return StudyAnswer(**first), False


def results() -> StudyResults:
    version, end = config.EXPERIMENT_CONSENT_VERSION, config.EXPERIMENT_ENDS_AT
    counted = {"version": version, "end": end, "orders": config.EXPERIMENT_TRIALS}
    with db.tx() as c:
        started = c.execute(_PEOPLE, counted).fetchone()["n"]
        counts = c.execute(_COUNTS, counted).fetchall()
        people = c.execute(_DIFFERENCES, counted).fetchall()
    enough = len(people) >= config.EXPERIMENT_MIN_PEOPLE
    return StudyResults(
        ready=_is_open(),
        consent=Consent(version=version, text=config.EXPERIMENT_CONSENT_TEXT),
        ends_at=end,
        people_started=started,
        people_completed=len(people),
        arms={arm: StudyArm() for arm in _ARMS} | {n.pop("arm"): StudyArm(**n) for n in counts},
        comparisons=[_compared(other, [p[other] for p in people]) for other in ("listing", "text")] if enough else [],
        enough_people=enough,
    )


def _compared(other: str, differences: list[float]) -> Comparison:
    mean, low, high = (round(n, 2) for n in stats.mean_with_interval(differences))
    return Comparison(b=other, mean_difference=mean, ci95=(low, high), people=len(differences))


def _is_open() -> bool:
    """Only when every garment of the study has a recorded try-on that kept its colour."""
    stock = catalog.load()
    worn = [stock.items[v].on_model for v in stock.study]
    return len(worn) >= config.EXPERIMENT_TRIALS and all(p and p.note is None for p in worn)


def _require_open() -> None:
    if not _is_open():
        raise ProblemError("experiment-not-ready", "The study is not open yet. Please come back later.")


def _require_session(c: Connection, session_id: UUID) -> None:
    """A changed consent text is another study, and sessions of the earlier one are over."""
    found = c.execute(
        "SELECT 1 FROM experiment_session WHERE id = %s AND consent_version = %s",
        (session_id, config.EXPERIMENT_CONSENT_VERSION),
    ).fetchone()
    if found is None:
        raise not_found()


def _session(session_id: UUID, answered: list[int]) -> StudySession:
    stock = catalog.load()
    orders = enumerate(plan(session_id, stock.study), start=1)
    trials = [_trial(number, arm, stock.items[variant_id]) for number, (arm, variant_id) in orders]
    return StudySession(session_token=signing.token("experiment", session_id), answered=answered, trials=trials)


def _trial(number: int, arm: Arm, item: catalog.Item) -> StudyTrial:
    price = f"₹{item.price_inr:,}"
    return StudyTrial(
        trial=number,
        product_title=item.title,
        color_name=item.color_name,
        price_inr=item.price_inr,
        message_text=f"Your {item.phrase} ({price}, cash on delivery) is ready to go. Should we send it?",
        picture=_picture(arm, item),
    )


def _picture(arm: Arm, item: catalog.Item) -> ImageRef | None:
    if arm == "text":
        return None
    return item.on_model.image if arm == "worn" else item.garment.image
