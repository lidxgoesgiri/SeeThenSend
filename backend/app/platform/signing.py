"""Capabilities as `<id>.<mac>`: nothing is stored, so a link can be rebuilt at any time and a leak of the database
gives no access. Changing HMAC_SECRET ends every link at once."""

import base64
import hashlib
import hmac
import uuid
from datetime import datetime
from typing import Literal

from fastapi import Request

from app.platform import config

Purpose = Literal["workspace", "order", "experiment"]
_TOKEN_LENGTH = 45


def new_id() -> uuid.UUID:
    return uuid.uuid4()


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _mac(message: bytes) -> str:
    return _b64(hmac.new(config.current().hmac_secret.encode(), message, hashlib.sha256).digest()[:16])


def same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def token(purpose: Purpose, id_: uuid.UUID) -> str:
    return f"{_b64(id_.bytes)}.{_mac(purpose.encode() + b':' + id_.bytes)}"


def read(purpose: Purpose, given: str) -> uuid.UUID | None:
    if len(given) != _TOKEN_LENGTH or not given.isascii():
        return None
    try:
        id_ = uuid.UUID(bytes=base64.urlsafe_b64decode(given[:22] + "=="))
    except ValueError:
        return None
    # Compare the rebuilt token, not only the mac: base64 decoding ignores the unused bits of the last character.
    return id_ if same(given, token(purpose, id_)) else None


def bearer(request: Request) -> str:
    scheme, _, value = request.headers.get("authorization", "").partition(" ")
    return value.strip() if scheme.lower() == "bearer" else ""


def image_url(image_id: uuid.UUID, now: datetime) -> str:
    exp = int(now.timestamp()) + config.IMAGE_URL_TTL_S
    return f"/api/v1/images/{image_id}?exp={exp}&sig={_image_mac(image_id, exp)}"


def _image_mac(image_id: uuid.UUID, exp: int) -> str:
    return _mac(b"image:" + image_id.bytes + b":" + str(exp).encode())


def read_image(image_id: str, exp: str, sig: str, now: datetime) -> uuid.UUID | None:
    if not (exp.isascii() and exp.isdecimal() and len(exp) <= 12 and sig.isascii()):
        return None
    try:
        id_ = uuid.UUID(image_id)
    except ValueError:
        return None
    return id_ if int(exp) > now.timestamp() and same(sig, _image_mac(id_, int(exp))) else None
