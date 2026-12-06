"""``defence-vs-position.json``: fantasy points each club gives up per game to guards, forwards and centers.

Our own rule, from this season's played games. A position's value is the fantasy points every
opposing player at that position scored against the club, all games together, divided by the
club's games played; any minutes count, and a player with no position in ``players.json`` is left
out. Rank 1 gives up the most. Every number is exported unrounded; the site only formats and sorts.

Each club's ``pir`` block holds the same kind of club totals in plain PIR, from the same lines:
PIR its own players score, PIR all its opponents score (any position, or none), and PIR opponents
at each position score, each per game played, with rank 1 the highest.

This counts every opposing player in a game (club totals), so it is not ``conceded`` in
``difficulty.json``, which is the average for one regular player.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable

from .gamelog import Line

#: The file's position fields, by the first letter of a ``players.json`` position.
FIELDS = {"G": "guards", "F": "forwards", "C": "centers"}

#: The fields of a club's ``pir`` block, in the file's order.
PIR_FIELDS = ("scored", "allowed", *FIELDS.values())


def build(games: list[dict], lines: list[Line], players: list[dict], clubs: list[str]) -> dict:
    """The file: every club in ``clubs``, A to Z.

    ``games`` and ``players`` are rows as ``games.json`` and ``players.json`` hold them, ``lines``
    this season's box-score lines.
    """
    played: dict[str, set[int]] = defaultdict(set)
    for g in games:
        if g["played"]:
            played[g["home"]].add(g["game_code"])
            played[g["away"]].add(g["game_code"])
    # .get: a position the schema refuses must reach that check rather than stop the build here.
    field = {p["code"]: FIELDS.get(p["position"][0]) for p in players if p["position"]}
    scored: dict[tuple[str, str], float] = defaultdict(float)
    pir: dict[tuple[str, str], float] = defaultdict(float)
    for line in lines:
        if line.game_code in played[line.team_code]:
            pir[line.team_code, "scored"] += line.pir
        if line.game_code not in played[line.opponent]:
            continue
        pir[line.opponent, "allowed"] += line.pir
        position = field.get(line.player_code)
        if position is not None:
            scored[line.opponent, position] += line.game_points
            pir[line.opponent, position] += line.pir

    rows = []
    for club in sorted(clubs):
        count = len(played[club])
        value = {p: scored[club, p] / count if count else None for p in FIELDS.values()}
        rows.append({
            "club": club,
            "games": count,
            **{p: {"value": v, "rank": None} for p, v in value.items()},
            "all": sum(value.values()) if count else None,
            "pir": {k: {"value": pir[club, k] / count if count else None, "rank": None} for k in PIR_FIELDS},
        })
    played_rows = [r for r in rows if r["games"]]
    _rank(played_rows, FIELDS.values(), lambda r, key: r[key])
    _rank(played_rows, PIR_FIELDS, lambda r, key: r["pir"][key])
    return {"clubs": rows}


def _rank(rows: list[dict], keys: Iterable[str], cell: Callable[[dict, str], dict]) -> None:
    """Set each ``cell(row, key)``'s rank: highest value first, clubs level on it by code A to Z."""
    for key in keys:
        ranked = sorted(rows, key=lambda r: (-cell(r, key)["value"], r["club"]))
        for rank, row in enumerate(ranked, 1):
            cell(row, key)["rank"] = rank
