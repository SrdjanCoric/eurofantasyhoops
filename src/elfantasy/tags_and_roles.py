"""Our own consistency tag, small-sample marker, player role and usage %.

The reference site does not publish its rules; these are the mock-up generator's placeholder rules,
with fixed thresholds. "Games" are always his games played this season (minutes above 0).
"""

from __future__ import annotations

import statistics
from collections import defaultdict

from typing import Iterable

from .gamelog import Line, TeamTotal


def consistency(fantasy_points: list[float]) -> str:
    """``"safe"``, ``"bal"`` or ``"boom"`` from how much his fantasy points swing around their mean.

    Fewer than 5 games are too few to decide and give ``"bal"``; a mean of 0 or below gives
    ``"boom"``. Otherwise swing = population standard deviation ÷ mean: below 0.7 ``"safe"``,
    below 1.0 ``"bal"``, else ``"boom"``.
    """
    if len(fantasy_points) < 5:
        return "bal"
    mean = statistics.fmean(fantasy_points)
    if mean <= 0:
        return "boom"
    swing = statistics.pstdev(fantasy_points) / mean
    if swing < 0.7:
        return "safe"
    return "bal" if swing < 1.0 else "boom"


def small_sample(games: int) -> bool:
    """True below 8 games."""
    return games < 8


def role(*, games: int, minutes: float, pts30: float, ast30: float, reb30: float, three_share: float,
         usage_pct: float | None, position: str | None) -> str | None:
    """His role, the first that fits, or None with too little to decide.

    ``minutes`` is per game; ``pts30``, ``ast30`` and ``reb30`` are per 30 minutes;
    ``three_share`` is three-point attempts ÷ all field-goal attempts; ``position`` is the letter
    the table shows. No usage cannot make a go-to scorer; no position is not a center.
    """
    if games < 4 or minutes < 9:
        return None
    if usage_pct is not None and usage_pct >= 23.5 and pts30 >= 15:
        return "scorer"
    if ast30 >= 4.3:
        return "creator"
    if three_share < 0.33 and (position == "C" or reb30 >= 5.5):
        return "inside"
    if three_share >= 0.4:
        return "shooter"
    return "helper"


def attacks(line: Line | TeamTotal) -> float:
    """Attacks finished in a game: field-goal attempts + 0.44 × free-throw attempts + turnovers."""
    return line.two_points_attempted + line.three_points_attempted + 0.44 * line.free_throws_attempted + line.turnovers


def club_games(lines: list[Line], team_totals: Iterable[TeamTotal]) -> dict[tuple[int, str], tuple[float, float]]:
    """``(game code, club) -> (attacks finished, game length in minutes)``.

    The attacks are the club's official totals of the game, so turnovers the scorer credits to the
    team count, as in the team ratings. The length is the club's player minutes ÷ 5, so an overtime
    game is longer than 40. A game with no official totals for the club is left out.
    """
    minutes: dict[tuple[int, str], float] = defaultdict(float)
    for line in lines:
        minutes[(line.game_code, line.team_code)] += line.minutes
    return {
        (total.game_code, total.team_code): (attacks(total), minutes[(total.game_code, total.team_code)] / 5)
        for total in team_totals
        if (total.game_code, total.team_code) in minutes
    }


def usage_pct(played: list[Line], clubs: dict[tuple[int, str], tuple[float, float]]) -> float | None:
    """His share of the attacks his club finished while he was on court, over his games played.

    Each game counts the club he played for in it; a game without the club's official totals is
    left out. None when his minutes or the club attacks add up to 0.
    """
    played = [line for line in played if (line.game_code, line.team_code) in clubs]
    his_attacks = sum(attacks(line) for line in played)
    his_minutes = sum(line.minutes for line in played)
    club_attacks = sum(clubs[(line.game_code, line.team_code)][0] for line in played)
    club_length = sum(clubs[(line.game_code, line.team_code)][1] for line in played)
    if not his_minutes or not club_attacks:
        return None
    return 100 * his_attacks * club_length / (his_minutes * club_attacks)
