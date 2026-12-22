"""The Clothsy AI API, https://clothsyai.fabricvton.com/docs/api.

One request per call and no retries: the caller decides when to ask again. An unexpected answer counts as no answer."""

import logging
from dataclasses import dataclass
from time import monotonic
from typing import Any, Literal, TypeVar
from urllib.parse import quote

import httpx2
from pydantic import AwareDatetime, BaseModel, Field, ValidationError

from app.platform import config
from app.platform.clothsy.errors import Refused, Temporary

logging.getLogger("httpx2").setLevel(logging.WARNING)  # it logs every address, and that of a result opens the picture

BASE = "https://api.clothsyai.fabricvton.com/api/v1"
_PICTURE_DOMAIN = ".fabricvton.com"
_LONGEST_PAUSE_S = 600

# Seconds per phase. Together they are the most that one call may take.
_ACCOUNT = httpx2.Timeout(connect=2, read=2, write=0.5, pool=0.5)
_UPLOAD = httpx2.Timeout(connect=3, read=7, write=4, pool=1)
_START = httpx2.Timeout(connect=2, read=11, write=1, pool=1)
_STATUS = httpx2.Timeout(connect=3, read=5, write=1, pool=1)
_DOWNLOAD, _DOWNLOAD_S = httpx2.Timeout(5), 15  # a download comes in pieces, so it also has a deadline

Shape = TypeVar("Shape", bound=BaseModel)


class _Account(BaseModel):
    credits: int = Field(ge=0)


class Upload(BaseModel):
    id: str = Field(min_length=1, max_length=600)
    expires_at: AwareDatetime = Field(validation_alias="expiresAt")


class _Started(BaseModel):
    id: str = Field(min_length=1, max_length=200)


class _Status(BaseModel):
    status: Literal["pending", "success", "failed"]
    resultUrl: str | None = None
    message: str | None = None


@dataclass(frozen=True)
class Status:
    state: Literal["pending", "success", "failed"]
    result_url: str | None = None
    message: str | None = None  # why it failed, in Clothsy's words to the shop


class Client:
    def __init__(self, key: str, transport: httpx2.BaseTransport | None = None):
        self._key = {"Authorization": f"Bearer {key}"}  # not a default header, because downloads must not carry it
        self._http = httpx2.Client(transport=transport, follow_redirects=False)

    def account(self) -> int:
        """The credits that are left."""
        return self._call(_Account, "GET", "/account", _ACCOUNT).credits

    def upload(self, data: bytes, mime: str) -> Upload:
        name = "picture.png" if mime == "image/png" else "picture.jpg"
        return self._call(Upload, "POST", "/images", _UPLOAD, files={"file": (name, data, mime)})

    def start(self, person_id: str, garment_id: str, title: str, key: str) -> str:
        """The id of the try-on. Repeating a key gives the same try-on and costs nothing."""
        body = {"personImageId": person_id, "garmentImageId": garment_id, "title": title, "consent": True}
        return self._call(_Started, "POST", "/tryons", _START, json=body, headers={"Idempotency-Key": key}).id

    def status(self, tryon_id: str) -> Status:
        found = self._call(_Status, "GET", f"/tryons/{quote(tryon_id, safe='')}", _STATUS)
        if found.status == "success" and not found.resultUrl:
            raise Temporary("finished without a picture")
        return Status(found.status, found.resultUrl if found.status == "success" else None, found.message)

    def download(self, url: str) -> bytes:
        """The finished picture. The address alone opens it, so it must never leave the server."""
        _require_clothsy(url)
        deadline, data = monotonic() + _DOWNLOAD_S, bytearray()
        try:
            with self._http.stream("GET", url, timeout=_DOWNLOAD) as r:
                _require_success(r)
                for piece in r.iter_bytes():
                    data += piece
                    if len(data) > config.RESULT_MAX_BYTES:
                        raise Refused(r.status_code, "RESULT_TOO_LARGE")
                    if monotonic() > deadline:
                        raise Temporary("the download took too long")
        except httpx2.RequestError as err:
            raise Temporary(type(err).__name__) from err
        return bytes(data)

    def _call(
        self,
        shape: type[Shape],
        method: str,
        path: str,
        timeout: httpx2.Timeout,
        headers: dict[str, str] | None = None,
        **body: Any,
    ) -> Shape:
        try:
            r = self._http.request(method, BASE + path, headers=self._key | (headers or {}), timeout=timeout, **body)
        except httpx2.RequestError as err:
            raise Temporary(type(err).__name__) from err
        _require_success(r)
        try:
            return shape.model_validate_json(r.content)
        except ValidationError as err:
            raise Temporary("unreadable answer") from err


def _require_success(r: httpx2.Response) -> None:
    if r.is_success:
        return
    r.read()
    try:
        code = str(r.json()["code"])[:40]
    except (ValueError, KeyError, TypeError):
        code = ""
    # 409 is not documented. Elsewhere it means that the first request with this key is still being worked on.
    if r.status_code in (408, 409, 429) or r.status_code >= 500:
        pause = r.headers.get("retry-after", "")
        raise Temporary(
            f"{r.status_code} {code}".strip(), min(int(pause), _LONGEST_PAUSE_S) if pause.isdecimal() else None
        )
    raise Refused(r.status_code, code)


def _require_clothsy(url: str) -> None:
    try:
        u = httpx2.URL(url)
    except httpx2.InvalidURL:
        raise Refused(0, "UNKNOWN_PICTURE_HOST") from None
    if u.scheme != "https" or u.port is not None or not u.host.endswith(_PICTURE_DOMAIN):
        raise Refused(0, f"UNKNOWN_PICTURE_HOST {u.host}")
