"""Who was on the court at every moment of a played game.

The league's live site publishes each game's play-by-play: every event in feed order, with the
clock counting down inside the period. Each club starts with the five players its box score marks
as starters, and the feed's ``IN`` and ``OUT`` events move players on and off from there.

A game is used whole or left out whole. Nothing is repaired or guessed: a game whose rebuilt court
does not hold together, or does not agree with its box score, is left out with the first reason
that applies (see :func:`check`).
"""

from __future__ import annotations

import json
import logging
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from itertools import groupby

from .gamelog import SETTLED_AFTER, SETTLED_TTL, Line
from .http import get_text
from .models import Game

log = logging.getLogger(__name__)

QUARTERS = ("FirstQuarter", "SecondQuarter", "ThirdQuarter", "ForthQuarter")  # the feed's spelling
QUARTER_SECONDS = 10 * 60
EXTRA_SECONDS = 5 * 60
MINUTES_TOLERANCE = 90
PIR_TOLERANCE = 1

#: What each event code adds to the player it names: (points, rebounds, assists, PIR).
EVENT_COUNTS = {
    "2FGM": (2, 0, 0, 2), "3FGM": (3, 0, 0, 3), "FTM": (1, 0, 0, 1),
    "D": (0, 1, 0, 1), "O": (0, 1, 0, 1),
    "AS": (0, 0, 1, 1),
    "ST": (0, 0, 0, 1), "FV": (0, 0, 0, 1), "RV": (0, 0, 0, 1),
    "2FGA": (0, 0, 0, -1), "3FGA": (0, 0, 0, -1), "FTA": (0, 0, 0, -1),
    "TO": (0, 0, 0, -1), "AG": (0, 0, 0, -1),
    # Every kind of player foul the feed writes: personal, offensive, first and second technical,
    # throw-in, and unsportsmanlike; the official box score counts each one.
    "CM": (0, 0, 0, -1), "OF": (0, 0, 0, -1), "CMT1": (0, 0, 0, -1), "CMT2": (0, 0, 0, -1),
    "CMTI": (0, 0, 0, -1), "CMU_DI": (0, 0, 0, -1), "CMU_FL": (0, 0, 0, -1),
}


@dataclass(frozen=True)
class Event:
    """One row of the feed. ``clock`` is the seconds left in the period, ``None`` when the row has
    no time (the begin and end of a period); ``player_code`` is ``""`` for a row naming no one."""

    period: int
    clock: int | None
    team_code: str
    player_code: str
    code: str


@dataclass(frozen=True)
class Counts:
    points: int = 0
    rebounds: int = 0
    assists: int = 0
    pir: int = 0

    def __add__(self, other: Counts) -> Counts:
        return Counts(self.points + other.points, self.rebounds + other.rebounds,
                      self.assists + other.assists, self.pir + other.pir)


@dataclass(frozen=True)
class Stint:
    """A stretch of play with no change of players: everyone on the court, both clubs."""

    seconds: int
    on_court: frozenset[str]


@dataclass(frozen=True)
class Play:
    """An event and everyone on the court, both clubs, at the moment it happened in feed order."""

    event: Event
    on_court: frozenset[str]


@dataclass(frozen=True)
class Rebuild:
    stints: tuple[Stint, ...]
    plays: tuple[Play, ...]
    #: Time on court per player code.
    seconds: dict[str, int]
    bad_substitution: bool
    #: A club that did not have exactly five on the court at the end of a period.
    not_five: bool


@dataclass(frozen=True)
class UsedGame:
    game_code: int
    stints: tuple[Stint, ...]
    plays: tuple[Play, ...]


@dataclass(frozen=True)
class LeftOut:
    game_code: int
    reason: str


def _code(value) -> str:
    return str(value or "").strip()


def _player(value) -> str:
    """The feed writes the league player code with a leading ``P`` and trailing spaces."""
    return _code(value).removeprefix("P")


def _clock(text) -> int | None:
    minutes, colon, seconds = _code(text).partition(":")
    if not colon or not minutes.isdigit() or not seconds.isdigit():
        return None
    return int(minutes) * 60 + int(seconds)


def _event(period: int, row: dict) -> Event:
    return Event(period=period, clock=_clock(row.get("MARKERTIME")), team_code=_code(row.get("CODETEAM")),
                 player_code=_player(row.get("PLAYER_ID")), code=_code(row.get("PLAYTYPE")))


def parse(body: str) -> list[Event]:
    """The answer's events in feed order; a game not yet published answers with an empty body.

    ``ExtraTime`` holds every extra period in one list. A begin-period row that follows an
    end-of-period row starts the next one; the feed lists some changes ahead of the begin row, so
    they stay with the period before it, where they take no time.
    """
    payload = json.loads(body) if body.strip() else {}
    payload = payload or {}
    events = [_event(number, row) for number, key in enumerate(QUARTERS, 1) for row in payload.get(key) or []]
    period, ended = len(QUARTERS) + 1, False
    for row in payload.get("ExtraTime") or []:
        code = _code(row.get("PLAYTYPE"))
        if code == "BP" and ended:
            period, ended = period + 1, False
        ended |= code == "EP"
        events.append(_event(period, row))
    return events


def _url(season: str, game_code: int) -> str:
    return f"https://live.euroleague.net/api/PlayByPlay?gamecode={game_code}&seasoncode={season}"


def read(
    season: str, game: Game, *, ttl: int | None = None, now: datetime | None = None, fresh: bool = False
) -> list[Event]:
    """The game's events, cached like box scores (``gamelog.fetch``): a game settled more than two
    days ago is kept for a year whatever ``ttl`` says, and a kept answer with no events is asked
    for again. ``fresh`` downloads a game not yet settled, never answering from a kept copy."""
    now = now or datetime.now(timezone.utc)
    settled = game.date is not None and now - game.date > SETTLED_AFTER
    url = _url(season, game.game_code)
    events = parse(get_text(url, ttl=SETTLED_TTL if settled else ttl, suffix=".json", fresh=fresh and not settled))
    if settled and not events:
        events = parse(get_text(url, ttl=0, suffix=".json", fresh=fresh))
    return events


def counts(event: Event) -> Counts:
    """What one event adds to the player it names; nothing for a row naming no one."""
    if not event.player_code:
        return Counts()
    return Counts(*EVENT_COUNTS.get(event.code, (0, 0, 0, 0)))


def tally(events: list[Event]) -> dict[str, Counts]:
    """Points, rebounds, assists and PIR per player code, counted from the events."""
    totals: dict[str, Counts] = defaultdict(Counts)
    for event in events:
        if event.player_code:
            totals[event.player_code] += counts(event)
    return dict(totals)


def rebuild(events: list[Event], starters: dict[str, set[str]]) -> Rebuild:
    """Replay the substitutions, in feed order, from each club's starting five (club code to
    player codes). A substitution belongs to the club the event names."""
    on: dict[str, set[str]] = defaultdict(set, {club: set(players) for club, players in starters.items()})
    stints: list[Stint] = []
    plays: list[Play] = []
    seconds: Counter[str] = Counter()
    bad = not_five = False

    def court() -> frozenset[str]:
        return frozenset(code for players in on.values() for code in players)

    def run(length: int) -> None:
        if length > 0:
            players = court()
            stints.append(Stint(length, players))
            for code in players:
                seconds[code] += length

    for period, rows in groupby(events, key=lambda e: e.period):
        left = QUARTER_SECONDS if period <= len(QUARTERS) else EXTRA_SECONDS
        for event in rows:
            # A clock that goes back up adds no time: nothing is credited that the feed did not show.
            if event.clock is not None and event.clock < left:
                run(left - event.clock)
                left = event.clock
            if event.player_code and event.code == "IN":
                bad |= event.player_code in on[event.team_code]
                on[event.team_code].add(event.player_code)
            elif event.player_code and event.code == "OUT":
                bad |= event.player_code not in on[event.team_code]
                on[event.team_code].discard(event.player_code)
            plays.append(Play(event, court()))
        run(left)
        not_five |= any(len(on[club]) != 5 for club in starters)
    return Rebuild(tuple(stints), tuple(plays), dict(seconds), bad, not_five)


def check(game: Game, events: list[Event], lines: list[Line]) -> UsedGame | LeftOut:
    """The rebuilt game, or the first reason it is left out, in this order: ``no-play-by-play``,
    ``no-starters``, ``bad-substitution``, ``not-five``, ``minutes-mismatch``, ``stats-mismatch``.
    ``lines`` may hold other games' lines too."""
    lines = [line for line in lines if line.game_code == game.game_code]
    if not events:
        return LeftOut(game.game_code, "no-play-by-play")
    starters = {club: {l.player_code for l in lines if l.team_code == club and l.started}
                for club in (game.home_code, game.away_code)}
    if any(len(players) != 5 for players in starters.values()):
        return LeftOut(game.game_code, "no-starters")
    rebuilt = rebuild(events, starters)
    if rebuilt.bad_substitution:
        return LeftOut(game.game_code, "bad-substitution")
    if rebuilt.not_five:
        return LeftOut(game.game_code, "not-five")
    box = {line.player_code: line for line in lines}
    for code in set(box) | set(rebuilt.seconds):
        expected = box[code].minutes * 60 if code in box else 0.0
        if abs(rebuilt.seconds.get(code, 0) - expected) > MINUTES_TOLERANCE:
            return LeftOut(game.game_code, "minutes-mismatch")
    counted = tally(events)
    for code in set(box) | set(counted):
        line, mine = box.get(code), counted.get(code, Counts())
        expected = (line.points, line.rebounds, line.assists) if line else (0, 0, 0)
        if (mine.points, mine.rebounds, mine.assists) != expected or \
                abs(mine.pir - (line.pir if line else 0)) > PIR_TOLERANCE:
            return LeftOut(game.game_code, "stats-mismatch")
    return UsedGame(game.game_code, rebuilt.stints, rebuilt.plays)


def fetch(
    season: str, games: list[Game], lines: list[Line], *, ttl: int | None = None, now: datetime | None = None,
    fresh: bool = False,
) -> list[UsedGame | LeftOut]:
    """Every played game of ``games``, oldest first, rebuilt and checked against its box-score
    ``lines`` (``fresh`` as in :func:`read`). A feed that cannot be read leaves its game out as
    ``no-play-by-play``."""
    results: list[UsedGame | LeftOut] = []
    for game in sorted(games, key=lambda g: (g.round_number, g.game_code)):
        if not game.played:
            continue
        try:
            events = read(season, game, ttl=ttl, now=now, fresh=fresh)
        except Exception as error:  # one unreadable game must not sink the rest
            log.warning("no play-by-play for game %s: %s", game.game_code, error)
            events = []
        results.append(check(game, events, lines))
    return results
