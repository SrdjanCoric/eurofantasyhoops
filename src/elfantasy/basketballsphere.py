"""The Basketballsphere EuroLeague injury page, read into rows of plain facts.

The page has a league-wide table (Player, Team, Status, Injury, Back for) that lists the newest
updates, and one table per club (Player, Status, Injury, Expected return) under a heading that
names the club. Tables are found by their header cells, not by class names. Only cell text is
kept: no sentence and no link from the page goes further than this module.

What the rows claim is decided in :func:`elfantasy.injury_list.sphere_reading`.
"""

from __future__ import annotations

import html
import re
import time
from bisect import bisect_left
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

#: A page larger than this, or one that takes longer than this many seconds to read, is not read:
#: the page is untrusted, and no page may stall the build.
MAX_PAGE = 2_000_000
TIME_BUDGET = 5.0

# No pattern here may scan on to the end of the page from every opening tag, so none uses ``.*?``
# or ``[^>]*`` across tags: unclosed tags would make the time grow with the square of the page.
_TAG = re.compile(r"<[^<>]+>")
_LOWER = {c: c + 32 for c in range(ord("A"), ord("Z") + 1)}
_HEADINGS = tuple(f"h{n}" for n in range(1, 7))

_STAMP = re.compile(r'<time\b[^<>]*\bdatetime="([^"]+)"[^<>]*>\s*Updated\s+\d', re.I)
_UPDATED = re.compile(
    r"Updated\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4}),?\s+(\d{1,2}):(\d{2})"
    r"(?:\s*(UTC|GMT|CET|CEST|[+-]\d{2}:?\d{2}))?",
)
_ZONES = {"UTC": 0, "GMT": 0, "CET": 1, "CEST": 2}

MONTHS = {
    name: number
    for number, names in enumerate(
        (("jan", "january"), ("feb", "february"), ("mar", "march"), ("apr", "april"), ("may",),
         ("jun", "june"), ("jul", "july"), ("aug", "august"), ("sep", "sept", "september"),
         ("oct", "october"), ("nov", "november"), ("dec", "december")),
        start=1,
    )
    for name in names
}


class Unreadable(Exception):
    """The page holds no injury table, or only rows that cannot be read; the message says which."""


@dataclass(frozen=True)
class PageRow:
    """One table row, its cells as written. ``back`` is "Back for" or "Expected return".

    ``status`` is ``None`` when the row has no status cell at all, and empty when the cell is.
    """

    player: str
    club: str
    status: str | None
    injury: str
    back: str
    league_wide: bool


@dataclass(frozen=True)
class Page:
    """The page's rows, league-wide table first, and its "Updated" time (``None`` without one)."""

    rows: tuple[PageRow, ...]
    as_of: datetime | None


def _text(fragment: str) -> str:
    return " ".join(html.unescape(_TAG.sub(" ", fragment)).split())


def _as_of(page: str) -> datetime | None:
    stamp = _STAMP.search(page)
    if stamp:
        try:
            moment = datetime.fromisoformat(stamp.group(1))
        except ValueError:
            moment = None
        if moment is not None:
            return moment.replace(tzinfo=timezone.utc) if moment.tzinfo is None else moment.astimezone(timezone.utc)
    found = _UPDATED.search(_text(page))
    if not found:
        return None
    day, month, year, hour, minute, zone = found.groups()
    if month.lower() not in MONTHS:
        return None
    try:
        moment = datetime(int(year), MONTHS[month.lower()], int(day), int(hour), int(minute))
    except ValueError:
        return None
    if zone is None or zone in _ZONES:
        offset = timedelta(hours=_ZONES.get(zone, 0))
    else:
        sign = -1 if zone[0] == "-" else 1
        digits = zone[1:].replace(":", "")
        offset = sign * timedelta(hours=int(digits[:2]), minutes=int(digits[2:]))
    return (moment - offset).replace(tzinfo=timezone.utc)


def _blocks(text: str, lower: str, tag: str, start: int = 0, end: int | None = None):
    """``(open index, inner start, inner end)`` of each ``<tag>...</tag>`` in order.

    Each part of the text is looked at once: a tag with no closing tag, or no ``>``, ends the search.
    """
    end = len(text) if end is None else end
    opening, closing = f"<{tag}", f"</{tag}"
    at = start
    while (at := lower.find(opening, at, end)) != -1:
        follow = lower[at + len(opening): at + len(opening) + 1]
        if follow.isalnum() or follow == "_":
            at += 1
            continue
        inner = lower.find(">", at, end)
        if inner == -1:
            return
        close = lower.find(closing, inner, end)
        if close == -1:
            return
        yield at, inner + 1, close
        at = lower.find(">", close, end) + 1 or end


def _headings(page: str, lower: str) -> tuple[list[int], list[str]]:
    found = sorted((at, _text(page[a:b])) for tag in _HEADINGS for at, a, b in _blocks(page, lower, tag))
    return [at for at, _ in found], [text for _, text in found]


def _table_rows(page: str, deadline: float) -> tuple[list[PageRow], int]:
    """Every injury-table row in page order, and how many injury tables there were."""
    lower = page.translate(_LOWER)
    league: list[PageRow] = []
    clubs: list[PageRow] = []
    tables = 0
    heading_at, heading_text = _headings(page, lower)
    for table_at, table_start, table_end in _blocks(page, lower, "table"):
        if time.monotonic() > deadline:
            raise Unreadable("the page took too long to read")
        heads = [_text(page[a:b]).lower() for _, a, b in _blocks(page, lower, "th", table_start, table_end)]
        if "player" not in heads or "status" not in heads:
            continue
        tables += 1
        league_wide = "team" in heads
        back = next((heads.index(h) for h in ("back for", "expected return") if h in heads), None)
        injury = heads.index("injury") if "injury" in heads else None
        above = bisect_left(heading_at, table_at)
        club = heading_text[above - 1] if above and not league_wide else ""
        for _, row_start, row_end in _blocks(page, lower, "tr", table_start, table_end):
            if time.monotonic() > deadline:
                raise Unreadable("the page took too long to read")
            cells = [_text(page[a:b]) for _, a, b in _blocks(page, lower, "td", row_start, row_end)]
            if not cells:
                continue

            def cell(index: int | None) -> str | None:
                return cells[index] if index is not None and index < len(cells) else None

            (league if league_wide else clubs).append(PageRow(
                player=cell(heads.index("player")) or "",
                club=(cell(heads.index("team")) or "") if league_wide else club,
                status=cell(heads.index("status")),
                injury=cell(injury) or "",
                back=cell(back) or "",
                league_wide=league_wide,
            ))
    return league + clubs, tables


def read_page(page: str) -> Page:
    """The page's injury rows and its "Updated" time.

    Raises :class:`Unreadable` when no injury table is found, or when the tables have rows and
    none has both a player and a status cell. Tables with no rows at all are an empty page.
    """
    if len(page) > MAX_PAGE:
        raise Unreadable("the page is larger than 2 MB")
    rows, tables = _table_rows(page, time.monotonic() + TIME_BUDGET)
    if not tables:
        raise Unreadable("no injury table was found: the layout changed, or a challenge or sign-in page came back")
    if rows and not any(r.player and r.status is not None for r in rows):
        raise Unreadable(f"the layout changed: none of the {len(rows)} rows could be read")
    return Page(rows=tuple(rows), as_of=_as_of(page))


# --- When a player is expected back -------------------------------------------------

_ROUND = re.compile(r"\bround\s*(\d+)", re.I)
_MONTH = r"([a-z]+)\.?"
_DAY_MONTH = re.compile(rf"\b(\d{{1,2}})\s+{_MONTH}(?:,?\s+(\d{{4}}))?", re.I)
_MONTH_DAY = re.compile(rf"\b{_MONTH}\s+(\d{{1,2}})\b(?:,?\s+(\d{{4}}))?", re.I)
_NUMBER_WORDS = {
    word: number
    for number, word in enumerate(
        "one two three four five six seven eight nine ten eleven twelve".split(), start=1
    )
}
_AMOUNT = r"(\d+|" + "|".join(_NUMBER_WORDS) + r")"
_DURATION = re.compile(rf"\b{_AMOUNT}(?:\s*(?:-|–|to)\s*{_AMOUNT})?\s+(day|week|month)s?\b", re.I)
_CHECK_UP = re.compile(r"re-?assess|check[- ]?up|evaluat", re.I)
#: The longest duration read, per unit; a longer one is unknown, so a huge number cannot fail a build.
_LONGEST = {"day": 730, "week": 104, "month": 24}


def _day(day: int, month: int, year: int) -> date | None:
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _date(text: str, as_of: date) -> date | None:
    """A day-and-month date in ``text``; without a year, the year that puts it nearest ``as_of``."""
    for pattern, order in ((_DAY_MONTH, (0, 1)), (_MONTH_DAY, (1, 0))):
        for found in pattern.finditer(text):
            day_text, month_text = (found.group(1 + i) for i in order)
            month = MONTHS.get(month_text.lower())
            if month is None:
                continue
            if found.group(3):
                return _day(int(day_text), month, int(found.group(3)))
            options = [d for y in (as_of.year - 1, as_of.year, as_of.year + 1) if (d := _day(int(day_text), month, y))]
            return min(options, key=lambda d: abs(d - as_of)) if options else None
    return None


def _add_months(day: date, months: int) -> date:
    month = day.month - 1 + months
    year, month = day.year + month // 12, month % 12 + 1
    last = (date(year + month // 12, month % 12 + 1, 1) - timedelta(days=1)).day
    return date(year, month, min(day.day, last))


def _after(text: str, as_of: date) -> date | None:
    """``as_of`` plus the lower bound of the first duration in ``text``; never for a check-up."""
    if _CHECK_UP.search(text):
        return None
    found = _DURATION.search(text)
    if not found:
        return None
    first = found.group(1).lower()
    amount = int(first) if first.isdigit() else _NUMBER_WORDS[first]
    unit = found.group(3).lower()
    if amount > _LONGEST[unit]:
        return None
    if unit == "month":
        return _add_months(as_of, amount)
    return as_of + timedelta(days=amount * (7 if unit == "week" else 1))


def when_back(text: str, as_of: date, *, durations: bool) -> tuple[int | None, date | None]:
    """(round, date) a "Back for" or "Expected return" cell gives; ``None`` for what it does not.

    A round and a day-and-month date are read in every table. ``durations`` also reads "7-9 months",
    "Six weeks" and the like, counted from ``as_of``; a phrase about a check-up gives nothing.
    """
    if _CHECK_UP.search(text):
        return None, None
    found = _ROUND.search(text)
    round_number = int(found.group(1)) if found else None
    day = _date(text, as_of)
    if round_number is None and day is None and durations:
        day = _after(text, as_of)
    return round_number, day
