"""A walk through a running service, the way a store and a shopper use it. cmd/smoke.py sends it to a deployed one.

The rules of the app have tests of their own. This looks for what only a deployment can get wrong: settings, files that
were left out, the database, and who may call."""

import hashlib
from collections.abc import Iterator
from time import sleep
from urllib.parse import parse_qs, urlsplit

from app.catalog import service as catalog
from app.testkit.app import Api, Remote, Shopper, Store, problem


class RealTime:
    """Stands where the tests have a clock of their own."""

    def forward(self, milliseconds: int) -> None:
        sleep(milliseconds / 1000)


def through(site: Api | Remote, stranger: Api | Remote, cron_secret: str, code: str, time) -> Iterator[str]:
    """One line for each thing that is as it should be. The first one that is not raises an AssertionError.

    `site` calls the way the frontend does, `stranger` the way anyone could. With a `code` it also makes one live
    try-on, which costs a credit."""
    health = _ok(stranger.get("/health"))
    yield f"health: version {health['version']}, database {health['database']}, live try-ons {health['live_tryon']}"

    direct = stranger.get("/catalog")
    assert direct.status_code == 403, "anyone may call the API directly, because PROXY_SECRET is not set"
    shelf = _ok(site.get("/catalog"))
    for page in ("docs", "redoc", "openapi.json"):
        assert site.get(str(site.base_url.join(f"/{page}"))).status_code == 404, f"/{page} is public"
    yield "access: only the frontend may call"

    pictures = list(_pictures(shelf))
    for url in pictures:
        found = stranger.get(url)  # a browser sends no secret
        assert found.status_code == 200, f"{url}: {found.status_code}"
        assert parse_qs(urlsplit(url).query)["v"] == [hashlib.sha256(found.content).hexdigest()[:8]], f"{url} changed"
    yield f"pictures: all {len(pictures)} open"

    store, other = Store(site), Store(site)
    order = store.place()
    path = f"/store/orders/{order['id']}"
    assert other.get(path).status_code == 404, "a store can read the order of another one"
    yield "stores: two of them cannot see each other's orders"

    link = _ok(store.post(f"{path}/message"))["shopper_url"].partition("/o#")[0]
    assert link.startswith("https://") or site.base_url.scheme == "http", f"PUBLIC_APP_URL is {link}"
    _change_colour(store.shopper(order))
    seen = _ok(store.get(path))
    happened = [e["type"] for e in seen["events"]]
    assert happened == ["created", "held", "message_sent", "opened", "swapped", "released"], happened
    assert _ok(store.get("/store/summary"))["swaps"] == 1 + _ok(other.get("/store/summary"))["swaps"]
    yield f"order: held, then sent in another colour after an answer; the shopper's page is on {link}"

    assert problem(stranger.get("/internal/sweep")) == "unauthorized", "anyone may start the sweep"
    swept = _ok(stranger.as_(cron_secret).get("/internal/sweep"))
    yield f"sweep: {swept['duration_ms']} ms, only for the scheduler"

    if code:
        yield _live_tryon(store.shopper(store.place()), stranger, code, time)

    tryons, study = _ok(site.get("/evidence/tryons")), _ok(site.get("/experiment/results"))
    yield f"numbers: {tryons['outcomes']['ready']} try-ons and {study['people_completed']} people in the study so far"


def _ok(response, status: int = 200) -> dict:
    request = response.request
    assert response.status_code == status, (
        f"{request.method} {request.url.path}: {response.status_code} {response.text}"
    )
    return response.json() if response.content else {}


def _pictures(shelf: dict) -> Iterator[str]:
    for variant in (v for product in shelf["products"] for v in product["variants"]):
        yield variant["garment"]["url"]
        yield from (variant[on]["image"]["url"] for on in ("on_model", "on_sample") if variant[on])


def _change_colour(shopper: Shopper) -> None:
    _ok(shopper.post("/shopper/open"), 204)
    page = _ok(shopper.get("/shopper/order"))
    other = page["options"][1]["variant_id"]
    assert _ok(shopper.answer("send", other))["resolution"] == "shopper_send"
    assert problem(shopper.answer("cancel")) == "order-already-resolved"


def _live_tryon(shopper: Shopper, stranger: Api | Remote, code: str, time) -> str:
    """With the catalogue's example shopper, so nobody's own photo is needed."""
    accepted = _ok(shopper.add_photo(catalog.load().people["sample"].data, access_code=code), 202)
    done = shopper.wait_for(accepted["tryon"], time)
    assert done["status"] == "ready", done
    picture = done["image"]["url"]
    assert stranger.get(picture).status_code == 200, "the link to the result does not open"
    _ok(shopper.delete("/shopper/photo"), 204)
    assert stranger.get(picture).status_code == 404, "the result still opens after the photo was deleted"
    seconds = done["elapsed_ms"] / 1000
    return f"live try-on: {done['verdict']}, colour off by {done['drift_de00']}, {seconds:.0f} s; photo deleted again"
