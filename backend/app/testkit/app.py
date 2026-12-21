"""A test client that compares every response with the contract."""

from urllib.parse import urlsplit

from fastapi.testclient import TestClient

from app.testkit import contract

ORIGIN = "http://testserver"
API = "/api/v1"


class Api(TestClient):
    """`api.get("/health")` calls /api/v1/health. Use `fetch` for the ready-made paths in ImageRef.url."""

    def request(self, method, url, **kw):  # type: ignore[override]
        url = str(url)
        path = url if url.startswith(("http", API + "/")) else API + url
        response = super().request(method, path, **kw)
        contract.check(method.upper(), urlsplit(path).path, response)
        return response

    def as_(self, token: str) -> "Bearer":
        return Bearer(self, token)


class Bearer:
    """The same client, speaking for one token."""

    def __init__(self, api: Api, token: str):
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


def problem(response) -> str:
    """The slug of an error response."""
    assert response.headers["content-type"].startswith("application/problem+json"), response.text
    return response.json()["type"].removeprefix("/problems/")
