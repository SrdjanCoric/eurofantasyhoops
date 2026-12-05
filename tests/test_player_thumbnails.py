"""``elfantasy site-data`` writes a square head-and-shoulders thumbnail beside each player photo.

The photos are real images made with Pillow and served through the fake image server of
``test_site_images``. Each test photo is painted so the fixed crop area is red and everything
around it green: a thumbnail cut from the wrong place shows green at its edges.
"""

from __future__ import annotations

import io
import json

import pytest
from PIL import Image

from elfantasy import site_data, site_images
from test_site_data import FILES, League, league, read, run  # noqa: F401
from test_site_images import PLAYER, feed_player, photo_url, player, response, server, warnings  # noqa: F401

RED, GREEN = (220, 20, 20, 255), (20, 200, 20, 255)


def crop_box(width: int, height: int) -> tuple[int, int, int, int]:
    """The task's fixed crop: 26 %-74 % of the width, from 1 % of the height down by 48 % of the width."""
    left, right, top = round(width * 0.26), round(width * 0.74), round(height * 0.01)
    return left, top, right, top + (right - left)


def painted(width: int, height: int, *, kind: str = "PNG", clear_corner: bool = False) -> bytes:
    """A photo that is green except the crop area, which is red; optionally a transparent top-left
    quarter of the crop area."""
    photo = Image.new("RGBA", (width, height), GREEN)
    left, top, right, bottom = crop_box(width, height)
    photo.paste(RED, (left, top, right, bottom))
    if clear_corner:
        side = right - left
        photo.paste((0, 0, 0, 0), (left, top, left + side // 4, top + side // 4))
    buffer = io.BytesIO()
    photo.save(buffer, kind) if kind == "PNG" else photo.convert("RGB").save(buffer, kind)
    return buffer.getvalue()


def serve(server, league, code: str, body: bytes, kind: str = "image/png") -> None:
    server.answers[photo_url(league, code)] = lambda: response(body, kind=kind)


def is_red(pixel) -> bool:
    r, g, b, a = pixel
    return a > 200 and r > 150 and g < 90 and b < 90


def codes_with_photos(league: League, count: int) -> list[str]:
    rows = [r for r in league.feed["people"]["data"] if (r.get("images") or {}).get("headshot")]
    codes = sorted({r["person"]["code"] for r in rows})
    assert PLAYER in codes
    return [PLAYER, *[c for c in codes if c != PLAYER]][:count]


# --- A thumbnail per photo -------------------------------------------------------------


def test_a_league_shaped_photo_gets_a_128_px_square_webp_thumbnail_of_the_fixed_crop(server, league, tmp_path):
    serve(server, league, PLAYER, painted(750, 1000, clear_corner=True))

    assert run(tmp_path) == 0

    row = player(tmp_path, PLAYER)
    assert row["photo_file"] == f"images/players/{PLAYER}.png"
    assert row["thumb_file"] == f"images/players/thumbs/{PLAYER}.webp"
    with Image.open(tmp_path / row["thumb_file"]) as thumb:
        assert thumb.format == "WEBP"
        assert thumb.size == (128, 128)
        assert thumb.mode == "RGBA"
        pixels = thumb.load()
        # Every edge of the thumbnail lies inside the red crop area; a box off by a few pixels
        # brings in green.
        for x, y in [(40, 1), (126, 40), (64, 126), (1, 64), (126, 126), (64, 64)]:
            assert is_red(pixels[x, y]), ((x, y), pixels[x, y])
        assert pixels[10, 10][3] < 30  # the transparent quarter stays transparent


def test_the_crop_of_a_750_by_1000_photo_is_the_box_195_10_555_370():
    assert site_images.crop_box(750, 1000) == crop_box(750, 1000) == (195, 10, 555, 370)
    assert site_images.crop_box(600, 900) == crop_box(600, 900)


def test_a_photo_of_another_shape_is_cut_with_the_same_fractions_and_still_square(server, league, tmp_path):
    jpeg, square = codes_with_photos(league, 3)[1:]
    serve(server, league, jpeg, painted(600, 900, kind="JPEG"), kind="image/jpeg")
    serve(server, league, square, painted(800, 800))

    assert run(tmp_path) == 0

    for code in (jpeg, square):
        row = player(tmp_path, code)
        assert row["thumb_file"] == f"images/players/thumbs/{code}.webp"
        with Image.open(tmp_path / row["thumb_file"]) as thumb:
            assert thumb.size == (128, 128)
            pixels = thumb.convert("RGBA").load()
            for x, y in [(40, 2), (125, 40), (64, 125), (2, 64), (64, 64)]:
                assert is_red(pixels[x, y]), (code, (x, y), pixels[x, y])


def test_every_player_row_names_its_thumbnail_and_the_files_pass_their_schemas(server, league, tmp_path):
    serve(server, league, PLAYER, painted(750, 1000))

    assert run(tmp_path) == 0

    players = read(tmp_path, "players")["players"]
    assert all("thumb_file" in p for p in players)
    assert all(list(p)[-2:] == ["photo_file", "thumb_file"] for p in players)
    site_data.check({name: json.loads((tmp_path / name).read_text()) for name in FILES})


# --- The table's other rows ------------------------------------------------------------


@pytest.mark.parametrize(
    "what, body",
    [
        ("not an image", b"\x89PNG\r\n\x1a\nnot really a png"),
        ("too wide for a square crop", None),
        ("another format sent as a png", painted(750, 1000, kind="GIF")),
    ],
)
def test_a_photo_that_cannot_be_read_or_cropped_gives_no_thumbnail_and_the_export_continues(
    server, league, tmp_path, capsys, what, body
):
    other = codes_with_photos(league, 2)[1]
    serve(server, league, PLAYER, body if body is not None else painted(1000, 300))
    serve(server, league, other, painted(750, 1000))

    assert run(tmp_path) == 0

    row = player(tmp_path, PLAYER)
    assert row["photo_file"] == f"images/players/{PLAYER}.png"
    assert row["thumb_file"] is None
    assert not (tmp_path / "images" / "players" / "thumbs" / f"{PLAYER}.webp").exists()
    assert player(tmp_path, other)["thumb_file"] == f"images/players/thumbs/{other}.webp"
    lines = [w for w in warnings(capsys) if PLAYER in w]
    assert len(lines) == 1 and "thumbnail" in lines[0].lower()


def test_a_player_with_no_photo_has_no_thumbnail(server, league, tmp_path):
    feed_player(league, PLAYER)["images"] = {}

    assert run(tmp_path) == 0

    row = player(tmp_path, PLAYER)
    assert row["photo_file"] is None and row["thumb_file"] is None


def test_a_failed_photo_download_gives_no_thumbnail(server, league, tmp_path):
    server.answers[photo_url(league, PLAYER)] = lambda: response(status=404, reason="Not Found")

    assert run(tmp_path) == 0

    row = player(tmp_path, PLAYER)
    assert row["photo_file"] is None and row["thumb_file"] is None


def test_images_off_writes_no_thumbnail(server, league, monkeypatch, tmp_path):
    monkeypatch.setenv("EFH_IMAGES", "off")

    assert run(tmp_path) == 0

    assert all(p["thumb_file"] is None for p in read(tmp_path, "players")["players"])
