"""What the API says about pictures, colours and products, and what a recorded try-on looks like on disk."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

Verdict = Literal["match", "shifted", "shortened", "unmeasured"]
Note = Literal["color_shifted", "sleeves_shortened", "color_unchecked"]
SET_ASIDE: dict[Verdict, Note] = {"shifted": "color_shifted", "shortened": "sleeves_shortened"}  # these are not shown


class ImageRef(BaseModel):
    url: str
    width: int
    height: int
    alt: str
    ai_generated: bool


class Picture(BaseModel):
    kind: Literal["on_you", "on_model", "on_sample", "garment"]
    image: ImageRef
    note: Note | None = None
    recorded_at: datetime | None = None


class Variant(BaseModel):
    id: str
    color_name: str
    color_hex: str
    in_stock: bool
    garment: ImageRef
    on_model: Picture | None
    on_sample: Picture | None


class Product(BaseModel):
    id: str
    title: str
    price_inr: int
    variants: list[Variant]


class Catalog(BaseModel):
    store_name: str
    currency: Literal["INR"] = "INR"
    products: list[Product]


class Render(BaseModel):
    """One entry of renders.json. Nothing is ever dropped, because the evidence counts every try-on."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["pending", "ready", "failed"]
    idempotency_key: str
    attempt: int
    input_sha256: str
    requested_at: datetime | None = None
    person_upload_id: str | None = None  # only while pending, so that the same start can be repeated
    garment_upload_id: str | None = None
    clothsy_tryon_id: str | None = None
    file: str | None = None
    sha256: str | None = None
    width: int | None = None
    height: int | None = None
    verdict: Verdict | None = None
    drift_de00: float | None = None
    latency_ms: int | None = None
    poll_gap_ms: int | None = None
    error_code: str | None = None
    rendered_at: datetime | None = None
    earlier: list["Render"] = []  # the ones that this one replaced
