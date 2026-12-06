"""``player-difficulty.json``: how hard each player's next five games are for him, our own rule.

The number is the opponent's generosity: the fantasy points its opponents score per game against
the league's points per side per game, scaled by ``K`` (:data:`WEIGHT`). ``K`` and the level
cut-offs were fitted by hand on this season's rounds 4-14 and are not refitted here. Venue,
position, share and win chance are left out: none of them made the number predict better.

A played game is one marked ``played`` in ``games.json`` that has box-score lines.
"""

from __future__ import annotations

from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from .gamelog import Line

#: The constant ``K`` of the rule.
WEIGHT = 0.62
NEXT_GAMES = 5
#: Fewest played games for an opponent's level, and for a player's average.
MIN_GAMES = 3


def _round(value: float, places: int) -> Decimal:
    # Halves away from zero on the number as written: 10.25 -> 10.3, -1.25 -> -1.3.
    return Decimal(repr(value)).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def _one_decimal(value: float) -> float:
    return float(_round(value, 1)) + 0.0  # + 0.0 turns -0.0 into 0.0


def level(pct: float) -> int:
    """1 (easiest) to 5 (hardest) from the unrounded ``pct``."""
    if pct >= 8:
        return 1
    if pct >= 2:
        return 2
    if pct > -3.5:
        return 3
    if pct > -9:
        return 4
    return 5


class _Season:
    """Fantasy points per side of every played game, and each player's games for each club."""

    def __init__(self, games: list[dict], lines: list[Line]) -> None:
        marked = {g["game_code"]: g for g in games if g["played"]}
        counted = [l for l in lines if l.game_code in marked and l.played]
        sides: dict[tuple[int, str], float] = defaultdict(float)
        self.own: dict[tuple[str, str], list[float]] = defaultdict(list)
        for l in counted:
            sides[l.game_code, l.team_code] += l.game_points
            self.own[l.player_code, l.team_code].append(l.game_points)
        played = [marked[code] for code in sorted({l.game_code for l in lines if l.game_code in marked})]
        conceded: dict[str, list[float]] = defaultdict(list)
        for g in played:
            conceded[g["home"]].append(sides[g["game_code"], g["away"]])
            conceded[g["away"]].append(sides[g["game_code"], g["home"]])
        self.allowed = {club: (sum(v) / len(v), len(v)) for club, v in conceded.items()}
        self.league = sum(sides.values()) / (2 * len(played)) if played else None

    def edge(self, opponent: str) -> float | None:
        allowed, games = self.allowed.get(opponent, (0.0, 0))
        if games < MIN_GAMES:
            return None
        return allowed / self.league - 1

    def average(self, code: str, club: str) -> float | None:
        scores = self.own.get((code, club), [])
        return sum(scores) / len(scores) if len(scores) >= MIN_GAMES else None


def _fixture(fixture: dict, season: _Season, average: float | None) -> dict:
    edge = season.edge(fixture["opponent"])
    pct = None if edge is None else 100 * WEIGHT * edge
    return {
        "game_code": fixture["game_code"],
        "round": fixture["round"],
        "opponent": fixture["opponent"],
        "home": fixture["home"],
        "level": None if pct is None else level(pct),
        "pct": None if pct is None else int(_round(pct, 0)),
        "points": None if pct is None or average is None else _one_decimal(average * WEIGHT * edge),
        "reason": "no_opponent_data" if pct is None else None,
    }


def build(games: list[dict], lines: list[Line], players: list[dict], fixtures: dict) -> dict:
    """The file: every row of ``players`` by code, with his club's first five ``fixtures`` (none for a
    player who has left his club).

    ``games`` and ``players`` are rows as ``games.json`` and ``players.json`` hold them, ``lines``
    this season's box-score lines and ``fixtures`` the content of ``difficulty.json``.
    """
    season = _Season(games, lines)
    listed = fixtures["clubs"]
    out = []
    for p in sorted(players, key=lambda p: p["code"]):
        average = season.average(p["code"], p["club"])
        out.append({
            "code": p["code"],
            "average": None if average is None else _one_decimal(average),
            # A player who has left his club has no fixtures to come.
            "fixtures": [] if p.get("left_club_on") else
            [_fixture(f, season, average) for f in listed.get(p["club"], [])[:NEXT_GAMES]],
        })
    return {"weight": WEIGHT, "players": out}
