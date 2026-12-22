from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from app.catalog.model import ImageRef, Verdict
from app.order.model import Request, TryOnStatus, VariantId

FailureCode = Literal[
    "photo-rejected",
    "garment-unsupported",
    "engine-error",
    "no-credits",
    "engine-failed",
    "start-timeout",
    "render-timeout",
    "result-lost",
]


class TryOnCreate(Request):
    variant_id: VariantId


class Failure(BaseModel):
    code: FailureCode
    message: str
    action: Literal["retry", "new_photo", "none"]


class TryOn(BaseModel):
    id: UUID
    variant_id: str
    status: TryOnStatus
    elapsed_ms: int
    poll_after_ms: int | None
    image: ImageRef | None
    verdict: Verdict | None
    drift_de00: float | None
    error: Failure | None


class Latency(BaseModel):
    n: int
    excluded: int
    p50_ms: int | None
    p95_ms: int | None
    min_ms: int | None
    max_ms: int | None


class Colour(BaseModel):
    n: int
    median_de00: float | None
    match: int
    shifted: int
    shortened: int
    unmeasured: int
    threshold_de00: float


class Outcomes(BaseModel):
    ready: int
    failed: dict[str, int]


class TryOnEvidence(BaseModel):
    latency: Latency
    colour: Colour
    outcomes: Outcomes
    updated_at: datetime | None
