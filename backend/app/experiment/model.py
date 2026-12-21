from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, StrictBool

from app.catalog.model import ImageRef
from app.order.model import Consent, Request
from app.platform import config

Arm = Literal["text", "listing", "worn"]


class StudyStart(Request):
    adult: StrictBool
    consent_version: str = Field(max_length=20)


class StudyTrial(BaseModel):
    trial: int
    product_title: str
    color_name: str
    price_inr: int
    message_text: str
    picture: ImageRef | None


class StudySession(BaseModel):
    session_token: str
    answered: list[int]
    trials: list[StudyTrial]


class StudyAnswer(Request):
    trial: int = Field(ge=1, le=config.EXPERIMENT_TRIALS, strict=True)
    decision: Literal["send", "swap", "cancel"]
    sureness: int = Field(ge=1, le=7, strict=True)
    elapsed_ms: int = Field(ge=0, le=3_600_000, strict=True)


class StudyArm(BaseModel):
    answers: int = 0
    send: int = 0
    swap: int = 0
    cancel: int = 0
    mean_sureness: float | None = None


class Comparison(BaseModel):
    a: Literal["worn"] = "worn"
    b: Literal["listing", "text"]
    mean_difference: float
    ci95: tuple[float, float]
    people: int


class StudyResults(BaseModel):
    ready: bool
    consent: Consent
    ends_at: datetime
    people_started: int
    people_completed: int
    arms: dict[Arm, StudyArm]
    comparisons: list[Comparison]
    enough_people: bool
