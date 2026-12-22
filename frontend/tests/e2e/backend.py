"""The real backend for the browser tests: an empty database of its own, drawn try-ons instead of paid ones, and a shelf
where every recorded try-on exists, which also opens the study.
From backend/: `uv run python ../frontend/tests/e2e/backend.py PORT`."""

import hashlib
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "backend"))
os.environ["PYTEST_XDIST_WORKER"] = "e2e"  # the test database sts_test_e2e

import uvicorn

from app.catalog import service as catalog
from app.platform import middleware
from app.testkit import db, images
from app.testkit.shelf import Shelf

PEOPLE = {"model": "#B98A68", "sample": "#7A5238"}


def record_everything(folder: Path) -> None:
    shelf = Shelf(folder)
    recorded = []
    for product in json.loads((folder / "catalog.json").read_text(encoding="utf-8"))["products"]:
        for variant in product["variants"]:
            for person, skin in PEOPLE.items():
                picture = images.jpeg(images.worn(images.person(skin), variant["color_hex"], product["id"]))
                file = f"{variant['id']}-{person}.jpg"
                (folder / "images" / file).write_bytes(picture)
                shelf.record(variant["id"], person, file=file, sha256=hashlib.sha256(picture).hexdigest())
            recorded.append(variant["id"])
    shelf.change("catalog.json", lambda book: book.update(experiment_variants=recorded))


if __name__ == "__main__":
    middleware.log.setLevel("ERROR")  # not one line per request
    db.prepare()
    os.environ["DATABASE_URL"] = db.URL
    with tempfile.TemporaryDirectory() as scratch:
        catalog.FOLDER = Path(shutil.copytree(catalog.FOLDER, Path(scratch) / "data"))
        record_everything(catalog.FOLDER)
        # The default closes a connection after five quiet seconds, sometimes just as the frontend uses it again.
        uvicorn.run("app.main:app", port=int(sys.argv[1]), log_level="warning", timeout_keep_alive=300)
