from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.order.model import Order


class WorkspaceCreated(BaseModel):
    workspace_token: str
    expires_at: datetime
    orders: list[Order]


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer_window_minutes: int = Field(ge=5, le=10_080, strict=True)
    no_answer_action: Literal["keep", "release", "cancel"]
    hold_min_total_inr: int = Field(ge=0, le=1_000_000, strict=True)
    rto_cost_inr: int = Field(ge=0, le=10_000, strict=True)
