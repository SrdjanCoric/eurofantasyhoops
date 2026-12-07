"""When a source says an injured player is back, read from the source's own words by fixed rules.

Three kinds of fact are read: a round ("Estimated return is Round 19-21"), a stretch of the
calendar ("Late January 2027", "until mid-February/mid-March") and a length of absence ("2-3
weeks", "about five months"). A length becomes dates only when the source itself gives the day it
counts from (BasketNews writes it as ``(11.26)``); it is never counted from the day a page was
updated. The phrases kept for the notes are built here from the facts, never copied.
"""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date, timedelta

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
_MONTH_NAMES = {number: calendar.month_name[number] for number in range(1, 13)}

_NUMBER_WORDS = {
    word: number
    for number, word in enumerate(
        "one two three four five six seven eight nine ten eleven twelve".split(), start=1
    )
}
_NUMBER_WORDS.update({"a": 1, "an": 1})
_AMOUNT = r"(\d+|" + "|".join(sorted(_NUMBER_WORDS, key=len, reverse=True)) + r")"
_DURATION = re.compile(
    rf"(?:\b(about|around|approximately|roughly|up\s+to)\s+)?\b{_AMOUNT}"
    rf"(?:\s*(?:-|–|to)\s*{_AMOUNT})?\s+(day|week|month)s?\b",
    re.I,
)
_SEVERAL = re.compile(r"\bseveral\s+(day|week|month)s\b", re.I)
#: The longest duration read, per unit; a longer one is unknown, so a huge number cannot fail a build.
_LONGEST = {"day": 730, "week": 104, "month": 24}

_PART = r"(early|mid|late|(?:the\s+)?end\s+of(?:\s+the)?)"
_MONTH = "(" + "|".join(sorted(MONTHS, key=len, reverse=True)) + r")\b\.?"
_ONE = rf"(?:{_PART}[\s-]+)?{_MONTH}(?:,?\s+(\d{{4}}))?"
_WINDOW = re.compile(rf"\b{_ONE}(?:\s*(?:/|–|-|\bto\b|\bor\b)\s*{_ONE})?", re.I)


@dataclass(frozen=True)
class Length:
    """A length of absence as a source gives it: ``low`` to ``high`` of ``unit``.

    ``kind`` is ``about`` for "about", "around" and the like, ``up_to`` for "up to", ``several``
    for "several months" (no number), and empty otherwise.
    """

    low: int | None
    high: int | None
    unit: str
    kind: str = ""

    def text(self) -> str:
        """Our wording: "2–3 weeks", "about 5 months", "up to 3 months", "several months"."""
        if self.kind == "several":
            return f"several {self.unit}s"
        amount = f"{self.low}–{self.high}" if self.high not in (None, self.low) else str(self.low)
        plural = "" if amount == "1" else "s"
        lead = {"about": "about ", "up_to": "up to "}.get(self.kind, "")
        return f"{lead}{amount} {self.unit}{plural}"


@dataclass(frozen=True)
class Window:
    """A stretch of the calendar a source names for the return: first and last day, and our wording."""

    first: date
    last: date
    text: str


def add(day: date, amount: int, unit: str) -> date:
    """``day`` plus ``amount`` days, weeks or months; a month past a short month stops at its last day."""
    if unit == "month":
        month = day.month - 1 + amount
        year, month = day.year + month // 12, month % 12 + 1
        return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))
    return day + timedelta(days=amount * (7 if unit == "week" else 1))


def _amount(text: str) -> int:
    text = text.lower()
    return int(text) if text.isdigit() else _NUMBER_WORDS[text]


def length(text: str) -> Length | None:
    """The first length of absence in ``text``, or ``None``; one over the cap is unknown."""
    found = _DURATION.search(text)
    if found:
        qualifier, low, high, unit = found.groups()
        unit = unit.lower()
        low_n = _amount(low)
        high_n = _amount(high) if high else None
        if max(low_n, high_n or 0) > _LONGEST[unit]:
            return None
        kind = "" if not qualifier else "up_to" if qualifier.lower().startswith("up") else "about"
        return Length(low_n, high_n, unit, kind)
    several = _SEVERAL.search(text)
    if several:
        return Length(None, None, several.group(1).lower(), "several")
    return None


def dates_after(since: date, span: Length) -> tuple[date | None, date | None]:
    """(earliest, latest) return day of a length counted from the day the source gives.

    A range gives both; "up to" gives only the latest; any other single length gives the earliest.
    """
    if span.kind == "several" or span.low is None:
        return None, None
    if span.kind == "up_to":
        return None, add(since, span.low, span.unit)
    first = add(since, span.low, span.unit)
    last = add(since, span.high, span.unit) if span.high not in (None, span.low) else None
    return first, last


_PART_DAYS = {"early": (1, 10), "mid": (11, 20), "late": (21, 31), "end": (21, 31)}
_PART_WORDS = {"early": "early ", "mid": "mid-", "late": "late ", "end": "end of "}


def _part(word: str | None) -> str | None:
    if not word:
        return None
    word = word.lower()
    return "end" if "end" in word else word


def _span(part: str | None, year: int, month: int) -> tuple[date, date]:
    last_day = calendar.monthrange(year, month)[1]
    low, high = _PART_DAYS.get(part, (1, 31))
    return date(year, month, low), date(year, month, min(high, last_day))


def window(text: str, today: date, *, at_start: bool = False) -> Window | None:
    """The first month, or part of a month, ``text`` names, or two joined by "/", "-" or "to".

    With ``at_start`` only a month at the very start of ``text`` counts.

    "Early" is days 1 to 10, "mid" 11 to 20, "late" and "end of" 21 to the month's end; a month
    alone is the whole month. With no year, the month is the next one from ``today`` on (this
    month included): ``today`` only places the month in a year, it is never counted from.
    """
    matches = [m for m in [_WINDOW.match(text)] if m] if at_start else _WINDOW.finditer(text)
    for found in matches:
        part1, month1, year1, part2, month2, year2 = found.groups()
        # "may" in lower case is the verb, not the month.
        if month1.lower().rstrip(".") == "may" and not month1[0].isupper():
            continue
        first_month = MONTHS[month1.lower().rstrip(".")]
        if month2 and month2.lower().rstrip(".") == "may" and not month2[0].isupper():
            month2 = None
        second_month = MONTHS[month2.lower().rstrip(".")] if month2 else None
        if year1:
            first_year = int(year1)
        elif year2 and second_month is not None:
            first_year = int(year2) - (1 if first_month > second_month else 0)
        else:
            first_year = today.year + (1 if first_month < today.month else 0)
        p1 = _part(part1)
        start, end = _span(p1, first_year, first_month)
        words = f"{_PART_WORDS.get(p1, '')}{_MONTH_NAMES[first_month]}"
        if second_month is None:
            return Window(start, end, f"{words} {first_year}")
        second_year = int(year2) if year2 else first_year + (1 if second_month < first_month else 0)
        p2 = _part(part2)
        end = _span(p2, second_year, second_month)[1]
        second_words = f"{_PART_WORDS.get(p2, '')}{_MONTH_NAMES[second_month]}"
        if second_year == first_year:
            return Window(start, end, f"{words} to {second_words} {second_year}")
        return Window(start, end, f"{words} {first_year} to {second_words} {second_year}")
    return None


# --- Our wording as parts, for the site to write in any language ----------------------------------

_MONTH_NUMBERS = {name: number for number, name in _MONTH_NAMES.items()}
_WORDS_PART = {"early ": "early", "mid-": "mid", "late ": "late", "end of ": "end"}
_ONE_WORDS = re.compile(r"(early |mid-|late |end of )?([A-Z][a-z]+)(?: (\d{4}))?")
_LENGTH_WORDS = re.compile(r"(?:(about|up to) )?(\d+)(?:–(\d+))? (day|week|month)s?")


def _month_parts(words: str) -> dict:
    found = _ONE_WORDS.fullmatch(words)
    part, month, year = found.groups()
    return {"part": _WORDS_PART.get(part or ""), "month": _MONTH_NUMBERS[month], "year": int(year) if year else None}


def period_parts(text: str) -> dict:
    """:attr:`Window.text` as parts: ``from`` and ``to`` (``None`` for one month), each with its part of
    the month (early, mid, late, end or ``None``), its month (1 to 12) and its year. Both carry the
    year, also where the wording writes it once ("mid-February to mid-March 2027")."""
    first, _, last = text.partition(" to ")
    start, end = _month_parts(first), _month_parts(last) if last else None
    if end is not None and start["year"] is None:
        start["year"] = end["year"]
    return {"from": start, "to": end}


def length_parts(text: str) -> dict:
    """:meth:`Length.text` as parts: ``low`` and ``high`` (``None`` when not given), ``unit`` and
    ``kind`` as :class:`Length` has them."""
    if text.startswith("several "):
        return {"low": None, "high": None, "unit": text.removeprefix("several ").removesuffix("s"), "kind": "several"}
    lead, low, high, unit = _LENGTH_WORDS.fullmatch(text).groups()
    kind = {"about": "about", "up to": "up_to"}.get(lead or "", "")
    return {"low": int(low), "high": int(high) if high else None, "unit": unit, "kind": kind}
