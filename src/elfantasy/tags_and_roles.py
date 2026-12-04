"""Our own consistency tag, small-sample marker, player role and usage %.

The reference site does not publish its rules; these are the mock-up generator's placeholder rules,
with fixed thresholds. "Games" are always his games played this season (minutes above 0).
"""

from __future__ import annotations

import statistics
from collections import defaultdict

from .gamelog import Line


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


def attacks(line: Line) -> float:
    """Attacks a player finished in a game: field-goal attempts + 0.44 × free-throw attempts + turnovers."""
    return line.two_points_attempted + line.three_points_attempted + 0.44 * line.free_throws_attempted + line.turnovers


def club_games(lines: list[Line]) -> dict[tuple[int, str], tuple[float, float]]:
    """``(game code, club) -> (attacks finished, game length in minutes)`` over every player line.

    The length is the club's player minutes ÷ 5, so an overtime game is longer than 40.
    """
    totals: dict[tuple[int, str], list[float]] = defaultdict(lambda: [0.0, 0.0])
    for line in lines:
        total = totals[(line.game_code, line.team_code)]
        total[0] += attacks(line)
        total[1] += line.minutes
    return {key: (finished, minutes / 5) for key, (finished, minutes) in totals.items()}


def usage_pct(played: list[Line], clubs: dict[tuple[int, str], tuple[float, float]]) -> float | None:
    """His share of the attacks his club finished while he was on court, over his games played.

    Each game counts the club he played for in it. None when his minutes or the club attacks add
    up to 0.
    """
    his_attacks = sum(attacks(line) for line in played)
    his_minutes = sum(line.minutes for line in played)
    club_attacks = sum(clubs[(line.game_code, line.team_code)][0] for line in played)
    club_length = sum(clubs[(line.game_code, line.team_code)][1] for line in played)
    if not his_minutes or not club_attacks:
        return None
    return 100 * his_attacks * club_length / (his_minutes * club_attacks)
