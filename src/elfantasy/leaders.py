"""``leaders.json``: the season leaders card's top five for each statistic in its picker.

Every figure is per game: the season total over the games the player was on court. A player is
one league code, so a player who changed clubs counts once across both. The site only shows these
lists; every rule is applied here.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Callable

from .gamelog import Line
from .site_status import _name_key

TOP = 5
#: Games a player needs to be listed.
MIN_GAMES = 5

#: Picker order: key -> the number each game line contributes.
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
    rows.sort(key=lambda r: (-round(r[1], 1), -r[2], -r[1], _name_key(names[r[0]])))
    return [{"player_code": code, "value": round(avg, 1), "games": count} for code, avg, count in rows[:TOP]]


def build(lines: list[Line], names: dict[str, str]) -> dict:
    """The content of ``leaders.json``; ``names`` maps a league player code to his display name."""
    season: dict[str, list[Line]] = defaultdict(list)
    for line in lines:
        if line.played:
            season[line.player_code].append(line)
    return {
        "min_games": MIN_GAMES,
        "stats": {key: _top(season, number, names) for key, number in STATS.items()},
    }
