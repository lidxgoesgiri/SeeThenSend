import numpy as np
import pytest
from PIL import Image

from app.catalog import service as catalog
from app.testkit import images
from app.tryon import quality

# Sharma, Wu, Dalal: "The CIEDE2000 color-difference formula", 2005, table 1. L a b, L a b, distance.
REFERENCE = """
50.0000   2.6772 -79.7751  50.0000   0.0000 -82.7485   2.0425
50.0000   3.1571 -77.2803  50.0000   0.0000 -82.7485   2.8615
50.0000   2.8361 -74.0200  50.0000   0.0000 -82.7485   3.4412
50.0000  -1.3802 -84.2814  50.0000   0.0000 -82.7485   1.0000
50.0000  -1.1848 -84.8006  50.0000   0.0000 -82.7485   1.0000
50.0000  -0.9009 -85.5211  50.0000   0.0000 -82.7485   1.0000
50.0000   0.0000   0.0000  50.0000  -1.0000   2.0000   2.3669
50.0000  -1.0000   2.0000  50.0000   0.0000   0.0000   2.3669
50.0000   2.4900  -0.0010  50.0000  -2.4900   0.0009   7.1792
50.0000   2.4900  -0.0010  50.0000  -2.4900   0.0010   7.1792
50.0000   2.4900  -0.0010  50.0000  -2.4900   0.0011   7.2195
50.0000   2.4900  -0.0010  50.0000  -2.4900   0.0012   7.2195
50.0000  -0.0010   2.4900  50.0000   0.0009  -2.4900   4.8045
50.0000  -0.0010   2.4900  50.0000   0.0010  -2.4900   4.8045
50.0000  -0.0010   2.4900  50.0000   0.0011  -2.4900   4.7461
50.0000   2.5000   0.0000  50.0000   0.0000  -2.5000   4.3065
50.0000   2.5000   0.0000  73.0000  25.0000 -18.0000  27.1492
50.0000   2.5000   0.0000  61.0000  -5.0000  29.0000  22.8977
50.0000   2.5000   0.0000  56.0000 -27.0000  -3.0000  31.9030
50.0000   2.5000   0.0000  58.0000  24.0000  15.0000  19.4535
50.0000   2.5000   0.0000  50.0000   3.1736   0.5854   1.0000
50.0000   2.5000   0.0000  50.0000   3.2972   0.0000   1.0000
50.0000   2.5000   0.0000  50.0000   1.8634   0.5757   1.0000
50.0000   2.5000   0.0000  50.0000   3.2592   0.3350   1.0000
60.2574 -34.0099  36.2677  60.4626 -34.1751  39.4387   1.2644
63.0109 -31.0961  -5.8663  62.8187 -29.7946  -4.0864   1.2630
61.2901   3.7196  -5.3901  61.4292   2.2480  -4.9620   1.8731
35.0831 -44.1164   3.7933  35.0232 -40.0716   1.5901   1.8645
22.7233  20.0904 -46.6940  23.0331  14.9730 -42.5619   2.0373
36.4612  47.8580  18.3852  36.2715  50.5065  21.2231   1.4146
90.8027  -2.0831   1.4410  91.1528  -1.6435   0.0447   1.4441
90.9257  -0.5406  -0.9208  88.6381  -0.8985  -0.7239   1.5381
 6.7747  -0.2908  -2.4247   5.8714  -0.0985  -2.2286   0.6377
 2.0776   0.0795  -1.1350   0.9033  -0.0636  -0.5514   0.9082
"""

SHOPPER = images.person()


def measured(garment_color: str, worn_color: str, **kw) -> quality.Quality:
    garment = images.jpeg(images.garment(garment_color, **kw))
    return quality.measure(garment, images.jpeg(SHOPPER), images.jpeg(images.worn(SHOPPER, worn_color)))


def pullover(sleeves: float, **pose) -> quality.Quality:
    """Somebody in a white T-shirt tries on a plum pullover."""
    before, after = images.posed("#F4F4F2", 0.35, **pose), images.posed("#6B3A6B", sleeves, **pose)
    garment = images.garment("#6B3A6B", "pullover")
    return quality.measure(images.jpeg(garment), images.jpeg(before), images.jpeg(after))


def lab(color: str) -> np.ndarray:
    return quality.lab(Image.new("RGB", (1, 1), color))[0, 0]


def test_the_colour_distance_matches_the_published_reference_pairs():
    rows = [[float(n) for n in line.split()] for line in REFERENCE.strip().splitlines()]
    assert len(rows) == 34
    wrong = [(r, d) for r in rows if abs((d := quality.ciede2000(r[0:3], r[3:6])) - r[6]) > 0.00005]
    assert not wrong


@pytest.mark.parametrize("color", ["#1F6F78", "#7A1F2B", "#C9962B", "#8FA58A"])
def test_a_garment_that_kept_its_colour_matches(color):
    found = measured(color, color)
    assert found.verdict == "match"
    assert found.drift_de00 < 2


def test_a_garment_of_another_colour_is_caught():
    assert 20 < quality.ciede2000(lab("#1F6F78"), lab("#1F7840")) < 30
    found = measured("#1F6F78", "#1F7840")
    assert found.verdict == "shifted"
    assert found.drift_de00 > 20


def test_an_unchanged_photo_is_not_measured():
    same = images.jpeg(SHOPPER)
    found = quality.measure(images.jpeg(images.garment("#1F6F78")), same, same)
    assert (found.verdict, found.drift_de00) == ("unmeasured", None)


def test_the_backdrop_of_the_garment_photo_is_ignored(monkeypatch):
    monkeypatch.setattr(images, "BACKDROP", "#C9962B")
    assert measured("#1F6F78", "#1F6F78").verdict == "match"
    assert measured("#1F6F78", "#C9962B").verdict == "shifted"


def test_a_garment_photo_without_backdrop_counts_as_a_whole():
    cloth = images.jpeg(Image.new("RGB", (600, 800), "#1F6F78"))
    worn = images.jpeg(images.worn(SHOPPER, "#1F6F78"))
    assert quality.measure(cloth, images.jpeg(SHOPPER), worn).verdict == "match"


def test_a_result_in_another_size_is_still_compared():
    big = images.worn(SHOPPER, "#1F6F78").resize((1800, 2400))
    found = quality.measure(images.jpeg(images.garment("#1F6F78")), images.jpeg(SHOPPER), images.jpeg(big))
    assert found.verdict == "match"


# --- sleeves ----------------------------------------------------------------------------------------------------------

SKIN_WALL = "#C2946F"


@pytest.mark.parametrize("arms", [(5, 0), (15, 15), (10, -5)])
@pytest.mark.parametrize("sleeves", [0.3, 0.45, 0.55])
def test_sleeves_that_leave_the_arm_bare_are_too_short(sleeves, arms):
    found = pullover(sleeves, arms=arms)
    assert found.verdict == "shortened"
    assert found.drift_de00 < 2  # the colour is right


@pytest.mark.parametrize("wall", ["#DDE3E6", SKIN_WALL])
@pytest.mark.parametrize("arms", [(5, 0), (15, 15), (30, -10), (40, 40), (40, -70), (35, -140), (65, -15), (90, 90)])
def test_no_pose_makes_the_right_sleeves_too_short(arms, wall):
    assert pullover(1, arms=arms, wall=wall).verdict == "match"


@pytest.mark.parametrize("arms", [(20, -80), (40, -80), (60, -60), (70, -100)])
def test_planks_in_the_colour_of_skin_are_no_bare_arms(arms):
    assert pullover(1, arms=arms, stripes=SKIN_WALL).verdict == "match"


def test_nothing_is_said_about_sleeves_when_the_wall_looks_like_skin():
    assert pullover(0.5, wall=SKIN_WALL).verdict == "match"


def test_every_recorded_try_on_would_be_judged_the_same_today():
    stock = catalog.load()
    judged = {}
    for name, render in stock.renders.items():
        variant, _, person = name.partition("--")
        garment, result = stock.items[variant].garment_file, stock.files[render.file]
        judged[name] = quality.measure(garment.data, stock.people[person].data, result.data)
    assert {n: (q.verdict, q.drift_de00) for n, q in judged.items()} == {
        n: (r.verdict, r.drift_de00) for n, r in stock.renders.items()
    }
    assert [n for n, q in judged.items() if q.verdict == "shortened"] == ["pullover-plum--model"]
