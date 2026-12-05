"""The ``minutes_trend``, ``consistency``, ``shooting`` and ``splits`` blocks of ``players/<slug>.json``.

The four small cards of the player page. A game played is a box-score line with more than 0
minutes this season, for any club; every average is over games played. Numbers that are also on
his ``all-players.json`` row (season minutes, average fantasy points, average PIR and the six
shooting numbers) are taken from that row, so both pages show one computation. Every number is
exported unrounded; a player with no game played has ``null`` everywhere and 0 games per split.
"""

from __future__ import annotations

import statistics

from .gamelog import Line

#: Games played the captain score, the spread and the above-average share need.
MIN_GAMES = 5

SHOOTING = ("points_per_shot", "two_pct", "three_pct", "ft_pct", "true_shooting_pct", "effective_fg_pct")

#: The splits, in the table's order, with the games each one keeps.
SPLITS = (
    ("home", lambda line: line.home),
    ("away", lambda line: not line.home),
    ("wins", lambda line: line.won),
    ("losses", lambda line: not line.won),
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


def _consistency(played: list[Line], row: dict | None) -> dict:
    if row is None:
        return dict.fromkeys(("captain_score", "min_pir", "max_pir", "spread", "above_average_pct"))
    pirs = [line.pir for line in played]
    enough = len(pirs) >= MIN_GAMES
    sd = spread(played)
    return {
        "captain_score": row["fantasy_points"] - sd / 2 if enough else None,
        "min_pir": min(pirs),
        "max_pir": max(pirs),
        "spread": sd,
        "above_average_pct": 100 * sum(p > row["pir"] for p in pirs) / len(pirs) if enough else None,
    }


def _split(games: list[Line]) -> dict:
    return {
        "games": len(games),
        "pir": _mean([line.pir for line in games]),
        "points": _mean([line.points for line in games]),
    }


def build(players: list[dict], played: dict[str, list[Line]], all_players: dict) -> dict[str, dict]:
    """Each player's four blocks, as ``code -> {"minutes_trend": ..., ...}``.

    ``played`` holds his games played oldest first (:func:`.all_players.played_games`) and
    ``all_players`` is the content of ``all-players.json``.
    """
    rows = {r["code"]: r for r in all_players["players"]}
    out = {}
    for player in players:
        code = player["code"]
        his, row = played.get(code, []), rows.get(code)
        out[code] = {
            "minutes_trend": _minutes_trend(his, row),
            "consistency": _consistency(his, row),
            "shooting": {key: row[key] if row else None for key in SHOOTING},
            "splits": {name: _split([line for line in his if keep(line)]) for name, keep in SPLITS},
        }
    return out
