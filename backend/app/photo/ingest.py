"""An uploaded file becomes a photo that is safe to keep: upright, not too large, and without any metadata."""

import hashlib
import io
import re
from dataclasses import dataclass, field

from PIL import Image, ImageOps

from app.platform import config
from app.platform.apperr import ProblemError

_KNOWN = re.compile(rb"\xff\xd8\xff|\x89PNG\r\n\x1a\n|RIFF.{4}WEBP", re.DOTALL)  # the first bytes, not the file name


@dataclass(frozen=True)
class Photo:
    data: bytes = field(repr=False)
    width: int
    height: int
    sha256: str


def ingest(data: bytes) -> Photo:
    if len(data) > config.UPLOAD_MAX_BYTES:
        raise ProblemError("payload-too-large", "Photos can be up to 4 MB.")
    if not _KNOWN.match(data):
        raise ProblemError("unsupported-media", "Please use a JPEG, PNG or WebP photo.")
    try:
        im = _upright(data)
    except Exception as err:  # broken files make Pillow raise almost anything
        raise ProblemError("unsupported-image", "This picture is damaged or too large to open.") from err
    im.thumbnail((config.PHOTO_LONG_SIDE, config.PHOTO_LONG_SIDE), Image.Resampling.LANCZOS)
    if min(im.size) < config.PHOTO_MIN_SHORT_SIDE:
        raise ProblemError(
            "photo-too-small",
            f"Please use a photo that is at least {config.PHOTO_MIN_SHORT_SIDE} pixels wide and high.",
        )
    im.info = {}  # Pillow would write the old comment again
    out = io.BytesIO()
    im.save(out, "JPEG", quality=config.PHOTO_JPEG_QUALITY)
    clean = out.getvalue()
    return Photo(clean, im.width, im.height, hashlib.sha256(clean).hexdigest())


def _upright(data: bytes) -> Image.Image:
    with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as im:
        if im.width * im.height > config.PHOTO_MAX_PIXELS:
            raise ValueError("too many pixels")
        turned = ImageOps.exif_transpose(im)
        if not turned.has_transparency_data:
            return turned.convert("RGB")
        white = Image.new("RGBA", turned.size, "white")
        white.alpha_composite(turned.convert("RGBA"))
        return white.convert("RGB")
