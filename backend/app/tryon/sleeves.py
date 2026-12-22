"""Did the sleeves come out too short? Only said when bare arm shows where the garment has sleeve.

Both arms have to hang down far enough to compare. With a lifted or bent arm, a wall in the colour of skin, or a photo
that ends at the hips nobody can tell, and then nothing is said. Sleeves that are too long are not looked for: tucking
in a top moves its hem up and looks the same."""

from dataclasses import dataclass

import numpy as np

_MAX_LOSS = 0.25  # of the garment's length from top to hem
_HAND = 0.10  # bare arm has to go on this much below the place where the sleeve should end, or it is only a hand
_ARM_ROWS, _ARM_SHARE = 0.90, 0.45  # it shows in nearly every row, and does not fill the picture beside the body
_WALL_SHARE = 0.05  # a wall with more skin colour than this hides whether an arm is bare
_SAME_COLOUR = 17.0
_MIN_LENGTH = 20  # rows
_BLUR = 2  # pixels at the edge of the cloth that mix two colours


@dataclass(frozen=True)
class _Outline:
    top: int  # the first row of cloth
    length: int  # rows from there to the hem
    centre: int  # column
    width: int  # from the centre to the end of the wider side
    ends: tuple[int | None, ...]  # the row where each of the two sleeves ends, None when that cannot be seen


def too_short(garment: np.ndarray, worn: np.ndarray, colours: np.ndarray) -> bool:
    """`garment` marks the cloth in the garment photo, `worn` that in the result, and `colours` is the result in Lab."""
    wanted, found = _outline(garment), _outline(worn)
    if wanted is None or found is None:
        return False
    beside, above = max(1, found.width // 8), max(2 * _BLUR, found.length // 8)
    rows = slice(max(0, found.top - above), max(0, found.top - _BLUR))
    neck = colours[rows, found.centre - beside : found.centre + beside]
    if not neck.size:
        return False
    skin = distance(colours, np.median(neck.reshape(-1, 3), axis=0)) < _SAME_COLOUR
    bare, dressed = _sides(skin, found.centre), _sides(worn, found.centre)
    return all(_is_bare(*side, wanted, found) for side in zip(bare, dressed, wanted.ends, found.ends, strict=True))


def _is_bare(
    skin: np.ndarray, cloth: np.ndarray, wanted_end: int | None, end: int | None, wanted: _Outline, found: _Outline
) -> bool:
    """Whether this arm is bare from the end of its sleeve to where that should be, and on."""
    if wanted_end is None or end is None:
        return False
    due = found.top + (wanted_end - wanted.top) / wanted.length * found.length
    last = round(due + _HAND * found.length)
    if due - end < _MAX_LOSS * found.length or last >= len(skin):
        return False
    edge, near_hem = _reach(cloth) + _BLUR, found.top + int(0.96 * found.length)
    inner = found.width // 3 + _BLUR
    if last > near_hem:  # down there a bare leg is no arm
        inner = max(inner, int(edge[near_hem]))
    outer = inner + found.width
    edge[end:] = outer  # below the sleeve the arm itself may be bare
    beside = slice(found.top + found.length // 10, last + 1)
    wall = skin[beside][np.arange(skin.shape[1]) >= edge[beside, None]]
    if not wall.size or wall.mean() > _WALL_SHARE:
        return False
    arm = skin[end + _BLUR : last + 1, inner:outer]
    return (arm.sum(1) > 1).mean() >= _ARM_ROWS and arm.mean() <= _ARM_SHARE


def distance(colours: np.ndarray, colour: np.ndarray) -> np.ndarray:
    """How different two Lab colours look when the light is not the same: lightness counts half."""
    return np.sqrt(((colours - colour) ** 2 * (0.25, 1, 1)).sum(-1))


def _sides(picture: np.ndarray, centre: int) -> tuple[np.ndarray, np.ndarray]:
    """The left half and the right half, each from the centre outwards."""
    return picture[:, centre::-1], picture[:, centre:]


def _outline(cloth: np.ndarray) -> _Outline | None:
    rows, columns = np.nonzero(cloth)
    if not len(rows):
        return None
    top, centre = int(rows.min()), int(np.median(columns))
    width = int(max(centre - columns.min(), columns.max() - centre))
    body = cloth[:, max(0, centre - width // 4) : centre + width // 4 + 1]
    length = int(np.nonzero(body.any(1))[0].max()) - top
    if length < _MIN_LENGTH:
        return None
    ends = tuple(_end(side, top, length, width) for side in _sides(cloth, centre))
    return _Outline(top, length, centre, width, ends)


def _end(side: np.ndarray, top: int, length: int, width: int) -> int | None:
    """A sleeve ends below the hem, or where the outline jumps inwards."""
    lowest = int(np.nonzero(side[:, width // 4 + 1 :].any(1))[0].max(initial=0))
    if lowest > top + 1.04 * length:
        return lowest
    reach = _reach(side)
    step = reach[:-3] - reach[3:]
    first, last = top + length // 10, top + int(0.96 * length) - 3
    row = first + int(np.argmax(step[first:last]))
    return row + 1 if step[row] >= max(3, 0.15 * width) else None


def _reach(side: np.ndarray) -> np.ndarray:
    """How far outwards the cloth goes in each row."""
    return np.where(side.any(1), side.shape[1] - np.argmax(side[:, ::-1], axis=1), 0)
