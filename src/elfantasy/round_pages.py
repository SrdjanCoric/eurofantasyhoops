"""``round-pages.json``: what each finished round's own page shows beyond ``games.json`` and
``round-awards.json``.

The finished rounds are the round awards' (:func:`.round_awards.finished_rounds`), so the pages and
the awards always agree. A player's numbers in a round are the sums of his lines with minutes above
0 in its played games, so a double round counts both; his club is the one he played for in it.

Both lists follow the site's ranking rule (:mod:`.ranking`): ordered on the exact figure, players
exactly level share a rank, and a player level with the fifth is listed too. Fantasy points per
credit use his price at the start of that round from the price history and the Best value award's
15-minute floor; with no eligible player priced for the round the list is ``None``.
"""

from __future__ import annotations

from dataclasses import dataclass

from . import ranking
from .gamelog import Line
from .round_awards import VALUE_MIN_MINUTES, finished_rounds
from .round_preview import one_decimal
from .site_status import _name_key

#: Rows written per list.
TOP = 5


@dataclass
class _Round:
    code: str
    club: str
    fantasy_points: float = 0.0
    pir: float = 0.0
    minutes: float = 0.0


def _players(lines: list[Line], game_codes: set[int]) -> list[_Round]:
    totals: dict[str, _Round] = {}
    for line in lines:
        if line.played and line.game_code in game_codes:
            p = totals.setdefault(line.player_code, _Round(line.player_code, line.team_code))
            p.fantasy_points += line.game_points
            p.pir += line.pir
            p.minutes += line.minutes
    return list(totals.values())


def _top_scorers(players: list[_Round], name) -> list[dict]:
    return [
        {"player_code": p.code, "rank": place, "club": p.club, "fantasy_points": one_decimal(p.fantasy_points),
         "pir": round(p.pir), "minutes": one_decimal(p.minutes)}
        for place, p in ranking.ranked(players, lambda p: p.fantasy_points, top=TOP,
                                       then=lambda p: (-p.pir, *name(p)))
    ]


def _best_value(players: list[_Round], prices: dict[str, float], name) -> list[dict] | None:
    eligible = [p for p in players if p.minutes >= VALUE_MIN_MINUTES and prices.get(p.code, 0) > 0]
    if not eligible:
        return None
    ratio = lambda p: p.fantasy_points / prices[p.code]  # noqa: E731
    return [
        {"player_code": p.code, "rank": place, "club": p.club, "fantasy_points": one_decimal(p.fantasy_points),
         "credits": prices[p.code], "ratio": round(ratio(p), 2)}
        for place, p in ranking.ranked(eligible, ratio, top=TOP,
                                       then=lambda p: (-ranking.exact(p.fantasy_points), *name(p)))
    ]


def build(
    games: list[dict],
    lines: list[Line],
    names: dict[str, str],
    price_logs: dict[str, dict[int, float]],
) -> dict:
    """The content of ``round-pages.json``.

    ``games`` are as ``games.json`` writes them, ``names`` maps a league player code to his display
    name, and ``price_logs`` maps it to his price at the start of each round (none without a
    fantasy id).
    """
    name = lambda p: (_name_key(names[p.code]), p.code)  # noqa: E731
    rounds = []
    for rnd, game_codes in finished_rounds(games, lines).items():
        players = _players(lines, game_codes)
        prices = {code: log[rnd] for code, log in price_logs.items() if rnd in log}
        rounds.append({
            "round": rnd,
            "top_scorers": _top_scorers(players, name),
            "best_value": _best_value(players, prices, name),
        })
    return {"value_min_minutes": VALUE_MIN_MINUTES, "rounds": rounds}
