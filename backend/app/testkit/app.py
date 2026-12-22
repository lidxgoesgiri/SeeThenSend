"""A test client that compares every response with the contract."""

from functools import cache
from urllib.parse import urlsplit
from uuid import uuid4

import httpx2
from fastapi.testclient import TestClient

from app.platform import config
from app.testkit import contract, images

API = "/api/v1"
CODE = "code-for-testing"


class _Checked:
    """`api.get("/health")` calls /api/v1/health. The ready-made paths in ImageRef.url work too."""

    def request(self, method, url, **kw):  # type: ignore[override]
        url = str(url)
        path = url if url.startswith(("http", API + "/")) else API + url
        response = super().request(method, path, **kw)
        contract.check(method.upper(), urlsplit(path).path, response)
        return response

    def as_(self, token: str) -> "Bearer":
        return Bearer(self, token)


class Api(_Checked, TestClient):
    """The app inside this process."""


class Remote(_Checked, httpx2.Client):
    """The app wherever it runs."""


class Bearer:
    """The same client, speaking for one token."""

    def __init__(self, api: Api | Remote, token: str):
        self.api, self.token = api, token

    def _call(self, method: str, url: str, **kw):
        headers = {"Authorization": f"Bearer {self.token}", **kw.pop("headers", {})}
        return self.api.request(method, url, headers=headers, **kw)

    def get(self, url: str, **kw):
        return self._call("GET", url, **kw)

    def post(self, url: str, **kw):
        return self._call("POST", url, **kw)

    def put(self, url: str, **kw):
        return self._call("PUT", url, **kw)

    def delete(self, url: str, **kw):
        return self._call("DELETE", url, **kw)


class Store(Bearer):
    """The owner of a new demo store."""

    def __init__(self, api: Api | Remote):
        r = api.post("/workspaces")
        assert r.status_code == 201, r.text
        made = r.json()
        super().__init__(api, made["workspace_token"])
        self.orders = made["orders"]

    def place(self, variant_id: str = "kurta-teal", payment_method: str = "cod") -> dict:
        body = {"client_ref": str(uuid4()), "variant_id": variant_id, "payment_method": payment_method}
        r = self.post("/store/orders", json=body)
        assert r.status_code == 201, r.text
        return r.json()

    def shopper(self, order: dict) -> "Shopper":
        return Shopper(self.api, order["shopper_url"].split("#")[1])


@cache
def photo(skin: str = "#B98A68") -> bytes:
    return images.jpeg(images.person(skin))


class Shopper(Bearer):
    """Whoever holds the link of one order."""

    def page(self) -> dict:
        return self.get("/shopper/order").json()

    def add_photo(self, data: bytes | None = None, **fields):
        """Everything a correct form has. A field given as None is left out."""
        form = {"consent": "true", "adult": "true", "consent_version": config.CONSENT_VERSION, "access_code": CODE}
        form = {k: v for k, v in (form | fields).items() if v is not None}
        return self.post("/shopper/photo", data=form, files={"file": ("me.jpg", data or photo(), "image/jpeg")})

    def try_on(self, variant_id: str):
        return self.post("/shopper/tryons", json={"variant_id": variant_id})

    def tryon(self, tryon_id: str) -> dict:
        return self.get(f"/shopper/tryons/{tryon_id}").json()

    def wait_for(self, tryon: dict, time) -> dict:
        """Ask again exactly when the server says so, until it says there is nothing more to ask."""
        for _ in range(60):
            if tryon["poll_after_ms"] is None:
                return tryon
            time.forward(milliseconds=tryon["poll_after_ms"])
            tryon = self.tryon(tryon["id"])
        raise AssertionError(f"never finished: {tryon}")

    def answer(self, answer: str, variant_id: str | None = None):
        return self.post(
            "/shopper/answer", json={"answer": answer} | ({"variant_id": variant_id} if variant_id else {})
        )


def problem(response) -> str:
    """The slug of an error response."""
    assert response.headers["content-type"].startswith("application/problem+json"), response.text
    return response.json()["type"].removeprefix("/problems/")
