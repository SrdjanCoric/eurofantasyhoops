"""The ``minutes_trend``, ``consistency``, ``shooting`` and ``splits`` blocks of ``players/<slug>.json``.

The four small cards of the player page. A game played is a box-score line with more than 0
minutes this season, for any club; every average is over games played. The top and bottom half
splits read one table, the overall standings at export time, for every game of the season.
Numbers that are also on his ``all-players.json`` row (season minutes, average fantasy points,
average PIR and the six shooting numbers) are taken from that row, so both pages show one
computation. Every number is exported unrounded; a player with no game played has ``null``
everywhere and 0 games per split.
"""

from __future__ import annotations

import statistics

from .gamelog import Line

#: Games played the captain score, the spread and the above-average share need.
MIN_GAMES = 5

SHOOTING = ("points_per_shot", "two_pct", "three_pct", "ft_pct", "true_shooting_pct", "effective_fg_pct")

#: The splits that need no standings, in the table's order, with the games each one keeps.
SPLITS = (
    ("home", lambda line: line.home),
    ("away", lambda line: not line.home),
    ("wins", lambda line: line.won),
    ("losses", lambda line: not line.won),
    ("starter", lambda line: line.started),
    ("bench", lambda line: not line.started),
)


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def mean_plus_minus(played: list[Line]) -> float | None:
    """Mean plus-minus over his games played that have one; None when none has one."""
    return _mean([line.plus_minus for line in played if line.plus_minus is not None])


def _minutes_trend(played: list[Line], row: dict | None) -> dict:
    if row is None:
        return dict.fromkeys(("last5", "season", "started_pct", "plus_minus", "trend"))
    last5 = _mean([line.minutes for line in played[-5:]])
    return {
        "last5": last5,
        "season": row["minutes"],
        "started_pct": 100 * sum(line.started for line in played) / len(played),
        "plus_minus": mean_plus_minus(played),
        "trend": last5 - row["minutes"],
    }


def spread(played: list[Line]) -> float | None:
    """Standard deviation of his PIR over his games played; None with fewer than :data:`MIN_GAMES`."""
    pirs = [line.pir for line in played]
    return statistics.pstdev(pirs) if len(pirs) >= MIN_GAMES else None


def pir_consistency(played: list[Line], season_pir: float) -> dict:
    """``min_pir``, ``max_pir``, ``spread`` and ``above_average_pct`` from his games played (at least one)
    and his season average PIR; the last two are None with fewer than :data:`MIN_GAMES`.

    The player page's Consistency card and his ``all-players.json`` row both call this, so the two
    pages show one computation.
    """
    pirs = [line.pir for line in played]
    enough = len(pirs) >= MIN_GAMES
    return {
        "min_pir": min(pirs),
        "max_pir": max(pirs),
        "spread": spread(played),
        "above_average_pct": 100 * sum(p > season_pir for p in pirs) / len(pirs) if enough else None,
    }


def _consistency(played: list[Line], row: dict | None) -> dict:
    if row is None:
        return dict.fromkeys(("captain_score", "min_pir", "max_pir", "spread", "above_average_pct"))
    four = pir_consistency(played, row["pir"])
    sd = four["spread"]
    return {"captain_score": row["fantasy_points"] - sd / 2 if sd is not None else None, **four}


def _split(games: list[Line]) -> dict:
    return {
        "games": len(games),
        "pir": _mean([line.pir for line in games]),
        "points": _mean([line.points for line in games]),
        "fantasy_points": _mean([line.game_points for line in games]),
    }


def _halves(standings_doc: dict) -> tuple[set[str], set[str]]:
    """The clubs in places 1 to half the clubs (rounded down) of the overall table, and the rest."""
    table = standings_doc["tables"]["all"]
    cut = len(table) // 2
    return (
        {row["club"] for row in table if row["position"] <= cut},
        {row["club"] for row in table if row["position"] > cut},
    )


def _splits(his: list[Line], top: set[str], bottom: set[str]) -> dict:
    keeps = (
        *SPLITS,
        ("top_half", lambda line: line.opponent in top),
        ("bottom_half", lambda line: line.opponent in bottom),
    )
    return {name: _split([line for line in his if keep(line)]) for name, keep in keeps}


def build(
    players: list[dict], played: dict[str, list[Line]], all_players: dict, standings_doc: dict,
) -> dict[str, dict]:
    """Each player's four blocks, as ``code -> {"minutes_trend": ..., ...}``.

    ``played`` holds his games played oldest first (:func:`.all_players.played_games`),
    ``all_players`` is the content of ``all-players.json`` and ``standings_doc`` that of
    ``standings.json``. A game against a club missing from its table is in neither half.
    """
    rows = {r["code"]: r for r in all_players["players"]}
    top, bottom = _halves(standings_doc)
    out = {}
    for player in players:
        code = player["code"]
        his, row = played.get(code, []), rows.get(code)
        out[code] = {
            "minutes_trend": _minutes_trend(his, row),
            "consistency": _consistency(his, row),
            "shooting": {key: row[key] if row else None for key in SHOOTING},
            "splits": _splits(his, top, bottom),
        }
    return out
