"""``team-advanced.json``: per-possession and share numbers of every club and its opponents, with ranks.

Everything comes from this season's played games that have a box score for the club; its
opponents' numbers are the other side's totals in those same games. Totals are the league's
official team totals (:class:`.gamelog.TeamTotal`), so rebounds and turnovers the scorer gives to
the team and fouls on the bench count. Possessions are the
estimate of ``team_ratings``, over the same games, so ``pace`` equals that file's pace. Every ratio
is a season sum divided once. Values are unrounded; ranks are worked out on them, rank 1 is the
better end, and equal values share the better rank.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Iterable

from .gamelog import Line, TeamTotal
from .models import Game
from .team_ratings import _possessions, _ranks

#: Each stat and whether rank 1 is its highest value (pace has no better end: most possessions first).
HIGH_FIRST = {
    "pace": True,
    "off_rating": True,
    "def_rating": False,
    "net_rating": True,
    "efg_pct": True,
    "tov_pct": False,
    "oreb_pct": True,
    "dreb_pct": True,
    "opp_oreb": False,
    "opp_oreb_pct": False,
    "fouls": False,
    "fouls_drawn": True,
    "ft_rate": True,
    "opp_ft_rate": False,
    "opp_tov_pct": True,
}


class _Totals:
    """One side's sums over a club's games."""

    def __init__(self) -> None:
        self.fga = self.fgm = self.threes = self.fta = 0.0
        self.oreb = self.dreb = self.tov = self.fouls = self.drawn = 0.0
        self.possessions = 0.0

    def add(self, line: TeamTotal | Line) -> None:
        self.fga += line.two_points_attempted + line.three_points_attempted
        self.fgm += line.two_points_made + line.three_points_made
        self.threes += line.three_points_made
        self.fta += line.free_throws_attempted
        self.oreb += line.offensive_rebounds
        self.dreb += line.defensive_rebounds
        self.tov += line.turnovers
        self.fouls += line.fouls_committed
        self.drawn += line.fouls_drawn
        self.possessions += _possessions(line)


def _ratio(top: float, bottom: float, scale: float = 100.0) -> float | None:
    return scale * top / bottom if bottom else None


def _values(own: _Totals, opp: _Totals, scored: int, allowed: int, games: int) -> dict[str, float | None]:
    off = _ratio(scored, own.possessions)
    defence = _ratio(allowed, opp.possessions)
    return {
        "pace": _ratio(own.possessions, games, 1.0),
        "off_rating": off,
        "def_rating": defence,
        "net_rating": None if off is None or defence is None else off - defence,
        "efg_pct": _ratio(own.fgm + 0.5 * own.threes, own.fga),
        "tov_pct": _ratio(own.tov, own.possessions),
        "oreb_pct": _ratio(own.oreb, own.oreb + opp.dreb),
        "dreb_pct": _ratio(own.dreb, own.dreb + opp.oreb),
        "opp_oreb": _ratio(opp.oreb, games, 1.0),
        "opp_oreb_pct": _ratio(opp.oreb, opp.oreb + own.dreb),
        "fouls": _ratio(own.fouls, games, 1.0),
        "fouls_drawn": _ratio(own.drawn, games, 1.0),
        "ft_rate": _ratio(own.fta, own.fga),
        "opp_ft_rate": _ratio(opp.fta, opp.fga),
        "opp_tov_pct": _ratio(opp.tov, opp.possessions),
    }


def build(clubs: Iterable[str], games: Iterable[Game], lines: Iterable[TeamTotal | Line]) -> dict:
    """The file: every club in ``clubs``, A to Z; ``lines`` are this season's official team totals
    (one per club and game; box-score lines add up the same way)."""
    codes = sorted(clubs)
    played = {g.game_code: g for g in games if g.played}
    lines = [line for line in lines if line.game_code in played]
    boxed: dict[str, set[int]] = defaultdict(set)
    for line in lines:
        g = played[line.game_code]
        if line.team_code in (g.home_code, g.away_code):
            boxed[line.team_code].add(line.game_code)

    own, opp = defaultdict(_Totals), defaultdict(_Totals)
    for line in lines:
        g = played[line.game_code]
        if line.team_code == g.home_code:
            other = g.away_code
        elif line.team_code == g.away_code:
            other = g.home_code
        else:
            continue
        own[line.team_code].add(line)
        if line.game_code in boxed[other]:
            opp[other].add(line)

    values: dict[str, dict[str, float | None]] = {}
    for club in codes:
        boxed_games = [played[code] for code in boxed[club]]
        scored = sum(g.home_score if g.home_code == club else g.away_score for g in boxed_games)
        allowed = sum(g.away_score if g.home_code == club else g.home_score for g in boxed_games)
        values[club] = _values(own[club], opp[club], scored, allowed, len(boxed_games))
    ranks = {key: _ranks({c: values[c][key] for c in codes}, best_high) for key, best_high in HIGH_FIRST.items()}
    return {
        "clubs": [
            {
                "club": c,
                "games": len(boxed[c]),
                **{key: {"value": values[c][key], "rank": ranks[key][c]} for key in HIGH_FIRST},
            }
            for c in codes
        ]
    }
