"""A copy of the catalogue that one test may change."""

import hashlib
import json
from pathlib import Path

from app.catalog import service as catalog
from app.testkit import images


class Shelf:
    def __init__(self, folder: Path):
        self.folder = folder

    def change(self, name: str, edit) -> None:
        """Rewrite catalog.json or renders.json; the next request sees it."""
        path = self.folder / name
        content = json.loads(path.read_text(encoding="utf-8"))
        edit(content)
        path.write_text(json.dumps(content), encoding="utf-8")
        catalog.load.cache_clear()

    def sold_out(self, variant_id: str) -> None:
        def edit(book):
            for product in book["products"]:
                for variant in product["variants"]:
                    if variant["id"] == variant_id:
                        variant["in_stock"] = False

        self.change("catalog.json", edit)

    def record(self, variant_id: str, person: str = "model", verdict: str = "match", **fields) -> dict:
        """Pretend this try-on was rendered beforehand."""
        name = f"{variant_id}--{person}"
        picture = images.jpeg(images.worn(images.person(), "#444444"), comment=name.encode())
        (self.folder / "images" / f"{name}.jpg").write_bytes(picture)
        entry = {
            "status": "ready",
            "idempotency_key": f"cat-{name}-1",
            "attempt": 1,
            "input_sha256": "0" * 64,
            "clothsy_tryon_id": f"tryon-{name}",
            "file": f"{name}.jpg",
            "sha256": hashlib.sha256(picture).hexdigest(),
            "width": 900,
            "height": 1200,
            "verdict": verdict,
            "drift_de00": None if verdict == "unmeasured" else 14.2 if verdict == "shifted" else 3.1,
            "latency_ms": 21_000,
            "poll_gap_ms": 2_600,
            "rendered_at": "2026-12-22T10:00:00Z",
            **fields,
        }
        self.change("renders.json", lambda renders: renders.update({name: entry}))
        return entry
