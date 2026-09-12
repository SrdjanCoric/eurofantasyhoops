"""Team strength and win probability.

Elo is fitted on completed games. The EuroLeague plays a double round robin, so
a full previous season gives every club 38+ results against a common pool —
enough for Elo to separate the field without any external odds feed.

Preseason friendlies are deliberately *not* fed into Elo. Opponents come from
outside the competition pool, rotations are experimental and clubs rest
starters, so the results carry strength information that Elo cannot scale. They
are used instead as a separate, small readiness signal.
"""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Iterable, Mapping

from . import config
from .models import Game, PreseasonGame


def expected_score(rating: float, opponent_rating: float) -> float:
    """Elo expectation: probability ``rating`` beats ``opponent_rating``."""
    return 1.0 / (1.0 + 10.0 ** ((opponent_rating - rating) / 400.0))


def fit_elo(
    games: Iterable[Game],
    *,
    initial: Mapping[str, float] | None = None,
    k: float = config.ELO_K,
) -> dict[str, float]:
    """Run Elo over completed games in chronological order."""
    ratings: dict[str, float] = defaultdict(lambda: config.ELO_START)
    ratings.update(initial or {})

    for game in sorted(
        (g for g in games if g.played and (g.home_score or g.away_score)),
        key=lambda g: (g.date is None, g.date, g.game_code),
    ):
        home, away = ratings[game.home_code], ratings[game.away_code]
        expected_home = expected_score(home + config.ELO_HOME_ADVANTAGE, away)
        actual_home = 1.0 if game.home_score > game.away_score else 0.0
        # Margin scaling: a 20-point win is stronger evidence than a buzzer
        # beater, damped so blowouts cannot dominate the rating.
        margin = abs(game.home_score - game.away_score)
        multiplier = math.log(margin + 1.0) if margin else 1.0
        delta = k * multiplier * (actual_home - expected_home)
        ratings[game.home_code] = home + delta
        ratings[game.away_code] = away - delta

    return dict(ratings)


def carry_over(ratings: Mapping[str, float]) -> dict[str, float]:
    """Regress ratings toward the mean between seasons.

    Rosters turn over heavily in Europe, so last season's separation is only
    partly informative about this one.
    """
    if not ratings:
        return {}
    mean = sum(ratings.values()) / len(ratings)
    weight = config.ELO_SEASON_CARRYOVER
    return {code: mean + weight * (value - mean) for code, value in ratings.items()}


def preseason_form(results: Iterable[PreseasonGame]) -> dict[str, float]:
    """Win rate per club across completed friendlies.

    Returned as a value in ``[0, 1]``, or absent when a club played nothing
    decided. Used only as a small tilt on top of Elo.
    """
    tally: dict[str, list[int]] = defaultdict(list)
    for result in results:
        outcome = result.won
        if outcome is not None:
            tally[result.team_code].append(1 if outcome else 0)
    return {code: sum(v) / len(v) for code, v in tally.items() if v}


def win_probability(
    ratings: Mapping[str, float],
    home_code: str,
    away_code: str,
    *,
    for_team: str | None = None,
    form: Mapping[str, float] | None = None,
) -> float:
    """Probability that ``for_team`` (default: the home side) wins.

    Preseason form, when supplied, shifts a club by at most ±25 Elo — roughly
    three percentage points of win probability. That ceiling is intentional:
    friendly results are weak evidence and should never outweigh a season of
    competitive games.
    """
    home = ratings.get(home_code, config.ELO_START) + config.ELO_HOME_ADVANTAGE
    away = ratings.get(away_code, config.ELO_START)
    if form:
        home += (form.get(home_code, 0.5) - 0.5) * 50.0
        away += (form.get(away_code, 0.5) - 0.5) * 50.0

    probability_home = expected_score(home, away)
    if for_team is None or for_team == home_code:
        return probability_home
    return 1.0 - probability_home
