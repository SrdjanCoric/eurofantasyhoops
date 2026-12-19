"""``defence-vs-position.json``: fantasy points each club gives up per game to guards, forwards and centers.

Our own rule, from this season's played games. A position's value is the fantasy points every
opposing player at that position scored against the club, all games together, divided by the
club's games played; any minutes count, and a player with no position in ``players.json`` is left
out. Rank 1 gives up the most, and clubs exactly level share a rank. Every number is exported unrounded; the site only formats and sorts.

Each club's ``pir`` block holds the same kind of club totals in plain PIR, from the same lines:
PIR its own players score, PIR all its opponents score (any position, or none), and PIR opponents
at each position score, each per game played, with rank 1 the highest. Its ``last5`` and
``last3`` blocks hold the same PIR numbers from only the club's last 5 or last 3 played games by
tip-off (all of them when it has played fewer), with ``games`` the games used, ranked among the
clubs that have one.

This counts every opposing player in a game (club totals), so it is not ``conceded`` in
``difficulty.json``, which is the average for one regular player.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable

from . import ranking
from .gamelog import Line

#: The file's position fields, by the first letter of a ``players.json`` position.
FIELDS = {"G": "guards", "F": "forwards", "C": "centers"}

#: The fields of a club's ``pir`` block, in the file's order.
PIR_FIELDS = ("scored", "allowed", *FIELDS.values())

#: Each recent block of a club, and how many of its latest played games the block counts.
WINDOWS = {"last5": 5, "last3": 3}


def build(games: list[dict], lines: list[Line], players: list[dict], clubs: list[str]) -> dict:
    """The file: every club in ``clubs``, A to Z.

    ``games`` and ``players`` are rows as ``games.json`` and ``players.json`` hold them, ``lines``
    this season's box-score lines.
    """
    played: dict[str, set[int]] = defaultdict(set)
    by_tip_off: dict[str, list[dict]] = defaultdict(list)
    for g in games:
        if g["played"]:
            for club in (g["home"], g["away"]):
                played[club].add(g["game_code"])
                by_tip_off[club].append(g)
    # A played game with no tip-off date sorts as the oldest rather than failing the build.
    ordered = {club: sorted(rows, key=lambda g: (g["date"] or "", g["game_code"])) for club, rows in by_tip_off.items()}
    latest = {
        window: {club: {g["game_code"] for g in rows[-size:]} for club, rows in ordered.items()}
        for window, size in WINDOWS.items()
    }
    # .get: a position the schema refuses must reach that check rather than stop the build here.
    field = {p["code"]: FIELDS.get(p["position"][0]) for p in players if p["position"]}
    scored: dict[tuple[str, str], float] = defaultdict(float)
    pir: dict[tuple[str, str], float] = defaultdict(float)
    recent: dict[str, dict[tuple[str, str], float]] = {window: defaultdict(float) for window in WINDOWS}
    for line in lines:
        if line.game_code in played[line.team_code]:
            pir[line.team_code, "scored"] += line.pir
        for window, clubs_latest in latest.items():
            if line.game_code in clubs_latest.get(line.team_code, ()):
                recent[window][line.team_code, "scored"] += line.pir
        if line.game_code not in played[line.opponent]:
            continue
        windows = [w for w, clubs_latest in latest.items() if line.game_code in clubs_latest[line.opponent]]
        position = field.get(line.player_code)
        for key in ("allowed", position) if position is not None else ("allowed",):
            pir[line.opponent, key] += line.pir
            for window in windows:
                recent[window][line.opponent, key] += line.pir
        if position is not None:
            scored[line.opponent, position] += line.game_points

    rows = []
    for club in sorted(clubs):
        count = len(played[club])
        value = {p: scored[club, p] / count if count else None for p in FIELDS.values()}
        rows.append({
            "club": club,
            "games": count,
            **{p: {"value": v, "rank": None} for p, v in value.items()},
            "all": sum(value.values()) if count else None,
            "pir": _per_game(pir, club, count),
            **{window: _recent(recent[window], club, len(latest[window].get(club, ()))) for window in WINDOWS},
        })
    played_rows = [r for r in rows if r["games"]]
    _rank(played_rows, FIELDS.values(), lambda r, key: r[key])
    _rank(played_rows, PIR_FIELDS, lambda r, key: r["pir"][key])
    for window in WINDOWS:
        _rank([r for r in rows if r[window]["games"]], PIR_FIELDS, lambda r, key, w=window: r[w][key])
    return {"clubs": rows}


def _recent(totals: dict[tuple[str, str], float], club: str, count: int) -> dict:
    """A recent block: ``games``, the games it counts, then :func:`_per_game` over them."""
    return {"games": count, **_per_game(totals, club, count)}


def _per_game(totals: dict[tuple[str, str], float], club: str, count: int) -> dict:
    """The club's ``PIR_FIELDS`` totals per game, unranked; every value null when ``count`` is 0."""
    return {k: {"value": totals[club, k] / count if count else None, "rank": None} for k in PIR_FIELDS}


def _rank(rows: list[dict], keys: Iterable[str], cell: Callable[[dict, str], dict]) -> None:
    """Set each ``cell(row, key)``'s rank: 1 plus the number of clubs with a higher exact value
    (the shared rule, :func:`.ranking.rank`), so clubs exactly level share a rank."""
    for key in keys:
        values = [cell(r, key)["value"] for r in rows]
        for row in rows:
            cell(row, key)["rank"] = ranking.rank(cell(row, key)["value"], values)
