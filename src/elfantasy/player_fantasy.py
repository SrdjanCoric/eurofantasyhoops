"""The ``fantasy_points`` and ``games`` blocks of ``players/<slug>.json``.

A game played is a box-score line with more than 0 minutes this season, for any club. A missed
game is a game his current club played, from his first game played for that club on, in which he
has no minutes, in a round in which he played for no club: a mid-season move never makes a
missed game of his new club's earlier games, nor of a round he played for his old club.

The average, last 3, last 5 and points per credit are his ``all-players.json`` row's, so both
pages show one computation; last 10 and best round are worked out here over the same games.
Every number is exported unrounded.
"""

from __future__ import annotations

from .fantasy_join import FantasyValues
from .gamelog import Line

#: Played-or-missed games the chart shows, the latest ones.
CHARTED = 12


def _mean(values: list[float]) -> float:
    return sum(values) / len(values)


def _missed(club: str, played: list[Line], games: list[dict]) -> list[dict]:
    """``club``'s played games that count as missed for him."""
    for_club = [line.round_number for line in played if line.team_code == club]
    if not for_club:
        return []
    joined = min(for_club)
    rounds = {line.round_number for line in played}
    return [
        g for g in games
        if g["played"] and club in (g["home"], g["away"])
        and g["round"] >= joined and g["round"] not in rounds
    ]


def season_games(club: str, played: list[Line], games: list[dict]) -> list[tuple[int, Line | None]]:
    """Every game played and every missed game of the season, in round order, as ``(round, line)``;
    a missed game has no line. ``club`` is his current club."""
    found = [(line.round_number, i, line) for i, line in enumerate(played)]
    found += [(g["round"], 0, None) for g in _missed(club, played, games)]
    return [(rnd, line) for rnd, _, line in sorted(found, key=lambda f: f[:2])]


def _chart(club: str, played: list[Line], games: list[dict]) -> list[dict]:
    return [
        {"round": rnd, "missed": True, "fantasy_points": None, "won": None} if line is None
        else {"round": rnd, "missed": False, "fantasy_points": line.game_points, "won": line.won}
        for rnd, line in season_games(club, played, games)
    ][-CHARTED:]


def _fantasy_points(played: list[Line], row: dict | None, values: FantasyValues, chart: list[dict]) -> dict:
    if row is None:
        return {"average": None, "last3": None, "last5": None, "last10": None, "best": None,
                "credits": values.price, "points_per_credit": None, "chart": []}
    scores = [line.game_points for line in played]
    return {
        "average": row["fantasy_points"],
        "last3": row["last3"],
        "last5": row["last5"],
        "last10": _mean(scores[-10:]),
        "best": max(scores),
        "credits": row["credits"],
        "points_per_credit": row["points_per_credit"],
        "chart": chart,
    }


def _game(line: Line) -> dict:
    return {
        "round": line.round_number,
        "opponent": line.opponent,
        "home": line.home,
        "minutes": line.minutes,
        "pir": line.pir,
        "points": line.points,
        "rebounds": line.rebounds,
        "assists": line.assists,
        "steals": line.steals,
        "blocks": line.blocks,
        "fantasy_points": line.game_points,
        "fantasy_points_computed": line.fantasy_points is None,
        "won": line.won,
        "started": line.started,
        "turnovers": line.turnovers,
        "fouls": line.fouls_committed,
        "fouls_drawn": line.fouls_drawn,
        "three_made": line.three_points_made,
        "plus_minus": line.plus_minus,
    }


def build(players: list[dict], played: dict[str, list[Line]], games: list[dict], all_players: dict,
          fantasy: dict[str, FantasyValues]) -> dict[str, dict]:
    """Each player's two blocks, as ``code -> {"fantasy_points": ..., "games": [...]}``.

    ``players`` and ``games`` are the lists of ``players.json`` and ``games.json``, ``played`` his
    games played oldest first (:func:`.all_players.played_games`), ``all_players`` the content of
    ``all-players.json`` and ``fantasy`` each player's fantasy values by league code.
    """
    rows = {r["code"]: r for r in all_players["players"]}
    out = {}
    for player in players:
        code = player["code"]
        his = played.get(code, [])
        chart = _chart(player["club"], his, games)
        out[code] = {
            "fantasy_points": _fantasy_points(his, rows.get(code), fantasy.get(code, FantasyValues()), chart),
            "games": [_game(line) for line in reversed(his)],
        }
    return out
