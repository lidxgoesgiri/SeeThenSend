"""The demo store's shelf: catalog.json, the recorded try-ons in renders.json, and their pictures.

Read and checked once, so a missing or changed file stops the start instead of breaking a page later."""

import hashlib
import io
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass, field
from functools import cache
from pathlib import Path
from typing import Annotated, Literal

from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from app.catalog.model import SET_ASIDE, ImageRef, Picture, Render
from app.platform import config

FOLDER = Path(__file__).with_name("data")
PLACEHOLDER = b"PLACEHOLDER"  # the comment inside a drawn stand-in
CLOTHSY_TITLE_MAX = 120
_WEARING = {"model": "a model", "sample": "an example shopper"}

Id = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=40)]
FileName = Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9.-]*\.(jpg|png)$", max_length=80)]


class _Entry(BaseModel):
    model_config = ConfigDict(extra="forbid")


class _Variant(_Entry):
    id: Id
    color_name: str
    color_hex: str = Field(pattern=r"^#[0-9A-F]{6}$")
    in_stock: bool
    garment: FileName
    garment_ai_generated: bool


class _Product(_Entry):
    id: Id
    title: str = Field(min_length=2)
    clothsy_title: str
    price_inr: int = Field(gt=0)
    variants: list[_Variant] = Field(min_length=2, max_length=2)


class _People(_Entry):
    model: FileName
    sample: FileName


class _Book(_Entry):
    store_name: str
    products: list[_Product] = Field(min_length=4, max_length=4)
    people: _People
    experiment_variants: list[Id]


_RENDERS = TypeAdapter(dict[str, Render])


@dataclass(frozen=True)
class File:
    name: str
    data: bytes = field(repr=False)
    mime: str
    width: int
    height: int
    sha256: str


@dataclass(frozen=True)
class Item:
    """One colour of one product."""

    id: str
    color_name: str
    color_hex: str
    in_stock: bool
    product_id: str
    title: str
    price_inr: int
    phrase: str
    clothsy_title: str
    garment_file: File
    garment: Picture
    on_model: Picture | None
    on_sample: Picture | None

    @property
    def best(self) -> Picture:
        """The best picture that shows nobody's own photo."""
        return self.on_model or self.garment


@dataclass(frozen=True)
class Stock:
    store_name: str
    items: dict[str, Item]  # by variant id, in the order of the catalogue
    files: dict[str, File]  # every picture that may be served, by file name
    people: dict[str, File]
    renders: dict[str, Render]  # by "<variant>--<person>"
    study: tuple[str, ...]

    def colours_of(self, product_id: str) -> list[Item]:
        return [i for i in self.items.values() if i.product_id == product_id]


def phrase(title: str, color_name: str) -> str:
    """The product inside a sentence: "festive cotton kurta in teal", but "A-line midi dress in teal"."""
    name = title[0].lower() + title[1:] if title[1].islower() else title
    return f"{name} in {color_name.lower()}"


@cache
def load() -> Stock:
    book = _Book.model_validate_json((FOLDER / "catalog.json").read_bytes())
    renders = _RENDERS.validate_json((FOLDER / "renders.json").read_bytes())
    ids = Counter(v.id for p in book.products for v in p.variants)
    ids.update(p.id for p in book.products)
    if repeated := [i for i, n in ids.items() if n > 1]:
        raise ValueError(f"catalog.json uses an id twice: {repeated}")

    names = [v.garment for p in book.products for v in p.variants] + [book.people.model, book.people.sample]
    files = {name: _read(name) for name in names}
    for key, render in renders.items():
        if render.status == "ready":
            files[render.file or ""] = _recorded(key, render)
        elif render.status == "failed" and not render.error_code:
            raise ValueError(f"{key} in renders.json failed without a reason")

    items = {v.id: _item(p, v, files, renders) for p in book.products for v in p.variants}
    known = {f"{variant}--{person}" for variant in items for person in _WEARING}
    if strangers := set(renders) - known:
        raise ValueError(f"renders.json has entries for nothing in the catalogue: {sorted(strangers)}")
    study = tuple(book.experiment_variants)
    if len(set(study)) != len(study) or set(study) - set(items):
        raise ValueError(f"experiment_variants must name different colours of the catalogue: {study}")
    people = {"model": files[book.people.model], "sample": files[book.people.sample]}
    return Stock(book.store_name, items, files, people, renders, study)


def placeholders() -> list[str]:
    """The pictures that only stand in for real ones. A release must not hold any."""
    return sorted(f.name for f in load().files.values() if PLACEHOLDER in f.data)


def record(name: str, render: Render, picture: bytes = b"") -> None:
    """Write one entry of renders.json, after its picture. The file is replaced as a whole and never half written."""
    if picture and render.file:
        (FOLDER / "images" / render.file).write_bytes(picture)
    new = FOLDER / "renders.json.new"
    new.write_bytes(_RENDERS.dump_json({**load().renders, name: render}, indent=2, exclude_defaults=True) + b"\n")
    new.replace(FOLDER / "renders.json")
    load.cache_clear()


def _read(name: str) -> File:
    data = (FOLDER / "images" / name).read_bytes()
    with Image.open(io.BytesIO(data)) as im:
        mime, (width, height) = Image.MIME[im.format or ""], im.size
    return File(name, data, mime, width, height, hashlib.sha256(data).hexdigest())


def _recorded(key: str, render: Render) -> File:
    """The evidence rests on these pictures, so each must still be the one that was measured."""
    if not (render.file and render.verdict and render.rendered_at and render.latency_ms is not None):
        raise ValueError(f"{key} in renders.json is ready but incomplete")
    found = _read(render.file)
    if (found.sha256, found.width, found.height) != (render.sha256, render.width, render.height):
        raise ValueError(f"{key} in renders.json does not describe {render.file} any more")
    return found


def _item(p: _Product, v: _Variant, files: Mapping[str, File], renders: Mapping[str, Render]) -> Item:
    words, engine_title = phrase(p.title, v.color_name), f"{p.clothsy_title}, {v.color_name}"
    if len(engine_title) > CLOTHSY_TITLE_MAX:
        raise ValueError(f"clothsy_title of {v.id} is longer than {CLOTHSY_TITLE_MAX} characters")
    alt = f"AI-generated picture: {words}" if v.garment_ai_generated else f"{p.title} in {v.color_name.lower()}"
    garment = files[v.garment]

    def worn(person: Literal["model", "sample"]) -> Picture | None:
        render = renders.get(f"{v.id}--{person}")
        if render is None or render.status != "ready" or render.verdict in SET_ASIDE:
            return None
        ref = image_ref(files[render.file or ""], f"AI-generated try-on: {_WEARING[person]} wearing the {words}", True)
        return Picture(
            kind="on_model" if person == "model" else "on_sample",
            image=ref,
            note="color_unchecked" if render.verdict == "unmeasured" else None,
            recorded_at=render.rendered_at,
        )

    return Item(
        id=v.id,
        color_name=v.color_name,
        color_hex=v.color_hex,
        in_stock=v.in_stock,
        product_id=p.id,
        title=p.title,
        price_inr=p.price_inr,
        phrase=words,
        clothsy_title=engine_title,
        garment_file=garment,
        garment=Picture(kind="garment", image=image_ref(garment, alt, v.garment_ai_generated)),
        on_model=worn("model"),
        on_sample=worn("sample"),
    )


def image_ref(f: File, alt: str, ai_generated: bool) -> ImageRef:
    url = f"{config.API}/catalog/images/{f.name}?v={f.sha256[:8]}"
    return ImageRef(url=url, width=f.width, height=f.height, alt=alt, ai_generated=ai_generated)
