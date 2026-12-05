"""Box scores of the EuroLeague seasons before the current one, for a player's career.

The earlier seasons run from ``config.FIRST_CAREER_SEASON`` up to the season before
``config.CURRENT_SEASON``. They are loaded only when asked for: the normal league-state load
never reads them. A finished season does not change, so its schedule, club list and box
scores are kept in the disk cache for a year, however the rest of a run treats the cache.
"""

from __future__ import annotations

import dataclasses
import logging
import time
from dataclasses import dataclass
from pathlib import Path

import requests

from . import api, config, gamelog
from .http import get_json
from .models import Game

log = logging.getLogger(__name__)

#: A finished season's schedule, club list and box scores are final.
FINISHED_TTL = 365 * 24 * 3600


class ScheduleUnreadable(RuntimeError):
    """An earlier season's schedule could not be read: a silent gap would show a wrong career."""


@dataclass(frozen=True, kw_only=True)
class SeasonLine(gamelog.Line):
    """A box-score line of an earlier season: game codes repeat from season to season."""

    season: str


@dataclass(frozen=True)
class Club:
    code: str
    #: None when the season's club list does not give it, as when the list could not be read.
    name: str | None


@dataclass(frozen=True)
class EarlierSeason:
    season: str
    games: list[Game]
    clubs: list[Club]
    lines: list[SeasonLine]
    #: Played games with no box-score lines.
    missing: list[int]


def seasons() -> list[str]:
    """The earlier seasons' codes, oldest first."""
    first = int(config.FIRST_CAREER_SEASON.removeprefix(config.COMPETITION))
    current = int(config.CURRENT_SEASON.removeprefix(config.COMPETITION))
    return [f"{config.COMPETITION}{year}" for year in range(first, current)]


def load() -> list[EarlierSeason]:
    """Every earlier season's games, clubs and box-score lines, oldest first."""
    return [_season(season) for season in seasons()]


def _season(season: str) -> EarlierSeason:
    try:
        games = api.get_games(season, ttl=FINISHED_TTL)
    except Exception as error:
        raise ScheduleUnreadable(f"The schedule of season {season} could not be read: {error}") from error
    try:
        names = api.club_names(season, ttl=FINISHED_TTL)
    except Exception as error:
        log.warning("%s: the club list could not be read, clubs are known by code only (%s)", season, error)
        names = {}
    codes = set(names) | {code for g in games for code in (g.home_code, g.away_code)}
    lines: list[SeasonLine] = []
    missing: list[int] = []
    for game in sorted(games, key=lambda g: (g.round_number, g.game_code)):
        if not game.played:
            continue
        found = _box_score(season, game)
        if not found:
            missing.append(game.game_code)
        lines.extend(SeasonLine(**_fields(line), season=season) for line in found)
    return EarlierSeason(
        season=season,
        games=games,
        clubs=[Club(code, names.get(code)) for code in sorted(codes)],
        lines=lines,
        missing=missing,
    )


def _box_score(season: str, game: Game) -> list[gamelog.Line]:
    """The game's lines from the statistics feed, else the live feed, as the current season reads them.

    When the league answers both feeds but neither has a usable box score, the game is recorded
    missing in the disk cache and not asked for again within the year. A request that got no
    answer records nothing, so a network blip does not hide the game for a year.
    """
    record = _missing_record(season, game.game_code)
    if record.exists() and time.time() - record.stat().st_mtime <= FINISHED_TTL:
        log.warning("%s game %s: no box score (recorded missing)", season, game.game_code)
        return []
    answered = True
    for url, read in (
        (gamelog._url(season, game.game_code), gamelog._lines),
        (gamelog._live_url(season, game.game_code), gamelog._live_lines),
    ):
        try:
            found = read(game, get_json(url, ttl=FINISHED_TTL))
        except Exception as error:
            answered = answered and _answered(error)
            reason = error
            continue
        if found:
            return found
        reason = "empty"
    if answered:
        record.parent.mkdir(parents=True, exist_ok=True)
        record.write_text(f"{season} game {game.game_code}: no usable box score\n", encoding="utf-8")
    log.warning("%s game %s: no box score (%s)", season, game.game_code, reason)
    return []


def _missing_record(season: str, game_code: int) -> Path:
    return config.CACHE_DIR / "missing-box-scores" / f"{season}-{game_code}"


def _answered(error: Exception) -> bool:
    """Whether the league answered the request, with an unusable box score.

    An error status below 500 is the league's answer; no network, a timeout or a server error
    is not, and the game is asked for again next time.
    """
    cause = error.__cause__
    if isinstance(cause, requests.HTTPError) and cause.response is not None:
        return cause.response.status_code < 500
    return not isinstance(error, RuntimeError)


def _fields(line: gamelog.Line) -> dict:
    return {f.name: getattr(line, f.name) for f in dataclasses.fields(gamelog.Line)}
