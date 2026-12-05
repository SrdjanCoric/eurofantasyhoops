"""``domestic.json``: what EuroLeague clubs and their players did in their national league.

Built from :func:`.domestic.read`'s club reports. Every rule the site shows is applied here: the
averages, the rounding and each club's gap between EuroLeague games; the site only lists and
formats. A line in the file is a game played: the reader keeps only lines with minutes above zero.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Iterable, Mapping

from . import domestic
from .domestic import ClubReport, DomesticGame
from .models import Game

FILE = "domestic.json"

#: The leagues read, by the name the reader reports, with our short code for each.
LEAGUES = [{"code": "acb", "name": domestic.LEAGUE}]
_CODES = {league["name"]: league["code"] for league in LEAGUES}

#: The gap opens this long after the tip-off of the club's most recent played game.
GAP_OPENS_AFTER = timedelta(hours=2)

STATS = ("minutes", "points", "rebounds", "assists", "pir")


def _moment(when: datetime) -> datetime:
    # The league feed's dates are UTC, so a time without an offset is read as UTC.
    return when.replace(tzinfo=timezone.utc) if when.tzinfo is None else when.astimezone(timezone.utc)


def _stamp(when: datetime) -> str:
    return _moment(when).strftime("%Y-%m-%dT%H:%M:%SZ")


def _whole(value: float) -> int:
    # Half up, not Python's half to even: 25.5 minutes is 26.
    return math.floor(value + 0.5)


def _gap(club: str, games: Iterable[Game]) -> tuple[datetime, datetime, int] | None:
    """From two hours after the club's latest played tip-off to its next scheduled tip-off, and the
    next game's round; None with no played game or no next game with a tip-off."""
    own = [g for g in games if club in (g.home_code, g.away_code) and g.date is not None]
    played = [_moment(g.date) for g in own if g.played]
    upcoming = sorted((g for g in own if not g.played), key=lambda g: (_moment(g.date), g.game_code))
    if not played or not upcoming:
        return None
    return max(played) + GAP_OPENS_AFTER, _moment(upcoming[0].date), upcoming[0].round_number


def _game(game: DomesticGame, gap: tuple[datetime, datetime, int] | None) -> dict:
    start = _moment(game.start)
    return {
        "round": game.matchday,
        "date": _stamp(start),
        "opponent": game.opponent,
        "home": game.home,
        "club_score": game.score,
        "opponent_score": game.opponent_score,
        "in_gap": gap is not None and gap[0] <= start < gap[1],
        "lines": [
            {"player_code": line.player_code, **{stat: _whole(getattr(line, stat)) for stat in STATS}}
            for line in game.lines
        ],
        "unsure": list(game.unsure),
    }


def _club(report: ClubReport | None, gap: tuple[datetime, datetime, int] | None) -> dict:
    covered = report is not None and report.covered
    games = sorted(report.games, key=lambda g: (_moment(g.start), g.game_id)) if covered else []
    return {
        "league": _CODES[report.league] if covered else None,
        "gap": None if gap is None else {"next_round": gap[2], "from": _stamp(gap[0]), "to": _stamp(gap[1])},
        "games": [_game(game, gap) for game in games],
    }


def _players(reports: Iterable[ClubReport], euroleague_minutes: Mapping[str, float]) -> dict:
    played = defaultdict(list)
    for report in reports:
        for game in report.games if report.covered else ():
            for line in game.lines:
                played[line.player_code].append(line)
    entries = {}
    for code, lines in sorted(played.items()):
        minutes = euroleague_minutes.get(code)
        entries[code] = {
            "games": len(lines),
            **{stat: round(sum(getattr(line, stat) for line in lines) / len(lines), 1) for stat in STATS},
            "euroleague_minutes": None if minutes is None else round(minutes, 1),
        }
    return entries


def build(
    reports: Mapping[str, ClubReport], clubs: Iterable[str], games: Iterable[Game],
    euroleague_minutes: Mapping[str, float],
) -> dict:
    """The content of ``domestic.json``.

    ``reports`` are :func:`.domestic.read`'s, by club code; a club with no report is not covered.
    ``clubs`` are the league's club codes, ``games`` its schedule, and ``euroleague_minutes`` each
    player's unrounded minutes per EuroLeague game played this season.
    """
    games = list(games)
    return {
        "leagues": [dict(league) for league in LEAGUES],
        "clubs": {club: _club(reports.get(club), _gap(club, games)) for club in clubs},
        "players": _players(reports.values(), euroleague_minutes),
    }
