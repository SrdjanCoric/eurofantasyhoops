"""``elfantasy site-data`` saves player photos and club crests next to the data files.

The league feed is the captured samples (see ``test_site_data``). The image server is a fake
``requests.Session.request`` that answers with real ``requests.Response`` objects, so the
download code reads status, headers and body exactly as it would from the network. Nothing
reaches the network.
"""

from __future__ import annotations

import io
import json
from pathlib import Path

import pytest
import requests
from PIL import Image

from elfantasy import config, http, injury_list, site_data
from test_site_data import FILES, REPO, TOP_LEVEL, League, league, read, run, snapshot, without_club  # noqa: F401

def _small_png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGBA", (30, 40), (200, 50, 50, 255)).save(buffer, "PNG")
    return buffer.getvalue()


#: A real photo, so each saved photo also gets its thumbnail (tests/test_player_thumbnails.py).
PNG = _small_png()
MB = 1024 * 1024


def response(
    body: bytes = PNG,
    *,
    status: int = 200,
    reason: str = "OK",
    kind: str | None = "image/png",
    location: str | None = None,
):
    answer = requests.Response()
    answer.status_code = status
    answer.reason = reason
    if kind is not None:
        answer.headers["Content-Type"] = kind
    if location is not None:
        answer.headers["Location"] = location
    answer.raw = io.BytesIO(body)
    return answer


class Server:
    """Answers every image address with a small PNG unless told otherwise; records each request.

    Like ``requests``, it follows a redirect answer to its ``Location`` unless the caller passes
    ``allow_redirects=False``.
    """

    def __init__(self) -> None:
        self.answers: dict[str, object] = {}
        self.asked: list[str] = []

    def request(self, method, url, **kwargs):
        self.asked.append(url)
        answer = self.answers.get(url, response)
        if isinstance(answer, Exception):
            raise answer
        answered = answer()
        if answered.is_redirect and kwargs.get("allow_redirects", True):
            return self.request(method, answered.headers["Location"], **kwargs)
        return answered


@pytest.fixture
def server(monkeypatch, league, tmp_path_factory) -> Server:
    served = Server()
    monkeypatch.setattr(requests.Session, "request", served.request)
    # An empty download folder, so no image kept by a real run or another test is used.
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path_factory.mktemp("download-folder"))

    def no_report(ttl=None, fresh=False):
        raise OSError("the injury report is not served in these tests")

    # Only image downloads go through this server; the injury report is tested elsewhere.
    monkeypatch.setattr(injury_list, "fetch_report", no_report)
    monkeypatch.setattr(injury_list, "fetch_sphere", no_report)
    monkeypatch.delenv("EFH_IMAGES", raising=False)
    return served


def feed_player(league: League, code: str) -> dict:
    return next(r for r in league.feed["people"]["data"] if r["person"]["code"] == code)


def feed_club(league: League, code: str) -> dict:
    return next(r for r in league.feed["clubs"]["data"] if r["code"] == code)


def photo_url(league: League, code: str) -> str:
    return feed_player(league, code)["images"]["headshot"]


def crest_url(league: League, code: str) -> str:
    return feed_club(league, code)["images"]["crest"]


def player(out: Path, code: str) -> dict:
    return next(p for p in read(out, "players")["players"] if p["code"] == code)


def club(out: Path, code: str) -> dict:
    return next(c for c in read(out, "clubs")["clubs"] if c["code"] == code)


def warnings(capsys) -> list[str]:
    """The error output's lines but the closing ``network:`` line."""
    return [line for line in capsys.readouterr().err.splitlines() if line.strip() and not line.startswith("network: ")]


# A rostered player and a club whose sample rows carry an image address.
PLAYER, CLUB = "003527", "OLY"


# --- Saved files and the fields that name them ---------------------------------------


def test_photos_and_crests_are_saved_under_images_and_named_by_the_fields(server, league, tmp_path):
    league.feed["people"]["data"] = [r for r in league.feed["people"]["data"] if r["person"]["code"] == PLAYER]
    server.answers[photo_url(league, PLAYER)] = lambda: response(b"jpeg bytes", kind="image/jpeg")
    server.answers[crest_url(league, CLUB)] = lambda: response(b"webp bytes", kind="image/webp")

    assert run(tmp_path) == 0

    assert player(tmp_path, PLAYER)["photo_file"] == f"images/players/{PLAYER}.jpg"
    assert (tmp_path / "images" / "players" / f"{PLAYER}.jpg").read_bytes() == b"jpeg bytes"
    assert club(tmp_path, CLUB)["crest_file"] == "images/clubs/oly.webp"
    assert (tmp_path / "images" / "clubs" / "oly.webp").read_bytes() == b"webp bytes"
    for row in read(tmp_path, "clubs")["clubs"]:
        assert row["crest_file"] == f"images/clubs/{row['code'].lower()}.{'webp' if row['code'] == CLUB else 'png'}"
        assert (tmp_path / row["crest_file"]).is_file()
    assert sorted(p.name for p in (tmp_path / "images" / "players").iterdir()) == [f"{PLAYER}.jpg"]


def test_every_player_and_club_with_an_address_is_tried_once_and_saved(server, league, tmp_path):
    assert run(tmp_path) == 0

    players = read(tmp_path, "players")["players"]
    with_photo = [p for p in players if p["photo_file"]]
    assert len(with_photo) == 69
    for p in with_photo:
        assert p["photo_file"] == f"images/players/{p['code']}.png"
        assert (tmp_path / p["photo_file"]).read_bytes() == PNG
    assert len(server.asked) == len(set(server.asked)) == 69 + 20


def test_the_files_with_image_fields_pass_their_schemas(server, league, tmp_path):
    server.answers[photo_url(league, PLAYER)] = requests.ConnectionError("refused")

    assert run(tmp_path) == 0

    site_data.check({name: json.loads((tmp_path / name).read_text()) for name in FILES})


# --- What happens to one image -------------------------------------------------------


def test_no_address_gives_null_with_no_request_and_no_warning(server, league, tmp_path, capsys):
    feed_player(league, PLAYER)["images"] = {}
    feed_club(league, CLUB)["images"] = None

    assert run(tmp_path) == 0

    assert player(tmp_path, PLAYER)["photo_file"] is None
    assert club(tmp_path, CLUB)["crest_file"] is None
    assert not any(PLAYER in w or CLUB in w for w in warnings(capsys))
    assert len(server.asked) == 68 + 19


def test_a_box_score_player_on_no_roster_has_no_photo(server, league, tmp_path):
    from test_site_data import line

    league.lines = [line("000796", "MIROTIC, NIKOLA", "ULK", 160, 16)]

    assert run(tmp_path) == 0

    assert player(tmp_path, "000796")["photo_file"] is None


FAILURES = [
    ("plain http", "address", "http://media.example/x.png", "does not start with https://"),
    ("network error", requests.ConnectionError("connection refused"), None, "download failed"),
    ("timeout", requests.Timeout("read timed out"), None, "download failed"),
    ("not found", lambda: response(status=404, reason="Not Found"), None, "404"),
    ("server error", lambda: response(status=500, reason="Internal Server Error"), None, "500"),
    ("moved", lambda: response(status=301, reason="Moved", location="https://media.example/y.png"), None, "301"),
    ("html", lambda: response(b"<html>", kind="text/html"), None, "text/html"),
    ("svg", lambda: response(b"<svg/>", kind="image/svg+xml"), None, "image/svg+xml"),
    ("no type", lambda: response(kind=None), None, "no file type"),
    ("gif", lambda: response(b"GIF89a", kind="image/gif"), None, "image/gif"),
    ("empty", lambda: response(b""), None, "empty"),
    ("too large", lambda: response(b"x" * (10 * MB + 1)), None, "larger than 10 MB"),
]


@pytest.mark.parametrize("what, answer, address, reason", FAILURES, ids=[f[0] for f in FAILURES])
def test_a_failed_image_gives_null_one_warning_and_the_command_continues(
    server, league, tmp_path, capsys, what, answer, address, reason
):
    if address:
        feed_player(league, PLAYER)["images"]["headshot"] = address
    else:
        server.answers[photo_url(league, PLAYER)] = answer

    assert run(tmp_path) == 0

    assert player(tmp_path, PLAYER)["photo_file"] is None
    lines = warnings(capsys)
    assert len(lines) == 1
    assert "player" in lines[0] and PLAYER in lines[0] and reason in lines[0]
    assert sorted(p.name for p in (tmp_path / "images" / "players").iterdir() if p.is_file()) == sorted(
        f"{p['code']}.png" for p in read(tmp_path, "players")["players"] if p["photo_file"]
    )
    if address:
        assert address not in server.asked


def test_a_failed_crest_names_the_club_code(server, league, tmp_path, capsys):
    server.answers[crest_url(league, CLUB)] = lambda: response(status=403, reason="Forbidden")

    assert run(tmp_path) == 0

    assert club(tmp_path, CLUB)["crest_file"] is None
    [warning] = warnings(capsys)
    assert "club" in warning and CLUB in warning and "403" in warning
    assert not (tmp_path / "images" / "clubs" / "oly.png").exists()


def test_a_type_with_parameters_and_capitals_is_read_by_its_media_type(server, league, tmp_path):
    server.answers[photo_url(league, PLAYER)] = lambda: response(kind="Image/JPEG; charset=binary")

    assert run(tmp_path) == 0

    assert player(tmp_path, PLAYER)["photo_file"] == f"images/players/{PLAYER}.jpg"


def test_a_file_of_exactly_10_mb_is_kept(server, league, tmp_path):
    server.answers[photo_url(league, PLAYER)] = lambda: response(b"x" * (10 * MB))

    assert run(tmp_path) == 0

    assert (tmp_path / "images" / "players" / f"{PLAYER}.png").stat().st_size == 10 * MB


def test_the_closing_line_counts_saved_and_failed_images(server, league, tmp_path, capsys):
    server.answers[photo_url(league, PLAYER)] = lambda: response(status=404, reason="Not Found")
    server.answers[crest_url(league, CLUB)] = requests.Timeout("slow")
    feed_club(league, "MAD")["images"] = None

    assert run(tmp_path) == 0

    out = capsys.readouterr().out
    assert "Images: 86 saved, 2 failed" in out


# --- Images kept in the download folder between runs ------------------------------------


def kept_images() -> list[Path]:
    folder = config.CACHE_DIR / "images"
    return sorted(folder.iterdir()) if folder.exists() else []


def forget_kept_images() -> None:
    for path in kept_images():
        path.unlink()


def test_a_kept_image_is_copied_into_the_output_and_not_downloaded_again(server, league, tmp_path):
    server.answers[crest_url(league, CLUB)] = lambda: response(b"webp bytes", kind="image/webp")
    assert run(tmp_path / "first") == 0
    assert len(kept_images()) == len(server.asked) == 69 + 20
    server.asked.clear()

    assert run(tmp_path / "second") == 0

    assert server.asked == []
    assert read(tmp_path / "second", "players") == read(tmp_path / "first", "players")
    assert read(tmp_path / "second", "clubs") == read(tmp_path / "first", "clubs")
    assert club(tmp_path / "second", CLUB)["crest_file"] == "images/clubs/oly.webp"
    assert (tmp_path / "second" / "images" / "clubs" / "oly.webp").read_bytes() == b"webp bytes"
    first = sorted(p.relative_to(tmp_path / "first") for p in (tmp_path / "first" / "images").rglob("*"))
    second = sorted(p.relative_to(tmp_path / "second") for p in (tmp_path / "second" / "images").rglob("*"))
    assert second == first
    assert (tmp_path / "second" / player(tmp_path / "second", PLAYER)["photo_file"]).read_bytes() == PNG


def test_a_kept_image_counts_as_answered_from_a_kept_copy(server, league, tmp_path, capsys):
    assert run(tmp_path / "first") == 0
    capsys.readouterr()

    assert run(tmp_path / "second") == 0

    assert capsys.readouterr().err.splitlines()[-1].startswith("network: 0 requests, ")
    assert http.counts.kept >= 69 + 20


def test_a_new_address_is_downloaded_even_when_the_old_one_is_kept(server, league, tmp_path):
    assert run(tmp_path / "first") == 0
    server.asked.clear()
    feed_club(league, CLUB)["images"]["crest"] = "https://media.example/new-crest.png"
    server.answers["https://media.example/new-crest.png"] = lambda: response(b"new crest")

    assert run(tmp_path / "second") == 0

    assert server.asked == ["https://media.example/new-crest.png"]
    assert (tmp_path / "second" / "images" / "clubs" / "oly.png").read_bytes() == b"new crest"


def test_a_failed_image_is_not_kept_and_is_tried_again_next_run(server, league, tmp_path):
    server.answers[photo_url(league, PLAYER)] = lambda: response(status=404, reason="Not Found")
    assert run(tmp_path / "first") == 0
    assert len(kept_images()) == 69 + 20 - 1
    server.answers.pop(photo_url(league, PLAYER))
    server.asked.clear()

    assert run(tmp_path / "second") == 0

    assert server.asked == [photo_url(league, PLAYER)]
    assert player(tmp_path / "second", PLAYER)["photo_file"] == f"images/players/{PLAYER}.png"
    assert len(kept_images()) == 69 + 20


def test_a_refused_type_or_partial_download_leaves_nothing_in_the_download_folder(server, league, tmp_path):
    server.answers[photo_url(league, PLAYER)] = lambda: response(b"<svg/>", kind="image/svg+xml")
    server.answers[crest_url(league, CLUB)] = requests.Timeout("slow")

    assert run(tmp_path) == 0

    assert len(kept_images()) == 69 + 20 - 2
    assert all(not p.name.startswith(".") for p in kept_images())


# --- Earlier runs, partial files and refusals ----------------------------------------


def test_a_failed_download_keeps_the_good_file_from_an_earlier_run_and_leaves_no_partial_file(
    server, league, tmp_path, capsys
):
    assert run(tmp_path) == 0
    good = tmp_path / "images" / "players" / f"{PLAYER}.png"
    assert good.read_bytes() == PNG

    forget_kept_images()
    server.answers[photo_url(league, PLAYER)] = lambda: response(b"x" * (10 * MB + 1))
    assert run(tmp_path) == 0

    assert good.read_bytes() == PNG
    assert player(tmp_path, PLAYER)["photo_file"] is None
    folders = [tmp_path / "images" / "players", tmp_path / "images" / "players" / "thumbs", tmp_path / "images" / "clubs"]
    left = [p.name for folder in folders for p in folder.iterdir() if p.is_file()]
    assert all(name.count(".") == 1 and not name.startswith(".") for name in left), left


def test_a_failure_while_the_body_arrives_leaves_no_partial_file(server, league, tmp_path, capsys):
    class Broken(io.BytesIO):
        def read(self, *args, **kwargs):
            if self.tell() > 0:
                raise requests.ConnectionError("connection reset")
            return super().read(4)

    def broken():
        answer = response()
        answer.raw = Broken(PNG)
        return answer

    server.answers[photo_url(league, PLAYER)] = broken

    assert run(tmp_path) == 0

    assert player(tmp_path, PLAYER)["photo_file"] is None
    assert not [p for p in (tmp_path / "images" / "players").iterdir() if p.name.startswith(PLAYER) or p.name.startswith(".")]
    assert "download failed" in " ".join(warnings(capsys))


def test_a_new_download_overwrites_the_same_name_and_leaves_other_files_alone(server, league, tmp_path):
    clubs = tmp_path / "images" / "clubs"
    clubs.mkdir(parents=True)
    (clubs / "oly.png").write_bytes(b"old png")
    (clubs / "oly.jpg").write_bytes(b"old jpg")
    server.answers[crest_url(league, CLUB)] = lambda: response(b"new png")

    assert run(tmp_path) == 0

    assert (clubs / "oly.png").read_bytes() == b"new png"
    assert (clubs / "oly.jpg").read_bytes() == b"old jpg"
    assert club(tmp_path, CLUB)["crest_file"] == "images/clubs/oly.png"


def test_a_refused_run_downloads_nothing_and_changes_nothing(server, league, monkeypatch, tmp_path, capsys):
    out = tmp_path / "out"
    out.mkdir()
    (out / "notes.txt").write_text("kept\n")
    without_club(monkeypatch, tmp_path, "ZAL")

    assert run(out) != 0

    assert server.asked == []
    assert [p.name for p in out.iterdir()] == ["notes.txt"]


def test_the_export_with_images_changes_no_file_in_the_repository(server, league, tmp_path):
    before = snapshot(REPO)

    assert run(tmp_path / "out") == 0

    assert snapshot(REPO) == before
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == sorted([*TOP_LEVEL, "images"])


# --- The EFH_IMAGES setting ----------------------------------------------------------


def test_images_on_is_the_same_as_not_set(server, league, monkeypatch, tmp_path):
    monkeypatch.setenv("EFH_IMAGES", "on")

    assert run(tmp_path) == 0

    assert player(tmp_path, PLAYER)["photo_file"] == f"images/players/{PLAYER}.png"


def test_images_off_downloads_nothing_writes_null_everywhere_and_makes_no_folder(
    server, league, monkeypatch, tmp_path, capsys
):
    monkeypatch.setenv("EFH_IMAGES", "off")

    assert run(tmp_path) == 0

    assert server.asked == []
    assert all(p["photo_file"] is None for p in read(tmp_path, "players")["players"])
    assert all(c["crest_file"] is None for c in read(tmp_path, "clubs")["clubs"])
    assert not (tmp_path / "images").exists()
    assert warnings(capsys) == []


@pytest.mark.parametrize("value", ["maybe", "OFF", "", "1"])
def test_an_unknown_setting_stops_the_export_naming_the_variable_and_both_values(
    server, league, monkeypatch, tmp_path, capsys, value
):
    monkeypatch.setenv("EFH_IMAGES", value)
    out = tmp_path / "out"

    assert run(out) != 0

    said = " ".join((lambda c: c.out + c.err)(capsys.readouterr()).split())
    assert "EFH_IMAGES" in said and "on" in said and "off" in said
    assert not out.exists()
    assert server.asked == []


def test_a_redirect_to_a_plain_http_address_is_not_followed(server, league, tmp_path, capsys):
    plain = "http://other.example/x.png"
    server.answers[photo_url(league, PLAYER)] = lambda: response(
        b"", status=301, reason="Moved Permanently", kind=None, location=plain
    )

    assert run(tmp_path) == 0

    assert plain not in server.asked
    assert player(tmp_path, PLAYER)["photo_file"] is None
    lines = warnings(capsys)
    assert len(lines) == 1 and PLAYER in lines[0] and "301" in lines[0]
