"""``elfantasy site-data`` draws a 1200 x 675 picture for X of every news item.

The unit tests draw from rows of the committed sample export (``web/sample-data``) and items made
by ``news_feed.build``, with real Pillow images as photos and crests. The command tests run the
whole export on the captured season feed with the fake image server of ``test_site_images``.
Nothing reaches the network.
"""

from __future__ import annotations

import copy
import io
import json
import tomllib
from importlib import resources

import pytest
from PIL import Image, ImageFont

import test_site_data
from elfantasy import news_feed, news_images
from test_news_feed import CLUBS_DOC, EARLIER, NOW, REPORT, SAMPLE, entry, injuries_doc, previous, row
from test_site_data import league, read, run  # noqa: F401  (fixtures)
from test_site_images import PLAYER, photo_url, response, server  # noqa: F401  (fixtures)

PLAYERS_DOC = json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))
HUNTER = {**PLAYERS_DOC["players"][0], "code": "005985", "name": "Shane Hunter", "club": "PAR",
          "slug": "shane-hunter", "photo_file": None, "left_club_on": None}
RED = (230, 30, 30, 255)
WIDE = news_images.NAME_WIDTH


def png(size=(750, 1000), colour=RED) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGBA", size, colour).save(buffer, "PNG")
    return buffer.getvalue()


def files_with_items(*, before="fit", fields=None, people=(HUNTER,), carried=()) -> dict:
    """The data files of a run whose news has Shane Hunter's change from ``before``."""
    club_code = people[0]["club"]
    entries = [] if fields is None else [entry("005985", club=club_code, **fields)]
    doc = news_feed.build(previous({"005985": row(before, club_code)}, carried), {"players": list(people)},
                          injuries_doc(*entries), NOW, CLUBS_DOC)
    return {"players.json": {"players": copy.deepcopy(list(people))}, "clubs.json": copy.deepcopy(CLUBS_DOC),
            news_feed.FILE: doc}


def club(code: str) -> dict:
    return next(c for c in CLUBS_DOC["clubs"] if c["code"] == code)


def warnings_to(said: list[str]):
    return said.append


# --- A picture per item -------------------------------------------------------------------------


def test_every_item_new_or_carried_gets_its_png_and_names_it(tmp_path):
    carried = files_with_items(fields=dict(status="out", rounds=(15,)))[news_feed.FILE]["items"][0]
    carried = {**carried, "id": "20261205T070000Z-005985", "seen_at": EARLIER}
    files = files_with_items(before="out", fields=None, carried=[carried])
    said: list[str] = []

    assert news_images.save(files, tmp_path, warnings_to(said)) == (2, 0)

    items = files[news_feed.FILE]["items"]
    assert [i["image"] for i in items] == [f"images/news/{i['id']}.png" for i in items]
    for item in items:
        with Image.open(tmp_path / item["image"]) as image:
            assert (image.format, image.size) == ("PNG", (1200, 675))
    assert said == []


def test_a_picture_already_in_the_folder_is_kept_and_not_drawn_again(tmp_path):
    files = files_with_items(fields=dict(status="out", rounds=(17,)))
    (item,) = files[news_feed.FILE]["items"]
    target = tmp_path / "images" / "news" / f"{item['id']}.png"
    target.parent.mkdir(parents=True)
    target.write_bytes(b"drawn by an earlier run")

    assert news_images.save(files, tmp_path, warnings_to([])) == (0, 0)

    assert item["image"] == f"images/news/{item['id']}.png"
    assert target.read_bytes() == b"drawn by an earlier run"


def test_a_failed_drawing_leaves_the_image_null_warns_and_the_other_items_are_drawn(tmp_path, monkeypatch):
    carried = files_with_items(fields=dict(status="out", rounds=(15,)))[news_feed.FILE]["items"][0]
    carried = {**carried, "id": "20261205T070000Z-005985", "seen_at": EARLIER}
    files = files_with_items(before="out", fields=None, carried=[carried])
    real = news_images.draw

    def draw(item, player, club_row, out):
        if item["id"] == carried["id"]:
            raise OSError("disk full")
        return real(item, player, club_row, out)

    monkeypatch.setattr(news_images, "draw", draw)
    said: list[str] = []

    assert news_images.save(files, tmp_path, warnings_to(said)) == (1, 1)

    new, old = files[news_feed.FILE]["items"]
    assert new["image"] == f"images/news/{new['id']}.png" and (tmp_path / new["image"]).is_file()
    assert old["image"] is None
    assert not (tmp_path / "images" / "news" / f"{old['id']}.png").exists()
    assert said == [f"News image not drawn for {old['id']}: disk full"]


# --- What the card says ---------------------------------------------------------------------------


def test_the_card_says_status_change_name_club_tags_round_reason_site_and_source():
    files = files_with_items(fields=dict(status="out", rounds=(17, 18), reason="injury", injury_type="Knee",
                                         note="Knee injury. Out of rounds 17 to 18."),
                             people=({**HUNTER, "club": "IST"},))
    (item,) = files[news_feed.FILE]["items"]

    assert news_images.card_text(item, HUNTER, club("IST")) == {
        "eyebrow": "Status change", "name": "Shane Hunter", "club": "Efes · EFS", "from": "Available",
        "to": "Out", "round": "R17", "reason": "Knee injury", "site": "eurofantasyhoops.com",
        "source": "Source: BasketNews",
    }


# The reason is the note's first sentence, as the site words it: a source's own label ("Meniscus
# injury", "Torn ACL") as written, a body part ("Ankle") with "injury" after it.
@pytest.mark.parametrize(("before", "fields", "tags", "reason"), [
    ("out", dict(status="doubtful", rounds=(17,), reason="illness", injury_type=None,
                 note="Illness. Doubtful for round 17."), ("Out", "Doubtful"), "Illness"),
    ("doubtful", dict(status="gtd", rounds=(17,), reason="coach", injury_type=None,
                      note="Coach's decision. Game-time decision for round 17."),
     ("Doubtful", "Game-time decision"), "Coach's decision"),
    ("gtd", dict(status="out", rounds=(17,), reason="none", injury_type=None, note="Out of round 17."),
     ("Game-time decision", "Out"), None),
    ("fit", dict(status="out", rounds=(17,), reason="injury", injury_type=None, note="Injury. Out of round 17."),
     ("Available", "Out"), "Injury"),
    ("fit", dict(status="out", rounds=(17,), reason="injury", injury_type="Meniscus injury",
                 note="Meniscus injury. Out of round 17."), ("Available", "Out"), "Meniscus injury"),
    ("fit", dict(status="out", rounds=(17,), reason="injury", injury_type="Torn ACL",
                 note="Torn ACL. Out for the rest of the season."), ("Available", "Out"), "Torn ACL"),
    ("out", None, ("Out", "Back"), None),
    ("gtd", dict(status="expected", rounds=(18,), reason="injury", injury_type="Ankle",
                 note="Ankle injury. Expected to play in round 18."), ("Game-time decision", "Back"), "Ankle injury"),
])
def test_the_tags_are_the_strips_and_the_reason_is_given_only_when_known(before, fields, tags, reason):
    (item,) = files_with_items(before=before, fields=fields)[news_feed.FILE]["items"]

    text = news_images.card_text(item, HUNTER, club("PAR"))

    assert (text["from"], text["to"], text["reason"]) == (*tags, reason)


def test_no_round_and_no_source_leave_the_badge_and_the_source_line_out_and_an_unknown_club_shows_its_code():
    (item,) = files_with_items(fields=dict(status="out", rounds=(17,)))[news_feed.FILE]["items"]
    item = {**item, "round": None, "source": None, "club": "XYZ"}

    text = news_images.card_text(item, None, None)

    assert (text["round"], text["source"], text["club"], text["name"]) == (None, None, "XYZ", "Shane Hunter")


# --- A long name fits ---------------------------------------------------------------------------


def test_a_short_name_is_one_line_at_the_largest_size():
    size, lines = news_images.name_layout("Mike James")

    assert (size, lines) == (news_images.NAME_SIZE, ["Mike James"])


def test_a_name_a_little_too_wide_shrinks_on_one_line_before_it_breaks_in_two():
    size, lines = news_images.name_layout("Metecan Birsen")

    assert lines == ["Metecan Birsen"]
    assert news_images.ONE_LINE_MIN <= size < news_images.NAME_SIZE
    assert news_images.Text(800, size).width("Metecan Birsen") <= WIDE


@pytest.mark.parametrize("name", [
    "Giannoulis Larentzakis-Papadopoulos",
    "Nikola Kalinic Milutinov Vezenkov Papanikolaou",
    "Wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww",
])
def test_a_long_name_shrinks_to_at_most_two_lines_that_fit_and_lose_no_letter(name):
    size, lines = news_images.name_layout(name)

    assert 1 <= len(lines) <= 2
    assert " ".join(lines) == name
    font = news_images.Text(800, size)
    assert all(font.width(line) <= WIDE for line in lines)
    assert size < news_images.NAME_SIZE


# --- Photo and crest ------------------------------------------------------------------------------


def test_the_photo_fills_the_right_side_and_a_missing_photo_or_crest_still_draws(tmp_path):
    (item,) = files_with_items(fields=dict(status="out", rounds=(17,)))[news_feed.FILE]["items"]
    (tmp_path / "images" / "players").mkdir(parents=True)
    (tmp_path / "images" / "players" / "005985.png").write_bytes(png())
    (tmp_path / "images" / "clubs").mkdir(parents=True)
    (tmp_path / "images" / "clubs" / "par.png").write_bytes(png((60, 60)))
    (tmp_path / "images" / "players" / "broken.png").write_bytes(b"not a picture")
    with_photo = {**HUNTER, "photo_file": "images/players/005985.png"}
    crest = {**club("PAR"), "crest_file": "images/clubs/par.png"}

    def reddish(image, xy):
        r, g, b = image.getpixel(xy)[:3]
        return r > 150 and g < 90 and b < 90

    drawn = news_images.draw(item, with_photo, crest, tmp_path)
    assert drawn.size == (1200, 675)
    assert reddish(drawn, (900, 400)) and reddish(drawn, (900, 670))

    for player, club_row in [
        (HUNTER, crest),
        ({**HUNTER, "photo_file": "images/players/404.png"}, club("PAR")),
        ({**HUNTER, "photo_file": "images/players/broken.png"}, {**club("PAR"), "crest_file": "images/clubs/x.png"}),
        (None, None),
    ]:
        bare = news_images.draw(item, player, club_row, tmp_path)
        assert bare.size == (1200, 675)
        assert not reddish(bare, (900, 670))


# --- The font ---------------------------------------------------------------------------------------


def test_rubik_is_shipped_with_the_package_with_its_licence():
    fonts = resources.files("elfantasy") / "fonts"
    names = {path.name for path in fonts.iterdir()}
    for weight in news_images.WEIGHTS:
        for subset in ("latin", "latin-ext"):
            assert f"rubik-{subset}-{weight}-normal.woff" in names
    assert "SIL Open Font License" in (fonts / "LICENSE").read_text(encoding="utf-8")
    project = tomllib.loads((test_site_data.REPO / "pyproject.toml").read_text(encoding="utf-8"))
    assert {"fonts/*.woff", "fonts/LICENSE"} <= set(project["tool"]["setuptools"]["package-data"]["elfantasy"])


def test_a_letter_the_latin_file_lacks_is_drawn_from_the_latin_ext_file():
    assert news_images.font_file("D", 800).name == "rubik-latin-800-normal.woff"
    assert news_images.font_file("é", 800).name == "rubik-latin-800-normal.woff"
    assert news_images.font_file("Đ", 800).name == "rubik-latin-ext-800-normal.woff"
    assert news_images.font_file("ž", 600).name == "rubik-latin-ext-600-normal.woff"

    def ink(font: ImageFont.FreeTypeFont, text: str) -> bytes:
        image = Image.new("L", (200, 120))
        from PIL import ImageDraw
        ImageDraw.Draw(image).text((10, 10), text, font=font, fill=255)
        return image.tobytes()

    latin = ImageFont.truetype(str(news_images.font_file("D", 800)), 60)
    ext = ImageFont.truetype(str(news_images.font_file("Đ", 800)), 60)
    # The latin file has no Đ: what it draws is not the letter the latin-ext file draws.
    assert ink(latin, "Đ") != ink(ext, "Đ")
    runs = news_images.Text(800, 60).runs("Đorđević")
    assert [(font.path, text) for font, text in runs] == [
        (str(news_images.font_file("Đ", 800)), "Đ"), (str(news_images.font_file("o", 800)), "or"),
        (str(news_images.font_file("đ", 800)), "đ"), (str(news_images.font_file("e", 800)), "evi"),
        (str(news_images.font_file("ć", 800)), "ć"),
    ]


# --- The command ----------------------------------------------------------------------------------


def two_runs(tmp_path) -> tuple[dict, object]:
    """A baseline run, then a run whose previous file had PLAYER out: his Back item."""
    assert run(tmp_path / "first") == 0
    first = read(tmp_path / "first", "news")
    first["statuses"][PLAYER] = {"status": "out", "club": first["statuses"][PLAYER]["club"], "source": REPORT}
    (tmp_path / "edited.json").write_text(json.dumps(first), encoding="utf-8")
    out = tmp_path / "second"
    assert test_site_data.cli.main(["site-data", "--out", str(out), "--previous-news", str(tmp_path / "edited.json")]) == 0
    return read(out, "news"), out


def test_the_export_draws_the_picture_of_each_item_with_the_saved_photo(server, league, tmp_path):
    server.answers[photo_url(league, PLAYER)] = lambda: response(png())

    news, out = two_runs(tmp_path)

    (item,) = news["items"]
    assert item["player_code"] == PLAYER
    assert item["image"] == f"images/news/{item['id']}.png"
    with Image.open(out / item["image"]) as image:
        assert image.size == (1200, 675)
        r, g, b = image.convert("RGB").getpixel((900, 670))
        assert r > 150 and g < 90 and b < 90


def test_images_off_draws_no_picture_and_every_image_is_null(server, league, monkeypatch, tmp_path):
    monkeypatch.setenv("EFH_IMAGES", "off")

    news, out = two_runs(tmp_path)

    assert [i["image"] for i in news["items"]] == [None]
    assert not (out / "images").exists()


@pytest.mark.parametrize("reason", ["Rupture of the plantar fascia in his left foot",
                                    "Partial tear of the right quadriceps tendon", "Torn ACL"])
def test_a_long_reason_shrinks_or_wraps_to_stay_inside_the_text_column(reason):
    size, lines = news_images.reason_layout(reason)
    assert len(lines) <= 2 and " ".join(lines) == reason
    assert all(news_images.Text(600, size).width(line) <= news_images.NAME_WIDTH for line in lines)
