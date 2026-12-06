"""The ``role_profile`` and ``stat_percentiles`` blocks of ``players/<slug>.json``.

The player page's two cards of percentile bars. Every rule here is our own. A player is ranked
with at least 5 games played (more than 0 minutes) and at least 10 minutes a game over them; only
ranked players are compared. A percentile is 100 × (others lower + half the others equal) ÷ others,
on unrounded numbers, rounded to a whole number with a half rounded up; higher is always better.
"""

from __future__ import annotations

import math
from fractions import Fraction

from . import player_cards, ranking
from .gamelog import Line

MIN_GAMES = 5
MIN_MINUTES = 10.0


def is_ranked(played: list[Line]) -> bool:
    """At least 5 games played and at least 10 minutes a game over them."""
    return len(played) >= MIN_GAMES and sum(line.minutes for line in played) / len(played) >= MIN_MINUTES


def percentile(value: float, others: list[float]) -> int | None:
    """His percentile against ``others`` (the group without him); None when the group has no one else."""
    if not others:
        return None
    # The shared ranking rule: exact values, so float noise never splits players who are level.
    value, others = ranking.exact(value), [ranking.exact(other) for other in others]
    lower = sum(other < value for other in others)
    same = sum(other == value for other in others)
    # Exact fractions, so 87.5 rounds up to 88 and never lands a hair below the half.
    return math.floor(Fraction(100 * (2 * lower + same), 2 * len(others)) + Fraction(1, 2))


#: Grade cuts, highest first: the lowest percentile of each grade.
GRADES = ((90, "league_best"), (67, "very_good"), (34, "average"), (0, "weak"))


def grade(pct: int | None) -> str | None:
    """The grade of a percentile; None when there is no percentile (the page shows "not ranked")."""
    if pct is None:
        return None
    return next(name for cut, name in GRADES if pct >= cut)


#: The profiles of the role card, in its order, with the season total each rate per 40 minutes is of.
OFFENCE = (
    ("inside_scorer", lambda l: l.two_points_made),
    ("go_to_scorer", lambda l: l.two_points_attempted + l.three_points_attempted + 0.44 * l.free_throws_attempted),
    ("creator", lambda l: l.assists),
    ("shooter", lambda l: l.three_points_made),
)
DEFENCE = (
    ("shot_blocker", lambda l: l.blocks),
    ("defensive_rebounder", lambda l: l.defensive_rebounds),
    ("ball_thief", lambda l: l.steals),
)
PROFILES = OFFENCE + DEFENCE

#: A role chip needs a score of at least this.
CHIP_SCORE = 80

#: The statistics whose value is the one on his all-players.json row, and the row's key.
ROW_KEYS = {
    "points": "points",
    "threes_made": "three_made",
    "free_throws_made": "ft_made",
    "three_pct": "three_pct",
    "rebounds": "rebounds",
    "off_rebounds": "off_rebounds",
    "def_rebounds": "def_rebounds",
    "assists": "assists",
    "steals": "steals",
    "blocks": "blocks",
    "pir": "pir",
    "true_shooting_pct": "true_shooting_pct",
    "effective_fg_pct": "effective_fg_pct",
}

#: The statistics in the card's order.
STATS = (
    "points", "threes_made", "free_throws_made", "three_pct",
    "rebounds", "off_rebounds", "def_rebounds",
    "assists", "assists_per_turnover",
    "steals", "blocks",
    "pir", "true_shooting_pct", "effective_fg_pct", "plus_minus",
)


def _total(played: list[Line], number) -> float:
    return sum(number(line) for line in played)


def _field_goal_attempts(played: list[Line]) -> float:
    return _total(played, lambda l: l.two_points_attempted + l.three_points_attempted)


#: A statistic's own minimum, beyond being ranked, to have a percentile.
OWN_MINIMUM = {
    "three_pct": lambda played: _total(played, lambda l: l.three_points_attempted) >= 10,
    "true_shooting_pct": lambda played: _field_goal_attempts(played) >= 20,
    "effective_fg_pct": lambda played: _field_goal_attempts(played) >= 20,
    "assists_per_turnover": lambda played: _total(played, lambda l: l.turnovers) >= 1,
    "plus_minus": lambda played: any(l.plus_minus is not None for l in played),
}


def chips(scores: dict[str, int | None]) -> list[str]:
    """Up to two offence profiles scoring 80 or more, highest first, then the best defence one if 80 or more.

    Equal scores keep the profile table's order.
    """

    def best(profiles, count: int) -> list[str]:
        scored = [(scores[name], i, name) for i, (name, _) in enumerate(profiles)
                  if scores[name] is not None and scores[name] >= CHIP_SCORE]
        return [name for _, _, name in sorted(scored, key=lambda s: (-s[0], s[1]))[:count]]

    return best(OFFENCE, 2) + best(DEFENCE, 1)


def _values(played: list[Line], row: dict | None) -> dict[str, float | None]:
    if row is None:
        return dict.fromkeys(STATS)
    turnovers = _total(played, lambda l: l.turnovers)
    values = {name: row[key] for name, key in ROW_KEYS.items()}
    values["assists_per_turnover"] = _total(played, lambda l: l.assists) / turnovers if turnovers else None
    values["plus_minus"] = player_cards.mean_plus_minus(played)
    return {name: values[name] for name in STATS}


def build(players: list[dict], played: dict[str, list[Line]], all_players: dict) -> dict[str, dict]:
    """Each player's two blocks, as ``code -> {"role_profile": ..., "stat_percentiles": ...}``.

    ``played`` holds his games played (:func:`.all_players.played_games`) and ``all_players`` is the
    content of ``all-players.json``. The role card compares him with every ranked player; the
    statistics with the ranked players at his ``players.json`` position, or every ranked player
    when his position is not known.
    """
    rows = {r["code"]: r for r in all_players["players"]}
    positions = {p["code"]: p["position"] for p in players}
    ranked = {p["code"] for p in players if is_ranked(played.get(p["code"], []))}

    rates = {
        name: {code: _total(played[code], total) / _total(played[code], lambda l: l.minutes) * 40 for code in ranked}
        for name, total in PROFILES
    }
    values = {p["code"]: _values(played.get(p["code"], []), rows.get(p["code"])) for p in players}
    meets = {
        name: {code for code in ranked if name not in OWN_MINIMUM or OWN_MINIMUM[name](played[code])}
        for name in STATS
    }

    def against(code: str, group: dict[str, float]) -> int | None:
        return percentile(group[code], [value for other, value in group.items() if other != code])

    out = {}
    for player in players:
        code, position = player["code"], player["position"]
        scores = {name: against(code, rates[name]) if code in ranked else None for name, _ in PROFILES}
        stats = {}
        for name in STATS:
            pct = None
            if code in meets[name]:
                group = {other: values[other][name] for other in meets[name]
                         if position is None or positions[other] == position}
                pct = against(code, group)
            stats[name] = {"value": values[code][name], "percentile": pct, "grade": grade(pct)}
        out[code] = {
            "role_profile": {"ranked": code in ranked, "scores": scores, "chips": chips(scores)},
            "stat_percentiles": stats,
        }
    return out
