"""``round-awards.json``: the six awards of every finished round of this season.

A round is finished when :func:`.round_cards.completed_rounds` counts it (the dashboard's rule) and
every played game of it has box-score lines. Its awards are decided over its played games, all clubs
together, among the players with more than 0 minutes; a player's numbers in a round are the sums of
his lines in it. The meanings are the site's own reading of the box scores.

MVP is the dashboard's Player of the round order (PIR, then more points, then name A to Z) and is
never shared. Every other award goes to the highest value, then the higher PIR, then fewer minutes,
and is shared by everyone still level. An award whose highest value is 0 or below has no winner.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Callable

from .gamelog import Line
from .round_cards import completed_rounds
from .site_status import _name_key

#: Minutes in the round a player needs to win Best value, so a short cameo at a low price cannot.
VALUE_MIN_MINUTES = 15

#: Values are compared at this many decimals, so float noise in PIR ÷ price cannot split a real tie.
_PLACES = 9


@dataclass
class _Round:
    """One player's numbers in one round."""

    code: str
    minutes: float = 0.0
    pir: float = 0.0
    points: float = 0.0
    rebounds: float = 0.0
    assists: float = 0.0
    steals: float = 0.0
    blocks: float = 0.0


MEASURES: dict[str, Callable[[_Round], float]] = {
    "on_fire": lambda p: p.points,
    "guardian": lambda p: p.steals + p.blocks,
    "conductor": lambda p: p.assists,
    "rebounder": lambda p: p.rebounds,
}


def finished_rounds(games: list[dict], lines: list[Line]) -> dict[int, set[int]]:
    """Each finished round, in order, with the codes of its played games."""
    with_lines = {line.game_code for line in lines}
    played: dict[int, set[int]] = defaultdict(set)
    for g in games:
        if g["played"]:
            played[g["round"]].add(g["game_code"])
    return {r: played[r] for r in sorted(completed_rounds(games)) if played[r] <= with_lines}


def _players(lines: list[Line], game_codes: set[int]) -> list[_Round]:
    totals: dict[str, _Round] = {}
    for line in lines:
        if line.played and line.game_code in game_codes:
            p = totals.setdefault(line.player_code, _Round(line.player_code))
            p.minutes += line.minutes
            p.pir += line.pir
            p.points += line.points
            p.rebounds += line.rebounds
            p.assists += line.assists
            p.steals += line.steals
            p.blocks += line.blocks
    return list(totals.values())


def _award(key: str, winners: list[str], value: float | None) -> dict:
    return {"key": key, "winners": winners, "value": value}


def _mvp(players: list[_Round], names: dict[str, str]) -> dict:
    if not players:
        return _award("mvp", [], None)
    best = min(players, key=lambda p: (-p.pir, -p.points, _name_key(names[p.code])))
    if best.pir <= 0:
        return _award("mvp", [], None)
    return _award("mvp", [best.code], round(best.pir))


def _leaders(players: list[_Round], value: Callable[[_Round], float]) -> tuple[list[str], float | None]:
    """The players with the highest value, then the higher PIR, then fewer minutes, and that value."""
    scored = [(round(value(p), _PLACES), p) for p in players]
    top = max((v for v, _ in scored), default=None)
    if top is None or top <= 0:
        return [], None
    level = [p for v, p in scored if v == top]
    rank = max((p.pir, -p.minutes) for p in level)
    return sorted(p.code for p in level if (p.pir, -p.minutes) == rank), top


def _best_value(players: list[_Round], prices: dict[str, float]) -> dict:
    eligible = [p for p in players if p.minutes >= VALUE_MIN_MINUTES and prices.get(p.code, 0) > 0]
    winners, top = _leaders(eligible, lambda p: p.pir / prices[p.code])
    return _award("best_value", winners, None if top is None else round(top, 2))


def build(
    games: list[dict],
    lines: list[Line],
    names: dict[str, str],
    price_logs: dict[str, dict[int, float]],
) -> dict:
    """The content of ``round-awards.json``.

    ``games`` are as ``games.json`` writes them, ``names`` maps a league player code to his display
    name, and ``price_logs`` maps it to his price at the start of each round (none without a
    fantasy id).
    """
    rounds = []
    for rnd, game_codes in finished_rounds(games, lines).items():
        players = _players(lines, game_codes)
        awards = [_mvp(players, names)]
        for key, measure in MEASURES.items():
            winners, top = _leaders(players, measure)
            awards.append(_award(key, winners, None if top is None else round(top)))
        prices = {code: log[rnd] for code, log in price_logs.items() if rnd in log}
        awards.append(_best_value(players, prices))
        rounds.append({"round": rnd, "awards": awards})
    return {"rounds": rounds}
