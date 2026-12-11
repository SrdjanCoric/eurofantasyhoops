"""``status.json``: what the status bar and the fixtures strip show, and what the hourly check
(``elfantasy due``) compares with the fixture list.

Built from the games as ``games.json`` writes them and the season's box-score
lines. The site only shows these numbers; every rule is applied here. The site build also
publishes the file at ``/status.json``.
"""

from __future__ import annotations

import unicodedata
from collections import defaultdict
from datetime import datetime

from . import ranking
from .due import ROUND_WINDOW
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


def with_stats(games: list[dict], lines: list[Line]) -> set[str]:
    """The played games whose box-score lines are in: a game counts as played only from then on."""
    in_lines = {line.game_code for line in lines}
    return {g["id"] for g in games if g["played"] and g["game_code"] in in_lines}


def _moment(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def postponed(games: list[dict], done: set[str]) -> set[str]:
    """The games without stats that no longer hold their round open: no tip-off, a tip-off more than
    :data:`.due.ROUND_WINDOW` after the round's first, or a later round already started (the rule of
    :func:`.round_cards.completed_rounds`). ``done`` is :func:`with_stats`."""
    firsts: dict[int, datetime] = {}
    for g in games:
        if g["date"] is not None:
            when = _moment(g["date"])
            firsts[g["round"]] = min(firsts.get(g["round"], when), when)
    latest = max((g["round"] for g in games if g["id"] in done), default=None)
    return {
        g["id"] for g in games
        if g["id"] not in done and (
            g["date"] is None
            or _moment(g["date"]) > firsts[g["round"]] + ROUND_WINDOW
            or (latest is not None and latest > g["round"])
        )
    }


def current_round(games: list[dict], done: set[str]) -> int | None:
    """The round in progress: the latest round with a game in ``done`` while any of its games that
    is not :func:`postponed` is still without stats; None between rounds."""
    latest = max((g["round"] for g in games if g["id"] in done), default=None)
    left = postponed(games, done) | done
    if latest is None or all(g["id"] in left for g in games if g["round"] == latest):
        return None
    return latest


def preview_games(games: list[dict], done: set[str]) -> tuple[int | None, list[dict]]:
    """The round the round preview shows and its games: while a round is in progress, its games
    still to play (not in ``done``, not postponed); otherwise every game of :func:`next_round`."""
    rnd = current_round(games, done)
    if rnd is None:
        rnd = next_round(games)
        return rnd, [g for g in games if rnd is not None and g["round"] == rnd]
    skip = postponed(games, done) | done
    return rnd, [g for g in games if g["round"] == rnd and g["id"] not in skip]


def in_progress(games: list[dict], done: set[str]) -> dict:
    """The ``status.json`` fields of the round in progress: its games in the strip's order, how many
    have stats, which are postponed, and the earliest tip-off of any game still to play (it may have
    passed while that game has no stats yet). Null and empty between rounds."""
    rnd = current_round(games, done)
    if rnd is None:
        return {
            "current_round": None, "current_round_games": [], "current_round_played": None,
            "current_round_total": None, "current_round_postponed": [], "next_tipoff": None,
        }
    listed = round_games(games, rnd)
    later = postponed(games, done)
    waiting = [g["date"] for g in games if g["date"] is not None and g["id"] not in done | later]
    return {
        "current_round": rnd,
        "current_round_games": [g["id"] for g in listed],
        "current_round_played": sum(1 for g in listed if g["id"] in done),
        "current_round_total": len(listed),
        "current_round_postponed": [g["id"] for g in listed if g["id"] in later],
        "next_tipoff": min(waiting, key=_moment, default=None),
    }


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
        **in_progress(games, with_stats(games, lines)),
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
    return {
        "built_at": built_at,
        "injuries_updated_at": injuries_updated_at,
        "games_with_stats": sorted(with_stats(games, lines)),
        "price_round": max(price_rounds, default=None),
    }
