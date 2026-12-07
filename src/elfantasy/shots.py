"""Where every shot of a played game was taken.

The league's live site publishes each game's scoring events: one row per made or missed field goal
and per made free throw (missed free throws are not in it), with the court position of field goals
in centimetres from the centre of the basket. A game whose rows do not add up to the final score is
left out whole, like a box score that does not add up.
"""

from __future__ import annotations

import json
import logging
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone

from .gamelog import SETTLED_AFTER, SETTLED_TTL
from .http import get_text
from .models import Game

log = logging.getLogger(__name__)

FIELD_GOALS = {"2FGM": (True, False), "2FGA": (False, False), "3FGM": (True, True), "3FGA": (False, True)}
POINTS = {"2FGM": 2, "3FGM": 3, "FTM": 1}


@dataclass(frozen=True)
class Shot:
    """One field-goal attempt. ``x`` runs across the court and ``y`` up it, both ``None`` when the
    feed gives no position."""

    player_code: str
    team_code: str
    game_code: int
    round_number: int
    made: bool
    three: bool
    x: int | None
    y: int | None
    fast_break: bool
    second_chance: bool
    off_turnover: bool


def _action(row: dict) -> str:
    return str(row.get("ID_ACTION") or "").strip()


def _team(row: dict) -> str:
    return str(row.get("TEAM") or "").replace(" ", "")


def _url(season: str, game_code: int) -> str:
    return f"https://live.euroleague.net/api/Points?gamecode={game_code}&seasoncode={season}"


def _rows(body: str) -> list[dict]:
    """The answer's rows; a game not yet published answers with an empty body."""
    if not body.strip():
        return []
    return (json.loads(body) or {}).get("Rows") or []


def _shots(game: Game, rows: list[dict]) -> list[Shot]:
    shots = []
    for row in rows:
        kind = FIELD_GOALS.get(_action(row))
        player = str(row.get("ID_PLAYER") or "").strip().lstrip("P").strip()
        if kind is None or not player:
            continue
        # The feed marks "no position" with a blank zone and -1, -1 (free throws carry it).
        placed = bool(str(row.get("ZONE") or "").strip())
        shots.append(Shot(
            player_code=player,
            team_code=_team(row),
            game_code=game.game_code,
            round_number=game.round_number,
            made=kind[0],
            three=kind[1],
            x=row.get("COORD_X") if placed else None,
            y=row.get("COORD_Y") if placed else None,
            fast_break=str(row.get("FASTBREAK")) == "1",
            second_chance=str(row.get("SECOND_CHANCE")) == "1",
            off_turnover=str(row.get("POINTS_OFF_TURNOVER")) == "1",
        ))
    return shots


def _mismatch(game: Game, rows: list[dict]) -> str | None:
    """How the feed's club totals differ from the final score, or None when they agree."""
    totals: Counter[str] = Counter()
    for row in rows:
        totals[_team(row)] += POINTS.get(_action(row), 0)
    home, away = totals[game.home_code], totals[game.away_code]
    if (home, away) == (game.home_score, game.away_score):
        return None
    return (
        f"feed adds up to {game.home_code} {home}, {game.away_code} {away} but the final score is "
        f"{game.home_code} {game.home_score}, {game.away_code} {game.away_score}"
    )


def fetch(
    season: str, games: list[Game], *, ttl: int | None = None, now: datetime | None = None, fresh: bool = False
) -> list[Shot]:
    """Every field-goal attempt of every played game of ``season``, oldest game first.

    Cached like box scores (``gamelog.fetch``): a game settled more than two days ago is kept for a
    year whatever ``ttl`` says, and a kept answer with no shots is asked for again. ``fresh`` downloads
    every game not yet settled, never answering from a kept copy (:func:`.http.get_text`).
    """
    now = now or datetime.now(timezone.utc)
    found: list[Shot] = []
    for game in sorted(games, key=lambda g: (g.round_number, g.game_code)):
        if not game.played:
            continue
        settled = game.date is not None and now - game.date > SETTLED_AFTER
        try:
            rows = _rows(get_text(_url(season, game.game_code), ttl=SETTLED_TTL if settled else ttl, suffix=".json",
                                  fresh=fresh and not settled))
            if settled and not _shots(game, rows):
                # Kept before the feed had the game: ask again.
                rows = _rows(get_text(_url(season, game.game_code), ttl=0, suffix=".json", fresh=fresh))
        except Exception as error:  # one unreadable game must not sink the rest
            log.warning("no shot locations for game %s: %s", game.game_code, error)
            continue
        if not rows:
            continue
        problem = _mismatch(game, rows)
        if problem:
            log.warning("shot locations of game %s left out: the %s", game.game_code, problem)
            continue
        found.extend(_shots(game, rows))
    return found
