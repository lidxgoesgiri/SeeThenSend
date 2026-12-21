"""A stand-in for Clothsy without network, key or credits, for local use and CI. Its pictures say MOCK."""

import io
from datetime import datetime, timedelta
from uuid import uuid4

from PIL import Image, ImageDraw, ImageFont

from app.platform import clock
from app.platform.clothsy.client import Status, Upload
from app.platform.clothsy.errors import Refused

_TAKES = timedelta(seconds=2)


class Mock:
    def __init__(self):
        self._images: dict[str, bytes] = {}
        self._tryons: dict[str, tuple[bytes, bytes, datetime]] = {}
        self._ids: dict[str, str] = {}  # by Idempotency-Key

    def upload(self, data: bytes, mime: str) -> Upload:
        image_id = f"img_{uuid4().hex}"
        self._images[image_id] = data
        return Upload(id=image_id, expiresAt=clock.now() + timedelta(hours=24))

    def start(self, person_id: str, garment_id: str, title: str, key: str) -> str:
        if key not in self._ids:
            if not {person_id, garment_id} <= set(self._images):  # uploaded before a restart
                raise Refused(400, "INVALID_IMAGE_ID")
            self._ids[key] = str(uuid4())
            self._tryons[self._ids[key]] = self._images[person_id], self._images[garment_id], clock.now()
        return self._ids[key]

    def status(self, tryon_id: str) -> Status:
        if tryon_id not in self._tryons:
            raise Refused(404, "NOT_FOUND")
        if clock.now() - self._tryons[tryon_id][2] < _TAKES:
            return Status("pending")
        return Status("success", f"mock:{tryon_id}")

    def download(self, url: str) -> bytes:
        person, garment, _ = self._tryons[url.removeprefix("mock:")]
        with Image.open(io.BytesIO(person)) as p, Image.open(io.BytesIO(garment)) as g:
            im, small = p.convert("RGB"), g.convert("RGB")
        small.thumbnail((im.width // 2, im.height // 2))
        im.paste(small, ((im.width - small.width) // 2, im.height // 3))
        font = ImageFont.load_default(size=im.width // 5)
        ImageDraw.Draw(im).text((im.width / 2, im.height / 8), "MOCK", font=font, fill="#D11A2A", anchor="mm")
        out = io.BytesIO()
        im.save(out, "JPEG", quality=88)
        return out.getvalue()
