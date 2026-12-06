"""``member/onoff/<page slug>.json``: each player's numbers with and without each teammate.

One file per player page, under ``member/`` apart from the public player files so it can be locked
without being reshaped. The rows are :func:`.onoff.on_off`'s, rounded here; each teammate also
carries how many of the club's played games he missed through injury or illness while on its roster.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Iterable, Mapping

from . import onoff
from .analyze import LEAGUE_TIME
from .injury_list import dated_after, injury_or_illness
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


_UNDATED = datetime.max.replace(tzinfo=timezone.utc)


def _day(game: Game) -> date | None:
    return game.date.astimezone(LEAGUE_TIME).date() if game.date else None


def _explains(note: str | None, game: Game, season_year: int) -> bool:
    """Whether the injury data's recorded reason ``note`` explains ``game`` as an injury or an
    illness. A note dated after the game was written about later events: it explains nothing
    before them."""
    if not note:
        return False
    day = _day(game)
    if day is not None and dated_after(note, day, season_year):
        return False
    return injury_or_illness(note, game.round_number)


def _missed(code: str, club_games: list[Game], lines_of: dict[str, list[Line]],
            excused: Mapping[tuple[str, int], str], season_year: int) -> int:
    """The club's played games ``code`` missed for an injury or an illness the injury data gives,
    from his first box-score line for the club on: before it, the data does not show him on its
    roster. ``club_games`` are in the order the club played them."""
    with_club = {line.game_code for line in lines_of.get(code, ())}
    on_court = {line.game_code for line in lines_of.get(code, ()) if line.minutes > 0}
    first = next((i for i, g in enumerate(club_games) if g.game_code in with_club), None)
    if first is None:
        return 0
    return sum(
        g.game_code not in on_court and _explains(excused.get((code, g.round_number)), g, season_year)
        for g in club_games[first:]
    )


def build(
    players: list[dict],
    season: str,
    roster: set[str],
    games: Iterable[Game],
    rebuilt: list[UsedGame | LeftOut],
    lines: list[Line],
    *,
    excused: Mapping[tuple[str, int], str],
) -> dict[str, dict]:
    """One file per player of ``players.json``, keyed ``member/onoff/<slug>.json``.

    His teammates are the other players of ``roster`` (the codes on a current roster) whose club is
    his. ``rebuilt`` holds the season's games from :func:`.playbyplay.fetch`; ``games`` the schedule,
    whose played games of his club are the ones a teammate can miss. ``excused`` is the injury
    data's reason for each (player code, round) a player missed; a teammate's missed game counts
    only when its reason is an injury or an illness.
    """
    played = sorted((g for g in games if g.played),
                    key=lambda g: (g.date or _UNDATED, g.round_number, g.game_code))
    # "E2026": the season starts in 2026.
    season_year = int(season[-4:])
    files = {}
    for player in players:
        club = player["club"]
        mates = [p for p in players if p["club"] == club and p["code"] in roster and p["code"] != player["code"]]
        result = onoff.on_off(player["code"], club, {p["code"]: p["name"] for p in mates}, rebuilt, lines)
        club_games = [g for g in played if club in (g.home_code, g.away_code)]
        lines_of: dict[str, list[Line]] = {}
        for line in lines:
            if line.team_code == club:
                lines_of.setdefault(line.player_code, []).append(line)
        files[f"{FOLDER}{player['slug']}.json"] = {
            "player_code": player["code"],
            "season": season,
            "games_used": result.games_used,
            "games_excluded": len(result.games_excluded),
            "rows": [_row(mate) for mate in result.teammates],
            "teammates": [
                {"player_code": p["code"], "games_missed": _missed(p["code"], club_games, lines_of, excused, season_year)}
                for p in mates
            ],
        }
    return files
