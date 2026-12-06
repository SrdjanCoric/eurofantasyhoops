"""``coaches.json``: each club's head coach as the fantasy game sells him.

A head-coach row of ``data/fantasy-positions.json`` names its club by the game's abbreviation, so it
is linked through the committed club table (``fantasy_code``), never by names. The file's older
coach list has no ids and already names the league club code; it is read for a club only when no
head-coach row with an id is linked to it.
"""

from __future__ import annotations

import math
from typing import Callable

FILE = "coaches.json"

_HEAD_COACH = "Head Coach"


def _number(value) -> float | None:
    """A price or points value as a number; text that is not one, or nothing, is ``None``."""
    if isinstance(value, bool) or value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _entry(club: str, fantasy_id: int | None, name, credits: float | None, points: float | None) -> dict:
    """One coach entry; points per credit is unrounded, and null without points or without credits above 0."""
    per_credit = points / credits if points is not None and credits is not None and credits > 0 else None
    return {"club": club, "fantasy_id": fantasy_id, "name": name or None, "credits": credits, "points": points,
            "points_per_credit": per_credit}


def _head_coach_rows(fantasy: dict) -> list[dict]:
    return [
        row
        for key in ("players", "unmatched")
        for row in fantasy.get(key, [])
        if row.get("position") == _HEAD_COACH and row.get("id") is not None
    ]


def build(clubs: list[dict], fantasy: dict, *, say: Callable[[str], None]) -> dict:
    """One entry per club of ``clubs`` (each with ``code`` and ``fantasy_code``), by code.

    ``fantasy`` is the content of the fantasy file. ``say`` gets one line per club with two
    head-coach rows and per head-coach row whose abbreviation is in no club's ``fantasy_code``.
    """
    by_fantasy_code = {club["fantasy_code"]: club["code"] for club in clubs}
    linked: dict[str, list[dict]] = {}
    for row in _head_coach_rows(fantasy):
        code = by_fantasy_code.get(row.get("club"))
        if code is None:
            say(f"fantasy head-coach row {row['id']} · {row.get('name')} · {row.get('club')}: the abbreviation is "
                "not in club-codes.json, so it is used for no club")
            continue
        linked.setdefault(code, []).append(row)
    older: dict[str, dict] = {}
    for entry in fantasy.get("coaches", []):
        older.setdefault(entry.get("club"), entry)

    out = []
    for code in sorted(club["code"] for club in clubs):
        rows = sorted(linked.get(code, []), key=lambda r: int(r["id"]))
        if len(rows) > 1:
            say(f"fantasy head-coach rows {', '.join(str(r['id']) for r in rows)} are all for club {code}; "
                f"the newest, {rows[-1]['id']}, is used")
        if rows:
            row = rows[-1]
            out.append(_entry(code, int(row["id"]), row.get("name"), _number(row.get("price")), _number(row.get("points"))))
        elif code in older:
            entry = older[code]
            out.append(_entry(code, None, entry.get("name"), _number(entry.get("price")), None))
        else:
            out.append(_entry(code, None, None, None, None))
    return {"coaches": out}
