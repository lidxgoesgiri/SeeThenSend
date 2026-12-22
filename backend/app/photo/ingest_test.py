import hashlib
import io
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress
from threading import Barrier, BrokenBarrierError

import pytest
from PIL import Image

from app.photo.ingest import ingest
from app.platform import config
from app.platform.apperr import ProblemError
from app.testkit import images

SECRETS = (b"Exif", b"GPS", b"private note", b"ns.adobe.com", b"home address")


def opened(data: bytes) -> Image.Image:
    im = Image.open(io.BytesIO(data))
    im.load()
    return im


def refused(data: bytes) -> str:
    with pytest.raises(ProblemError) as err:
        ingest(data)
    return err.value.slug


def sideways_phone_photo() -> bytes:
    """3000 x 2000 as the sensor saw it, to be turned a quarter clockwise. The upright picture has a red top."""
    im = Image.new("RGB", (3000, 2000), "#3A6EA5")
    im.paste("#C81E1E", (0, 0, 600, 2000))
    exif = Image.Exif()
    exif[0x0112] = 6
    exif.get_ifd(0x8825)[1] = "N"
    exif.get_ifd(0x8825)[2] = (18.0, 31.0, 12.0)
    exif[0x010E] = "home address"
    return images.jpeg(im, exif=exif, comment=b"private note", xmp=b'<x:xmpmeta xmlns:x="adobe:ns:meta/"/>')


def test_a_phone_photo_is_stored_upright_small_and_without_metadata():
    original = sideways_phone_photo()
    assert all(s in original for s in SECRETS if s != b"GPS")
    photo = ingest(original)
    im = opened(photo.data)
    assert (im.format, im.mode, im.size) == ("JPEG", "RGB", (1067, 1600))
    assert (photo.width, photo.height, photo.sha256) == (*im.size, hashlib.sha256(photo.data).hexdigest())
    top, bottom = im.getpixel((533, 100)), im.getpixel((533, 1500))
    assert top[0] > 150 > bottom[0]
    assert not [s for s in SECRETS if s in photo.data]
    assert set(im.info) <= {"jfif", "jfif_version", "jfif_unit", "jfif_density"}


def test_the_same_file_always_gives_the_same_photo():
    original = sideways_phone_photo()
    assert ingest(original) == ingest(original)


@pytest.mark.parametrize("kind", ["PNG", "WEBP"])
def test_transparent_parts_become_white(kind):
    im = Image.new("RGBA", (600, 800), (0, 0, 0, 0))
    im.paste((20, 90, 100, 255), (200, 200, 400, 600))
    out = io.BytesIO()
    im.save(out, kind)
    stored = opened(ingest(out.getvalue()).data)
    assert min(stored.getpixel((20, 20))) > 245
    assert max(abs(a - b) for a, b in zip(stored.getpixel((300, 400)), (20, 90, 100), strict=True)) < 8


def test_a_picture_with_a_palette_is_made_small_without_steps():
    stripes = Image.new("L", (3200, 3200))
    stripes.paste(255, (0, 0, 3200, 1600))
    turned = stripes.rotate(45).convert("P")
    im = opened(ingest(images.png(turned)).data).convert("L")
    around_the_edge = im.crop((700, 700, 900, 900)).histogram()
    assert sum(around_the_edge[60:200]) > 100


def test_photos_are_opened_one_after_another(monkeypatch):
    really_open, together, met = Image.open, Barrier(2), []

    def watched(*args, **kw):
        with suppress(BrokenBarrierError):
            together.wait(timeout=0.3)
            met.append(True)
        return really_open(*args, **kw)

    picture = images.jpeg(images.person())
    monkeypatch.setattr(Image, "open", watched)
    with ThreadPoolExecutor(2) as pool:
        assert len(list(pool.map(ingest, [picture, picture]))) == 2
    assert met == []


def test_a_phone_photo_with_a_second_picture_inside_is_accepted():
    out = io.BytesIO()
    images.person().save(out, "MPO", save_all=True, append_images=[Image.new("RGB", (900, 1200), "#101010")])
    assert out.getvalue()[:3] == b"\xff\xd8\xff"
    stored = opened(ingest(out.getvalue()).data)
    assert (stored.size, min(stored.getpixel((20, 20))) > 200) == ((900, 1200), True)


def test_a_small_photo_is_refused_and_the_limit_is_accepted():
    assert refused(images.jpeg(Image.new("RGB", (399, 900)))) == "photo-too-small"
    assert ingest(images.jpeg(Image.new("RGB", (400, 900)))).width == 400
    # Large, but its short side disappears once the long side fits.
    assert refused(images.jpeg(Image.new("RGB", (4000, 900)))) == "photo-too-small"


def test_what_is_not_a_photo_is_refused():
    picture = images.jpeg(images.person())
    assert refused(b"just some text in a file called me.jpg") == "unsupported-media"
    assert refused(b"GIF89a" + b"\x00" * 100) == "unsupported-media"
    assert refused(b"") == "unsupported-media"
    assert refused(b"\x89PNG\r\n\x1a\n" + b"not a real picture" * 20) == "unsupported-image"
    assert refused(picture[: len(picture) // 3]) == "unsupported-image"
    assert refused(b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 40) == "unsupported-image"


def test_too_many_pixels_or_bytes_are_refused(monkeypatch):
    assert refused(images.png(Image.new("1", (10_000, 5_000)))) == "unsupported-image"
    assert refused(images.png(Image.new("1", (20_000, 10_000)))) == "unsupported-image"  # Pillow itself objects first
    monkeypatch.setattr(config, "UPLOAD_MAX_BYTES", 1000)
    assert refused(images.jpeg(images.person())) == "payload-too-large"
