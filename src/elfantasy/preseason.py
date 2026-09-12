"""Aggregate preseason box scores into a per-player baseline.

Before the competition tips off, minutes and PIR from friendlies are the only
current evidence about a player's role. This module turns the box scores
:mod:`elfantasy.boxscores` can read into per-player averages, and reports
honestly which games it could not read.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from dataclasses import dataclass, field

from . import boxscores
from .boxscores import BoxScore, PlayerLine
from .models import Player, PreseasonGame
from .names import best_match

log = logging.getLogger(__name__)

#: A side must match at least this many roster players before its lines are
#: attributed to a club. Box scores name the two sides inconsistently — some
#: sources not at all — so the squad itself identifies which half is ours.
MIN_ROSTER_MATCHES = 3


@dataclass
class GameLine:
    """One player's line in one friendly, kept so a total can be audited."""

    opponent: str
    date: str
    minutes: float
    pir: float
    #: The box score this line was read from, so any figure can be checked.
    source: str = ""


@dataclass
class PreseasonLine:
    """One player's aggregated preseason form."""

    player_code: str
    player_name: str
    team_code: str
    games: int = 0
    minutes_total: float = 0.0
    pir_total: float = 0.0
    per_game: list[GameLine] = field(default_factory=list)

    @property
    def minutes(self) -> float:
        return self.minutes_total / self.games if self.games else 0.0

    @property
    def pir(self) -> float:
        return self.pir_total / self.games if self.games else 0.0

    @property
    def pir_per_minute(self) -> float:
        return self.pir_total / self.minutes_total if self.minutes_total > 0 else 0.0


@dataclass
class Coverage:
    """How much of the preseason could actually be read."""

    read: list[str] = field(default_factory=list)
    unreadable: list[str] = field(default_factory=list)
    unlinked: list[str] = field(default_factory=list)

    @property
    def total(self) -> int:
        return len(self.read) + len(self.unreadable) + len(self.unlinked)


def _our_side(box: BoxScore, roster: list[Player]) -> list[PlayerLine] | None:
    """Pick the half of the box score belonging to ``roster``'s club."""
    best, best_hits = None, 0
    for lines in box.teams.values():
        hits = sum(
            1 for line in lines if best_match(line.name, roster, key=lambda p: p.name)
        )
        if hits > best_hits:
            best, best_hits = lines, hits
    return best if best_hits >= MIN_ROSTER_MATCHES else None


def collect(
    games: list[PreseasonGame], players: list[Player]
) -> tuple[dict[str, PreseasonLine], dict[str, Coverage]]:
    """Read every readable preseason box score and aggregate it per player.

    Returns the per-player lines keyed by player code, and per-club coverage so
    callers can say which clubs the numbers actually describe.
    """
    by_team: dict[str, list[Player]] = defaultdict(list)
    for player in players:
        by_team[player.team_code].append(player)

    lines: dict[str, PreseasonLine] = {}
    coverage: dict[str, Coverage] = defaultdict(Coverage)

    for game in games:
        if game.cancelled or game.team_score is None:
            continue
        label = f"{game.opponent} ({game.date_label})"
        report = coverage[game.team_code]

        if not game.stats_url:
            report.unlinked.append(label)
            continue
        if not boxscores.supported(game.stats_url):
            report.unreadable.append(label)
            continue

        box = boxscores.fetch(game.stats_url)
        roster = by_team.get(game.team_code, [])
        side = _our_side(box, roster) if box else None
        if side is None:
            # Readable source, but the squad could not be identified in it —
            # usually a club whose roster feed is still incomplete.
            report.unreadable.append(label)
            continue

        report.read.append(label)
        for entry in side:
            player = best_match(entry.name, roster, key=lambda p: p.name)
            if player is None:
                continue
            line = lines.setdefault(
                player.code,
                PreseasonLine(player.code, player.name, player.team_code),
            )
            line.games += 1
            line.minutes_total += entry.minutes
            line.pir_total += entry.pir
            line.per_game.append(
                GameLine(
                    game.opponent, game.date_label, entry.minutes, entry.pir,
                    box.url or game.stats_url or "",
                )
            )

    log.info(
        "read %d of %d preseason games",
        sum(len(c.read) for c in coverage.values()),
        sum(c.total for c in coverage.values()),
    )
    return lines, dict(coverage)
