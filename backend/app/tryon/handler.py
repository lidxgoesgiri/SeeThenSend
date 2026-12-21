from fastapi import APIRouter

from app.order.shopper import OrderId
from app.platform.apperr import path_id
from app.tryon import evidence, service
from app.tryon.model import TryOn, TryOnCreate, TryOnEvidence

router = APIRouter()


@router.post("/shopper/tryons", status_code=202)
def start(order_id: OrderId, wanted: TryOnCreate) -> TryOn:
    tryon_id, _ = service.begin(order_id, wanted.variant_id)
    return service.follow(order_id, tryon_id)


@router.get("/shopper/tryons/{tryon_id}")
def status(order_id: OrderId, tryon_id: str) -> TryOn:
    return service.follow(order_id, path_id(tryon_id))


@router.get("/evidence/tryons")
def measured() -> TryOnEvidence:
    return evidence.evidence()
