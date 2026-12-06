"""``box-scores/<game id>.json``: the box score of each final game, for its match page.

One file per final game (a whole season in one file would pass 1 MB, and a match page
needs only its own game). Each club lists the players with minutes above zero, with the
box-score line's own numbers; only fantasy points are worked out, by the package's own rule
(:attr:`.gamelog.Line.game_points`). Rows come in the page's first order and the "Team" sums are
written here, so the page only formats and sorts.
"""

from __future__ import annotations

from typing import Mapping

from .club_pages import game_id
from .gamelog import Line
from .match_pages import state
from .models import Game
from .round_preview import _name_key, one_decimal

#: The folder of per-game files, all checked by the one schema ``box-score.schema.json``.
FOLDER = "box-scores/"

#: Row field -> the line's attribute, for the counted numbers the "Team" row sums.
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
        # Not in COUNTED: a sum over everyone who played says nothing, and null is not 0.
        "plus_minus": None if line.plus_minus is None else round(line.plus_minus),
    }


def _side(club: str, lines: list[Line], names: Mapping[str, str]) -> dict:
    played = [line for line in lines if line.team_code == club and line.played]
    if not played:
        return {"club": club, "players": None, "team": None}
    rows = sorted(
        (_row(line) for line in played),
        key=lambda r: (-r["fantasy_points"], -r["pir"], -r["seconds"], _name_key(names.get(r["player"], r["player"]))),
    )
    return {"club": club, "players": rows, "team": {field: sum(r[field] for r in rows) for field in COUNTED}}


def build(games: list[Game], gamelog: list[Line], names: Mapping[str, str]) -> dict[str, dict]:
    """``box-scores/<id>.json`` -> content for every final game of ``games``. ``gamelog`` is the
    season's box-score lines and ``names`` each player's display name by code (``players.json``)."""
    by_game: dict[int, list[Line]] = {}
    for line in gamelog:
        by_game.setdefault(line.game_code, []).append(line)
    files = {}
    for game in games:
        if state(game) != "final":
            continue
        lines = by_game.get(game.game_code, [])
        gid = game_id(game)
        files[f"{FOLDER}{gid}.json"] = {
            "game": gid,
            "home": _side(game.home_code, lines, names),
            "away": _side(game.away_code, lines, names),
        }
    return dict(sorted(files.items()))
