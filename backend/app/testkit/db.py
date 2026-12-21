"""A real Postgres for tests: migrated once, emptied before every test that uses it."""

import os
from functools import cache

import psycopg

from app.platform import migrations

URL = os.getenv("TEST_DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:5433/sts_test")


@cache
def prepare() -> None:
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


def one(query: str, *params) -> dict:
    found = rows(query, *params)
    assert len(found) == 1, f"expected one row, got {len(found)}"
    return found[0]
