"""A real Postgres for tests: migrated once, emptied before every test that uses it.

`pytest -n 4` runs four workers, and each makes a database of its own."""

import os
from collections.abc import Iterator
from contextlib import contextmanager
from functools import cache
from time import monotonic, sleep

import psycopg
from psycopg import sql

from app.platform import migrations

_SHARED = os.getenv("TEST_DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:5433/sts_test")
_WORKER = os.getenv("PYTEST_XDIST_WORKER", "")
URL = f"{_SHARED}_{_WORKER}" if _WORKER else _SHARED


@cache
def prepare() -> None:
    if _WORKER:
        with psycopg.connect(_SHARED, autocommit=True) as c:
            name = URL.rpartition("/")[2]
            if not c.execute("SELECT 1 FROM pg_database WHERE datname = %s", (name,)).fetchone():
                c.execute(sql.SQL("CREATE DATABASE {} TEMPLATE template0").format(sql.Identifier(name)))
    with psycopg.connect(URL, autocommit=True) as c:
        name = c.execute("SELECT current_database()").fetchone()[0]
        assert "test" in name, f"refusing to empty {name}: TEST_DATABASE_URL must name a test database"
        c.execute("DROP SCHEMA public CASCADE")
        c.execute("CREATE SCHEMA public")
    migrations.run(URL)


@cache
def _connection() -> psycopg.Connection:
    prepare()
    return psycopg.connect(URL, autocommit=True, row_factory=psycopg.rows.dict_row)


def close() -> None:
    if _connection.cache_info().currsize:
        _connection().close()
        _connection.cache_clear()


def empty() -> None:
    # Everything else hangs on these. DELETE, because TRUNCATE writes new files for every table and index.
    _connection().execute(
        "DELETE FROM workspace; DELETE FROM experiment_session; DELETE FROM tryon_metric;"
        " DELETE FROM engine_state; DELETE FROM clothsy_upload"
    )


def rows(query: str, *params) -> list[dict]:
    cur = _connection().execute(query, params or None)
    return cur.fetchall() if cur.description else []


@contextmanager
def meanwhile(change: str, *params) -> Iterator[None]:
    """Someone else has done this, but their transaction ends only after the block."""
    with psycopg.connect(URL) as c:
        c.execute(change, params or None)
        yield


def wait_until_blocked(requests: int = 1) -> None:
    """Return as soon as this many requests wait for a row that someone else has locked."""
    deadline = monotonic() + 5
    query = "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
    while len(rows(query)) < requests:
        assert monotonic() < deadline, "nobody waits for a lock"
        sleep(0.01)


def one(query: str, *params) -> dict:
    found = rows(query, *params)
    assert len(found) == 1, f"expected one row, got {len(found)}"
    return found[0]
