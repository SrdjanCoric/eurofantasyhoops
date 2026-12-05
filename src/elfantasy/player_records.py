"""The ``records``, ``averages`` and ``trend`` blocks of ``players/<slug>.json``.

The player page's cards "Season records", "Per-game averages" and "Form trend". A game played is a
box-score line with more than 0 minutes this season, for any club; every average is over games
played. Season averages that are also on his ``all-players.json`` row are taken from that row, so
both pages show one computation. A missed game has the meaning of the fantasy points chart
(:func:`.player_fantasy.season_games`). Every number is exported unrounded; a player with no game
played has ``null`` everywhere, 0 double-doubles, 0 games and an empty trend.
"""

from __future__ import annotations

from . import player_fantasy
from .gamelog import Line

#: The form table's rows: the block key, which is also his all-players row's key, and the game's number.
FORM = (
    ("pir", lambda l: l.pir),
    ("points", lambda l: l.points),
    ("rebounds", lambda l: l.rebounds),
    ("assists", lambda l: l.assists),
    ("minutes", lambda l: l.minutes),
)

#: The five numbers a double-double counts.
DOUBLE_DOUBLE = (
    lambda l: l.points,
    lambda l: l.rebounds,
    lambda l: l.assists,
    lambda l: l.steals,
    lambda l: l.blocks,
)

#: The averages whose value is the one on his all-players.json row, under the same key.
ROW_AVERAGES = (
    "points", "rebounds", "off_rebounds", "def_rebounds", "assists", "steals", "blocks", "turnovers", "fouls",
    "minutes", "pir",
)
SHOOTING = ("two_pct", "three_pct", "ft_pct", "effective_fg_pct")

#: The trend's statistics, in the switcher's order, with the game's number.
TREND = (
    ("pir", lambda l: l.pir),
    ("points", lambda l: l.points),
    ("rebounds", lambda l: l.rebounds),
    ("assists", lambda l: l.assists),
    ("steals", lambda l: l.steals),
    ("blocks", lambda l: l.blocks),
    ("turnovers", lambda l: l.turnovers),
    ("minutes", lambda l: l.minutes),
    ("threes_made", lambda l: l.three_points_made),
)


def _mean(values: list[float]) -> float:
    return sum(values) / len(values)


def _is_double_double(line: Line) -> bool:
    return sum(number(line) >= 10 for number in DOUBLE_DOUBLE) >= 2


def _records(played: list[Line], row: dict | None) -> dict:
    if row is None:
        return {
            "double_doubles": 0, "max_pir": None, "max_points": None, "max_rebounds": None, "max_assists": None,
            "form": {key: dict.fromkeys(("season", "last5", "change")) for key, _ in FORM},
        }
    form = {}
    for key, number in FORM:
        last5 = _mean([number(line) for line in played[-5:]])
        form[key] = {"season": row[key], "last5": last5, "change": last5 - row[key]}
    return {
        "double_doubles": sum(_is_double_double(line) for line in played),
        "max_pir": max(line.pir for line in played),
        "max_points": max(line.points for line in played),
        "max_rebounds": max(line.rebounds for line in played),
        "max_assists": max(line.assists for line in played),
        "form": form,
    }


def _averages(played: list[Line], row: dict | None) -> dict:
    if row is None:
        return {"games": 0, **dict.fromkeys(ROW_AVERAGES), "assists_per_turnover": None, **dict.fromkeys(SHOOTING)}
    turnovers = sum(line.turnovers for line in played)
    return {
        "games": row["games"],
        **{key: row[key] for key in ROW_AVERAGES},
        "assists_per_turnover": sum(line.assists for line in played) / turnovers if turnovers else None,
        **{key: row[key] for key in SHOOTING},
    }


def _trend(club: str, played: list[Line], games: list[dict]) -> list[dict]:
    return [
        {"round": rnd, "missed": line is None,
         **{key: None if line is None else number(line) for key, number in TREND}}
        for rnd, line in player_fantasy.season_games(club, played, games)
    ]


def build(players: list[dict], played: dict[str, list[Line]], games: list[dict], all_players: dict) -> dict[str, dict]:
    """Each player's three blocks, as ``code -> {"records": ..., "averages": ..., "trend": [...]}``.

    ``players`` and ``games`` are the lists of ``players.json`` and ``games.json``, ``played`` his
    games played oldest first (:func:`.all_players.played_games`) and ``all_players`` the content
    of ``all-players.json``.
    """
    rows = {r["code"]: r for r in all_players["players"]}
    out = {}
    for player in players:
        code = player["code"]
        his, row = played.get(code, []), rows.get(code)
        out[code] = {
            "records": _records(his, row),
            "averages": _averages(his, row),
            "trend": _trend(player["club"], his, games),
        }
    return out
