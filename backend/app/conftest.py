import shutil
from datetime import UTC, datetime, timedelta

import pytest

from app.catalog import service as catalog
from app.platform import clock, config, db, ratelimit
from app.platform import clothsy as engines
from app.testkit import db as testdb
from app.testkit import fake_clothsy
from app.testkit.app import CODE, Api, Shopper, Store
from app.testkit.shelf import Shelf

NOON = datetime(2026, 12, 23, 12, 0, tzinfo=UTC)


class Time:
    """The only clock the application sees during a test."""

    def __init__(self):
        self.now = NOON

    def forward(self, **kw) -> datetime:
        self.now += timedelta(**kw)
        return self.now


@pytest.fixture(autouse=True)
def time(monkeypatch) -> Time:
    t = Time()
    monkeypatch.setattr(clock, "now", lambda: t.now)
    return t


@pytest.fixture(autouse=True)
def settings(monkeypatch):
    """Call `settings(clothsy_mode="live")` to change what the application is configured with."""
    ratelimit.reset()

    def change(**kw) -> config.Settings:
        monkeypatch.setattr(config, "_active", config.replace(config.current(), **kw))
        return config.current()

    monkeypatch.setattr(config, "_active", config.load({"DATABASE_URL": testdb.URL}))
    return change


@pytest.fixture
def database(settings):
    testdb.empty()
    yield testdb


@pytest.fixture(scope="session", autouse=True)
def _close_pool():
    yield
    db.close()
    testdb.close()


@pytest.fixture
def api(database) -> Api:
    from app.main import app

    return Api(app)


@pytest.fixture
def store(api) -> Store:
    """A fresh demo store with its six example orders in `store.orders`."""
    return Store(api)


@pytest.fixture
def clothsy(settings, monkeypatch) -> fake_clothsy.FakeClothsy:
    """Live try-ons: the real client talks to a stand-in for the service."""
    fake = fake_clothsy.FakeClothsy()
    settings(clothsy_mode="live", clothsy_api_key=fake_clothsy.KEY, live_access_code=CODE)
    monkeypatch.setattr(engines, "_client", lambda key: engines.Client(key, fake.transport))
    yield fake
    assert fake.broken_rules == []


@pytest.fixture
def shopper(clothsy, store) -> Shopper:
    """The shopper of a new order for the teal kurta, while live try-ons are on."""
    return store.shopper(store.place("kurta-teal"))


@pytest.fixture
def shelf(tmp_path, monkeypatch) -> Shelf:
    """The catalogue without recorded try-ons, for this test alone."""
    folder = shutil.copytree(catalog.FOLDER, tmp_path / "data")
    (folder / "renders.json").write_text("{}", encoding="utf-8")
    monkeypatch.setattr(catalog, "FOLDER", folder)
    catalog.load.cache_clear()
    yield Shelf(folder)
    catalog.load.cache_clear()
