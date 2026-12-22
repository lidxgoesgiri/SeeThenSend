import io

import pytest
from PIL import Image

from app import bootstrap
from app.catalog import service as catalog
from app.testkit import images


def test_the_catalogue_offers_four_products_in_two_colours(api):
    body = api.get("/catalog").json()
    assert body["store_name"] == "Loom & Lane"
    assert [(p["id"], p["price_inr"], [v["color_name"] for v in p["variants"]]) for p in body["products"]] == [
        ("kurta", 1299, ["Teal", "Maroon"]),
        ("tee", 599, ["Rust", "Forest"]),
        ("dress", 1799, ["Mustard", "Cobalt"]),
        ("pullover", 1499, ["Plum", "Sage"]),
    ]


def test_every_picture_loads_with_the_size_it_claims_and_may_be_cached_forever(api, shelf):
    shelf.record("tee-rust")
    variants = [v for p in api.get("/catalog").json()["products"] for v in p["variants"]]
    refs = [v["garment"] for v in variants] + [v["on_model"]["image"] for v in variants if v["on_model"]]
    assert len(refs) == 9
    for ref in refs:
        r = api.get(ref["url"])
        assert (r.status_code, r.headers["cache-control"]) == (200, "public, max-age=31536000, immutable")
        assert Image.open(io.BytesIO(r.content)).size == (ref["width"], ref["height"])


@pytest.mark.parametrize(
    "name", ["nope.jpg", "catalog.json", "renders.json", "..%2Fcatalog.json", "%2e%2e", "KURTA-TEAL.JPG"]
)
def test_only_listed_pictures_are_served(api, name):
    assert api.get(f"/catalog/images/{name}").status_code == 404


def test_a_recorded_tryon_is_offered_only_when_colour_and_sleeves_held(api, shelf):
    shelf.record("kurta-teal", "model", "match")
    shelf.record("kurta-teal", "sample", "unmeasured")
    shelf.record("kurta-maroon", "model", "shifted")
    shelf.record("tee-rust", "model", status="failed", error_code="engine-failed", file=None, sha256=None, verdict=None)
    shelf.record("tee-forest", "model", status="pending", file=None, sha256=None, verdict=None, drift_de00=None)
    shelf.record("pullover-plum", "model", "shortened")
    kurta, tee, _, pullover = api.get("/catalog").json()["products"]
    teal, maroon = kurta["variants"]
    assert (teal["on_model"]["kind"], teal["on_model"]["note"]) == ("on_model", None)
    assert (teal["on_sample"]["kind"], teal["on_sample"]["note"]) == ("on_sample", "color_unchecked")
    assert (maroon["on_model"], tee["variants"][0]["on_model"], tee["variants"][1]["on_model"]) == (None, None, None)
    assert pullover["variants"][0]["on_model"] is None


def test_a_recorded_tryon_says_when_it_was_made(shopper, shelf, time):
    shelf.record("kurta-teal", rendered_at="2026-12-20T10:00:00Z")
    teal, maroon = shopper.page()["options"]
    assert (teal["picture"]["kind"], teal["picture"]["recorded_at"]) == ("on_model", "2026-12-20T10:00:00Z")
    assert (maroon["picture"]["kind"], maroon["picture"]["recorded_at"]) == ("garment", None)
    shopper.wait_for(shopper.add_photo().json()["tryon"], time)
    mine = shopper.page()["options"][0]["picture"]
    assert (mine["kind"], mine["recorded_at"]) == ("on_you", None)


def test_pictures_made_by_a_model_say_so(api, shelf):
    def edit(book):
        teal, maroon = book["products"][0]["variants"]
        teal["garment_ai_generated"], maroon["garment_ai_generated"] = False, True

    shelf.record("kurta-teal")
    shelf.change("catalog.json", edit)
    teal, maroon = api.get("/catalog").json()["products"][0]["variants"]
    assert teal["garment"] == {**teal["garment"], "alt": "Festive cotton kurta in teal", "ai_generated": False}
    assert teal["on_model"]["image"]["alt"] == "AI-generated try-on: a model wearing the festive cotton kurta in teal"
    assert teal["on_model"]["image"]["ai_generated"] is True
    assert maroon["garment"]["alt"] == "AI-generated picture: festive cotton kurta in maroon"
    assert maroon["garment"]["ai_generated"] is True


def test_placeholders_are_found(shelf):
    picture = shelf.folder / "images" / "tee-rust.jpg"
    picture.write_bytes(images.jpeg(images.garment("#B5532A", "tee")))
    catalog.load.cache_clear()
    assert "tee-rust.jpg" not in catalog.placeholders()
    picture.unlink()
    images.fill_catalogue(shelf.folder)
    catalog.load.cache_clear()
    assert "tee-rust.jpg" in catalog.placeholders()


@pytest.mark.release
def test_nothing_is_a_placeholder_any_more():
    assert catalog.placeholders() == []
    assert "Placeholder" not in (catalog.FOLDER / "CREDITS.md").read_text(encoding="utf-8")


def test_what_the_engine_is_told_names_the_colour_and_fits_its_limit():
    titles = [i.clothsy_title for i in catalog.load().items.values()]
    assert titles[0].endswith(", Teal")
    assert max(len(t) for t in titles) <= 120


def _drop(book):
    del book["products"][0]["variants"][0]


def _repeat(book):
    book["products"][1]["variants"][0]["id"] = "kurta-teal"


def _lose_picture(book):
    book["products"][0]["variants"][0]["garment"] = "missing.jpg"


def _unknown_study_item(book):
    book["experiment_variants"] = ["hat-red"]


def _typo(book):
    book["products"][0]["variants"][0]["instock"] = True


@pytest.mark.parametrize("damage", [_drop, _repeat, _lose_picture, _unknown_study_item, _typo])
def test_the_app_does_not_start_with_a_broken_catalogue(shelf, damage):
    shelf.change("catalog.json", damage)
    with pytest.raises((ValueError, OSError)):
        bootstrap.create_app()


@pytest.mark.parametrize("damage", [{"sha256": "f" * 64}, {"rendered_at": None}, {"status": "failed"}])
def test_the_app_does_not_start_when_a_recorded_tryon_is_not_what_was_measured(shelf, damage):
    shelf.record("kurta-teal", **damage)
    with pytest.raises(ValueError, match="kurta-teal--model"):
        bootstrap.create_app()
