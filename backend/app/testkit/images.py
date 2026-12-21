"""Pictures drawn by code: stand-ins for the catalogue and fixtures for tests. No real person, product or brand.

`uv run python -m app.testkit.images` draws every catalogue picture that is still missing."""

import io
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SIZE = (900, 1200)
BACKDROP = "#F1EFEB"
PLACEHOLDER = b"PLACEHOLDER"  # stored as the JPEG comment, so a release check can find what is not real yet

# Left half of each outline in hundredths of the picture, from the neck down; the right half mirrors it.
SHAPES = {
    "kurta": [(43, 14), (31, 18), (14, 56), (21, 59), (32, 36), (27, 90), (50, 90)],
    "tee": [(42, 18), (28, 22), (13, 38), (22, 44), (29, 37), (29, 82), (50, 82)],
    "dress": [(43, 10), (34, 13), (24, 24), (31, 28), (34, 25), (36, 44), (16, 92), (50, 92)],
    "pullover": [(42, 18), (28, 23), (10, 72), (20, 75), (29, 42), (28, 80), (50, 80)],
}


def _outline(shape: str, box: tuple[float, float, float, float]) -> list[tuple[float, float]]:
    left = SHAPES[shape]
    whole = left + [(100 - x, y) for x, y in reversed(left)]
    x0, y0, x1, y1 = box
    return [(x0 + (x1 - x0) * x / 100, y0 + (y1 - y0) * y / 100) for x, y in whole]


def _caption(im: Image.Image, text: str) -> Image.Image:
    if text:
        draw, font = ImageDraw.Draw(im), ImageFont.load_default(size=im.width // 18)
        draw.text((im.width / 2, im.height * 0.96), text, font=font, fill="#555555", anchor="mm")
    return im


def garment(color: str, shape: str = "kurta", text: str = "") -> Image.Image:
    im = Image.new("RGB", SIZE, BACKDROP)
    ImageDraw.Draw(im).polygon(_outline(shape, (0, 0, *SIZE)), fill=color)
    return _caption(im, text)


def person(skin: str = "#B98A68", text: str = "", size: tuple[int, int] = SIZE) -> Image.Image:
    im = Image.new("RGB", SIZE, "#DDE3E6")
    draw = ImageDraw.Draw(im)
    draw.ellipse((375, 60, 525, 240), fill=skin)
    draw.rectangle((420, 220, 480, 290), fill=skin)
    left = [(330, 280), (210, 700), (260, 715), (340, 420), (340, 1130)]
    draw.polygon(left + [(900 - x, y) for x, y in reversed(left)], fill="#9AA0A3")
    return _caption(im, text).resize(size)


def worn(who: Image.Image, color: str, shape: str = "kurta") -> Image.Image:
    """The same person in the same pose, with the garment drawn over the body."""
    im = who.copy()
    w, h = im.size
    ImageDraw.Draw(im).polygon(_outline(shape, (w * 0.1, h * 0.13, w * 0.9, h * 0.9)), fill=color)
    return im


def jpeg(im: Image.Image, **options) -> bytes:
    out = io.BytesIO()
    im.save(out, "JPEG", **{"quality": 90, **options})
    return out.getvalue()


def png(im: Image.Image, **options) -> bytes:
    out = io.BytesIO()
    im.save(out, "PNG", **options)
    return out.getvalue()


def fill_catalogue(folder: Path) -> list[str]:
    """Draw what catalog.json names and data/images does not have. Never replaces a file."""
    book = json.loads((folder / "catalog.json").read_text(encoding="utf-8"))
    wanted = {
        v["garment"]: garment(v["color_hex"], p["id"], "PLACEHOLDER") for p in book["products"] for v in p["variants"]
    }
    wanted[book["people"]["model"]] = person("#B98A68", "PLACEHOLDER MODEL")
    wanted[book["people"]["sample"]] = person("#8A5A3C", "PLACEHOLDER SHOPPER")
    (folder / "images").mkdir(exist_ok=True)
    missing = {name: im for name, im in wanted.items() if not (folder / "images" / name).exists()}
    for name, im in missing.items():
        (folder / "images" / name).write_bytes(jpeg(im, quality=85, comment=PLACEHOLDER))
    return sorted(missing)


if __name__ == "__main__":
    drawn = fill_catalogue(Path(__file__).resolve().parents[1] / "catalog" / "data")
    print("Drawn: " + ", ".join(drawn) if drawn else "Nothing is missing.")
