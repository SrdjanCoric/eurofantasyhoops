"""``team-ratings.json``: offence, defence, net and pace for every club, with ranks.

Offence and defence are points scored and allowed per game, by final scores with overtime, over
every played game of the season. Pace is estimated possessions per game from the league's official
team totals of each box score, team rebounds and turnovers included.
Values are unrounded; ranks are worked out on them, and equal values share the better rank.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Iterable

from .gamelog import Line, TeamTotal
from .models import Game

#: Weight of a free-throw attempt in a possession estimate.
FREE_THROW_WEIGHT = 0.44


def _possessions(line: TeamTotal | Line) -> float:
    return (
        line.two_points_attempted + line.three_points_attempted
        + FREE_THROW_WEIGHT * line.free_throws_attempted
        - line.offensive_rebounds + line.turnovers
    )


def _ranks(values: dict[str, float | None], best_high: bool) -> dict[str, int | None]:
    """1 for the best; a club level with others shares the best place among them."""
    known = [v for v in values.values() if v is not None]
    better = (lambda v, o: o > v) if best_high else (lambda v, o: o < v)
    return {
        club: None if value is None else 1 + sum(1 for other in known if better(value, other))
        for club, value in values.items()
    }


def build(clubs: Iterable[str], games: Iterable[Game], lines: Iterable[TeamTotal | Line]) -> dict:
    """The file: every club in ``clubs``, A to Z; ``lines`` are this season's official team totals
    (one per club and game; box-score lines add up the same way)."""
    codes = sorted(clubs)
    scored, allowed, played = defaultdict(int), defaultdict(int), defaultdict(set)
    for g in games:
        if not g.played:
            continue
        for club, own, other in ((g.home_code, g.home_score, g.away_score), (g.away_code, g.away_score, g.home_score)):
            scored[club] += own
            allowed[club] += other
            played[club].add(g.game_code)
    possessions, boxed = defaultdict(float), defaultdict(set)
    for line in lines:
        if line.game_code in played[line.team_code]:
            possessions[line.team_code] += _possessions(line)
            boxed[line.team_code].add(line.game_code)

    per_game = lambda total, count: total / count if count else None
    values = {
        "offence": {c: per_game(scored[c], len(played[c])) for c in codes},
        "defence": {c: per_game(allowed[c], len(played[c])) for c in codes},
        "pace": {c: per_game(possessions[c], len(boxed[c])) for c in codes},
    }
    values["net"] = {
        c: None if values["offence"][c] is None else values["offence"][c] - values["defence"][c] for c in codes
    }
    ranks = {stat: _ranks(values[stat], best_high=stat != "defence") for stat in values}
    return {
        "clubs": [
            {
                "club": c,
                "games": len(played[c]),
                **{stat: {"value": values[stat][c], "rank": ranks[stat][c]} for stat in ("offence", "defence", "net", "pace")},
            }
            for c in codes
        ]
    }
