"""How long real try-ons took and how close they came to the garment: the recorded ones and those of shoppers, together.

A stand-in never counts, and neither does a number that nobody can check: below five samples there is no percentile."""

from collections import Counter
from typing import Any

import numpy as np

from app.catalog import service as catalog
from app.platform import config, db
from app.tryon.model import Colour, Latency, Outcomes, TryOnEvidence

_ENOUGH = 5
_LIVE = """
  SELECT outcome AS status, error_code, latency_ms, poll_gap_ms, verdict, drift_de00, finished_at AS rendered_at
    FROM tryon_metric
"""


def evidence() -> TryOnEvidence:
    recorded = [r for latest in catalog.load().renders.values() for r in (*latest.earlier, latest)]
    with db.tx() as c:
        tryons = c.execute(_LIVE).fetchall()
    tryons += [r.model_dump() for r in recorded if r.status != "pending"]
    ready = [t for t in tryons if t["status"] == "ready"]
    failures = Counter(t["error_code"] for t in tryons if t["status"] == "failed")
    times = [t["latency_ms"] for t in ready if _is_exact(t)]
    p50, p95 = _percentiles(times, 50, 95)
    drifts = [float(t["drift_de00"]) for t in ready if t["drift_de00"] is not None]
    (median,) = _percentiles(drifts, 50)
    verdicts = Counter(t["verdict"] for t in ready)
    return TryOnEvidence(
        latency=Latency(
            n=len(times),
            excluded=len(ready) - len(times),
            p50_ms=None if p50 is None else round(p50),
            p95_ms=None if p95 is None else round(p95),
            min_ms=min(times, default=None),
            max_ms=max(times, default=None),
        ),
        colour=Colour(
            n=len(drifts),
            median_de00=None if median is None else round(median, 2),
            match=verdicts["match"] + verdicts["shortened"],
            shifted=verdicts["shifted"],
            shortened=verdicts["shortened"],
            unmeasured=verdicts["unmeasured"],
            threshold_de00=config.DRIFT_MAX_DE00,
        ),
        outcomes=Outcomes(ready=len(ready), failed=dict(failures)),
        updated_at=max((t["rendered_at"] for t in tryons if t["rendered_at"]), default=None),
    )


def _is_exact(tryon: dict[str, Any]) -> bool:
    """The picture was ready somewhere between two questions. A long gap would measure our waiting, not the engine."""
    gap, share = tryon["poll_gap_ms"], config.EVIDENCE_MAX_POLL_GAP_SHARE * tryon["latency_ms"]
    return gap is not None and gap <= max(config.EVIDENCE_MAX_POLL_GAP_MS, share)


def _percentiles(values: list[float], *wanted: int) -> list[float | None]:
    if len(values) < _ENOUGH:
        return [None] * len(wanted)
    return [float(p) for p in np.percentile(values, wanted)]
