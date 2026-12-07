"""The picture for X of every news item: a 1200 x 675 PNG at ``images/news/<item id>.png``.

``elfantasy site-data`` calls :func:`save` after the photos and crests are saved, since the card
shows them. Every item of ``news.json`` gets its picture, this run's and the carried ones, because
each deploy uploads a fresh site; a picture already in the export folder is kept. A picture that
cannot be drawn is a warning and a ``null`` ``image``, never an error. The look is mock-up part E
of the latest-news proposal: a dark card in both themes, in Rubik, the site's own font.

Rubik ships in ``fonts/`` (SIL Open Font Licence) because the export runs before the site's
packages are installed. Each weight is two files, as the site loads it: latin and latin-ext.
"""

from __future__ import annotations

import os
import tempfile
from functools import cache
from pathlib import Path
from typing import Callable

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from . import news_feed
from .injury_list import KNOWN_REASONS

FOLDER = "images/news"
WIDTH, HEIGHT = 1200, 675
FONTS = Path(__file__).parent / "fonts"
WEIGHTS = (500, 600, 700, 800)

#: The code points of Rubik's latin file (``@fontsource/rubik`` 5.3.0 ``unicode.json``); any other
#: letter is drawn from the latin-ext file.
_LATIN = (
    (0x0000, 0x00FF), (0x0131, 0x0131), (0x0152, 0x0153), (0x02BB, 0x02BC), (0x02C6, 0x02C6),
    (0x02DA, 0x02DA), (0x02DC, 0x02DC), (0x0304, 0x0304), (0x0308, 0x0308), (0x0329, 0x0329),
    (0x2000, 0x206F), (0x20AC, 0x20AC), (0x2122, 0x2122), (0x2191, 0x2191), (0x2193, 0x2193),
    (0x2212, 0x2212), (0x2215, 0x2215), (0xFEFF, 0xFEFF), (0xFFFD, 0xFFFD),
)

# The site's dark-theme tokens (web/app/tokens.css) and the mock-up's card colours.
INK, INK2, FAINT = (241, 242, 244), (180, 185, 194), (134, 140, 151)
ACCENT_TEXT, ACCENT, ACCENT_DEEP = (255, 171, 120), (226, 96, 31), (194, 65, 12)
RED_INK = (240, 112, 112)
#: Status -> the base colour of its tag (web/app/site.css ``.st-*``); None is the grey tag.
_TAG_COLOUR = {"out": RED_INK, "doubtful": (221, 117, 54), "gtd": (232, 178, 74), "expected": (20, 187, 164),
               "not_in_squad": (255, 138, 74), "back": (20, 187, 164)}
#: The strip's tag labels (web/lib/injury-card.ts ``STATUSES``, web/lib/news-strip.ts).
_LABEL = {"fit": "Available", "out": "Out", "doubtful": "Doubtful", "gtd": "Game-time decision",
          "expected": "Expected", "not_in_squad": "Not in squad", "unknown": "Uncertain", "back": "Back"}

LEFT, TOP, BOTTOM = 72, 81, 594
NAME_SIZE, NAME_MIN = 84, 8
#: A name shrinks on one line down to this size before it is broken in two.
ONE_LINE_MIN = 60
#: The widest a name line may be: up to the left edge of the photo.
NAME_WIDTH = 560
_PHOTO_RIGHT = 48


def font_file(char: str, weight: int) -> Path:
    """The Rubik file that has ``char``: the latin one, else the latin-ext one."""
    point = ord(char)
    subset = "latin" if any(low <= point <= high for low, high in _LATIN) else "latin-ext"
    return FONTS / f"rubik-{subset}-{weight}-normal.woff"


@cache
def _font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size)


class Text:
    """Rubik at one weight and size, each letter from the file that has it."""

    def __init__(self, weight: int, size: int, tracking: float = 0) -> None:
        self.weight, self.size, self.tracking = weight, size, tracking

    def runs(self, text: str) -> list[tuple[ImageFont.FreeTypeFont, str]]:
        """``text`` split into the longest pieces one file draws."""
        out: list[tuple[ImageFont.FreeTypeFont, str]] = []
        for char in text:
            font = _font(font_file(char, self.weight), self.size)
            if out and out[-1][0] is font:
                out[-1] = (font, out[-1][1] + char)
            else:
                out.append((font, char))
        return out

    def width(self, text: str) -> float:
        return sum(font.getlength(piece) for font, piece in self.runs(text)) + self.tracking * len(text)

    def draw(self, canvas: ImageDraw.ImageDraw, xy: tuple[float, float], text: str, fill) -> float:
        """Draw ``text`` with its top-left corner of the em box at ``xy``; return the width drawn."""
        x, y = xy
        for font, piece in self.runs(text):
            if self.tracking:
                for char in piece:
                    canvas.text((x, y), char, font=font, fill=fill)
                    x += font.getlength(char) + self.tracking
            else:
                canvas.text((x, y), piece, font=font, fill=fill)
                x += font.getlength(piece)
        return x - xy[0]


def name_layout(name: str, width: int = NAME_WIDTH) -> tuple[int, list[str]]:
    """The largest size down to :data:`ONE_LINE_MIN` at which ``name`` fits ``width`` on one line;
    else the largest at which it fits on one line or, split between words, on two; a name that
    never fits is drawn at the smallest size. No letter is ever cut."""
    for size in range(NAME_SIZE, ONE_LINE_MIN - 1, -2):
        if Text(800, size).width(name) <= width:
            return size, [name]
    words = name.split()
    for size in range(NAME_SIZE, NAME_MIN - 1, -2):
        text = Text(800, size)
        if text.width(name) <= width:
            return size, [name]
        splits = [[" ".join(words[:i]), " ".join(words[i:])] for i in range(1, len(words))]
        fitting = [lines for lines in splits if all(text.width(line) <= width for line in lines)]
        if fitting:
            return size, min(fitting, key=lambda lines: max(text.width(line) for line in lines))
    return NAME_MIN, [name]


def reason_layout(reason: str, width: int = NAME_WIDTH) -> tuple[int, list[str]]:
    """The largest size from 34 down to 24 at which ``reason`` fits ``width`` on one line, else the
    largest at which it fits split between two words; no word is cut."""
    words = reason.split()
    splits = [[" ".join(words[:i]), " ".join(words[i:])] for i in range(1, len(words))]
    for lines in ([[reason]], splits):
        for size in range(34, 23, -2):
            text = Text(600, size)
            fitting = [line for line in lines if all(text.width(part) <= width for part in line)]
            if fitting:
                return size, min(fitting, key=lambda line: max(text.width(part) for part in line))
    return 24, [reason]


def card_text(item: dict, player: dict | None, club: dict | None) -> dict:
    """The words on the card of ``item``; ``round``, ``reason`` and ``source`` are None when the
    item does not give them. ``player`` and ``club`` are his ``players.json`` and ``clubs.json``
    rows, None when he or the club is not there."""
    reason = None
    # The note's first sentence is the reason as the site words it ("Ankle injury" for a body part,
    # a source's own label such as "Torn ACL" as written); a note with no reason starts elsewhere.
    if item["note"] and (item["injury_type"] or item["reason"] in ("injury", *KNOWN_REASONS)):
        reason = item["note"].split(". ")[0].removesuffix(".").strip() or None
    club_line = f"{club['short_name']} · {club['fantasy_code']}" if club else item["club"]
    return {
        "eyebrow": "Status change",
        "name": item["player_name"],
        "club": club_line,
        "from": _LABEL[item["from"]],
        "to": _LABEL["back" if item["kind"] == "back" else item["to"]],
        "round": None if item["round"] is None else f"R{item['round']}",
        "reason": reason,
        "site": "eurofantasyhoops.com",
        "source": None if item["source"] is None else f"Source: {item['source']['name']}",
    }


def _picture(out: Path, file: str | None) -> Image.Image | None:
    """The saved photo or crest ``file`` as RGBA, or None when it is missing or unreadable."""
    if file is None:
        return None
    try:
        with Image.open(out / file, formats=["PNG", "JPEG", "WEBP"]) as image:
            return image.convert("RGBA")
    # Pillow raises several unrelated types for a damaged file; the card is drawn without it.
    except Exception:  # noqa: BLE001
        return None


def _mix(colour, other, share: float) -> tuple[int, int, int]:
    return tuple(round(a * share + b * (1 - share)) for a, b in zip(colour, other))


@cache
def _background() -> Image.Image:
    """The mock-up's card: a 135° dark gradient with an orange glow behind the photo."""
    across = Image.linear_gradient("L").rotate(90).resize((WIDTH, HEIGHT))
    down = Image.linear_gradient("L").resize((WIDTH, HEIGHT))
    mask = Image.blend(across.transpose(Image.Transpose.FLIP_LEFT_RIGHT), down, 0.5)
    card = Image.composite(Image.new("RGBA", (WIDTH, HEIGHT), (21, 23, 27, 255)),
                           Image.new("RGBA", (WIDTH, HEIGHT), (32, 36, 42, 255)), mask)
    rx, ry = 1160, 605
    # radial_gradient is 0 at the centre and 179 at the edge of its circle; clear from 70 % out.
    glow = Image.radial_gradient("L").resize((2 * rx, 2 * ry)).point(
        lambda v: max(0, round(0x55 * (1 - v / (179 * 0.7)))))
    layer = Image.new("RGBA", glow.size, ACCENT + (0,))
    layer.putalpha(glow)
    card.alpha_composite(layer, (round(WIDTH * 0.78) - rx, round(HEIGHT * 0.3) - ry))
    return card


def _globe(canvas: ImageDraw.ImageDraw, box: tuple[int, int, int, int]) -> None:
    """The site's mark: a white ball outline in a rounded orange square."""
    x0, y0, x1, y1 = box
    canvas.rounded_rectangle(box, radius=14, fill=ACCENT_DEEP)
    canvas.rounded_rectangle((x0, y0, x1, (y0 + y1) // 2), radius=14, fill=ACCENT)
    canvas.rectangle((x0, (y0 + y1) // 2 - 14, x1, (y0 + y1) // 2), fill=_mix(ACCENT, ACCENT_DEEP, 0.5))
    cx, cy, r = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * 0.3
    white = (255, 255, 255)
    canvas.ellipse((cx - r, cy - r, cx + r, cy + r), outline=white, width=3)
    canvas.line((cx - r, cy, cx + r, cy), fill=white, width=3)
    canvas.line((cx, cy - r, cx, cy + r), fill=white, width=3)


_PAD = 22


def _pill_text(size: int) -> Text:
    return Text(700, size, tracking=size * 0.06)


def _pill_width(label: str, size: int) -> int:
    text = _pill_text(size)
    return round(text.width(label.upper()) - text.tracking + 2 * _PAD)


def _pill(card: Image.Image, xy: tuple[float, float], label: str, status: str | None, faded: bool, size: int) -> float:
    """A tag as the site draws it on the dark theme; return its width."""
    text = _pill_text(size)
    label = label.upper()
    height = 50
    width = _pill_width(label, size)
    base = _TAG_COLOUR.get(status) if status else None
    if base is None:
        ink, fill, line = INK2, (255, 255, 255, 15), (255, 255, 255, 26)
    else:
        ink = _mix(base, INK, 0.75)
        fill, line = base + (round(255 * (0.14 if status == "back" else 0.12)),), \
            base + (round(255 * (0.38 if status == "back" else 0.32)),)
    layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.rounded_rectangle((0, 0, width - 1, height - 1), radius=height // 2, fill=fill, outline=line, width=2)
    text.draw(draw, (_PAD, (height - text.size) / 2 - 2), label, ink + (255,))
    if faded:
        layer.putalpha(layer.getchannel("A").point(lambda a: round(a * 0.62)))
    card.paste(layer, (round(xy[0]), round(xy[1])), layer)
    return width


def _arrow(canvas: ImageDraw.ImageDraw, x: float, cy: float) -> float:
    canvas.line((x, cy, x + 30, cy), fill=FAINT, width=5)
    canvas.line((x + 18, cy - 13, x + 31, cy, x + 18, cy + 13), fill=FAINT, width=5, joint="curve")
    return 34


def _initials(name: str) -> str:
    words = name.split()
    return "".join(word[0] for word in (words[:1] + words[-1:] if len(words) > 1 else words)).upper()


def draw(item: dict, player: dict | None, club: dict | None, out: Path) -> Image.Image:
    """The card of ``item``, with the photo and crest saved under ``out`` when they are there."""
    words = card_text(item, player, club)
    # RGB, so that drawing with a see-through colour blends into the card (it would replace RGBA pixels).
    card = _background().convert("RGB")
    photo = _picture(out, player and player["photo_file"])
    if photo is not None:
        photo = photo.resize((round(photo.width * HEIGHT / photo.height), HEIGHT), Image.Resampling.LANCZOS)
        at = (WIDTH - _PHOTO_RIGHT - photo.width, 0)
        shadow = Image.new("L", card.size, 0)
        shadow.paste(photo.getchannel("A").point(lambda a: a * 150 // 255), (at[0], at[1] + 20))
        card.paste((0, 0, 0), (0, 0), shadow.filter(ImageFilter.GaussianBlur(30)))
        card.paste(photo, at, photo)
    else:
        canvas = ImageDraw.Draw(card, "RGBA")
        cx, cy, r = WIDTH - _PHOTO_RIGHT - 253, 380, 170
        canvas.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 255, 255, 20), outline=(255, 255, 255, 40), width=2)
        initials = Text(800, 130)
        letters = _initials(words["name"])
        initials.draw(canvas, (cx - initials.width(letters) / 2, cy - 82), letters, INK2)
    canvas = ImageDraw.Draw(card, "RGBA")

    if words["round"]:
        badge = Text(800, 28)
        width = round(badge.width(words["round"])) + 36
        x1, y0 = WIDTH - _PHOTO_RIGHT, round(HEIGHT * 0.1)
        canvas.rounded_rectangle((x1 - width, y0, x1, y0 + 48), radius=16, fill=(255, 255, 255, 31))
        badge.draw(canvas, (x1 - width + 18, y0 + 8), words["round"], INK)

    # Top: status change, name, club.
    y = TOP
    canvas.ellipse((LEFT, y + 8, LEFT + 16, y + 24), fill=RED_INK)
    Text(700, 26, tracking=2.6).draw(canvas, (LEFT + 30, y), words["eyebrow"].upper(), ACCENT_TEXT)
    y += 26 + 18
    size, lines = name_layout(words["name"])
    name = Text(800, size)
    for line in lines:
        name.draw(canvas, (LEFT, y - size * 0.08), line, INK)
        y += round(size * 1.08)
    y += 14
    crest = _picture(out, club and club["crest_file"])
    if crest is not None:
        crest.thumbnail((48, 48), Image.Resampling.LANCZOS)
        card.paste(crest, (LEFT + (48 - crest.width) // 2, y + (48 - crest.height) // 2), crest)
    else:
        code = Text(800, 15)
        label = club["fantasy_code"] if club else item["club"]
        canvas.rounded_rectangle((LEFT, y, LEFT + 48, y + 48), radius=12, fill=(255, 255, 255, 20),
                                 outline=(255, 255, 255, 40), width=2)
        code.draw(canvas, (LEFT + 24 - code.width(label) / 2, y + 14), label, INK2)
    Text(600, 32).draw(canvas, (LEFT + 64, y + 4), words["club"], INK2)
    top_end = y + 48

    # Bottom: the site's mark and address.
    foot = BOTTOM - 48
    _globe(canvas, (LEFT, foot, LEFT + 48, foot + 48))
    Text(700, 26).draw(canvas, (LEFT + 64, foot + 9), words["site"], INK2)

    # Middle: old tag -> new tag, the reason, the source.
    reason_size, reason_lines = reason_layout(words["reason"]) if words["reason"] else (34, [])
    middle = 50 + (18 + round(reason_size * 1.1) * len(reason_lines) if reason_lines else 0) + (12 + 26 if words["source"] else 0)
    y = top_end + (foot - top_end - middle) / 2
    # Two long tags ("Not in squad", "Game-time decision") shrink to stay clear of the photo.
    size = next((size for size in range(28, 17, -1)
                 if _pill_width(words["from"], size) + 76 + _pill_width(words["to"], size) <= NAME_WIDTH), 18)
    x = LEFT
    x += _pill(card, (x, y), words["from"], None if item["from"] == "fit" else item["from"], True, size) + 14
    x += _arrow(canvas, x, y + 25) + 14
    _pill(card, (x, y), words["to"], "back" if item["kind"] == "back" else item["to"], False, size)
    y += 50
    if words["reason"]:
        y += 18
        for line in reason_lines:
            Text(600, reason_size).draw(canvas, (LEFT, y - 4), line, INK)
            y += round(reason_size * 1.1)
    if words["source"]:
        y += 12
        Text(500, 24).draw(canvas, (LEFT, y - 3), words["source"], FAINT)
    return card


def _write(image: Image.Image, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(prefix=f".{target.stem}.", suffix=".part", dir=target.parent)
    try:
        with os.fdopen(handle, "wb") as file:
            image.save(file, "PNG", optimize=True)
        os.replace(temporary, target)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def save(files: dict[str, dict], out: Path, warn: Callable[[str], None]) -> tuple[int, int]:
    """Give every ``news.json`` item its picture under ``out/images/news/`` and name it in the item's
    ``image``; a picture already there is kept. Returns (drawn, failed)."""
    players = {row["code"]: row for row in files["players.json"]["players"]}
    clubs = {row["code"]: row for row in files["clubs.json"]["clubs"]}
    drawn = failed = 0
    for item in files[news_feed.FILE]["items"]:
        name = f"{FOLDER}/{item['id']}.png"
        target = out / name
        if not target.is_file():
            try:
                _write(draw(item, players.get(item["player_code"]), clubs.get(item["club"]), out), target)
            # Like a photo that cannot be saved, a picture that cannot be drawn never stops the export.
            except Exception as error:  # noqa: BLE001
                failed += 1
                warn(f"News image not drawn for {item['id']}: {error}")
                continue
            drawn += 1
        item["image"] = name
    return drawn, failed
