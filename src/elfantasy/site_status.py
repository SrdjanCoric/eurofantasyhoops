"""``status.json``: what the status bar and the fixtures strip show, and what the hourly check
(``elfantasy due``) compares with the fixture list.

Built from the games as ``games.json`` writes them and the season's box-score
lines. The site only shows these numbers; every rule is applied here. The site build also
publishes the file at ``/status.json``.
"""

from __future__ import annotations

import unicodedata
from collections import defaultdict

from . import ranking
from .gamelog import Line

#: A leader needs this many player games, or one per round played while fewer rounds have been.
MIN_GAMES = 5
LEADERS = 12


def latest_round(games: list[dict]) -> int | None:
    """The highest round with at least one played game, or None before the first game."""
    played = [g["round"] for g in games if g["played"]]
    return max(played, default=None)


def next_round(games: list[dict]) -> int | None:
    """The lowest round in which no game has been played, or None once the last round has started."""
    started = {g["round"] for g in games if g["played"]}
    return min((g["round"] for g in games if g["round"] not in started), default=None)


def _strip_order(game: dict) -> tuple:
    # The games.json order: tip-off, then game code, games with no tip-off last.
    return (game["date"] is None, game["date"] or "", game["game_code"])


def round_games(games: list[dict], rnd: int | None) -> list[dict]:
    """The games of round ``rnd`` in the strip's order; none when there is no such round."""
    return sorted((g for g in games if rnd is not None and g["round"] == rnd), key=_strip_order)


def _name_key(name: str) -> str:
    decomposed = unicodedata.normalize("NFKD", name)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def min_games(games: list[dict]) -> int:
    """M: five player games, or the number of rounds with a played game when that is fewer."""
    return min(MIN_GAMES, len({g["round"] for g in games if g["played"]}))


def avg_pir(lines: list[Line]) -> float | None:
    """The sum of PIR over every player game, divided by their number; None with none."""
    pirs = [line.pir for line in lines if line.played]
    return round(sum(pirs) / len(pirs), 1) if pirs else None


def leaders(lines: list[Line], names: dict[str, str], needed: int) -> list[dict]:
    """The twelve best places among players with at least ``needed`` player games, by exact average
    PIR under the site's ranking rule (:mod:`.ranking`), so a player level with the twelfth is
    listed too; level players go by more games, then name."""
    by_player: dict[str, list[float]] = defaultdict(list)
    for line in lines:
        if line.played:
            by_player[line.player_code].append(line.pir)
    rows = [
        (code, sum(pirs) / len(pirs), len(pirs))
        for code, pirs in by_player.items()
        if len(pirs) >= needed
    ]
    ranked = ranking.ranked(rows, lambda r: r[1], top=LEADERS, then=lambda r: (-r[2], _name_key(names[r[0]])))
    return [{"code": code, "avg_pir": round(avg, 1), "games": count} for _, (code, avg, count) in ranked]


def build(games: list[dict], lines: list[Line], names: dict[str, str]) -> dict:
    """The content of ``status.json``; ``names`` maps a league player code to his display name."""
    needed = min_games(games)
    latest, upcoming = latest_round(games), next_round(games)
    next_games = round_games(games, upcoming)
    tipoffs = [g["date"] for g in next_games if g["date"] is not None]
    return {
        "latest_round": latest,
        "next_round": upcoming,
        "latest_round_games": [g["id"] for g in round_games(games, latest)],
        "next_round_games": [g["id"] for g in next_games],
        "next_round_first_tipoff": min(tipoffs, default=None),
        "avg_pir": avg_pir(lines),
        "min_games": needed,
        "leaders": leaders(lines, names, needed),
    }


def refresh_fields(
    built_at: str, injuries_updated_at: str | None, games: list[dict], lines: list[Line], price_rounds: list[int]
) -> dict:
    """The fields the hourly check reads: when the data was built, when the injury press pages in
    use were downloaded, the played games whose box-score lines are in the build (by id, sorted),
    and the highest round with prices (``None`` with none)."""
    with_lines = {line.game_code for line in lines}
    return {
        "built_at": built_at,
        "injuries_updated_at": injuries_updated_at,
        "games_with_stats": sorted(g["id"] for g in games if g["played"] and g["game_code"] in with_lines),
        "price_round": max(price_rounds, default=None),
    }
