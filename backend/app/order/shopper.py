"""The shopper's page: one order, for whoever holds its link."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request

from app.catalog import service as catalog
from app.order import rules, service
from app.order.model import (
    Address,
    Consent,
    LiveTryOn,
    ProductName,
    ShopperAnswer,
    ShopperOption,
    ShopperOrder,
)
from app.platform import config, ratelimit, signing
from app.platform.apperr import not_found

router = APIRouter(prefix="/shopper")


def _holder(request: Request) -> UUID:
    order_id = signing.read("order", signing.bearer(request))
    if order_id is None:
        raise not_found()
    ratelimit.hit("token", str(order_id), config.REQUESTS_PER_TOKEN_MINUTE, window_s=60)
    return order_id


OrderId = Annotated[UUID, Depends(_holder)]


@router.get("/order")
def order(order_id: OrderId) -> ShopperOrder:
    return _page(service.read(order_id))


@router.post("/open", status_code=204)
def opened(order_id: OrderId) -> None:
    service.act(order_id, rules.Open())


@router.post("/answer")
def answer(order_id: OrderId, given: ShopperAnswer) -> ShopperOrder:
    return _page(service.act(order_id, rules.Answer(given.answer, given.variant_id)))


def _page(o: service.Row) -> ShopperOrder:
    stock = catalog.load()
    ordered = stock.items[o["ordered_variant_id"]]
    others = [i for i in stock.colours_of(ordered.product_id) if i.in_stock and i.id != ordered.id]
    options = [
        ShopperOption(
            variant_id=i.id, color_name=i.color_name, color_hex=i.color_hex, picture=i.best, sample=i.on_sample
        )
        for i in (ordered, *others)
    ]
    return ShopperOrder(
        number=o["number"],
        store_name=stock.store_name,
        first_name=service.first_name(o),
        status=o["status"],
        attention=o["attention"],
        payment_method=o["payment_method"],
        total_inr=o["total_inr"],
        hold_until=o["hold_until"],
        address=Address(line=o["address_line"], city=o["customer_city"]),
        product=ProductName(id=ordered.product_id, title=ordered.title),
        ordered_variant_id=ordered.id,
        current_variant_id=o["current_variant_id"],
        options=options,
        live_tryon=LiveTryOn(available=False, reason="off", needs_code=False, remaining=0),
        can_answer=o["status"] == "on_hold",
        consent=Consent(version=config.CONSENT_VERSION, text=config.CONSENT_TEXT),
    )
