"""Adding and deleting a photo, and the signed links that open private pictures."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from app.order.model import PhotoState
from app.order.shopper import OrderId
from app.photo import service
from app.photo.ingest import ingest
from app.photo.model import PhotoAccepted
from app.platform import clock, config, ratelimit, signing
from app.platform.apperr import ProblemError, not_found
from app.tryon import service as tryons

router = APIRouter()


@router.post("/shopper/photo", status_code=202)
async def add_photo(order_id: OrderId, request: Request) -> PhotoAccepted:
    # Read by hand: a declared form would be read before anyone looked at the token.
    async with request.form(max_files=1, max_fields=10) as form:
        given = form.get("consent"), form.get("adult"), form.get("consent_version")
        if given != ("true", "true", config.CONSENT_VERSION):
            raise ProblemError("consent-required", "Please read and accept the text next to the checkbox first.")
        file, code, colour = form.get("file"), str(form.get("access_code") or ""), str(form.get("variant_id") or "")
        data = await file.read(config.UPLOAD_MAX_BYTES + 1) if isinstance(file, UploadFile) else None
    return await run_in_threadpool(_accept, order_id, code, colour or None, request.state.client_ip, data)


def _accept(
    order_id: UUID, code: str, variant_id: str | None, visitor: str | None, data: bytes | None
) -> PhotoAccepted:
    has_code = config.current().clothsy_mode == "live" and _knows_code(code.strip(), visitor)
    if data is None:
        missing = [{"field": "file", "problem": "A photo is needed"}]
        raise ProblemError("invalid-request", "Some fields are missing or wrong.", errors=missing)
    ratelimit.hit("photo", str(order_id), config.UPLOADS_PER_ORDER_HOUR)
    tryon_id, delete_after = tryons.begin(order_id, variant_id, ingest(data), has_code=has_code)
    return PhotoAccepted(photo=PhotoState(delete_after=delete_after), tryon=tryons.follow(order_id, tryon_id))


def _knows_code(code: str, visitor: str | None) -> bool:
    """Whether the code from the testing instructions came along. A wrong one is refused, needed or not."""
    if not code:
        return False
    ratelimit.check("code", visitor, config.WRONG_CODES_PER_VISITOR_HOUR)
    if not signing.same(code, config.current().live_access_code):
        ratelimit.hit("code", visitor, config.WRONG_CODES_PER_VISITOR_HOUR)
        raise ProblemError("access-code-invalid", "This access code is not right. It is in the testing instructions.")
    return True


@router.delete("/shopper/photo", status_code=204)
def delete_photo(order_id: OrderId) -> None:
    service.delete(order_id)


@router.get("/images/{image_id}")
def private_image(
    image_id: str, exp: Annotated[str, Query(max_length=12)], sig: Annotated[str, Query(max_length=64)]
) -> Response:
    now: datetime = clock.now()
    id_ = signing.read_image(image_id, exp, sig, now)
    found = service.picture(id_, now) if id_ else None
    if found is None:
        raise not_found()
    return Response(found["bytes"], media_type=found["mime"])
