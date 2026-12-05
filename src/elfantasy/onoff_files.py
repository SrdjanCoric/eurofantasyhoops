"""``member/onoff/<page slug>.json``: each player's numbers with and without each teammate.

One file per player page, under ``member/`` apart from the public player files so it can be locked
without being reshaped. The rows are :func:`.onoff.on_off`'s, rounded here; each teammate also
carries how many of the club's played games he missed.
"""

from __future__ import annotations

from typing import Iterable

from . import onoff
from .gamelog import Line
from .models import Game
from .playbyplay import LeftOut, UsedGame

#: The folder of per-player files, all checked by the one schema ``member/onoff.schema.json``.
FOLDER = "member/onoff/"
SCHEMA = "member/onoff.schema.json"

STATS = ("points", "rebounds", "assists", "pir")


def _tenth(value: float) -> float:
    # Adding 0.0 turns a -0.0 into 0.0, so a change that rounds to nothing is written "0.0".
    return round(value, 1) + 0.0


def _per40(side: onoff.Per40) -> dict:
    return {stat: _tenth(getattr(side, stat)) for stat in STATS}


def _row(mate: onoff.Teammate) -> dict:
    return {
        "player_code": mate.player_code,
        "minutes_together": round(mate.minutes_together),
        "together": _per40(mate.together),
        "minutes_without": round(mate.minutes_without),
        "without": _per40(mate.without),
        "pir_change": _tenth(mate.pir_change),
    }


def build(
    players: list[dict],
    season: str,
    roster: set[str],
    games: Iterable[Game],
    rebuilt: list[UsedGame | LeftOut],
    lines: list[Line],
) -> dict[str, dict]:
    """One file per player of ``players.json``, keyed ``member/onoff/<slug>.json``.

    His teammates are the other players of ``roster`` (the codes on a current roster) whose club is
    his. ``rebuilt`` holds the season's games from :func:`.playbyplay.fetch`; ``games`` the schedule,
    whose played games of his club are the ones a teammate can miss.
    """
    played = [g for g in games if g.played]
    on_court = {(line.player_code, line.game_code) for line in lines if line.minutes > 0}
    files = {}
    for player in players:
        club = player["club"]
        mates = [p for p in players if p["club"] == club and p["code"] in roster and p["code"] != player["code"]]
        result = onoff.on_off(player["code"], club, {p["code"]: p["name"] for p in mates}, rebuilt, lines)
        club_games = [g.game_code for g in played if club in (g.home_code, g.away_code)]
        files[f"{FOLDER}{player['slug']}.json"] = {
            "player_code": player["code"],
            "season": season,
            "games_used": result.games_used,
            "games_excluded": len(result.games_excluded),
            "rows": [_row(mate) for mate in result.teammates],
            "teammates": [
                {"player_code": p["code"],
                 "games_missed": sum((p["code"], game) not in on_court for game in club_games)}
                for p in mates
            ],
        }
    return files
