"""The walk must find what is wrong with a deployment, so here are some that are."""

import os
import subprocess
import sys
from pathlib import Path
from threading import Thread
from time import sleep

import httpx2
import pytest
import uvicorn

from app import bootstrap
from app.testkit import db as testdb
from app.testkit import walk
from app.testkit.app import CODE, Api, Remote

SMOKE = Path(__file__).resolve().parents[2] / "cmd" / "smoke.py"
PROXY, CRON = "p" * 32, "c" * 32


@pytest.fixture
def hosted(database, settings) -> None:
    settings(hosted=True, hmac_secret="h" * 32, proxy_secret=PROXY, cron_secret=CRON, clothsy_mode="off")
    settings(public_app_url="https://shop.example")


@pytest.fixture
def visit(hosted, settings, time):
    """Walk through an app that is configured like a hosted one, except for what is `wrong`."""

    def run(code: str = "", **wrong) -> list[str]:
        settings(**wrong)
        app = bootstrap.create_app()
        site = Api(app, base_url="https://api.example", headers={"X-Proxy-Secret": PROXY})
        return list(walk.through(site, Api(app, base_url="https://api.example"), CRON, code, time))

    return run


def test_nothing_is_wrong_with_a_good_one(visit):
    lines = visit()
    assert [line.partition(":")[0] for line in lines] == [
        "health",
        "access",
        "pictures",
        "stores",
        "order",
        "sweep",
        "numbers",
    ]
    assert "#" not in "".join(lines)  # what follows it in a shopper's link opens her order


def test_recorded_tryons_are_opened_too(visit, shelf):
    shelf.record("kurta-teal")
    shelf.record("kurta-teal", "sample")
    assert "pictures: all 10 open" in visit()


@pytest.mark.parametrize(
    ("wrong", "found"),
    [
        ({"database_url": "postgresql://postgres:postgres@127.0.0.1:1/none"}, "database-unavailable"),
        ({"proxy_secret": "", "hosted": False}, "anyone may call"),
        ({"proxy_secret": "another-secret-than-the-frontend-has"}, "direct-access"),
        ({"hosted": False}, "/docs"),
        ({"cron_secret": "another-secret-than-the-scheduler-has"}, "unauthorized"),
        ({"public_app_url": "http://localhost:3000"}, "http://localhost:3000"),
    ],
)
def test_it_stops_at_what_is_wrong_and_names_it(visit, monkeypatch, wrong, found):
    monkeypatch.setattr("app.platform.db.HEALTH_TIMEOUT_S", 0.3)
    with pytest.raises(AssertionError) as stopped:
        visit(**wrong)
    assert found in str(stopped.value)


def test_with_the_code_it_makes_one_real_tryon_and_deletes_the_photo(clothsy, visit, shelf):
    lines = visit(CODE, clothsy_mode="live")
    [line] = [line for line in lines if line.startswith("live try-on: match, colour off by ")]
    assert " s; " in line
    assert lines[-1].startswith("numbers: 1 try-ons")
    assert (clothsy.count("start"), testdb.rows("SELECT id FROM image")) == (1, [])


@pytest.mark.parametrize(
    ("code", "outcome", "found"), [("wrong-code", "success", "access-code-invalid"), (CODE, "failed", "engine-failed")]
)
def test_a_live_tryon_that_does_not_work_is_named(clothsy, visit, code, outcome, found):
    clothsy.outcome = outcome
    with pytest.raises(AssertionError) as stopped:
        visit(code, clothsy_mode="live")
    assert found in str(stopped.value)


def test_another_page_at_that_address_is_shown(time):
    login = httpx2.MockTransport(lambda _: httpx2.Response(401, text="Log in to Vercel"))
    client = Remote(base_url="https://api.example", transport=login)
    with pytest.raises(AssertionError, match=r"401.*Log in to Vercel"):
        next(walk.through(client, client, CRON, "", time))


def smoke(*args: str, **env: str) -> subprocess.CompletedProcess:
    env = {**os.environ, "PROXY_SECRET": PROXY, "CRON_SECRET": CRON, **env}
    return subprocess.run([sys.executable, SMOKE, *args], capture_output=True, text=True, env=env, timeout=60)


def test_the_command_walks_through_a_running_service(hosted):
    server = uvicorn.Server(uvicorn.Config(bootstrap.create_app(), port=0, log_config=None))
    thread = Thread(target=server.run)
    thread.start()
    try:
        while not server.started:
            assert thread.is_alive(), "the server did not start"
            sleep(0.01)
        port = server.servers[0].sockets[0].getsockname()[1]
        good, bad = smoke(f"http://127.0.0.1:{port}"), smoke(f"http://127.0.0.1:{port}", CRON_SECRET="wrong")
    finally:
        server.should_exit = True
        thread.join()
    assert (good.returncode, good.stderr, good.stdout.count("ok   ")) == (0, "", 7)
    assert (bad.returncode, bad.stdout.count("ok   ")) == (1, 5)
    assert "FAIL" in bad.stderr
    assert "Traceback" not in bad.stderr


@pytest.mark.parametrize(
    ("args", "words"),
    [
        (["http://shop.example"], "https"),  # the secrets would be readable on the way
        (["http://127.0.0.1:1"], "FAIL"),
        (["http://127.0.0.1:1", "--live"], "LIVE_ACCESS_CODE"),
    ],
)
def test_the_command_says_why_it_cannot_start(args, words):
    out = smoke(*args, LIVE_ACCESS_CODE="")
    assert out.returncode != 0
    assert words in out.stderr
    assert "Traceback" not in out.stderr
