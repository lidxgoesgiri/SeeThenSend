"""Makes the recorded try-ons of the catalogue with the real engine, one after the other.

Each costs a credit, so none is bought twice: renders.json names a try-on before it is started, and a run that was
stopped goes on with the same one. No database is needed."""

import hashlib
from collections.abc import Callable, Collection, Iterator
from dataclasses import dataclass
from datetime import timedelta
from functools import partial
from time import sleep as _sleep
from typing import Any
from urllib.parse import urlsplit

from app.catalog import service as catalog
from app.catalog.model import Render
from app.platform import clock, clothsy, config
from app.tryon.advance import REFUSALS, fetch
from app.tryon.quality import measure

_TRIES = 6
_AI_LABEL = b"rainedAlgorithmicMedia"  # both IPTC source types for pictures that a trained model made or changed


@dataclass
class Job:
    """One picture that the catalogue should have."""

    name: str  # "<variant>--<person>", as in renders.json
    item: catalog.Item
    person: catalog.File
    entry: Render  # pending as long as there is something to do

    def note(self, picture: bytes = b"", **news: Any) -> None:
        """Write down what happened, before anything else happens."""
        self.entry = self.entry.model_copy(update=news)
        catalog.record(self.name, self.entry, picture)

    def end(self, status: str, picture: bytes = b"", **news: Any) -> None:
        self.note(picture, status=status, person_upload_id=None, garment_upload_id=None, **news)


def plan(retry: Collection[str] = ()) -> list[Job]:
    """Every picture that the catalogue should have. The first three show three different products."""
    stock = catalog.load()
    items = list(stock.items.values())
    wanted = [(i, "model") for i in items[::2] + items[1::2]] + [(i, "sample") for i in items[:4]]
    jobs = []
    for item, who in wanted:
        name, person = f"{item.id}--{who}", stock.people[who]
        seed = item.id + person.sha256 + item.garment_file.sha256 + item.clothsy_title
        digest = hashlib.sha256(seed.encode()).hexdigest()
        jobs.append(Job(name, item, person, _entry(stock.renders.get(name), digest, name in retry)))
    return jobs


def _entry(known: Render | None, digest: str, again: bool) -> Render:
    """What renders.json says, or another attempt if that is wanted or one of the pictures has changed since."""
    if known and known.input_sha256 == digest and (known.status == "pending" or not again):
        return known
    earlier = [*known.earlier, known.model_copy(update={"earlier": []})] if known else []
    attempt = len(earlier) + 1
    key = f"cat-{digest[:40]}-{attempt}"
    return Render(status="pending", idempotency_key=key, attempt=attempt, input_sha256=digest, earlier=earlier)


def run(
    engine: clothsy.Client, jobs: list[Job], max_credits: int, sleep: Callable[[float], object] = _sleep
) -> Iterator[str]:
    """Finish the jobs and tell how each went. A refusal or a long silence ends the run; the next one goes on there."""
    jobs = [j for j in jobs if j.entry.status == "pending"]
    needed = {f.name for j in jobs for f in (j.person, j.item.garment_file)}
    if unreal := sorted(needed & set(catalog.placeholders())):
        raise ValueError(f"these pictures are still placeholders: {', '.join(unreal)}")
    ask = partial(_patiently, sleep)
    for job in jobs:
        if job.entry.clothsy_tryon_id is None:
            if max_credits < 1 or ask(engine.account) < 1:
                yield f"{job.name}: not started, because it needs another credit"
                return
            max_credits -= 1
            _start(engine, job, ask)
            yield f"{job.name}: started, {ask(engine.account)} credits left"
        yield f"{job.name}: {_collect(engine, job, ask, sleep)}"


def _patiently(sleep: Callable[[float], object], call: Callable[..., Any], *args: Any) -> Any:
    """Ask again when there is no answer. A repeated start carries the same key, so it cannot cost a second credit."""
    for _ in range(_TRIES - 1):
        try:
            return call(*args)
        except clothsy.Temporary as err:
            sleep(err.retry_after or config.RETRY_S)
    return call(*args)


def _start(engine: clothsy.Client, job: Job, ask: Callable[..., Any]) -> None:
    if job.entry.requested_at is None:  # otherwise this start was sent before, and is repeated exactly as it was
        requested_at, garment = clock.now(), job.item.garment_file
        person_id = ask(engine.upload, job.person.data, job.person.mime).id
        garment_id = ask(engine.upload, garment.data, garment.mime).id
        job.note(requested_at=requested_at, person_upload_id=person_id, garment_upload_id=garment_id)
    ids = job.entry.person_upload_id, job.entry.garment_upload_id
    try:
        tryon_id = ask(engine.start, *ids, job.item.clothsy_title, job.entry.idempotency_key)
    except clothsy.Refused as err:
        job.end("failed", error_code=REFUSALS.get(err.code, "engine-error"))
        raise
    job.note(clothsy_tryon_id=tryon_id)


def _collect(engine: clothsy.Client, job: Job, ask: Callable[..., Any], sleep: Callable[[float], object]) -> str:
    """Wait for the picture and keep it, together with the numbers that a live try-on leaves."""
    requested_at = pending_at = job.entry.requested_at
    try:
        while True:
            sleep(config.POLL_BASE_S)
            found, seen = ask(engine.status, job.entry.clothsy_tryon_id), clock.now()
            if found.state != "pending":
                break
            if seen - requested_at > timedelta(seconds=config.RENDER_GIVE_UP_S):
                job.end("failed", error_code="render-timeout")
                return "failed, render-timeout"
            pending_at = seen
        if found.state == "failed":
            job.end("failed", error_code="engine-failed")
            return f"failed, engine-failed. {found.message or ''}".rstrip()
        picture = ask(fetch, engine, found.result_url)
    except (clothsy.Refused, clothsy.Temporary):  # it is paid for, so this is not the end while Clothsy still has it
        if clock.now() - requested_at <= timedelta(seconds=config.RESULT_GIVE_UP_S):
            raise
        job.end("failed", error_code="result-lost")
        return "failed, result-lost"
    quality = measure(job.item.garment_file.data, job.person.data, picture.data)
    now, ms = clock.now(), timedelta(milliseconds=1)
    job.end(
        "ready",
        picture.data,
        file=f"{job.name}.{'png' if picture.mime == 'image/png' else 'jpg'}",
        sha256=hashlib.sha256(picture.data).hexdigest(),
        width=picture.width,
        height=picture.height,
        verdict=quality.verdict,
        drift_de00=quality.drift_de00,
        latency_ms=(now - requested_at) // ms,
        poll_gap_ms=(seen - pending_at) // ms,
        rendered_at=now,
    )
    label = "labelled as made by AI" if _AI_LABEL in picture.data else "NO LABEL that AI made it"
    return (
        f"{quality.verdict}, colour off by {quality.drift_de00}, {(now - requested_at).total_seconds():.0f} s,"
        f" {len(picture.data) // 1000} kB from {urlsplit(found.result_url).hostname}, {label}"
    )
