"""Regular-season games EuroLeague clubs play in their own national league.

One league is read: Spain's Liga ACB, for the four Spanish EuroLeague clubs. Every other club is
"not covered". The season calendar (``acb.com/es/liga/calendario``) gives each finished game's
matchday, UTC start time, clubs, scores and statistics link; the game's statistics page on
``live.acb.com`` gives the per-player lines, read by :func:`elfantasy.boxscores._acb_live`.

A line is kept only under a roster player it matches without doubt. A club's game is rejected
whole when its page cannot be read or its lines do not add up to its score: a wrong line is worse
than a missing one.
"""

from __future__ import annotations

import json
import logging
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone

from .boxscores import PlayerLine, _acb_live
from .gamelog import SETTLED_AFTER, SETTLED_TTL
from .http import get_text
from .models import Player, Team
from .names import _SUFFIXES

log = logging.getLogger(__name__)

LEAGUE = "Liga ACB"
CALENDAR_URL = "https://acb.com/es/liga/calendario"

#: The ACB's own club id (stable across sponsor names) -> league club code and a name for messages.
CLUBS: dict[int, tuple[str, str]] = {
    9: ("MAD", "Real Madrid"),
    2: ("BAR", "Barça"),
    3: ("BAS", "Baskonia"),
    13: ("PAM", "Valencia Basket"),
}
COVERED = {code for code, _ in CLUBS.values()}

#: A lines total this far from the club's score still counts as adding up.
POINTS_TOLERANCE = 1


class MissingClub(Exception):
    """A mapped Spanish club is not in the calendar, so its games cannot be told from none."""


@dataclass(frozen=True)
class CalendarGame:
    game_id: int
    matchday: int
    #: As the calendar's embedded data gives it, in UTC.
    start: datetime
    #: Club names as the calendar prints them.
    home: str
    away: str
    #: League club codes; ``None`` for a club outside the EuroLeague.
    home_club: str | None
    away_club: str | None
    home_score: int
    away_score: int
    #: The game's statistics page, or ``None`` when the calendar links none.
    url: str | None


@dataclass(frozen=True)
class DomesticLine:
    player_code: str
    minutes: float
    points: float
    rebounds: float
    assists: float
    pir: float


@dataclass
class DomesticGame:
    game_id: int
    matchday: int
    start: datetime
    opponent: str
    home: bool
    score: int
    opponent_score: int
    lines: list[DomesticLine]
    #: Roster players an ambiguous line fitted: they may have played, so they are not "did not play".
    unsure: list[str]
    unmatched: int
    ambiguous: int


@dataclass(frozen=True)
class Rejected:
    game_id: int
    matchday: int
    start: datetime
    opponent: str
    reason: str


@dataclass
class ClubReport:
    club_code: str
    #: ``None``: no domestic league is read for this club.
    league: str | None
    games: list[DomesticGame] = field(default_factory=list)
    rejected: list[Rejected] = field(default_factory=list)

    @property
    def covered(self) -> bool:
        return self.league is not None


# --- The calendar ------------------------------------------------------------------------------

_PUSH = re.compile(r"self\.__next_f\.push\((\[.*?\])\)</script>", re.S)
_ROW_START = re.compile(r"(?m)^[0-9a-f]+:")
_TEAM_REF = re.compile(r":teams:(\d+)$")


def _calendar_data(page: str) -> dict:
    """The calendar's embedded data: the page's React stream, one JSON value per row."""
    stream = "".join(json.loads(chunk)[1] for chunk in _PUSH.findall(page) if len(json.loads(chunk)) > 1)
    decoder = json.JSONDecoder()
    for row in _ROW_START.finditer(stream):
        if not stream.startswith('["$"', row.end()):
            continue
        value, _ = decoder.raw_decode(stream, row.end())
        props = value[3] if len(value) > 3 and isinstance(value[3], dict) else {}
        data = props.get("data")
        if isinstance(data, dict) and "rounds" in data and "teams" in data:
            return data
    raise ValueError("the ACB calendar page carries no calendar data")


def _team(ref, teams: list[dict]) -> dict:
    if isinstance(ref, dict):
        return ref
    match = _TEAM_REF.search(str(ref))
    if not match:
        raise ValueError(f"unreadable club reference in the ACB calendar: {ref!r}")
    return teams[int(match.group(1))]


def calendar(page: str) -> list[CalendarGame]:
    """Every finished regular-season game in which at least one side is a covered club."""
    data = _calendar_data(page)
    teams = data["teams"]
    present = {team["clubId"] for team in teams}
    missing = [name for club_id, (_, name) in CLUBS.items() if club_id not in present]
    if missing:
        raise MissingClub(f"{', '.join(missing)} not found in the {LEAGUE} calendar")

    links = {
        int(game_id): slug
        for slug, game_id in re.findall(r"live\.acb\.com/(?:[a-z]{2}/)?partidos/([a-z0-9-]+?-(\d+))/", page)
    }
    games = []
    for round_ in data["rounds"]:
        for match in round_["matches"]:
            if match.get("matchStatus") != "FINALIZED":
                continue
            home, away = _team(match["homeTeam"], teams), _team(match["awayTeam"], teams)
            home_club = CLUBS.get(home["clubId"], (None,))[0]
            away_club = CLUBS.get(away["clubId"], (None,))[0]
            if not (home_club or away_club):
                continue
            slug = links.get(match["id"])
            games.append(CalendarGame(
                game_id=match["id"],
                matchday=round_["roundNumber"],
                start=datetime.fromisoformat(match["startDateTime"].replace("Z", "+00:00")).astimezone(timezone.utc),
                home=home["fullName"], away=away["fullName"],
                home_club=home_club, away_club=away_club,
                home_score=match["homeTeamScore"], away_score=match["awayTeamScore"],
                url=f"https://live.acb.com/en/partidos/{slug}/estadisticas" if slug else None,
            ))
    return games


# --- The statistics page ------------------------------------------------------------------------


def statistics(
    url: str, *, ttl: int | None = None, fresh: bool = False
) -> tuple[list[PlayerLine], list[PlayerLine]] | None:
    """Home and away player lines, or ``None`` when the page cannot be read.

    A side the page has no table for is an empty list. The ``Team`` row (team rebounds) is no
    player and is left out.
    """
    try:
        box = _acb_live(url, ttl=ttl, fresh=fresh)
    except Exception as exc:  # noqa: BLE001 - one unreadable game, not a failed season
        log.warning("could not read ACB statistics %s: %s", url, exc)
        return None
    sides = [[line for line in lines if line.name.lower() != "team"] for lines in box.teams.values()]
    sides += [[], []]
    return sides[0], sides[1]


# --- Matching a printed name to the roster ----------------------------------------------------


def _key(text: str) -> str:
    """Lower case, no accents, dots or hyphens, single spaces."""
    decomposed = unicodedata.normalize("NFKD", text)
    plain = "".join(c for c in decomposed if not unicodedata.combining(c)).lower()
    return " ".join(plain.replace(".", "").replace("-", "").split())


def _surname_key(text: str) -> str:
    """A surname without spaces or a generational suffix: the page prints ``SMITH JR`` as ``Smith``."""
    words = _key(text).split()
    while len(words) > 1 and words[-1] in _SUFFIXES:
        words.pop()
    return "".join(words)


def _parts(league_name: str) -> tuple[str, str, str]:
    """A roster name as (surname, first name, first-name initials), each without spaces."""
    surname, comma, first = league_name.partition(",")
    if not comma:
        *given, surname = league_name.split() or [""]
        first = " ".join(given)
    initials = "".join(word[0] for word in re.split(r"[\s.\-]+", first.strip()) if word)
    return _surname_key(surname), _key(first).replace(" ", ""), _key(initials)


_INITIAL = re.compile(r"^\s*(\w)\.\s+(.+)$")


def _fits(printed: str, player: Player) -> bool:
    surname, first, initials = _parts(player.name)
    initial = _INITIAL.match(printed)
    if initial:
        return _surname_key(initial.group(2)) == surname and first.startswith(_key(initial.group(1)))
    words = _key(printed).split()
    while len(words) > 1 and words[-1] in _SUFFIXES:
        words.pop()
    for split in range(len(words)):
        given, rest = "".join(words[:split]), "".join(words[split:])
        if rest == surname and (not given or given in (first, initials)):
            return True
    return False


def match(printed: str, roster: list[Player]) -> list[Player]:
    """The roster players a printed name fits, ignoring accents, case, dots and hyphens.

    ``K. Taylor``: surname equal and first name starting with the initial. Any other form
    (``TJ Shorts``): surname equal and first name, or its initials, equal to the part before it.
    A name of the surname alone (``Luwawu-Cabarrot``, as the page prints some players) fits on
    the surname. A generational suffix (``Jr``, ``III``) is no part of the surname.
    """
    return [player for player in roster if _fits(printed, player)]


# --- One club's game ------------------------------------------------------------------------


def club_game(
    game: CalendarGame,
    club: str,
    sides: tuple[list[PlayerLine], list[PlayerLine]] | None,
    roster: list[Player],
) -> DomesticGame | Rejected:
    """The club's lines in one game, or why the game is rejected for the club."""
    home = game.home_club == club
    opponent = game.away if home else game.home
    score, opponent_score = (game.home_score, game.away_score) if home else (game.away_score, game.home_score)

    def reject(reason: str) -> Rejected:
        return Rejected(game.game_id, game.matchday, game.start, opponent, reason)

    if sides is None:
        return reject("statistics page could not be read")
    lines = sides[0] if home else sides[1]
    if not lines:
        return reject("no statistics table for the club")
    total = sum(line.points for line in lines)
    if abs(total - score) > POINTS_TOLERANCE:
        return reject(f"points do not add up: lines {total:.0f}, score {score}")

    kept, unsure, unmatched, ambiguous = [], [], 0, 0
    for line in lines:
        if line.minutes <= 0:
            continue
        players = match(line.name, roster)
        if not players:
            unmatched += 1
        elif len(players) > 1:
            ambiguous += 1
            unsure += [player.code for player in players]
        else:
            kept.append(DomesticLine(players[0].code, line.minutes, line.points, line.rebounds,
                                     line.assists, line.pir))
    return DomesticGame(game.game_id, game.matchday, game.start, opponent, home, score, opponent_score,
                        kept, unsure, unmatched, ambiguous)


# --- The season -----------------------------------------------------------------------------------


def read(
    teams: list[Team], players: list[Player], *, ttl: int | None = None, now: datetime | None = None,
    fresh: bool = False,
) -> dict[str, ClubReport]:
    """Every league club's domestic games, by club code.

    One calendar request (``ttl`` as for every source), then one statistics page per finished game
    of a covered club; a game started more than two days before ``now`` is kept in the cache for a
    year. ``fresh`` downloads the calendar and the page of every game not yet settled, never
    answering from a kept copy; a calendar that cannot be downloaded then leaves every club with no
    games, as a page that cannot be read leaves out its game.
    """
    now = now or datetime.now(timezone.utc)
    reports = {
        team.code: ClubReport(team.code, LEAGUE if team.code in COVERED else None) for team in teams
    }
    try:
        page = get_text(CALENDAR_URL, ttl=ttl, suffix=".html", fresh=fresh)
    except Exception as exc:  # noqa: BLE001 - a fresh read is never answered from a kept copy
        if not fresh:
            raise
        log.warning("could not read the %s calendar %s: %s", LEAGUE, CALENDAR_URL, exc)
        return reports
    games = calendar(page)
    for game in games:
        clubs = [code for code in (game.home_club, game.away_club) if code in reports]
        if not clubs:
            continue
        settled = now - game.start > SETTLED_AFTER
        sides = (statistics(game.url, ttl=SETTLED_TTL if settled else ttl, fresh=fresh and not settled)
                 if game.url else None)
        for club in clubs:
            roster = [player for player in players if player.team_code == club]
            result = club_game(game, club, sides, roster)
            report = reports[club]
            (report.games if isinstance(result, DomesticGame) else report.rejected).append(result)
    return reports
