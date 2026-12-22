import io
import json
from datetime import timedelta

import httpx2
import pytest
from PIL import Image

from app.platform import clothsy, config
from app.platform.clothsy import client as client_module
from app.platform.clothsy.client import Client
from app.platform.clothsy.errors import Refused, Temporary
from app.testkit import images
from app.testkit.fake_clothsy import ERRORS, KEY, FakeClothsy, error

PERSON, GARMENT = images.jpeg(images.person()), images.jpeg(images.garment("#1F6F78"))
RESULT = "https://api.clothsyai.fabricvton.com/i/abc"


@pytest.fixture
def fake():
    fake = FakeClothsy()
    yield fake
    assert fake.broken_rules == []


@pytest.fixture
def client(fake) -> Client:
    return Client(KEY, fake.transport)


def test_one_tryon_from_upload_to_picture(client, fake, time):
    assert client.account() == 20
    person, garment = client.upload(PERSON, "image/jpeg"), client.upload(GARMENT, "image/jpeg")
    assert fake.images[person.id] == PERSON
    assert person.expires_at == time.now + timedelta(hours=24)
    tryon_id = client.start(person.id, garment.id, "Cotton kurta, Teal", "sts-key-1")
    [sent] = fake.sent("start")
    assert sent.headers["idempotency-key"] == "sts-key-1"
    assert json.loads(sent.read()) == {
        "personImageId": person.id,
        "garmentImageId": garment.id,
        "title": "Cotton kurta, Teal",
        "consent": True,
    }
    assert client.start(person.id, garment.id, "Cotton kurta, Teal", "sts-key-1") == tryon_id
    assert client.account() == 19
    assert client.status(tryon_id).state == "pending"
    done = client.status(tryon_id)
    assert done.state == "success"
    assert Image.open(io.BytesIO(client.download(done.result_url))).size == (900, 1200)


def test_a_failed_tryon_is_an_answer_not_an_error(client, fake):
    fake.pending, fake.outcome = 0, "failed"
    ids = [client.upload(data, "image/jpeg").id for data in (PERSON, GARMENT)]
    found = client.status(client.start(*ids, "Kurta", "sts-key-1"))
    assert (found.state, found.result_url, found.message) == ("failed", None, "Words for people.")


@pytest.mark.parametrize("code", ERRORS)
def test_every_error_is_either_worth_another_try_or_final(client, fake, code):
    fake.next("status", code)
    temporary = ERRORS[code] in (409, 429) or ERRORS[code] >= 500
    with pytest.raises(Temporary if temporary else Refused) as err:
        client.status("some-id")
    assert code in str(err.value)
    if not temporary:
        assert (err.value.status, err.value.code) == (ERRORS[code], code)


@pytest.mark.parametrize(("header", "wait"), [("20", 20), ("86400", 600), ("Wed, 23 Dec 2026", None), (None, None)])
def test_the_requested_pause_is_respected_within_reason(client, fake, header, wait):
    fake.next("account", error("RATE_LIMITED", **({"Retry-After": header} if header else {})))
    with pytest.raises(Temporary) as err:
        client.account()
    assert err.value.retry_after == wait


@pytest.mark.parametrize(
    "trouble",
    [
        httpx2.ConnectError("no route"),
        httpx2.ReadTimeout("too slow"),
        httpx2.RemoteProtocolError("hung up"),
        httpx2.Response(408),
        httpx2.Response(502, text="<html>Bad gateway</html>"),
        httpx2.Response(200, text="<html>Maintenance</html>"),
        httpx2.Response(200, json={"credits": "many"}),
        httpx2.Response(200, json=[]),
    ],
)
def test_a_lost_or_unreadable_answer_is_temporary(client, fake, trouble):
    fake.next("account", trouble)
    with pytest.raises(Temporary):
        client.account()


def test_a_finished_tryon_without_a_picture_is_temporary(client, fake):
    fake.next("status", httpx2.Response(200, json={"id": "x", "status": "success", "resultUrl": None}))
    with pytest.raises(Temporary):
        client.status("x")


# --- downloads ------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "url",
    [
        "http://api.clothsyai.fabricvton.com/i/abc",
        "https://fabricvton.com.evil.example/i/abc",
        "https://evilfabricvton.com/i/abc",
        "https://api.clothsyai.fabricvton.com@evil.example/i/abc",
        "https://api.clothsyai.fabricvton.com:8443/i/abc",
        "https://127.0.0.1/i/abc",
        "file:///etc/passwd",
        "not a url",
        "https://[broken",
        "",
    ],
)
def test_only_pictures_from_clothsy_itself_are_fetched(client, fake, url):
    with pytest.raises(Refused):
        client.download(url)
    assert fake.calls == []


def test_a_redirect_is_not_followed(client, fake):
    fake.next("download", httpx2.Response(302, headers={"location": "https://evil.example/"}))
    with pytest.raises(Refused):
        client.download(RESULT)
    assert fake.count("download") == 1


def test_an_endless_or_slow_download_stops(client, fake, monkeypatch):
    monkeypatch.setattr(config, "RESULT_MAX_BYTES", 1000)
    fake.next("download", httpx2.Response(200, content=b"x" * 1001))
    with pytest.raises(Refused):
        client.download(RESULT)
    ticking = iter(range(0, 1000, 10))
    monkeypatch.setattr(client_module, "monotonic", lambda: next(ticking))
    fake.next("download", httpx2.Response(200, content=iter([b"x"] * 5)))
    with pytest.raises(Temporary):
        client.download(RESULT)


@pytest.mark.parametrize("trouble", [httpx2.ReadTimeout("slow"), "UNAVAILABLE"])
def test_a_download_that_breaks_off_is_temporary(client, fake, trouble):
    fake.next("download", trouble)
    with pytest.raises(Temporary):
        client.download(RESULT)


# --- which engine ---------------------------------------------------------------------------------------------------


def test_the_configuration_picks_the_engine(settings):
    settings(clothsy_mode="off")
    assert clothsy.engine() is None
    live = settings(clothsy_mode="live", clothsy_api_key=KEY) and clothsy.engine()
    assert isinstance(live, Client)
    assert clothsy.engine() is live
    assert KEY not in repr(live)


def test_the_stand_in_behaves_like_the_service_and_says_so_in_the_picture(settings, time):
    settings(clothsy_mode="mock")
    mock = clothsy.engine()
    ids = [mock.upload(data, "image/jpeg").id for data in (PERSON, GARMENT)]
    tryon_id = mock.start(*ids, "Kurta", "sts-key-1")
    assert mock.start(*ids, "Kurta", "sts-key-1") == tryon_id != mock.start(*ids, "Kurta", "sts-key-2")
    assert mock.status(tryon_id).state == "pending"
    time.forward(seconds=2)
    drawn = Image.open(io.BytesIO(mock.download(mock.status(tryon_id).result_url)))
    assert drawn.size == (900, 1200)
    assert drawn.convert("RGB").tobytes() != Image.open(io.BytesIO(PERSON)).tobytes()
    with pytest.raises(Refused) as err:
        mock.start("img_from-before-a-restart", ids[1], "Kurta", "sts-key-3")
    assert err.value.code == "INVALID_IMAGE_ID"
    with pytest.raises(Refused):
        mock.status("unknown")
