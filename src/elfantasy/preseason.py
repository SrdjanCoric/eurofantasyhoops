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

from . import boxscores, collected
from .boxscores import BoxScore, PlayerLine
from .collected import CollectedGame
from .models import Player, PreseasonGame
from .names import best_match, similarity

log = logging.getLogger(__name__)

#: A side must match at least this many roster players before its lines are
#: attributed to a club. Box scores name the two sides inconsistently — some
#: sources not at all — so the squad itself identifies which half is ours.
MIN_ROSTER_MATCHES = 3

#: Plausible range for one side's total player-minutes. A 40-minute game spends
#: 200; sources that truncate minutes report a little under, overtime a little
#: over. Well outside that band means the page was published before the
#: statisticians finished it — live-stat pages left at zero are common — and its
#: numbers are not a record of anything.
MIN_TEAM_MINUTES = 150.0
MAX_TEAM_MINUTES = 320.0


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
    #: Games whose box score was readable but failed its consistency check.
    rejected: list[str] = field(default_factory=list)

    @property
    def total(self) -> int:
        return len(self.read) + len(self.unreadable) + len(self.unlinked) + len(self.rejected)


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


#: How alike two opponent names must read before a transcribed game is taken to
#: be the same fixture the tracker lists. The tracker and the box score rarely
#: spell a club the same way ("Tofas" against "Tofas Bursa"), so this is
#: deliberately forgiving; the date decides whenever one is recorded.
_FIXTURE_THRESHOLD = 0.5


def _collected_for(
    game: PreseasonGame, pool: list[CollectedGame]
) -> CollectedGame | None:
    """Find the transcribed box score for one fixture, if it was collected.

    Dates settle it where both sides record one — a club can meet the same
    opponent twice in a preseason, and those are different games. Without a date
    the opponent's name has to carry it alone.
    """
    wanted = collected.parse_date(game.date_label)
    candidates = [entry for entry in pool if entry.date and wanted and entry.date == wanted]
    if not candidates:
        candidates = [entry for entry in pool if not entry.date or not wanted]

    best, best_score = None, _FIXTURE_THRESHOLD
    for entry in candidates:
        score = similarity(entry.opponent, game.opponent)
        if score > best_score:
            best, best_score = entry, score
    return best


def check(side: list[PlayerLine], reported_points: int | None) -> str | None:
    """Say why a box score should not be trusted, or ``None`` if it holds up.

    Two independent checks. Total player-minutes must land near the 200 a
    regulation game spends, which rejects pages the statisticians never
    finished. Where the source gives scoring components, the side's points must
    equal the score the fixture list reports, which rejects reading the wrong
    game or the wrong half of one.
    """
    minutes = sum(line.minutes for line in side)
    if not MIN_TEAM_MINUTES <= minutes <= MAX_TEAM_MINUTES:
        return f"team total of {minutes:.0f} player-minutes"

    points = sum(line.points for line in side)
    if points and reported_points and abs(points - reported_points) > 1:
        return f"{points:.0f} points against a reported {reported_points}"
    return None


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

    transcribed = collected.load()
    lines: dict[str, PreseasonLine] = {}
    coverage: dict[str, Coverage] = defaultdict(Coverage)

    for game in games:
        if game.cancelled or game.team_score is None:
            continue
        label = f"{game.opponent} ({game.date_label})"
        report = coverage[game.team_code]
        roster = by_team.get(game.team_code, [])

        side: list[PlayerLine] | None = None
        source = game.stats_url or ""
        disowned = False

        if game.stats_url and boxscores.supported(game.stats_url):
            box = boxscores.fetch(game.stats_url)
            side = _our_side(box, roster) if box else None
            if side is not None:
                objection = check(side, game.team_score)
                if objection is not None:
                    log.warning(
                        "rejected %s vs %s: %s", game.team_code, game.opponent, objection
                    )
                    side, disowned = None, True
                    report.rejected.append(f"{label} — {objection}")
                elif box is not None:
                    source = box.url or source

        if side is None:
            # No live feed, or the one we have did not hold up. A box score
            # transcribed by hand into data/preseason/ covers the games that
            # publish only a screenshot, a PDF or nothing at all.
            record = _collected_for(game, transcribed.get(game.team_code, []))
            if record is not None:
                side, source, disowned = record.lines, record.source, False

        if side is None:
            if disowned:
                pass  # Already recorded as rejected, with the reason.
            elif not game.stats_url:
                report.unlinked.append(label)
            else:
                report.unreadable.append(label)
            continue

        report.read.append(label)
        for entry in side:
            # The side is settled by now, so a looser match is safe here: the
            # pool is one club's squad, not the whole league.
            player = best_match(
                entry.name, roster, key=lambda p: p.name, on_unique_part=True
            )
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
                    game.opponent, game.date_label, entry.minutes, entry.pir, source,
                )
            )

    log.info(
        "read %d of %d preseason games",
        sum(len(c.read) for c in coverage.values()),
        sum(c.total for c in coverage.values()),
    )
    return lines, dict(coverage)
