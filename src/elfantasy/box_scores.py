"""``box-scores/<game id>.json``: the box score of each final game, for its match page.

One file per final game (a whole season in one file would pass 1 MB, and a match page
needs only its own game). Each club lists the players with minutes above zero, with the
box-score line's own numbers; only fantasy points are worked out, by the package's own rule
(:attr:`.gamelog.Line.game_points`). Rows come in the page's first order. The "Team" row is the
league's official team total (:class:`.gamelog.TeamTotal`), which also counts the rebounds and
turnovers the scorer credits to the team and fouls on the bench, so it can be more than the
listed players add up to.
"""

from __future__ import annotations

from typing import Iterable, Mapping

from .club_pages import game_id
from .gamelog import Line, TeamTotal
from .match_pages import state
from .models import Game
from .round_preview import _name_key, one_decimal

#: The folder of per-game files, all checked by the one schema ``box-score.schema.json``.
FOLDER = "box-scores/"

#: Row field -> the line's attribute, for the counted numbers the "Team" row holds.
COUNTED = {
    "points": "points",
    "two_made": "two_points_made",
    "two_attempted": "two_points_attempted",
    "three_made": "three_points_made",
    "three_attempted": "three_points_attempted",
    "free_throws_made": "free_throws_made",
    "free_throws_attempted": "free_throws_attempted",
    "rebounds": "rebounds",
    "assists": "assists",
    "steals": "steals",
    "turnovers": "turnovers",
    "blocks": "blocks",
    "pir": "pir",
    "fouls": "fouls_committed",
    "fouls_drawn": "fouls_drawn",
    "off_rebounds": "offensive_rebounds",
    "def_rebounds": "defensive_rebounds",
}


def _row(line: Line) -> dict:
    # The feed's counts are whole numbers the reader holds as floats.
    counted = {field: round(getattr(line, attr)) for field, attr in COUNTED.items()}
    return {
        "player": line.player_code,
        "starter": line.started,
        "seconds": round(line.minutes * 60),
        **counted,
        "fantasy_points": one_decimal(line.game_points),
        # True when the fantasy game has not scored the line and the figure is its rule, worked out here.
        "fantasy_points_computed": line.fantasy_points is None,
        # Not in COUNTED: a sum over everyone who played says nothing, and null is not 0.
        "plus_minus": None if line.plus_minus is None else round(line.plus_minus),
    }


def _side(club: str, lines: list[Line], total: TeamTotal | None, names: Mapping[str, str]) -> dict:
    played = [line for line in lines if line.team_code == club and line.played]
    if not played:
        return {"club": club, "players": None, "team": None}
    rows = sorted(
        (_row(line) for line in played),
        key=lambda r: (-r["fantasy_points"], -r["pir"], -r["seconds"], _name_key(names.get(r["player"], r["player"]))),
    )
    team = None if total is None else {field: round(getattr(total, attr)) for field, attr in COUNTED.items()}
    return {"club": club, "players": rows, "team": team}


def build(
    games: list[Game], gamelog: list[Line], names: Mapping[str, str], totals: Iterable[TeamTotal] = ()
) -> dict[str, dict]:
    """``box-scores/<id>.json`` -> content for every final game of ``games``. ``gamelog`` is the
    season's box-score lines, ``names`` each player's display name by code (``players.json``) and
    ``totals`` the official team totals of each game; a club with none has a null "Team" row."""
    by_game: dict[int, list[Line]] = {}
    for line in gamelog:
        by_game.setdefault(line.game_code, []).append(line)
    by_club = {(t.game_code, t.team_code): t for t in totals}
    files = {}
    for game in games:
        if state(game) != "final":
            continue
        lines = by_game.get(game.game_code, [])
        gid = game_id(game)
        files[f"{FOLDER}{gid}.json"] = {
            "game": gid,
            "home": _side(game.home_code, lines, by_club.get((game.game_code, game.home_code)), names),
            "away": _side(game.away_code, lines, by_club.get((game.game_code, game.away_code)), names),
        }
    return dict(sorted(files.items()))
