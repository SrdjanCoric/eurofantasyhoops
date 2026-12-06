"""Shot choice by zone: the ``zones`` block of each ``member/shots/<page slug>.json``.

Zones are ours, set by distance and the lane rather than the feed's zone letters. Every field-goal
attempt with a court position falls in exactly one zone; one without a position is in none, but it
is still one of his shots, so a zone's share of his shots divides by all of them. Points
are 3 for a made three and 2 for any other made field goal; free throws are not in the shot records.

Every comparison and rank works on exact fractions, so a value exactly on a limit (0.05 points per
shot above the league, a tie in the pool) is never decided by floating-point noise; only the written
numbers are rounded, half up.
"""

from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field
from fractions import Fraction
from typing import Iterable

from .shots import Shot

#: The zones in the card's order.
ZONES = ("at_the_rim", "paint", "mid_range", "long_two", "three")

RIM_CM = 125            # the no-charge arc
LANE_HALF_WIDTH_CM = 245
LANE_DEPTH_CM = 422     # up to the free-throw line
LONG_TWO_CM = 450

MIN_ATTEMPTS = 20       # attempts in a zone for a rank, and for a place in that zone's pool
MIN_POOL = 10           # players in a zone's pool for anyone to be ranked
PULL_SHOTS = 20         # league-average shots added to his own for the payoff rank
MARGIN = Fraction(5, 100)


def zone(shot: Shot) -> str | None:
    """The zone of one attempt, checked from the three-point row down; ``None`` with no position."""
    if shot.x is None or shot.y is None:
        return None
    if shot.three:
        return "three"
    distance_squared = shot.x * shot.x + shot.y * shot.y
    if distance_squared <= RIM_CM * RIM_CM:
        return "at_the_rim"
    if -LANE_HALF_WIDTH_CM <= shot.x <= LANE_HALF_WIDTH_CM and shot.y <= LANE_DEPTH_CM:
        return "paint"
    if distance_squared >= LONG_TWO_CM * LONG_TWO_CM:
        return "long_two"
    return "mid_range"


def _points(shot: Shot) -> int:
    return (3 if shot.three else 2) if shot.made else 0


def _half_up(value: Fraction, places: int) -> float:
    scale = 10 ** places
    return math.floor(value * scale + Fraction(1, 2)) / scale


def _percent(part: int, whole: int) -> float | None:
    return None if whole == 0 else _half_up(Fraction(part * 100, whole), 1)


def _per_shot(points: int, shots: int) -> float | None:
    return None if shots == 0 else _half_up(Fraction(points, shots), 2)


@dataclass
class _Tally:
    shots: int = 0
    made: int = 0
    points: int = 0

    def add(self, shot: Shot) -> None:
        self.shots += 1
        self.made += shot.made
        self.points += _points(shot)


@dataclass
class _Player:
    total: _Tally = field(default_factory=_Tally)
    placed: int = 0
    zones: dict[str, _Tally] = field(default_factory=lambda: {name: _Tally() for name in ZONES})


class ShotZones:
    """The season's attempts, read once; :meth:`block` gives any player's ``zones`` block."""

    def __init__(self, shots: Iterable[Shot]) -> None:
        self._players: dict[str, _Player] = defaultdict(_Player)
        self._league = {name: _Tally() for name in ZONES}
        for shot in shots:
            player = self._players[shot.player_code]
            player.total.add(shot)
            name = zone(shot)
            if name is None:
                continue
            player.placed += 1
            player.zones[name].add(shot)
            self._league[name].add(shot)
        self._pools = {name: self._pool(name) for name in ZONES}

    def _league_rate(self, name: str) -> Fraction | None:
        league = self._league[name]
        return Fraction(league.points, league.shots) if league.shots else None

    def _values(self, player: _Player, name: str) -> tuple[Fraction, Fraction]:
        """(frequency, payoff) of a player with attempts in the zone, unrounded."""
        tally = player.zones[name]
        payoff = (tally.points + PULL_SHOTS * self._league_rate(name)) / (tally.shots + PULL_SHOTS)
        return Fraction(tally.shots, player.total.shots), payoff

    def _pool(self, name: str) -> list[tuple[Fraction, Fraction]]:
        return [self._values(p, name) for p in self._players.values() if p.zones[name].shots >= MIN_ATTEMPTS]

    def _ranks(self, player: _Player, name: str) -> tuple[int | None, int | None]:
        pool = self._pools[name]
        if player.zones[name].shots < MIN_ATTEMPTS or len(pool) < MIN_POOL:
            return None, None
        frequency, payoff = self._values(player, name)

        def percentile(index: int, mine: Fraction) -> int:
            at_or_below = sum(1 for values in pool if values[index] <= mine)
            return int(_half_up(Fraction(at_or_below * 100, len(pool)), 0))

        return percentile(0, frequency), percentile(1, payoff)

    def _row(self, player: _Player, name: str) -> dict:
        tally = player.zones[name]
        league = self._league_rate(name)
        versus = None
        if tally.shots and league is not None:
            gap = Fraction(tally.points, tally.shots) - league
            versus = "above" if gap >= MARGIN else "below" if gap <= -MARGIN else "level"
        frequency, payoff = self._ranks(player, name)
        return {
            "zone": name,
            "shots": tally.shots,
            "made": tally.made,
            "share": _percent(tally.shots, player.total.shots),
            "made_pct": _percent(tally.made, tally.shots),
            "points_per_shot": _per_shot(tally.points, tally.shots),
            "league_points_per_shot": None if league is None else _half_up(league, 2),
            "versus_league": versus,
            "frequency_percentile": frequency,
            "payoff_percentile": payoff,
        }

    def block(self, code: str) -> dict:
        """The ``zones`` block of the player with league code ``code``, with or without attempts."""
        player = self._players.get(code) or _Player()
        return {
            "total_shots": player.total.shots,
            "placed_shots": player.placed,
            "points_per_shot": _per_shot(player.total.points, player.total.shots),
            "by_zone": [self._row(player, name) for name in ZONES],
        }
