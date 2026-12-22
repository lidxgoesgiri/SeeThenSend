"""Did the garment keep its colour and sleeves? Compares its photo with the area that changed on the person.

Fit, hem and pattern are not measured. The colour limits in config.py were tuned on 34 recorded try-ons with exactly
this arithmetic, so a change here means tuning them again."""

import io
from dataclasses import dataclass

import numpy as np
from PIL import Image, ImageDraw, ImageOps

from app.catalog.model import Verdict
from app.platform import config
from app.tryon import sleeves

_SIDE, _SMOOTH = 256, Image.Resampling.LANCZOS
_BACKDROP_TOLERANCE, _GARMENT_MIN_SHARE, _MARK = 28, 0.05, (255, 0, 255)
_CLUSTERS, _ROUNDS, _SAMPLE = 4, 15, 6000
_CLOTH_MAX_DISTANCE = 22.0

_XYZ = np.array(
    [[0.4124564, 0.2126729, 0.0193339], [0.3575761, 0.7151522, 0.1191920], [0.1804375, 0.0721750, 0.9503041]]
)
_WHITE = np.array([0.95047, 1.0, 1.08883])


@dataclass(frozen=True)
class Quality:
    verdict: Verdict
    drift_de00: float | None  # None when too little of the picture changed to measure


def measure(garment: bytes, person: bytes, result: bytes) -> Quality:
    before = _open(person)
    before.thumbnail((_SIDE, _SIDE), _SMOOTH)
    after = lab(_open(result).resize(before.size, _SMOOTH))
    changed = _changed(lab(before), after)
    if changed.mean() < config.ZONE_MIN_SHARE:
        return Quality("unmeasured", None)
    wanted, cloth = _garment(garment)
    colours, shares = _clusters(after[changed])
    seen = [c for c, share in zip(colours, shares, strict=True) if share >= config.CLUSTER_MIN_SHARE]
    drift = round(min(ciede2000(wanted, c) for c in seen), 2)
    if drift > config.DRIFT_MAX_DE00:
        return Quality("shifted", drift)
    worn = changed & (sleeves.distance(after, wanted) < _CLOTH_MAX_DISTANCE)
    return Quality("shortened" if sleeves.too_short(cloth, worn, after) else "match", drift)


def _open(data: bytes) -> Image.Image:
    return ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")


def _changed(before: np.ndarray, after: np.ndarray) -> np.ndarray:
    """Where the result clearly differs from the photo, without single stray pixels."""
    differs = (np.sqrt(((before - after) ** 2).sum(-1)) > config.ZONE_CHANGE_DE76).astype(float)
    p = np.pad(differs, 1)
    h, w = p.shape
    near = sum(p[1 + i : h - 1 + i, 1 + j : w - 1 + j] for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9
    return near > 0.6


def _garment(photo: bytes) -> tuple[np.ndarray, np.ndarray]:
    """Its main colour, and where in the photo it is."""
    im = _open(photo)
    im.thumbnail((_SIDE, _SIDE), _SMOOTH)
    flooded, (w, h) = im.copy(), im.size
    for spot in ((1, 1), (w - 2, 1), (1, h - 2), (w - 2, h - 2), (w // 2, 1), (1, h // 2), (w - 2, h // 2)):
        if flooded.getpixel(spot) != _MARK:
            ImageDraw.floodfill(flooded, spot, _MARK, thresh=_BACKDROP_TOLERANCE)
    cloth = ~(np.asarray(flooded) == np.array(_MARK)).all(-1)
    colours = lab(im)
    if cloth.mean() <= _GARMENT_MIN_SHARE:
        cloth[:] = True
    return _clusters(colours[cloth])[0][0], cloth


def _clusters(pixels: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """k-means that always starts the same way. Cluster colours and shares, the largest first."""
    px = pixels[np.linspace(0, len(pixels) - 1, min(len(pixels), _SAMPLE)).astype(int)]
    centres = px[np.argsort(px[:, 0])[np.linspace(0, len(px) - 1, _CLUSTERS).astype(int)]].copy()
    for _ in range(_ROUNDS):
        nearest = ((px[:, None] - centres[None]) ** 2).sum(-1).argmin(1)
        centres = np.array([px[nearest == i].mean(0) if (nearest == i).any() else centres[i] for i in range(_CLUSTERS)])
    shares = np.array([(nearest == i).mean() for i in range(_CLUSTERS)])
    order = shares.argsort()[::-1]
    return centres[order], shares[order]


def lab(im: Image.Image) -> np.ndarray:
    """sRGB to CIELAB, D65."""
    a = np.asarray(im, dtype=np.float64) / 255.0
    linear = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    x = linear @ _XYZ / _WHITE
    f = np.where(x > 216 / 24389, np.cbrt(x), (24389 / 27 * x + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def ciede2000(p, q) -> float:
    l1, a1, b1 = p
    l2, a2, b2 = q
    c = (np.hypot(a1, b1) + np.hypot(a2, b2)) / 2
    g = 0.5 * (1 - np.sqrt(c**7 / (c**7 + 25**7)))
    a1, a2 = a1 * (1 + g), a2 * (1 + g)
    c1, c2 = np.hypot(a1, b1), np.hypot(a2, b2)
    h1, h2 = np.degrees(np.arctan2(b1, a1)) % 360, np.degrees(np.arctan2(b2, a2)) % 360
    grey = c1 * c2 == 0
    dh = 0 if grey else ((h2 - h1 + 180) % 360) - 180
    if grey:
        hm = h1 + h2
    elif abs(h1 - h2) <= 180:
        hm = (h1 + h2) / 2
    else:
        hm = (h1 + h2 + 360) / 2 if h1 + h2 < 360 else (h1 + h2 - 360) / 2
    lm, cm = (l1 + l2) / 2, (c1 + c2) / 2
    dl, dc, dhue = l2 - l1, c2 - c1, 2 * np.sqrt(c1 * c2) * np.sin(np.radians(dh / 2))
    t = (
        1
        - 0.17 * np.cos(np.radians(hm - 30))
        + 0.24 * np.cos(np.radians(2 * hm))
        + 0.32 * np.cos(np.radians(3 * hm + 6))
        - 0.20 * np.cos(np.radians(4 * hm - 63))
    )
    sl = 1 + 0.015 * (lm - 50) ** 2 / np.sqrt(20 + (lm - 50) ** 2)
    sc, sh = 1 + 0.045 * cm, 1 + 0.015 * cm * t
    rt = -2 * np.sqrt(cm**7 / (cm**7 + 25**7)) * np.sin(np.radians(60 * np.exp(-(((hm - 275) / 25) ** 2))))
    return float(np.sqrt((dl / sl) ** 2 + (dc / sc) ** 2 + (dhue / sh) ** 2 + rt * dc / sc * dhue / sh))
