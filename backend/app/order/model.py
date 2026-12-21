from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.catalog.model import Picture

Status = Literal["on_hold", "released", "cancelled"]
Attention = Literal["none", "address", "no_answer"]
Resolution = Literal[
    "not_held", "shopper_send", "shopper_cancel", "rule_release", "rule_cancel", "store_release", "store_cancel"
]
PaymentMethod = Literal["cod", "prepaid"]
VariantId = Annotated[str, Field(max_length=40)]
TryOnStatus = Literal["queued", "rendering", "ready", "failed", "deleted"]


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProductName(BaseModel):
    id: str
    title: str


class VariantName(BaseModel):
    id: str
    color_name: str


class Customer(BaseModel):
    name: str
    city: str
    address_line: str


class Order(BaseModel):
    """What the store sees. `picture` is never one of the shopper."""

    id: UUID
    number: int
    status: Status
    attention: Attention
    resolution: Resolution | None
    payment_method: PaymentMethod
    total_inr: int
    product: ProductName
    ordered_variant: VariantName
    current_variant: VariantName
    swapped: bool
    customer: Customer
    hold_until: datetime | None
    message_sent_at: datetime | None
    opened_at: datetime | None
    answered_at: datetime | None
    resolved_at: datetime | None
    created_at: datetime
    shopper_url: str
    shopper_tried_on: bool
    picture: Picture


class OrderEvent(BaseModel):
    type: str
    actor: str
    at: datetime
    from_color: str | None
    to_color: str | None


class OrderDetail(Order):
    events: list[OrderEvent]


class OrderList(BaseModel):
    orders: list[Order]


class OrderCreate(Request):
    client_ref: UUID
    variant_id: VariantId
    payment_method: PaymentMethod


class Message(BaseModel):
    text: str
    shopper_url: str
    whatsapp_url: str


class StoreDecision(Request):
    action: Literal["release", "cancel"]


class Summary(BaseModel):
    on_hold: int
    released: int
    cancelled: int
    needs_attention: int
    messages_sent: int
    answered: int
    answer_rate: float | None
    median_minutes_to_answer: float | None
    swaps: int
    dispatches_avoided: int
    avoided_cost_inr: int
    rto_cost_inr: int
    live_tryons: int
    demo_data: Literal[True] = True


class ShopperAnswer(Request):
    answer: Literal["send", "cancel", "address_wrong"]
    variant_id: VariantId | None = None

    @model_validator(mode="after")
    def _colour_only_when_sending(self):
        if self.variant_id is not None and self.answer != "send":
            raise ValueError("variant_id is only allowed with the answer send")
        return self


class Address(BaseModel):
    line: str
    city: str


class OptionTryOn(BaseModel):
    id: UUID
    status: TryOnStatus


class PhotoState(BaseModel):
    delete_after: datetime


class ShopperOption(BaseModel):
    variant_id: str
    color_name: str
    color_hex: str
    picture: Picture
    sample: Picture | None
    tryon: OptionTryOn | None


class LiveTryOn(BaseModel):
    available: bool
    reason: Literal["off", "order_cap", "workspace_cap", "daily_cap", "no_credits", "engine_down"] | None
    needs_code: bool
    remaining: int


class Consent(BaseModel):
    version: str
    text: str


class ShopperOrder(BaseModel):
    number: int
    store_name: str
    first_name: str
    status: Status
    attention: Attention
    resolution: Resolution | None
    payment_method: PaymentMethod
    total_inr: int
    hold_until: datetime | None
    address: Address
    product: ProductName
    ordered_variant_id: str
    current_variant_id: str
    options: list[ShopperOption]
    photo: PhotoState | None
    live_tryon: LiveTryOn
    can_answer: bool
    consent: Consent
