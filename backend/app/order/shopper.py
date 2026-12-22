"""The shopper's page: one order, for whoever holds its link."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request

from app.catalog import service as catalog
from app.catalog.model import SET_ASIDE, Picture
from app.order import rules, service
from app.order.model import (
    Address,
    Consent,
    OptionTryOn,
    PhotoState,
    ProductName,
    ShopperAnswer,
    ShopperOption,
    ShopperOrder,
)
from app.photo import service as photos
from app.platform import config, ratelimit, signing
from app.platform.apperr import not_found
from app.tryon import service as tryons
from app.tryon.model import TryOn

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
    return _page(order_id)


@router.post("/open", status_code=204)
def opened(order_id: OrderId) -> None:
    service.act(order_id, rules.Open())


@router.post("/answer")
def answer(order_id: OrderId, given: ShopperAnswer) -> ShopperOrder:
    service.act(order_id, rules.Answer(given.answer, given.variant_id))
    return _page(order_id)


def _page(order_id: UUID) -> ShopperOrder:
    with service.transaction(order_id) as (c, o, now):
        photo, live = photos.current(c, order_id, now), tryons.offer(c, o, now)
        tried = tryons.of_order(c, order_id, now)
    stock = catalog.load()
    ordered = stock.items[o["ordered_variant_id"]]
    others = [i for i in stock.colours_of(ordered.product_id) if i.in_stock and i.id != ordered.id]
    return ShopperOrder(
        number=o["number"],
        store_name=stock.store_name,
        first_name=service.first_name(o),
        status=o["status"],
        attention=o["attention"],
        resolution=o["resolution"],
        payment_method=o["payment_method"],
        total_inr=o["total_inr"],
        hold_until=o["hold_until"],
        address=Address(line=o["address_line"], city=o["customer_city"]),
        product=ProductName(id=ordered.product_id, title=ordered.title),
        ordered_variant_id=ordered.id,
        current_variant_id=o["current_variant_id"],
        options=[_option(i, tried.get(i.id)) for i in (ordered, *others)],
        photo=PhotoState(delete_after=photo["expires_at"]) if photo else None,
        live_tryon=live,
        can_answer=o["status"] == "on_hold",
        consent=Consent(version=config.CONSENT_VERSION, text=config.CONSENT_TEXT),
    )


def _option(item: catalog.Item, tryon: TryOn | None) -> ShopperOption:
    return ShopperOption(
        variant_id=item.id,
        color_name=item.color_name,
        color_hex=item.color_hex,
        picture=_picture(item, tryon),
        sample=item.on_sample,
        tryon=OptionTryOn(id=tryon.id, status=tryon.status) if tryon else None,
    )


def _picture(item: catalog.Item, tryon: TryOn | None) -> Picture:
    """The shopper herself, unless the garment came out in another colour or with shorter sleeves than she would get."""
    if tryon is None or tryon.image is None:
        return item.best
    if tryon.verdict in SET_ASIDE:
        return item.best.model_copy(update={"note": SET_ASIDE[tryon.verdict]})
    note = "color_unchecked" if tryon.verdict == "unmeasured" else None
    return Picture(kind="on_you", image=tryon.image, note=note)
