"""One small connection pool. `with db.tx() as c:` is one transaction."""

from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager
from threading import Lock
from typing import Any

from psycopg import Connection, sql
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.platform import config

WAIT_S = 15.0  # long enough for a sleeping Neon database to wake up
HEALTH_TIMEOUT_S = 10.0

_pool: ConnectionPool | None = None
_lock = Lock()


def _open() -> ConnectionPool:
    global _pool
    url = config.current().database_url
    with _lock:
        if _pool is None or _pool.conninfo != url:
            if _pool is not None:
                _pool.close()
            _pool = ConnectionPool(
                url,
                min_size=0,
                max_size=5,
                max_idle=30,
                timeout=WAIT_S,
                check=ConnectionPool.check_connection,
                # Behind PgBouncer a prepared statement may land on another server connection.
                kwargs={"prepare_threshold": None, "row_factory": dict_row},
                open=True,
            )
        return _pool


def close() -> None:
    global _pool
    with _lock:
        if _pool is not None:
            _pool.close()
            _pool = None


@contextmanager
def tx(wait_s: float | None = None) -> Iterator[Connection]:
    with _open().connection(timeout=wait_s) as c:
        # Not connection options: the pooler refuses that startup parameter.
        c.execute("SET LOCAL statement_timeout = '5s'; SET LOCAL timezone = 'UTC'")
        yield c


def insert(c: Connection, table: str, rows: Sequence[Mapping[str, Any]]) -> None:
    """Insert rows that share the same columns with one statement."""
    names = list(rows[0])
    one = sql.SQL("({})").format(sql.SQL(", ").join([sql.Placeholder()] * len(names)))
    query = sql.SQL("INSERT INTO {} ({}) VALUES {}").format(
        sql.Identifier(table), sql.SQL(", ").join(map(sql.Identifier, names)), sql.SQL(", ").join([one] * len(rows))
    )
    c.execute(query, [row[name] for row in rows for name in names])
