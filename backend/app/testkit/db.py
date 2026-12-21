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


def empty() -> None:
    prepare()
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute(
            "TRUNCATE workspace, orders, order_event, image, tryon, tryon_metric, engine_state, clothsy_upload,"
            " experiment_session, experiment_answer RESTART IDENTITY"
        )


def rows(query: str, *params) -> list[dict]:
    with psycopg.connect(URL, autocommit=True, row_factory=psycopg.rows.dict_row) as c:
        cur = c.execute(query, params)
        return cur.fetchall() if cur.description else []


def one(query: str, *params) -> dict:
    found = rows(query, *params)
    assert len(found) == 1, f"expected one row, got {len(found)}"
    return found[0]
