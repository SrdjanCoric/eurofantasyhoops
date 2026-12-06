"""``leaders.json``: the season leaders card's top five for each statistic in its picker.

Most figures are per game: the season total over the games the player was on court. Best game is
his highest fantasy points in one game, double-doubles a count, and plus-minus is per game over his
games with a feed plus-minus. A player is one league code, so a player who changed clubs counts
once across both. Lists are ordered on the exact figure, not the one shown, and a player's rank is
one more than the number of qualifying players with a higher exact figure, so players exactly
level share a rank. The site only shows these lists; every rule is applied here.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Callable

from .gamelog import Line
from .player_records import _is_double_double
from .site_status import _name_key

TOP = 5
#: Games a player needs to be listed.
MIN_GAMES = 5

#: The per-game statistics first in the picker: key -> the number each game line contributes.
STATS: dict[str, Callable[[Line], float]] = {
    "pir": lambda l: l.pir,
    "pts": lambda l: l.points,
    "reb": lambda l: l.rebounds,
    "oreb": lambda l: l.offensive_rebounds,
    "dreb": lambda l: l.defensive_rebounds,
    "ast": lambda l: l.assists,
    "stl": lambda l: l.steals,
    "blk": lambda l: l.blocks,
    "min": lambda l: l.minutes,
    "fpt": lambda l: l.game_points,
}


def _top(season: dict[str, list[Line]], number: Callable[[Line], float], names: dict[str, str]) -> list[dict]:
    rows = [
        (code, sum(number(g) for g in played) / len(played), len(played))
        for code, played in season.items()
        if len(played) >= MIN_GAMES
    ]
    return _ranked(rows, names)


def _exact(value: float) -> float:
    """A figure as ranks compare it: a season average to nine decimals, so two averages that are
    the same number are level even when float sums of minutes differ in the last bit."""
    return round(value, 9)


def _rank(value: float, values: list[float]) -> int:
    """1 + how many of ``values`` are higher than ``value``."""
    return 1 + sum(1 for other in values if other > value)


def _ranked(rows: list[tuple[str, float, int]], names: dict[str, str]) -> list[dict]:
    rows.sort(key=lambda r: (-_exact(r[1]), -r[2], _name_key(names[r[0]])))
    exact = [_exact(r[1]) for r in rows]
    return [
        {"player_code": code, "value": round(avg, 1), "games": count, "rank": _rank(_exact(avg), exact)}
        for code, avg, count in rows[:TOP]
    ]


def _best_game(season: dict[str, list[Line]], names: dict[str, str], season_code: str) -> list[dict]:
    best = []
    for code, played in season.items():
        if len(played) < MIN_GAMES:
            continue
        # Level games: the earlier round, then the lower game code.
        top = min(played, key=lambda l: (-_exact(l.game_points), l.round_number, l.game_code))
        best.append((code, top, len(played)))
    best.sort(key=lambda r: (-_exact(r[1].game_points), -r[1].pir, _name_key(names[r[0]])))
    exact = [_exact(top.game_points) for _, top, _ in best]
    return [
        {
            "player_code": code, "value": round(top.game_points, 1), "games": count,
            "rank": _rank(_exact(top.game_points), exact), "round": top.round_number,
            "opponent": top.opponent, "home": top.home, "game": f"{season_code}-{top.game_code}",
        }
        for code, top, count in best[:TOP]
    ]


def _double_doubles(season: dict[str, list[Line]], names: dict[str, str]) -> list[dict]:
    rows = [
        (code, sum(_is_double_double(g) for g in played), len(played))
        for code, played in season.items()
        if len(played) >= MIN_GAMES
    ]
    rows = [r for r in rows if r[1] > 0]
    rows.sort(key=lambda r: (-r[1], r[2], _name_key(names[r[0]])))
    counts = [r[1] for r in rows]
    return [
        {"player_code": code, "value": count, "games": games, "rank": _rank(count, counts)}
        for code, count, games in rows[:TOP]
    ]


def _plus_minus(season: dict[str, list[Line]], names: dict[str, str]) -> list[dict]:
    rows = []
    for code, played in season.items():
        known = [g.plus_minus for g in played if g.plus_minus is not None]
        if len(known) >= MIN_GAMES:
            rows.append((code, sum(known) / len(known), len(known)))
    return _ranked(rows, names)


def build(lines: list[Line], names: dict[str, str], season_code: str) -> dict:
    """The content of ``leaders.json``; ``names`` maps a league player code to his display name and
    ``season_code`` is the season of ``lines``, for the match id of each best game."""
    season: dict[str, list[Line]] = defaultdict(list)
    for line in lines:
        if line.played:
            season[line.player_code].append(line)
    return {
        "min_games": MIN_GAMES,
        "stats": {
            **{key: _top(season, number, names) for key, number in STATS.items()},
            "best_game": _best_game(season, names, season_code),
            "tpm": _top(season, lambda l: l.three_points_made, names),
            "fd": _top(season, lambda l: l.fouls_drawn, names),
            "dd": _double_doubles(season, names),
            "pm": _plus_minus(season, names),
        },
    }
