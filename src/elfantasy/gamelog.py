"""Every player's line from every game played so far.

The league's season statistics table lags: it can sit a whole round behind
the results for a day or more. The box score of each game is published within
minutes of the final buzzer, so the season is rebuilt from those instead. It
also answers what a season average cannot: did the player play last game, and how
have the last three gone.

A player in the box score with no time played was in the squad and did not
play; a player missing from it was not in the squad at all. Both count as a
game missed.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone

from . import config
from .http import get_json
from .models import Game, PlayerStats

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Line:
    player_code: str
    player_name: str
    team_code: str
    game_code: int
    round_number: int
    opponent: str
    home: bool
    won: bool
    started: bool
    minutes: float
    pir: float
    points: float
    rebounds: float
    assists: float
    steals: float
    turnovers: float
    blocks: float
    fouls_drawn: float
    fouls_committed: float
    free_throws_made: float = 0.0
    free_throws_attempted: float = 0.0
    two_points_made: float = 0.0
    two_points_attempted: float = 0.0
    three_points_made: float = 0.0
    three_points_attempted: float = 0.0
    offensive_rebounds: float = 0.0
    defensive_rebounds: float = 0.0
    #: Shots of his an opponent blocked: PIR counts them against him, and no page shows them.
    blocks_against: float = 0.0
    #: None when the feed does not give it: 0 is a real plus-minus.
    plus_minus: float | None = None
    #: The fantasy game's own score of this line, where it published one; None otherwise.
    fantasy_points: float | None = None

    @property
    def played(self) -> bool:
        return self.minutes > 0

    @property
    def game_points(self) -> float:
        """The fantasy game's score: its own published score of the line when there is one,
        otherwise its rule, PIR plus a tenth of its size in a win."""
        if self.fantasy_points is not None:
            return self.fantasy_points
        return self.pir + (abs(self.pir) * 0.1 if self.won else 0.0)


def with_game_scores(lines: list[Line], scores: dict[tuple[str, int], float]) -> list[Line]:
    """``lines`` with the fantasy game's own score set on every played line it scored.

    ``scores`` maps (player code, round) to the game's points. The game sometimes scores a line
    from a different count than the league's box score (a technical foul left out, say); its
    own figure is what it paid, so it wins over the rule. The game lists 0 for every player of a
    club until it has scored the club's game, so a club's round counts as scored only once the
    game gives one of its players a score other than 0; until then its lines keep the rule.
    """
    key = lambda line: (line.player_code, line.round_number)
    scored = {(l.team_code, l.round_number) for l in lines if l.played and scores.get(key(l))}
    return [
        replace(line, fantasy_points=float(scores[key(line)]))
        if line.played and key(line) in scores and (line.team_code, line.round_number) in scored
        else line
        for line in lines
    ]


def _known(value) -> float | None:
    """The feed's number, or None when it is absent or empty."""
    return None if value is None or value == "" else float(value)


def _url(season: str, game_code: int) -> str:
    return (
        f"{config.API_BASE}/v3/competitions/{config.COMPETITION}"
        f"/seasons/{season}/games/{game_code}/stats"
    )


def _lines(game: Game, payload: dict) -> list[Line]:
    lines = []
    for side, team, opponent, home in (
        ("local", game.home_code, game.away_code, True),
        ("road", game.away_code, game.home_code, False),
    ):
        won = (game.home_score > game.away_score) == home
        for entry in (payload.get(side) or {}).get("players") or []:
            person = (entry.get("player") or {}).get("person") or {}
            stats = entry.get("stats") or {}
            if not person.get("code"):
                continue
            number = lambda key: float(stats.get(key) or 0.0)
            lines.append(Line(
                player_code=person["code"],
                player_name=person.get("name", ""),
                team_code=team,
                game_code=game.game_code,
                round_number=game.round_number,
                opponent=opponent,
                home=home,
                won=won,
                started=bool(stats.get("startFive")),
                minutes=number("timePlayed") / 60,
                pir=number("valuation"),
                points=number("points"),
                rebounds=number("totalRebounds"),
                assists=number("assistances"),
                steals=number("steals"),
                turnovers=number("turnovers"),
                blocks=number("blocksFavour"),
                fouls_drawn=number("foulsReceived"),
                fouls_committed=number("foulsCommited"),
                free_throws_made=number("freeThrowsMade"),
                free_throws_attempted=number("freeThrowsAttempted"),
                two_points_made=number("fieldGoalsMade2"),
                two_points_attempted=number("fieldGoalsAttempted2"),
                three_points_made=number("fieldGoalsMade3"),
                three_points_attempted=number("fieldGoalsAttempted3"),
                offensive_rebounds=number("offensiveRebounds"),
                defensive_rebounds=number("defensiveRebounds"),
                blocks_against=number("blocksAgainst"),
                plus_minus=_known(stats.get("plusMinus")),
            ))
    return lines


#: A box score this old is final: the league's stat corrections land within a
#: day or so of the game. Older games are read from the disk cache even when
#: the cache is otherwise bypassed, so a fresh rebuild only downloads the
#: games of the last two days instead of the whole season.
SETTLED_AFTER = timedelta(days=2)
SETTLED_TTL = 365 * 24 * 3600


#: The counted numbers of a line, which follow the league's official box score (the live feed)
#: where the stats service differs from it: the stats service can leave a technical or
#: unsportsmanlike foul out of fouls and PIR, and in some games it has its own time on court
#: and plus-minus. The official box score is the authority for all of them.
OFFICIAL_COUNTS = (
    "minutes", "plus_minus",
    "pir", "points", "rebounds", "assists", "steals", "turnovers", "blocks", "fouls_drawn",
    "fouls_committed", "free_throws_made", "free_throws_attempted", "two_points_made",
    "two_points_attempted", "three_points_made", "three_points_attempted", "offensive_rebounds",
    "defensive_rebounds", "blocks_against",
)


@dataclass(frozen=True)
class TeamTotal:
    """One club's totals in one game, as the official box score adds them up: the players plus
    what the scorer credits to the team (rebounds, turnovers) and fouls on the bench or coach."""

    team_code: str
    game_code: int
    round_number: int
    points: float
    pir: float
    rebounds: float
    offensive_rebounds: float
    defensive_rebounds: float
    assists: float
    steals: float
    turnovers: float
    blocks: float
    fouls_committed: float
    fouls_drawn: float
    free_throws_made: float
    free_throws_attempted: float
    two_points_made: float
    two_points_attempted: float
    three_points_made: float
    three_points_attempted: float


#: Team total field -> its key in the official box score's ``totr`` row and in the stats
#: service's ``total`` row.
_TOTAL_KEYS = {
    "points": ("Points", "points"),
    "pir": ("Valuation", "valuation"),
    "rebounds": ("TotalRebounds", "totalRebounds"),
    "offensive_rebounds": ("OffensiveRebounds", "offensiveRebounds"),
    "defensive_rebounds": ("DefensiveRebounds", "defensiveRebounds"),
    "assists": ("Assistances", "assistances"),
    "steals": ("Steals", "steals"),
    "turnovers": ("Turnovers", "turnovers"),
    "blocks": ("BlocksFavour", "blocksFavour"),
    "fouls_committed": ("FoulsCommited", "foulsCommited"),
    "fouls_drawn": ("FoulsReceived", "foulsReceived"),
    "free_throws_made": ("FreeThrowsMade", "freeThrowsMade"),
    "free_throws_attempted": ("FreeThrowsAttempted", "freeThrowsAttempted"),
    "two_points_made": ("FieldGoalsMade2", "fieldGoalsMade2"),
    "two_points_attempted": ("FieldGoalsAttempted2", "fieldGoalsAttempted2"),
    "three_points_made": ("FieldGoalsMade3", "fieldGoalsMade3"),
    "three_points_attempted": ("FieldGoalsAttempted3", "fieldGoalsAttempted3"),
}


def _total(game: Game, team: str, row: dict | None, official: bool) -> TeamTotal | None:
    if not row:
        return None
    at = 0 if official else 1
    return TeamTotal(
        team_code=team, game_code=game.game_code, round_number=game.round_number,
        **{field: float(row.get(keys[at]) or 0.0) for field, keys in _TOTAL_KEYS.items()},
    )


def _official_totals(game: Game, payload: dict) -> list[TeamTotal]:
    sides = (payload.get("Stats") or [])[:2]
    found = [_total(game, team, side.get("totr"), True)
             for side, team in zip(sides, (game.home_code, game.away_code))]
    return [t for t in found if t is not None]


def _service_totals(game: Game, payload: dict) -> list[TeamTotal]:
    found = [_total(game, team, (payload.get(side) or {}).get("total"), False)
             for side, team in (("local", game.home_code), ("road", game.away_code))]
    return [t for t in found if t is not None]


def _final(game: Game, payload: dict) -> bool:
    """Whether the official box score is the finished game: not live, and its two totals are
    the final score. A copy kept from while the game was on is neither."""
    if not isinstance(payload, dict) or payload.get("Live"):
        return False
    totals = _official_totals(game, payload)
    return len(totals) == 2 and (totals[0].points, totals[1].points) == (game.home_score, game.away_score)


def _with_official_counts(lines: list[Line], official: list[Line]) -> list[Line]:
    """``lines`` with every counted number taken from the official box score's line of the same
    player; a player only the official box score lists is added from it."""
    by_key = {(line.team_code, line.player_code): line for line in official}
    out = []
    for line in lines:
        own = by_key.pop((line.team_code, line.player_code), None)
        out.append(line if own is None else replace(line, **{f: getattr(own, f) for f in OFFICIAL_COUNTS}))
    return out + list(by_key.values())


def _read_official(season: str, game: Game, ttl: int | None, fresh: bool = False) -> dict | None:
    """The game's official box score, or None while it is not the finished game (``fresh`` as
    in :func:`.http.get_text`)."""
    url = _live_url(season, game.game_code)
    payload = get_json(url, ttl=ttl, fresh=fresh)
    if not _final(game, payload) and ttl != 0 and not fresh:
        payload = get_json(url, ttl=0)
    return payload if _final(game, payload) else None


def fetch(
    season: str,
    games: list[Game],
    *,
    ttl: int | None = None,
    now: datetime | None = None,
    strict: bool = False,
) -> list[Line]:
    """Box-score lines for every played game of ``season``, oldest first (see :func:`fetch_season`)."""
    return fetch_season(season, games, ttl=ttl, now=now, strict=strict)[0]


def fetch_season(
    season: str,
    games: list[Game],
    *,
    ttl: int | None = None,
    now: datetime | None = None,
    strict: bool = False,
    fresh: bool = False,
    unread: dict[int, str] | None = None,
) -> tuple[list[Line], list[TeamTotal]]:
    """Box-score lines and team totals for every played game of ``season``, oldest first.

    Lines come from the league's stats service with their counted numbers from the official
    box score (:data:`OFFICIAL_COUNTS`); team totals from the official box score, or the stats
    service's totals while the official one cannot be read.

    ``strict`` raises when either box score of a played game cannot be read, instead of skipping
    the game or keeping it without its official counts, for a caller that must not pass on
    partial data. An official box score that is read but not final yet is not a failure.

    ``fresh`` downloads both box scores of every game not yet settled (:data:`SETTLED_AFTER`), never
    answering from a kept copy. With ``unread``, a game neither box score can be read for is
    recorded there (game code -> reason) and left out instead of raising, and a game whose stats
    service cannot be read takes its lines from the finished official box score.
    """
    now = now or datetime.now(timezone.utc)
    lines: list[Line] = []
    totals: list[TeamTotal] = []
    for game in sorted(games, key=lambda g: (g.round_number, g.game_code)):
        if not game.played:
            continue
        settled = game.date is not None and now - game.date > SETTLED_AFTER
        anew = fresh and not settled
        payload: dict | None = None
        try:
            payload = get_json(_url(season, game.game_code), ttl=SETTLED_TTL if settled else ttl, fresh=anew)
            if settled and not _lines(game, payload):
                # Cached before the stats service had the game: ask again.
                payload = get_json(_url(season, game.game_code), ttl=0, fresh=fresh)
        except Exception as error:  # one missing box score must not sink the rest
            if unread is None:
                if strict:
                    raise
                log.warning("no box score for game %s: %s", game.game_code, error)
                continue
            failed = error
        found = _lines(game, payload) if payload is not None else []
        try:
            official = _read_official(season, game, SETTLED_TTL if settled and found else (ttl if found else 0),
                                      fresh=anew or (fresh and not found))
        except Exception as error:
            if payload is None:
                unread[game.game_code] = f"the box score could not be read: {failed}; nor the live one: {error}"
                continue
            if strict and unread is None:
                raise
            log.warning("no official box score for game %s: %s", game.game_code, error)
            official = None
        if official is not None:
            # The league marks a game finished before its stats service has the box score; the
            # official one has it from the final buzzer.
            found = _with_official_counts(found, _live_lines(game, official))
            totals.extend(_official_totals(game, official))
        elif payload is not None:
            totals.extend(_service_totals(game, payload))
        else:
            unread[game.game_code] = f"the box score could not be read: {failed}; the live one is not final"
            continue
        lines.extend(found)
    return lines, totals


@dataclass(frozen=True)
class Problem:
    """A played game whose lines are left out of the build, and why."""

    game_code: int
    reason: str


@dataclass(frozen=True)
class AddUp:
    """What :func:`add_up` keeps, and the games it left out."""

    lines: list[Line]
    totals: list[TeamTotal]
    problems: list[Problem]


#: How far a club's players' points may be from its score in the fixture list.
POINTS_SLACK = 1


def add_up(
    lines: list[Line], totals: list[TeamTotal], games: list[Game], unread: dict[int, str] | None = None
) -> AddUp:
    """``lines`` and ``totals`` without the played games of ``games`` whose box score is unusable: it
    could not be read (``unread``, game code -> reason), it has no lines, or a club's players'
    points are more than :data:`POINTS_SLACK` from its score. Only points are checked. Each left-out
    game is a :class:`Problem`, in fixture order; its score stays in ``games``."""
    unread = unread or {}
    points: dict[tuple[int, str], float] = defaultdict(float)
    with_lines: set[int] = set()
    for line in lines:
        points[line.game_code, line.team_code] += line.points
        with_lines.add(line.game_code)
    problems: list[Problem] = []
    for game in sorted(games, key=lambda g: (g.round_number, g.game_code)):
        if not game.played:
            continue
        if game.game_code in unread:
            problems.append(Problem(game.game_code, unread[game.game_code]))
        elif game.game_code not in with_lines:
            problems.append(Problem(game.game_code, "no box-score lines"))
        else:
            home, away = points[game.game_code, game.home_code], points[game.game_code, game.away_code]
            if abs(home - game.home_score) > POINTS_SLACK or abs(away - game.away_score) > POINTS_SLACK:
                problems.append(Problem(game.game_code, (
                    f"the players' points add up to {game.home_code} {home:g}, {game.away_code} {away:g}; "
                    f"the score is {game.home_score}-{game.away_score}")))
    left_out = {problem.game_code for problem in problems}
    return AddUp(
        [line for line in lines if line.game_code not in left_out],
        [total for total in totals if total.game_code not in left_out],
        problems,
    )


def _live_url(season: str, game_code: int) -> str:
    return f"https://live.euroleague.net/api/Boxscore?gamecode={game_code}&seasoncode={season}"


def _live_minutes(text: str) -> float:
    if not text or ":" not in text:
        return 0.0
    minutes, seconds = text.split(":", 1)
    return int(minutes) + int(seconds) / 60


def _live_lines(game: Game, payload: dict) -> list[Line]:
    """The same lines read from the live feed, whose teams come home first."""
    lines = []
    sides = (payload.get("Stats") or [])[:2]
    if len(sides) < 2:
        return lines
    for side, team, opponent, home in (
        (sides[0], game.home_code, game.away_code, True),
        (sides[1], game.away_code, game.home_code, False),
    ):
        won = (game.home_score > game.away_score) == home
        for entry in side.get("PlayersStats") or []:
            code = str(entry.get("Player_ID") or "").strip().lstrip("P")
            if not code:
                continue
            number = lambda key: float(entry.get(key) or 0.0)
            lines.append(Line(
                player_code=code,
                player_name=entry.get("Player", ""),
                team_code=team,
                game_code=game.game_code,
                round_number=game.round_number,
                opponent=opponent,
                home=home,
                won=won,
                started=bool(entry.get("IsStarter")),
                minutes=_live_minutes(entry.get("Minutes") or ""),
                pir=number("Valuation"),
                points=number("Points"),
                rebounds=number("TotalRebounds"),
                assists=number("Assistances"),
                steals=number("Steals"),
                turnovers=number("Turnovers"),
                blocks=number("BlocksFavour"),
                fouls_drawn=number("FoulsReceived"),
                fouls_committed=number("FoulsCommited"),
                free_throws_made=number("FreeThrowsMade"),
                free_throws_attempted=number("FreeThrowsAttempted"),
                two_points_made=number("FieldGoalsMade2"),
                two_points_attempted=number("FieldGoalsAttempted2"),
                three_points_made=number("FieldGoalsMade3"),
                three_points_attempted=number("FieldGoalsAttempted3"),
                offensive_rebounds=number("OffensiveRebounds"),
                defensive_rebounds=number("DefensiveRebounds"),
                blocks_against=number("BlocksAgainst"),
                plus_minus=_known(entry.get("Plusminus")),
            ))
    return lines


def averages(lines: list[Line], season: str) -> dict[str, PlayerStats]:
    """Per-game averages over the games each player actually played."""
    by_player: dict[str, list[Line]] = defaultdict(list)
    for line in lines:
        by_player[line.player_code].append(line)
    out: dict[str, PlayerStats] = {}
    for code, own in by_player.items():
        played = [line for line in own if line.played]
        if not played:
            continue
        n = len(played)
        mean = lambda attr: sum(getattr(line, attr) for line in played) / n
        out[code] = PlayerStats(
            player_code=code,
            player_name=own[-1].player_name,
            team_code=own[-1].team_code,
            season=season,
            games_played=float(n),
            games_started=float(sum(line.started for line in played)),
            minutes=mean("minutes"),
            points=mean("points"),
            rebounds=mean("rebounds"),
            assists=mean("assists"),
            steals=mean("steals"),
            turnovers=mean("turnovers"),
            blocks=mean("blocks"),
            fouls_drawn=mean("fouls_drawn"),
            fouls_committed=mean("fouls_committed"),
            pir=mean("pir"),
        )
    return out


@dataclass(frozen=True)
class PointsPerGame:
    """One player's fantasy points per game played."""

    games: int
    points: float


def points_per_game(lines: list[Line]) -> dict[str, PointsPerGame]:
    """Per player: games played and fantasy points per game played."""
    by_player: dict[str, list[float]] = defaultdict(list)
    for line in lines:
        if line.played:
            by_player[line.player_code].append(line.game_points)
    return {
        code: PointsPerGame(games=len(scores), points=sum(scores) / len(scores))
        for code, scores in by_player.items()
    }


def recent(
    lines: list[Line], player_code: str, team_code: str, games: list[Game]
) -> list[Line | Game]:
    """The player's club games so far, oldest first.

    Each is the player's box-score line, or the club's game itself when the player was not in
    the squad, so a missed game shows as missed rather than vanishing.
    """
    own = {line.game_code: line for line in lines if line.player_code == player_code}
    club = sorted(
        (g for g in games if g.played and team_code in (g.home_code, g.away_code)),
        key=lambda g: (g.round_number, g.game_code),
    )
    return [own.get(game.game_code, game) for game in club]


@dataclass(frozen=True)
class Allowed:
    """What one club's opponents scored at one position, per game."""

    pir: float
    points: float
    games: int
    #: 1 is the club that gives away the most at this position.
    rank: int = 0


def allowed(lines: list[Line], positions: dict[str, str]) -> dict[str, dict[str, Allowed]]:
    """PIR and game points each club concedes to each position, per game.

    ``"All"`` is every opposing player together, position or not.

    Every opposing player counts at their listed position; one with none known
    is left out rather than guessed. Clubs are ranked within each position,
    most generous first.
    """
    totals: dict[tuple[str, str, int], list[float]] = defaultdict(lambda: [0.0, 0.0])
    games: dict[str, set[int]] = defaultdict(set)
    for line in lines:
        position = positions.get(line.player_code)
        games[line.opponent].add(line.game_code)
        if not position:
            continue
        total = totals[(line.opponent, position, line.game_code)]
        total[0] += line.pir
        total[1] += line.game_points
    out: dict[str, dict[str, Allowed]] = defaultdict(dict)
    whole: dict[tuple[str, int], float] = defaultdict(float)
    for line in lines:
        whole[(line.opponent, line.game_code)] += line.pir
    for club, played in games.items():
        out[club]["All"] = Allowed(
            pir=sum(whole[(club, game)] for game in played) / len(played),
            points=0.0,
            games=len(played),
        )
        for position in ("Guard", "Forward", "Center"):
            rows = [totals.get((club, position, game), [0.0, 0.0]) for game in played]
            out[club][position] = Allowed(
                pir=sum(r[0] for r in rows) / len(rows),
                points=sum(r[1] for r in rows) / len(rows),
                games=len(rows),
            )
    for position in ("All", "Guard", "Forward", "Center"):
        ordered = sorted(out, key=lambda club: out[club][position].pir, reverse=True)
        for rank, club in enumerate(ordered, 1):
            entry = out[club][position]
            out[club][position] = Allowed(entry.pir, entry.points, entry.games, rank)
    return dict(out)


def misses(lines: list[Line], players: list, games: list[Game]) -> set[tuple[str, int]]:
    """(player code, round) for every club game a player missed.

    Only games from the player's first appearance on a box score count, so a
    signing is not charged for rounds played before joining.
    """
    first: dict[str, int] = {}
    for line in lines:
        first[line.player_code] = min(first.get(line.player_code, 99), line.round_number)
    out: set[tuple[str, int]] = set()
    for player in players:
        start = first.get(player.code)
        if start is None:
            continue
        for entry in recent(lines, player.code, player.team_code, games):
            if entry.round_number >= start and not (isinstance(entry, Line) and entry.played):
                out.add((player.code, entry.round_number))
    return out
