"""Apply migrations/*.sql in order, each in its own transaction, one process at a time."""

from pathlib import Path

import psycopg

FOLDER = Path(__file__).resolve().parents[2] / "migrations"
_LOCK = 727273


def run(url: str) -> list[str]:
    """Apply what is missing and return its names."""
    applied = []
    with psycopg.connect(url, autocommit=True, prepare_threshold=None) as c:
        c.execute("SELECT pg_advisory_lock(%s)", (_LOCK,))
        c.execute(
            "CREATE TABLE IF NOT EXISTS schema_migration"
            " (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
        )
        done = {row[0] for row in c.execute("SELECT version FROM schema_migration")}
        for file in sorted(FOLDER.glob("*.sql")):
            if file.stem in done:
                continue
            with c.transaction():
                c.execute(file.read_bytes())
                c.execute("INSERT INTO schema_migration (version) VALUES (%s)", (file.stem,))
            applied.append(file.stem)
    return applied
