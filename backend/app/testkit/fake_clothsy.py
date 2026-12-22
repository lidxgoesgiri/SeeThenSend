"""Clothsy at the HTTP boundary: the documented answers, and what was measured about a repeated Idempotency-Key.

It draws its results, so the colour check sees the garment it was given. `broken_rules` lists what a client must never
do; the `clothsy` fixture fails a test that leaves something there."""

import io
import json
import re
from collections import defaultdict, deque
from collections.abc import Callable
from datetime import timedelta
from uuid import uuid4

import httpx2
from PIL import Image

from app.platform import clock
from app.testkit import images

KEY = "clothsy-key-for-tests"
AI_LABEL = b"compositeWithTrainedAlgorithmicMedia"
XMP = b'<x:xmpmeta xmlns:x="adobe:ns:meta/">' + AI_LABEL + b"</x:xmpmeta>"
ERRORS = {
    "MISSING_IDEMPOTENCY_KEY": 400,
    "UNSUPPORTED_IMAGE": 400,
    "INVALID_IMAGE_ID": 400,
    "INVALID_API_KEY": 401,
    "INSUFFICIENT_CREDITS": 402,
    "CONSENT_REQUIRED": 403,
    "NOT_FOUND": 404,
    "METHOD_NOT_ALLOWED": 405,
    "CONFLICT": 409,  # not documented
    "IMAGE_TOO_LARGE": 413,
    "PERSON_PHOTO_REJECTED": 422,
    "IMAGE_REJECTED": 422,
    "GARMENT_REJECTED": 422,
    "RATE_LIMITED": 429,
    "INTERNAL_ERROR": 500,
    "START_FAILED": 502,
    "UNAVAILABLE": 503,
}


def error(code: str, **headers: str) -> httpx2.Response:
    return httpx2.Response(ERRORS[code], json={"error": "Words for people.", "code": code}, headers=headers)


class FakeClothsy:
    def __init__(self):
        self.credits = 20
        self.pending = 1  # how often a new try-on answers "pending"
        self.outcome = "success"
        self.paint: str | None = None  # the colour it draws, instead of the garment's own
        self.result: bytes | None = None  # what a download gives, instead of a drawing
        self.calls: list[tuple[str, httpx2.Request]] = []
        self.images: dict[str, bytes] = {}
        self.tryons: dict[str, dict] = {}
        self.broken_rules: list[str] = []
        self._keys: dict[str, tuple[dict, str]] = {}
        self._planned: dict[str, deque] = defaultdict(deque)
        self.transport = httpx2.MockTransport(self._handle)

    def next(self, call: str, *answers: str | httpx2.Response | Exception | Callable[[], object]) -> None:
        """Change how the next calls are answered: an error code, a response, an exception, or a function. The function
        runs when Clothsy has done its work but the client has not heard of it yet, and may return another answer."""
        self._planned[call].extend(answers)

    @staticmethod
    def received() -> None:
        """For `next`: this call is answered as usual, and a later one is not."""

    def count(self, call: str) -> int:
        return sum(name == call for name, _ in self.calls)

    def sent(self, call: str) -> list[httpx2.Request]:
        return [request for name, request in self.calls if name == call]

    def _handle(self, request: httpx2.Request) -> httpx2.Response:
        call = self._name(request)
        self.calls.append((call, request))
        if call != "download" and request.headers.get("authorization") != f"Bearer {KEY}":
            return error("INVALID_API_KEY")
        planned = self._planned[call].popleft() if self._planned[call] else None
        if isinstance(planned, str):
            return error(planned)
        if isinstance(planned, httpx2.Response):
            return planned
        if isinstance(planned, Exception):
            raise planned
        answer = getattr(self, f"_{call}")(request)
        return (planned() if planned else None) or answer

    @staticmethod
    def _name(request: httpx2.Request) -> str:
        path = request.url.path.removeprefix("/api/v1")
        named = {("GET", "/account"): "account", ("POST", "/images"): "upload", ("POST", "/tryons"): "start"}
        return named.get((request.method, path)) or ("status" if path.startswith("/tryons/") else "download")

    def _account(self, _) -> httpx2.Response:
        return httpx2.Response(200, json={"credits": self.credits, "scope": "account"})

    def _upload(self, request: httpx2.Request) -> httpx2.Response:
        boundary = request.headers["content-type"].partition("boundary=")[2].encode()
        head, _, rest = request.read().partition(b"\r\n\r\n")
        if b'name="file"' not in head:
            return error("UNSUPPORTED_IMAGE")
        image_id = f"img_{uuid4().hex}"
        self.images[image_id] = rest[: rest.rindex(b"\r\n--" + boundary)]
        until = (clock.now() + timedelta(hours=24)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        return httpx2.Response(201, json={"id": image_id, "expiresAt": until})

    def _start(self, request: httpx2.Request) -> httpx2.Response:
        body, key = json.loads(request.read()), request.headers.get("idempotency-key", "")
        if not re.fullmatch(r"[A-Za-z0-9_-]{8,128}", key):
            return error("MISSING_IDEMPOTENCY_KEY")
        if body.get("consent") is not True:
            return error("CONSENT_REQUIRED")
        if set(body) != {"personImageId", "garmentImageId", "title", "consent"} or not 0 < len(body["title"]) <= 120:
            self.broken_rules.append(f"unexpected body {sorted(body)}")
        known, tryon_id = self._keys.get(key, (body, ""))
        if known != body:
            self.broken_rules.append("the same Idempotency-Key with a different body")
        if not tryon_id:
            if not {body["personImageId"], body["garmentImageId"]} <= set(self.images):
                return error("INVALID_IMAGE_ID")
            if self.credits < 1:
                return error("INSUFFICIENT_CREDITS")
            self.credits -= 1
            tryon_id = str(uuid4())
            self._keys[key] = body, tryon_id
            self.tryons[tryon_id] = {**body, "pending": self.pending, "refunded": False}
        poll = f"/api/v1/tryons/{tryon_id}"
        return httpx2.Response(202, json={"id": tryon_id, "status": "pending", "pollUrl": poll})

    def _status(self, request: httpx2.Request) -> httpx2.Response:
        tryon_id = request.url.path.rpartition("/")[2]
        tryon = self.tryons.get(tryon_id)
        if tryon is None:
            return error("NOT_FOUND")
        if tryon["pending"]:
            tryon["pending"] -= 1
            return httpx2.Response(200, json={"id": tryon_id, "status": "pending", "resultUrl": None})
        if self.outcome == "failed":
            self.credits += not tryon["refunded"]
            tryon["refunded"] = True
            return httpx2.Response(
                200, json={"id": tryon_id, "status": "failed", "resultUrl": None, "message": "Words for people."}
            )
        url = f"https://api.clothsyai.fabricvton.com/i/{tryon_id}"
        return httpx2.Response(200, json={"id": tryon_id, "status": "success", "resultUrl": url})

    def _download(self, request: httpx2.Request) -> httpx2.Response:
        if "authorization" in request.headers:
            self.broken_rules.append("the key was sent along with a download")
        tryon = self.tryons[request.url.path.rpartition("/")[2]]
        return httpx2.Response(200, content=self.result or self._draw(tryon), headers={"content-type": "image/jpeg"})

    def _draw(self, tryon: dict) -> bytes:
        person, garment = (Image.open(io.BytesIO(self.images[tryon[k]])) for k in ("personImageId", "garmentImageId"))
        w, h = garment.size  # the middle on average, because a single pixel may lie in a fold
        middle = garment.resize((1, 1), Image.Resampling.BOX, (w * 0.4, h * 0.4, w * 0.6, h * 0.6))
        cloth = "#{:02X}{:02X}{:02X}".format(*middle.getpixel((0, 0)))
        return images.jpeg(images.worn(person, self.paint or cloth), xmp=XMP)
