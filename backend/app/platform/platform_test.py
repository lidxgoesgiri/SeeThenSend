import json
import logging
import os
import shutil
import subprocess
import sys
from pathlib import Path
from uuid import UUID

import pytest

from app import bootstrap
from app.main import app as main_app
from app.platform import config, db, migrations, ratelimit, signing
from app.platform.apperr import ProblemError
from app.testkit import contract
from app.testkit import db as testdb
from app.testkit.app import Api, problem

GOOD = {
    "VERCEL": "1",
    "DATABASE_URL": "postgresql://user:db-password@db.example/sts",
    "HMAC_SECRET": "h" * 32,
    "CRON_SECRET": "c" * 16,
    "PUBLIC_APP_URL": "https://seethensend.example",
    "ALLOWED_ORIGINS": "https://seethensend.example",
    "CLOTHSY_MODE": "live",
    "CLOTHSY_API_KEY": "clothsy-key-value",
    "LIVE_ACCESS_CODE": "code-for-judges",
    "PROXY_SECRET": "p" * 32,
}


# --- a hosted app refuses to start half configured -------------------------------------------------------


def test_a_complete_hosted_configuration_starts():
    assert config.problems(config.load(GOOD)) == []


@pytest.mark.parametrize(
    ("change", "names"),
    [
        ({"HMAC_SECRET": "short-secret"}, "HMAC_SECRET"),
        ({"HMAC_SECRET": None}, "HMAC_SECRET"),
        ({"CRON_SECRET": "short"}, "CRON_SECRET"),
        ({"CRON_SECRET": None}, "CRON_SECRET"),
        ({"DATABASE_URL": None}, "DATABASE_URL"),
        ({"PUBLIC_APP_URL": None}, "PUBLIC_APP_URL"),
        ({"CLOTHSY_MODE": "mock"}, "CLOTHSY_MODE"),
        ({"CLOTHSY_MODE": None}, "CLOTHSY_MODE"),
        ({"CLOTHSY_MODE": "Live!"}, "CLOTHSY_MODE"),
        ({"CLOTHSY_API_KEY": None}, "CLOTHSY_API_KEY"),
        ({"LIVE_ACCESS_CODE": None}, "LIVE_ACCESS_CODE"),
        ({"LIVE_ACCESS_CODE": "short-code"}, "LIVE_ACCESS_CODE"),
        ({"LIVE_DAILY_CAP": "many"}, "LIVE_DAILY_CAP"),
        ({"LIVE_RESERVED_CREDITS": "-1"}, "LIVE_RESERVED_CREDITS"),
        ({"PROXY_SECRET": "short-proxy"}, "PROXY_SECRET"),
        ({"PROXY_SECRET": None}, "PROXY_SECRET"),
    ],
)
def test_a_hosted_app_refuses_to_start_and_names_the_variable_not_its_value(monkeypatch, change, names):
    env = {k: v for k, v in {**GOOD, **change}.items() if v is not None}
    for key in [*GOOD, "LIVE_DAILY_CAP", "LIVE_RESERVED_CREDITS"]:
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setattr(config, "_active", None)
    with pytest.raises(RuntimeError) as err:
        bootstrap.create_app()
    assert names in str(err.value)
    secrets = [v for k, v in env.items() if k not in ("VERCEL", "CLOTHSY_MODE")]
    assert not [v for v in secrets if v in str(err.value)]


def test_turning_the_engine_off_needs_no_key_or_code():
    env = {k: v for k, v in GOOD.items() if k not in ("CLOTHSY_API_KEY", "LIVE_ACCESS_CODE")}
    assert config.problems(config.load({**env, "CLOTHSY_MODE": "off"})) == []


def test_settings_do_not_print_their_secrets():
    shown = repr(config.load(GOOD))
    assert not [k for k in ("HMAC_SECRET", "CRON_SECRET", "CLOTHSY_API_KEY", "PROXY_SECRET") if GOOD[k] in shown]
    assert "db-password" not in shown
    assert GOOD["LIVE_ACCESS_CODE"] not in shown


def test_what_is_uploaded_is_enough_to_start_and_nothing_more(tmp_path):
    backend, copy = Path(__file__).resolve().parents[2], tmp_path / "copy"
    git = ["git", f"--git-dir={tmp_path / 'git'}", f"--work-tree={backend}"]  # it reads such a list the same way
    subprocess.run([*git, "init", "-q"], check=True)
    listing = [*git, "ls-files", "--others", f"--exclude-from={backend / '.vercelignore'}"]
    names = subprocess.run(listing, cwd=backend, check=True, capture_output=True, text=True).stdout.split()
    assert {n for n in names if "/" not in n} == {".python-version", "pyproject.toml", "uv.lock", "vercel.json"}
    assert {n.partition("/")[0] for n in names if "/" in n} == {"app"}
    assert not [n for n in names if "test" in n or "__pycache__" in n]
    for name in names:
        (copy / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(backend / name, copy / name)
    only_for_tests = ["pytest", "hypothesis", "yaml", "jsonschema", "uvicorn"]
    start = f"import sys, app.main; print(app.main.__file__, [m for m in {only_for_tests} if m in sys.modules])"
    env = {**{k: v for k, v in os.environ.items() if k != "PYTHONPATH"}, **GOOD}
    out = subprocess.run([sys.executable, "-c", start], cwd=copy, capture_output=True, text=True, env=env, timeout=60)
    assert out.stdout.strip() == f"{copy / 'app' / 'main.py'} []", out.stderr


# --- health, contract and errors --------------------------------------------------------------------------------


def test_health_reports_the_database(api, settings):
    settings(clothsy_mode="off")
    assert api.get("/health").json() == {
        "status": "ok",
        "version": config.VERSION,
        "database": "ok",
        "live_tryon": "off",
    }


def test_health_answers_503_when_the_database_is_down(api, settings, monkeypatch):
    monkeypatch.setattr(db, "HEALTH_TIMEOUT_S", 0.3)
    settings(database_url="postgresql://postgres:postgres@localhost:1/none")
    assert problem(api.get("/health")) == "database-unavailable"


def test_the_contract_names_exactly_what_is_served():
    served = {(method.upper(), path) for path, item in main_app.openapi()["paths"].items() for method in item}
    assert served == contract.operations()


def test_unexpected_errors_are_generic_outside_and_traced_inside(api, monkeypatch, caplog):
    def boom():
        raise RuntimeError("internal-detail")

    monkeypatch.setattr("app.platform.api.database_ok", boom)
    with caplog.at_level(logging.INFO, "seethensend"):
        r = api.get("/health")
    body = r.json()
    assert (r.status_code, problem(r), body["request_id"]) == (500, "internal", r.headers["x-request-id"])
    assert "internal-detail" not in r.text
    assert "RuntimeError" in caplog.text


def test_unknown_paths_answer_a_problem(api):
    assert problem(api.get("/nope")) == "not-found"


def test_documentation_pages_are_off_when_hosted(database, monkeypatch):
    monkeypatch.setattr(config, "_active", config.load({**GOOD, "DATABASE_URL": testdb.URL}))
    hosted = Api(bootstrap.create_app(), headers={"X-Proxy-Secret": GOOD["PROXY_SECRET"]})
    assert [hosted.get(f"http://testserver/{p}").status_code for p in ("docs", "redoc", "openapi.json")] == [404] * 3


# --- only the frontend may call --------------------------------------------------------------------------


def test_without_the_proxy_secret_only_exempt_paths_answer(api, settings):
    settings(proxy_secret="s" * 32)
    assert problem(api.get("/nope")) == "direct-access"
    assert problem(api.get("/nope", headers={"X-Proxy-Secret": "wrong"})) == "direct-access"
    assert problem(api.get("/nope", headers={"X-Proxy-Secret": "s" * 32})) == "not-found"
    assert api.get("/health").status_code == 200
    assert problem(api.get("/evidence/tryons")) == "direct-access"
    assert api.get("/evidence/tryons", headers={"X-Proxy-Secret": "s" * 32}).status_code == 200
    assert problem(api.get("/internal/sweep")) == "unauthorized"  # the scheduler has a secret of its own
    # Browsers load pictures without the header, so these must get past it.
    assert problem(api.get(f"/images/{UUID(int=0)}?exp=1&sig=1")) == "not-found"
    assert problem(api.get("/catalog/images/nope.jpg")) == "not-found"


def test_the_visitor_address_is_only_believed_with_the_secret(api, settings, monkeypatch):
    monkeypatch.setattr(config, "WORKSPACES_PER_VISITOR_HOUR", 2)
    settings(proxy_secret="s" * 32)
    headers = {"X-Proxy-Secret": "s" * 32, "X-Client-Ip": "203.0.113.7"}
    for _ in range(2):
        assert api.post("/workspaces", headers=headers).status_code == 201
    blocked = api.post("/workspaces", headers=headers)
    assert (problem(blocked), blocked.json()["detail"]) == ("rate-limited", "Please try again in 60 minutes.")
    assert int(blocked.headers["retry-after"]) == blocked.json()["retry_after"] > 0
    assert api.post("/workspaces", headers={**headers, "X-Client-Ip": "203.0.113.8"}).status_code == 201


def test_visitor_limits_are_off_without_a_proxy_secret(api, monkeypatch):
    monkeypatch.setattr(config, "WORKSPACES_PER_VISITOR_HOUR", 2)
    for _ in range(3):
        assert api.post("/workspaces", headers={"X-Client-Ip": "203.0.113.7"}).status_code == 201


# --- tokens ------------------------------------------------------------------------------------------------------


def test_a_token_opens_only_what_it_was_made_for():
    token = signing.token("order", signing.new_id())
    assert signing.read("order", token)
    assert signing.read("workspace", token) is None


def test_every_changed_character_breaks_a_token():
    token = signing.token("order", signing.new_id())
    assert len(token) == 45
    for i, ch in enumerate(token):
        other = "A" if ch != "A" else "B"
        assert signing.read("order", token[:i] + other + token[i + 1 :]) is None
    # The last character of 16 base64url bytes carries unused bits; variants that decode the same must fail too.
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    for position in (21, 44):
        variants = [token[:position] + c + token[position + 1 :] for c in alphabet if c != token[position]]
        assert not [v for v in variants if signing.read("order", v)]


@pytest.mark.parametrize("bad", ["", ".", "a.b", "é.é", "A" * 45, "A" * 5000, "\x00"])
def test_garbage_tokens_are_refused_quietly(bad):
    assert signing.read("order", bad) is None


@pytest.mark.parametrize("wrong", ["exp=&sig=", "exp=soon&sig=a", "exp=-1&sig=a", "exp=9999999999&sig=é"])
def test_garbage_picture_links_open_nothing(api, wrong):
    assert problem(api.get(f"/images/{UUID(int=0)}?{wrong}")) == "not-found"


# --- limits in memory --------------------------------------------------------------------------------------------


def test_the_window_slides(time):
    for _ in range(3):
        ratelimit.hit("t", "k", 3, 60)
        time.forward(seconds=10)
    with pytest.raises(ProblemError) as refused:
        ratelimit.hit("t", "k", 3, 60)
    ratelimit.hit("t", "someone-else", 3, 60)
    time.forward(seconds=refused.value.extra["retry_after"])
    ratelimit.hit("t", "k", 3, 60)
    with pytest.raises(ProblemError):  # only the first of the three is a minute old
        ratelimit.hit("t", "k", 3, 60)


def test_among_very_many_visitors_only_the_old_ones_are_forgotten(time, monkeypatch):
    monkeypatch.setattr(ratelimit, "_MAX_KEYS", 2)
    ratelimit.hit("t", "old", 1)
    time.forward(minutes=30)
    ratelimit.hit("t", "recent", 1)
    time.forward(minutes=31)
    for someone in "abc":
        ratelimit.hit("t", someone, 1)
    with pytest.raises(ProblemError):
        ratelimit.hit("t", "recent", 1)
    assert ("t", "old") not in ratelimit._hits


# --- migrations ------------------------------------------------------------------------------------------


def test_times_are_utc_wherever_the_database_server_is(api):
    with db.tx() as c:
        assert c.execute("SHOW timezone").fetchone() == {"TimeZone": "UTC"}


def test_migrating_twice_changes_nothing(database):
    before = testdb.rows("SELECT version, applied_at FROM schema_migration")
    assert migrations.run(testdb.URL) == []
    assert testdb.rows("SELECT version, applied_at FROM schema_migration") == before
    assert [r["version"] for r in before] == ["0001_init", "0002_shortened"]


def test_the_migrate_command_runs_by_itself(database):
    script = Path(__file__).resolve().parents[2] / "cmd" / "migrate.py"
    env = {**os.environ, "DATABASE_URL_UNPOOLED": testdb.URL}
    out = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, env=env, timeout=60)
    assert (out.returncode, out.stdout.strip()) == (0, "Nothing to apply."), out.stderr


# --- logs --------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("host", ["", "logging.basicConfig(format='%(message)s', stream=sys.stdout); "])
def test_every_log_line_is_written_once(host):
    """Vercel gives the root logger a handler before it imports the app, uvicorn does not."""
    start = f"import logging, sys; {host}from app.platform import middleware; middleware.event('probe')"
    backend = Path(__file__).resolve().parents[2]
    out = subprocess.run([sys.executable, "-c", start], cwd=backend, capture_output=True, text=True, timeout=60)
    assert (out.stdout + out.stderr).splitlines() == ['{"event": "probe"}']


def test_one_json_line_per_request_names_the_route_not_the_address(api, caplog):
    with caplog.at_level(logging.INFO, "seethensend"):
        api.get("/health?sig=private-signature")
    line = json.loads(caplog.records[-1].message)
    assert line["route"] == "GET /api/v1/health"
    assert (line["status"], set(line)) == (200, {"request_id", "route", "status", "duration_ms"})
    assert "private-signature" not in caplog.text
