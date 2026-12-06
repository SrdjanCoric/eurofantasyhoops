"""Our own fantasy analysis numbers for the all-players table: recent form, ceiling and value.

These are the mock-up generator's placeholder rules. "Games" are his games played this season
(minutes above 0), oldest to newest; a game's fantasy points are the package's own figure.
"""

from __future__ import annotations

import math

from .gamelog import Line

#: Below this many games, Min L3 and Δ L3 are not shown.
RECENT_MIN_GAMES = 4
#: Below this many games, the ceiling is not shown.
CEILING_MIN_GAMES = 3


def club_last_three(games: list[dict]) -> dict[str, set[int]]:
    """Each club's last three played games of ``games.json``, as game codes: by tip-off, then game code."""
    played: dict[str, list[dict]] = {}
    by_tipoff = lambda g: (g["date"] is None, g["date"] or "", g["game_code"])
    for g in sorted((g for g in games if g["played"]), key=by_tipoff):
        for club in (g["home"], g["away"]):
            played.setdefault(club, []).append(g)
    return {club: {g["game_code"] for g in rows[-3:]} for club, rows in played.items()}


def playing_lately(played: list[Line], club_last3: set[int]) -> bool:
    """Whether one of his games is among his club's last three played games."""
    return any(l.game_code in club_last3 for l in played)


def recent(played: list[Line], club_last3: set[int]) -> dict:
    """``minutes_last3``, ``starts_last3`` and ``last3_change``: his last three games against his season.

    All three are None unless he has played at least 4 games and is playing lately.
    """
    fantasy = [l.game_points for l in played]
    if len(played) < RECENT_MIN_GAMES or not playing_lately(played, club_last3):
        return {"minutes_last3": None, "starts_last3": None, "last3_change": None}
    last3 = played[-3:]
    return {
        "minutes_last3": sum(l.minutes for l in last3) / len(last3),
        "starts_last3": sum(1 for l in last3 if l.started),
        "last3_change": sum(fantasy[-3:]) / len(last3) - sum(fantasy) / len(fantasy),
    }


def ceiling(fantasy_points: list[float]) -> float | None:
    """The 80th percentile of his per-game fantasy points, or None below 3 games.

    The games sorted low to high, at spot 0.8 × (games − 1) counted from 0; between two games the
    two are mixed in proportion.
    """
    if len(fantasy_points) < CEILING_MIN_GAMES:
        return None
    ordered = sorted(fantasy_points)
    spot = 0.8 * (len(ordered) - 1)
    low = math.floor(spot)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (spot - low) * (ordered[high] - ordered[low])


def _exact(number: float) -> float:
    """``number`` without float noise: 1.5 × 8.8 is 13.200000000000001 in floats, but 13.2."""
    return round(number, 9)


def value(fantasy_points: list[float], credits: float | None) -> dict:
    """``price_difference``, ``hit_rate_1x`` and ``hit_rate_1_5x`` against his current credits; None without credits.

    A game exactly on the line reaches it."""
    if credits is None:
        return {"price_difference": None, "hit_rate_1x": None, "hit_rate_1_5x": None}
    count = len(fantasy_points)
    reached = lambda bar: 100 * sum(1 for f in fantasy_points if _exact(f) >= _exact(bar)) / count
    return {
        "price_difference": sum(fantasy_points) / count - credits,
        "hit_rate_1x": reached(credits),
        "hit_rate_1_5x": reached(1.5 * credits),
    }
