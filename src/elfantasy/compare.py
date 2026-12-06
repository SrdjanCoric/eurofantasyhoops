"""``member/compare.json``: the player comparison page's numbers, one entry per all-players.json row.

Season values are copied from his ``all-players.json`` row, and the spread of his PIR is the player
page's (:func:`.player_cards.spread`), so the pages show one computation. The
league ranks use the player page's rule (:mod:`.player_percentiles`) with every ranked player as the
group, because the page compares players across positions. The file sits in ``member/``, apart
from the public files, so it can later be served only to signed-in visitors.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Callable

from . import player_cards, player_percentiles, player_profile
from .gamelog import Line
from .models import Player

FILE = "member/compare.json"

#: How many of the latest rounds with a played game the chart covers.
CHART_ROUNDS = 12

#: The fields copied from his all-players.json row, in the file's order.
ROW_FIELDS = (
    "credits", "ownership_pct", "games", "fantasy_points", "last3", "last5", "points_per_credit", "minutes",
    "pir", "points", "rebounds", "assists", "steals", "blocks", "turnovers", "consistency",
)


def _steals_blocks(lines: list[Line]) -> float | None:
    """Steals and blocks a game: the two season totals added, then divided once, so two players
    with the same totals are exactly level (1/15 + 11/15 is not 12/15 in floats)."""
    return sum(l.steals + l.blocks for l in lines) / len(lines) if lines else None


#: The league-rank bars, each read from his all-players.json row or his games played; a missing
#: value is None.
RANKS: dict[str, Callable[[dict, list[Line]], float | None]] = {
    "fantasy_points": lambda row, lines: row["fantasy_points"],
    "points_per_credit": lambda row, lines: row["points_per_credit"],
    "points": lambda row, lines: row["points"],
    "rebounds": lambda row, lines: row["rebounds"],
    "assists": lambda row, lines: row["assists"],
    "steals_blocks": lambda row, lines: _steals_blocks(lines),
    "minutes": lambda row, lines: row["minutes"],
}


def _next(club: str, fixtures: dict[str, list[dict]], levels: dict[int, int | None]) -> dict | None:
    listed = fixtures.get(club) or []
    if not listed:
        return None
    first = listed[0]
    return {"round": first["round"], "opponent": first["opponent"], "home": first["home"],
            "difficulty": levels.get(first["game_code"])}


def _by_round(rounds: list[int], played: list[Line]) -> list[dict]:
    scored: dict[int, float] = defaultdict(float)
    for line in played:
        scored[line.round_number] += line.game_points
    return [{"round": r, "points": scored[r] if r in scored else None} for r in rounds]


def _percentiles(code: str, groups: dict[str, dict[str, float]]) -> dict[str, int | None]:
    """His rank in each group of ranked players with a value; None when he is not in the group."""
    return {
        name: player_percentiles.percentile(group[code], [v for other, v in group.items() if other != code])
        if code in group else None
        for name, group in groups.items()
    }


def build(players: list[dict], played: dict[str, list[Line]], games: list[dict], all_players: dict,
          difficulty: dict, player_difficulty: dict, roster: list[Player]) -> dict:
    """The file's content.

    ``players`` and ``games`` are the lists of ``players.json`` and ``games.json``, ``played`` each
    player's games played (:func:`.all_players.played_games`), ``all_players``, ``difficulty`` and
    ``player_difficulty`` the contents of those files, and ``roster`` the league feed's players
    (height and weight).
    """
    people = {p["code"]: p for p in players}
    bios = {p.code: p for p in roster}
    # Rows name players.json codes only; the filter lets a malformed all-players.json reach the schema check.
    rows = sorted((r for r in all_players["players"] if r["code"] in people), key=lambda r: r["code"])
    rounds = sorted({g["round"] for g in games if g["played"]})[-CHART_ROUNDS:]
    levels = {
        p["code"]: {f["game_code"]: f["level"] for f in p["fixtures"]} for p in player_difficulty["players"]
    }
    ranked = {r["code"] for r in rows if player_percentiles.is_ranked(played.get(r["code"], []))}
    groups = {
        name: {
            r["code"]: v for r in rows if r["code"] in ranked
            and (v := value(r, played.get(r["code"], []))) is not None
        }
        for name, value in RANKS.items()
    }

    out = []
    for row in rows:
        code = row["code"]
        person, bio = people[code], bios.get(code)
        out.append({
            "code": code,
            "first_names": player_profile.first_names(person["name"], person["surname"]),
            "surname": person["surname"],
            "height_cm": (bio.height or None) if bio else None,
            "weight_kg": (bio.weight or None) if bio else None,
            **{key: row[key] for key in ROW_FIELDS},
            "spread": player_cards.spread(played.get(code, [])),
            # A player who has left his club has no next game (players.json `left_club_on`).
            "next": None if person["left_club_on"] else _next(person["club"], difficulty["clubs"], levels.get(code, {})),
            "by_round": _by_round(rounds, played.get(code, [])),
            "percentiles": _percentiles(code, groups),
        })
    return {"ranked_players": len(ranked), "players": out}
