"""The store's board: every order of the workspace whose token was sent."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response

from app.catalog import service as catalog
from app.order import message, rules, service
from app.order import summary as summaries
from app.order.model import Message, Order, OrderCreate, OrderDetail, OrderEvent, OrderList, StoreDecision, Summary
from app.platform import clock, db
from app.platform.apperr import not_found
from app.workspace.service import Owner

router = APIRouter(prefix="/store")


def _order_id(order_id: str) -> UUID:
    try:
        return UUID(order_id)
    except ValueError:
        raise not_found() from None


OrderId = Annotated[UUID, Depends(_order_id)]


@router.get("/orders")
def list_orders(owner: Owner) -> OrderList:
    with db.tx() as c:
        rows = service.board(c, owner, clock.now())
    return OrderList(orders=[service.view(o) for o in rows])


@router.post("/orders", status_code=201)
def place_order(owner: Owner, wanted: OrderCreate, response: Response) -> Order:
    order, new = service.create(owner, wanted)
    if not new:
        response.status_code = 200
    return service.view(order)


@router.get("/orders/{order_id}")
def one_order(owner: Owner, order_id: OrderId) -> OrderDetail:
    order, events = service.read_with_events(order_id, owner)
    names = {None: None} | {i.id: i.color_name for i in catalog.load().items.values()}
    timeline = [
        OrderEvent(
            type=e["type"],
            actor=e["actor"],
            at=e["at"],
            from_color=names[e["from_variant_id"]],
            to_color=names[e["to_variant_id"]],
        )
        for e in events
    ]
    return OrderDetail(**dict(service.view(order)), events=timeline)


@router.post("/orders/{order_id}/message")
def prepare_message(owner: Owner, order_id: OrderId) -> Message:
    order = service.act(order_id, rules.PrepareMessage(), owner)
    link, item = service.shopper_url(order_id), catalog.load().items[order["current_variant_id"]]
    text = message.text(service.first_name(order), item.phrase, link)
    return Message(text=text, shopper_url=link, whatsapp_url=message.whatsapp_url(text))


@router.post("/orders/{order_id}/decision")
def decide(owner: Owner, order_id: OrderId, decision: StoreDecision) -> Order:
    return service.view(service.act(order_id, rules.Decide(decision.action), owner))


@router.get("/summary")
def summary(owner: Owner) -> Summary:
    return summaries.summary(owner)
