"""``elfantasy site-data`` finds the channel's newest public video for the dashboard's Latest video card.

YouTube is a fake ``requests.Session.request`` that answers the YouTube Data API's two addresses with
the real answers the owner saved (``samples/youtube-playlist-items.json`` and
``samples/youtube-videos.json``, edited per test) and the thumbnail and live-site addresses with real
``requests.Response`` objects, so the code reads status, headers and body as it would from the
network. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import io
import json
import re
from pathlib import Path

import jsonschema
import pytest
import requests
from PIL import Image

from elfantasy import cli, config, http, latest_video
from test_site_data import League, league, read, run  # noqa: F401

SAMPLES = Path(__file__).parent / "samples"
SCHEMA = json.loads((Path(__file__).resolve().parents[1] / "schemas" / "site-data" / "latest-video.schema.json").read_text())
PLAYLIST = json.loads((SAMPLES / "youtube-playlist-items.json").read_text(encoding="utf-8"))
VIDEOS = json.loads((SAMPLES / "youtube-videos.json").read_text(encoding="utf-8"))
ITEMS_URL = "https://www.googleapis.com/youtube/v3/playlistItems"
VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
KEY = "test-key-AIzaNotARealKey123"
ID = "FDnkOXoCjvc"
OTHER = "abcDEF12345"
MAXRES = f"https://i.ytimg.com/vi/{ID}/maxresdefault.jpg"
LIVE = "https://eurofantasyhoops.test"
LIVE_FILE = f"{LIVE}/data/latest-video.json"
MB = 1024 * 1024


def _jpeg() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (32, 18), (200, 50, 50)).save(buffer, "JPEG")
    return buffer.getvalue()


def _png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (32, 18), (200, 50, 50)).save(buffer, "PNG")
    return buffer.getvalue()


JPEG = _jpeg()
FOUND = {
    "id": ID,
    "title": "Sell Diarra Before Round 16? | EuroLeague Fantasy",
    "published_at": "2026-12-08T10:14:58Z",
    "length_seconds": 62,
    "url": f"https://www.youtube.com/watch?v={ID}",
    "cover": f"images/latest-video/{ID}.jpg",
}
#: A video the live site showed earlier, another than the newest.
EARLIER = {**FOUND, "id": OTHER, "title": "An earlier video", "url": f"https://www.youtube.com/watch?v={OTHER}",
           "cover": f"images/latest-video/{OTHER}.jpg"}


def answer(body: bytes | str | dict = b"", *, status: int = 200, kind: str | None = "application/json",
           location: str | None = None) -> requests.Response:
    if isinstance(body, dict):
        body = json.dumps(body)
    if isinstance(body, str):
        body = body.encode()
    response = requests.Response()
    response.status_code = status
    response.reason = "OK" if status == 200 else "Error"
    if kind is not None:
        response.headers["Content-Type"] = kind
    if location is not None:
        response.headers["Location"] = location
    response.raw = io.BytesIO(body)
    response.url = "https://answered.test/"
    return response


def jpeg_answer(body: bytes = JPEG) -> requests.Response:
    return answer(body, kind="image/jpeg")


class YouTube:
    """Answers each address from ``answers`` (a response maker or an exception); any other address is
    a 404. Records each request as (address, params)."""

    def __init__(self) -> None:
        self.playlist = copy.deepcopy(PLAYLIST)
        self.videos = copy.deepcopy(VIDEOS)
        self.answers: dict[str, object] = {
            ITEMS_URL: lambda: answer(self.playlist),
            VIDEOS_URL: lambda: answer(self.videos),
            MAXRES: jpeg_answer,
        }
        self.asked: list[tuple[str, dict]] = []

    def request(self, method, url, params=None, **kwargs):
        self.asked.append((url, dict(params or {})))
        made = self.answers.get(url, lambda: answer(b"not found", status=404, kind="text/plain"))
        if isinstance(made, Exception):
            raise made
        response = made()
        if response.is_redirect and kwargs.get("allow_redirects", True):
            return self.request(method, response.headers["Location"], **kwargs)
        return response

    def urls(self) -> list[str]:
        return [url for url, _ in self.asked]


@pytest.fixture
def youtube(monkeypatch, tmp_path_factory) -> YouTube:
    served = YouTube()
    monkeypatch.setattr(requests.Session, "request", served.request)
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path_factory.mktemp("download-folder"))
    http.reset_counts()
    return served


def build(out: Path, previous: str | None = None, *, key: str | None = KEY, images: bool = True):
    environ = {} if key is None else {"YOUTUBE_API_KEY": key}
    doc, line = latest_video.build(out, previous, images=images, environ=environ)
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert KEY not in line
    assert line.startswith(("Latest video: found ", "Latest video: kept ", "Latest video: none "))
    return doc, line


def live_site(youtube: YouTube, video: dict | None, *, cover: bool = True) -> None:
    """The live site serves ``video`` in its latest-video.json and, with ``cover``, its cover."""
    youtube.answers[LIVE_FILE] = lambda: answer({"video": video})
    if video is not None and cover:
        youtube.answers[f"{LIVE}/{video['cover']}"] = jpeg_answer


def local_site(folder: Path, video: dict | None, *, cover: bool = True) -> str:
    """A site-data --out folder holding latest-video.json with ``video`` and, with ``cover``, its cover."""
    (folder / "latest-video.json").parent.mkdir(parents=True, exist_ok=True)
    (folder / "latest-video.json").write_text(json.dumps({"video": video}), encoding="utf-8")
    if video is not None and cover:
        (folder / video["cover"]).parent.mkdir(parents=True, exist_ok=True)
        (folder / video["cover"]).write_bytes(JPEG)
    return str(folder / "latest-video.json")


def item(video_id: str, published: str | None, privacy: str = "public") -> dict:
    entry = copy.deepcopy(PLAYLIST["items"][0])
    entry["snippet"]["resourceId"]["videoId"] = video_id
    entry["contentDetails"] = {"videoId": video_id}
    if published is not None:
        entry["contentDetails"]["videoPublishedAt"] = published
    entry["status"]["privacyStatus"] = privacy
    return entry


# --- The newest public video ----------------------------------------------------------


def test_the_real_answers_give_the_newest_video_its_cover_and_one_found_line(youtube, tmp_path):
    doc, line = build(tmp_path / "out", LIVE_FILE)

    assert doc == {"video": FOUND}
    assert (tmp_path / "out" / "images" / "latest-video" / f"{ID}.jpg").read_bytes() == JPEG
    assert youtube.asked == [
        (ITEMS_URL, {"part": "snippet,contentDetails,status", "playlistId": "UUoIAChN2itu1WyQm2JHqBPQ",
                     "maxResults": 5, "key": KEY}),
        (VIDEOS_URL, {"part": "contentDetails,snippet,status", "id": ID, "key": KEY}),
        (MAXRES, {}),
    ]
    assert line.startswith(f"Latest video: found {ID}")
    # Every request is counted in the network: line; the live site is not asked when YouTube answered.
    assert http.counts.requests == 3


def test_the_newest_is_the_latest_published_public_item_among_the_five(youtube, tmp_path):
    youtube.playlist["items"] = [
        item("privateNewe", None, "private"),
        item("unlistedNew", "2026-12-09T10:00:00Z", "unlisted"),
        item("publicOlder", "2026-12-01T10:00:00Z"),
        item("publicNewer", "2026-12-07T10:00:00Z"),
        item("publicOldst", "2026-11-20T10:00:00Z"),
    ]
    youtube.videos["items"][0]["id"] = "publicNewer"
    youtube.answers["https://i.ytimg.com/vi/FDnkOXoCjvc/maxresdefault.jpg"] = jpeg_answer

    doc, _ = build(tmp_path / "out")

    assert youtube.asked[1] == (VIDEOS_URL, {"part": "contentDetails,snippet,status", "id": "publicNewer", "key": KEY})
    assert doc["video"]["id"] == "publicNewer"
    assert doc["video"]["url"] == "https://www.youtube.com/watch?v=publicNewer"
    assert doc["video"]["cover"] == "images/latest-video/publicNewer.jpg"


def test_title_publish_time_and_length_come_from_the_video_details(youtube, tmp_path):
    youtube.playlist["items"][0]["snippet"]["title"] = "Title in the uploads list"
    youtube.playlist["items"][0]["contentDetails"]["videoPublishedAt"] = "2026-12-01T00:00:00Z"
    details = youtube.videos["items"][0]
    details["snippet"]["title"] = "  Title as published — ΑΒΓ ćž  "
    details["snippet"]["publishedAt"] = "2026-12-08T10:14:58.123Z"
    details["contentDetails"]["duration"] = "PT1H2M3S"

    doc, _ = build(tmp_path / "out")

    assert doc["video"]["title"] == "  Title as published — ΑΒΓ ćž  "
    assert doc["video"]["published_at"] == "2026-12-08T10:14:58Z"
    assert doc["video"]["length_seconds"] == 3723


@pytest.mark.parametrize(("duration", "seconds"), [("PT1M2S", 62), ("PT45S", 45), ("PT3M", 180), ("PT2H", 7200),
                                                   ("P1DT1S", 86401)])
def test_the_length_is_read_from_the_iso_duration(youtube, tmp_path, duration, seconds):
    youtube.videos["items"][0]["contentDetails"]["duration"] = duration

    doc, _ = build(tmp_path / "out")

    assert doc["video"]["length_seconds"] == seconds


def test_a_channel_with_no_public_video_among_the_five_shows_no_card_and_asks_nothing_else(youtube, tmp_path):
    youtube.playlist["items"] = [item("privateNewe", None, "private"), item("unlistedNew", "2026-12-09T10:00:00Z", "unlisted")]
    live_site(youtube, EARLIER)

    doc, line = build(tmp_path / "out", LIVE_FILE)

    assert doc == {"video": None}
    assert youtube.urls() == [ITEMS_URL]
    assert line.startswith("Latest video: none ")


# --- The cover --------------------------------------------------------------------------


@pytest.mark.parametrize("missing", [[], ["maxres"], ["maxres", "standard"], ["maxres", "standard", "high"],
                                     ["maxres", "standard", "high", "medium"]])
def test_the_largest_listed_thumbnail_is_downloaded(youtube, tmp_path, missing):
    thumbnails = youtube.videos["items"][0]["snippet"]["thumbnails"]
    for size in missing:
        del thumbnails[size]
    wanted = next(thumbnails[size]["url"] for size in ("maxres", "standard", "high", "medium", "default") if size in thumbnails)
    youtube.answers[wanted] = jpeg_answer

    doc, _ = build(tmp_path / "out")

    assert youtube.urls()[2:] == [wanted]
    assert doc == {"video": FOUND}


COVER_FAILURES = {
    "no thumbnail listed": lambda youtube: youtube.videos["items"][0]["snippet"].pop("thumbnails"),
    "server error": lambda youtube: youtube.answers.__setitem__(MAXRES, lambda: answer(b"", status=500, kind=None)),
    "not answered": lambda youtube: youtube.answers.__setitem__(MAXRES, requests.ConnectionError("down")),
    "a PNG": lambda youtube: youtube.answers.__setitem__(MAXRES, lambda: answer(_png(), kind="image/png")),
    "PNG bytes called a JPEG": lambda youtube: youtube.answers.__setitem__(MAXRES, lambda: answer(_png(), kind="image/jpeg")),
    "a redirect": lambda youtube: youtube.answers.__setitem__(
        MAXRES, lambda: answer(b"", status=302, kind=None, location="https://i.ytimg.com/elsewhere.jpg")),
    "larger than 10 MB": lambda youtube: youtube.answers.__setitem__(
        MAXRES, lambda: jpeg_answer(JPEG + b"\0" * (10 * MB))),
    "plain http": lambda youtube: youtube.videos["items"][0]["snippet"]["thumbnails"]["maxres"].__setitem__(
        "url", "http://i.ytimg.com/vi/FDnkOXoCjvc/maxresdefault.jpg"),
}


@pytest.mark.parametrize("failure", COVER_FAILURES)
def test_a_failed_cover_keeps_the_live_sites_same_video_with_its_cover(youtube, tmp_path, failure):
    COVER_FAILURES[failure](youtube)
    live_site(youtube, FOUND)

    doc, line = build(tmp_path / "out", LIVE_FILE)

    assert doc == {"video": FOUND}
    assert (tmp_path / "out" / FOUND["cover"]).read_bytes() == JPEG
    assert line.startswith(f"Latest video: kept {ID} ")
    assert youtube.urls().count(LIVE_FILE) == 1 and youtube.urls().count(f"{LIVE}/{FOUND['cover']}") == 1
    # No retry: the thumbnail is asked at most once.
    assert youtube.urls().count(MAXRES) <= 1
    assert "https://i.ytimg.com/elsewhere.jpg" not in youtube.urls()


@pytest.mark.parametrize("live", [EARLIER, None, "unreadable", "no flag"])
def test_a_failed_cover_shows_no_card_when_the_live_site_shows_another_video_or_none(youtube, tmp_path, live):
    COVER_FAILURES["server error"](youtube)
    if live == "unreadable":
        youtube.answers[LIVE_FILE] = lambda: answer("{not json")
    elif live != "no flag":
        live_site(youtube, live)

    doc, line = build(tmp_path / "out", None if live == "no flag" else LIVE_FILE)

    assert doc == {"video": None}
    assert line.startswith("Latest video: none ")
    assert not (tmp_path / "out" / "images" / "latest-video").exists() or not any(
        (tmp_path / "out" / "images" / "latest-video").iterdir())


def test_with_images_off_no_cover_is_saved_and_no_card_is_shown(youtube, tmp_path):
    live_site(youtube, FOUND)

    doc, line = build(tmp_path / "out", LIVE_FILE, images=False)

    assert doc == {"video": None}
    assert MAXRES not in youtube.urls()
    assert not (tmp_path / "out" / "images").exists()
    assert line.startswith("Latest video: none ")


# --- YouTube does not give a newest video: the live site's video is kept --------------------


DETAILS_FAILURES = {
    "details not answered": lambda youtube: youtube.answers.__setitem__(VIDEOS_URL, requests.ConnectionError("down")),
    "details error": lambda youtube: youtube.answers.__setitem__(VIDEOS_URL, lambda: answer({"error": {"code": 500}}, status=500)),
    "details not JSON": lambda youtube: youtube.answers.__setitem__(VIDEOS_URL, lambda: answer("<html>")),
    "no item": lambda youtube: youtube.videos.__setitem__("items", []),
    "not public": lambda youtube: youtube.videos["items"][0]["status"].__setitem__("privacyStatus", "private"),
    "length missing": lambda youtube: youtube.videos["items"][0]["contentDetails"].pop("duration"),
    "length unreadable": lambda youtube: youtube.videos["items"][0]["contentDetails"].__setitem__("duration", "1:02"),
    "length zero": lambda youtube: youtube.videos["items"][0]["contentDetails"].__setitem__("duration", "P0D"),
}
UPLOADS_FAILURES = {
    "no answer": lambda youtube: youtube.answers.__setitem__(ITEMS_URL, requests.Timeout("slow")),
    "error": lambda youtube: youtube.answers.__setitem__(ITEMS_URL, lambda: answer({"error": {"code": 400}}, status=400)),
    "quota exceeded": lambda youtube: youtube.answers.__setitem__(ITEMS_URL, lambda: answer(
        {"error": {"code": 403, "errors": [{"reason": "quotaExceeded"}]}}, status=403)),
    "not JSON": lambda youtube: youtube.answers.__setitem__(ITEMS_URL, lambda: answer("<html>")),
    "no items list": lambda youtube: youtube.answers.__setitem__(ITEMS_URL, lambda: answer({"kind": "x"})),
    "a public item without a publish time": lambda youtube: youtube.playlist["items"][0]["contentDetails"].pop(
        "videoPublishedAt"),
}
NOT_FOUND = {**DETAILS_FAILURES, **UPLOADS_FAILURES}


@pytest.mark.parametrize("failure", NOT_FOUND)
def test_without_a_newest_video_the_live_sites_video_is_kept_with_its_cover(youtube, tmp_path, failure):
    NOT_FOUND[failure](youtube)
    live_site(youtube, EARLIER)

    doc, line = build(tmp_path / "out", LIVE_FILE)

    assert doc == {"video": EARLIER}
    assert (tmp_path / "out" / EARLIER["cover"]).read_bytes() == JPEG
    assert line.startswith(f"Latest video: kept {OTHER} ")
    asked = youtube.urls()
    assert asked.count(ITEMS_URL) == 1 and asked.count(VIDEOS_URL) <= 1 and asked.count(LIVE_FILE) == 1
    assert MAXRES not in asked


@pytest.mark.parametrize("failure", NOT_FOUND)
@pytest.mark.parametrize("live", [None, "unreadable"])
def test_without_a_newest_video_and_no_live_video_there_is_no_card(youtube, tmp_path, failure, live):
    NOT_FOUND[failure](youtube)
    if live is None:
        live_site(youtube, None)
    else:
        youtube.answers[LIVE_FILE] = lambda: answer({"video": {"id": "bad"}})

    doc, line = build(tmp_path / "out", LIVE_FILE)

    assert doc == {"video": None}
    assert line.startswith("Latest video: none ")


@pytest.mark.parametrize("key", [None, ""])
def test_without_the_key_youtube_is_not_asked_and_the_live_video_is_kept(youtube, tmp_path, key):
    live_site(youtube, EARLIER)

    doc, line = build(tmp_path / "out", LIVE_FILE, key=key)

    assert doc == {"video": EARLIER}
    assert not any("googleapis" in url or "ytimg" in url for url in youtube.urls())
    assert "YOUTUBE_API_KEY" in line


@pytest.mark.parametrize("key", [None, ""])
def test_without_the_key_and_without_a_previous_file_there_is_no_card_and_nothing_is_asked(youtube, tmp_path, key):
    doc, line = build(tmp_path / "out", None, key=key)

    assert doc == {"video": None}
    assert youtube.asked == []
    assert line.startswith("Latest video: none ")


def test_a_kept_video_whose_cover_cannot_be_copied_shows_no_card(youtube, tmp_path):
    NOT_FOUND["no answer"](youtube)
    live_site(youtube, EARLIER, cover=False)

    doc, line = build(tmp_path / "out", LIVE_FILE)

    assert doc == {"video": None}
    assert youtube.urls().count(f"{LIVE}/{EARLIER['cover']}") == 1
    assert line.startswith("Latest video: none ")


@pytest.mark.parametrize("cover", [
    lambda: answer(_png(), kind="image/jpeg"),
    lambda: answer(b"", status=301, kind=None, location="https://elsewhere.test/x.jpg"),
    lambda: jpeg_answer(JPEG + b"\0" * (10 * MB)),
])
def test_a_kept_cover_follows_the_image_safety_rules(youtube, tmp_path, cover):
    NOT_FOUND["no answer"](youtube)
    live_site(youtube, EARLIER, cover=False)
    youtube.answers[f"{LIVE}/{EARLIER['cover']}"] = cover

    doc, _ = build(tmp_path / "out", LIVE_FILE)

    assert doc == {"video": None}
    assert "https://elsewhere.test/x.jpg" not in youtube.urls()


def test_with_images_off_a_kept_video_shows_no_card(youtube, tmp_path):
    NOT_FOUND["no answer"](youtube)
    live_site(youtube, EARLIER)

    doc, _ = build(tmp_path / "out", LIVE_FILE, images=False)

    assert doc == {"video": None}
    assert not (tmp_path / "out" / "images").exists()


def test_a_local_previous_file_keeps_its_video_with_the_cover_beside_it(youtube, tmp_path):
    NOT_FOUND["no answer"](youtube)
    previous = local_site(tmp_path / "previous", EARLIER)

    doc, line = build(tmp_path / "out", previous)

    assert doc == {"video": EARLIER}
    assert (tmp_path / "out" / EARLIER["cover"]).read_bytes() == JPEG
    assert line.startswith(f"Latest video: kept {OTHER} ")


@pytest.mark.parametrize("cover", ["missing", "not a JPEG"])
def test_a_local_previous_file_without_its_cover_shows_no_card(youtube, tmp_path, cover):
    NOT_FOUND["no answer"](youtube)
    previous = local_site(tmp_path / "previous", EARLIER, cover=False)
    if cover == "not a JPEG":
        (tmp_path / "previous" / EARLIER["cover"]).parent.mkdir(parents=True)
        (tmp_path / "previous" / EARLIER["cover"]).write_bytes(_png())

    doc, _ = build(tmp_path / "out", previous)

    assert doc == {"video": None}


# --- The key and the cache ----------------------------------------------------------------


def test_the_key_never_reaches_the_result_line_also_when_an_error_names_the_address(youtube, tmp_path):
    youtube.answers[ITEMS_URL] = requests.ConnectionError(f"failed for url {ITEMS_URL}?key={KEY}")
    youtube.answers[LIVE_FILE] = requests.ConnectionError(f"failed, key={KEY}")

    _, line = build(tmp_path / "out", LIVE_FILE)

    assert KEY not in line


def test_youtube_is_always_asked_never_answered_from_or_saved_to_the_cache(youtube, tmp_path):
    with http.kept_however_old():
        build(tmp_path / "first")
        build(tmp_path / "second")

    assert youtube.urls().count(ITEMS_URL) == 2 and youtube.urls().count(VIDEOS_URL) == 2
    assert youtube.urls().count(MAXRES) == 2
    assert list(config.CACHE_DIR.rglob("*")) == []
    assert http.counts.kept == 0


# --- Through elfantasy site-data ---------------------------------------------------------


def site_data(out: Path, *flags: str) -> int:
    return cli.main(["site-data", "--out", str(out), *flags])


@pytest.fixture
def cli_youtube(league, youtube, monkeypatch):
    """The fake league (``test_site_data``) with YouTube and the live site behind ``requests``."""
    from elfantasy import injury_list

    def no_report(ttl=None, fresh=False):
        raise OSError("the injury report is not served in these tests")

    monkeypatch.setattr(injury_list, "fetch_report", no_report)
    monkeypatch.setattr(injury_list, "fetch_sphere", no_report)
    monkeypatch.delenv("EFH_IMAGES", raising=False)
    return youtube


def test_site_data_without_the_key_or_a_previous_file_writes_no_video_and_completes(league, tmp_path, capsys):
    assert run(tmp_path) == 0

    assert read(tmp_path, "latest-video") == {"video": None}
    assert "Latest video: none (YOUTUBE_API_KEY is not set" in capsys.readouterr().out


def test_site_data_writes_the_newest_video_and_counts_its_requests(cli_youtube, tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("YOUTUBE_API_KEY", KEY)

    assert site_data(tmp_path / "out", "--previous-video", LIVE_FILE) == 0

    assert read(tmp_path / "out", "latest-video") == {"video": FOUND}
    assert (tmp_path / "out" / FOUND["cover"]).read_bytes() == JPEG
    output = capsys.readouterr()
    assert f"Latest video: found {ID}" in output.out
    assert KEY not in output.out + output.err
    (network,) = re.findall(r"^network: (\d+) requests", output.err, re.MULTILINE)
    assert int(network) == len(cli_youtube.asked)
    assert ITEMS_URL in cli_youtube.urls() and VIDEOS_URL in cli_youtube.urls() and MAXRES in cli_youtube.urls()


def test_site_data_keeps_the_live_sites_video_when_youtube_fails(cli_youtube, tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("YOUTUBE_API_KEY", KEY)
    NOT_FOUND["quota exceeded"](cli_youtube)
    live_site(cli_youtube, EARLIER)

    assert site_data(tmp_path / "out", "--previous-video", LIVE_FILE) == 0

    assert read(tmp_path / "out", "latest-video") == {"video": EARLIER}
    assert f"Latest video: kept {OTHER}" in capsys.readouterr().out


def test_site_data_never_fails_because_of_youtube_or_the_live_site(cli_youtube, tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("YOUTUBE_API_KEY", KEY)
    cli_youtube.answers[ITEMS_URL] = requests.ConnectionError("down")
    cli_youtube.answers[LIVE_FILE] = requests.ConnectionError("down")

    assert site_data(tmp_path / "out", "--previous-video", LIVE_FILE) == 0

    assert read(tmp_path / "out", "latest-video") == {"video": None}
    assert "Latest video: none " in capsys.readouterr().out
