"""uv run python cmd/migrate.py: bring the database up to date. Uses the direct URL, not the pooled one."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.platform import config, migrations

url = os.getenv("DATABASE_URL_UNPOOLED") or config.current().database_url
applied = migrations.run(url)
print("Applied: " + ", ".join(applied) if applied else "Nothing to apply.")
