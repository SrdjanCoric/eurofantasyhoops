"""``value-board.json``: the players who return the most fantasy points for each credit they cost.

Fantasy points per game are the season's fantasy points over the games the player was on court
in; a player is one league code, so a player who changed clubs counts once across both. Credits
are his current fantasy price, joined by fantasy id. A player with no price, or a price of zero,
is left off: the ratio cannot be worked out and a price is never guessed. So is a player the merged
injury list (``injuries.json``) has as out: the board recommends, so it never names someone who
cannot play. Both lists follow the site's ranking rule (:mod:`.ranking`) on the exact ratio: level
players share a rank, and each list keeps its best ``MAX_PLACES`` ranks, a player level with the last
of them included. With each list go how many rows the card shows first (the twelve best ranks, a
player level with the twelfth included) and how many players qualify in all. The site only shows
the board, with its minimum stated; every rule is applied here.

``last5_rows`` is the same board over each player's last 5 games played (by tip-off, then game
code), from the same pool, without the players who have not played lately: none of their last 5
games is among their club's last 3 played games, the rule Min L3 uses.
"""

from __future__ import annotations

from collections import defaultdict

from . import all_players, fantasy_analysis, ranking
from .gamelog import Line
from .site_status import _name_key

#: Ranks the card shows before "Show 10 more".
TOP = 12
#: Ranks the file keeps per list.
MAX_PLACES = 50
#: Games a player needs to be listed.
MIN_GAMES = 9


def first(rows: list[dict]) -> int:
    """How many of a list's rows the card shows first: those ranked ``TOP`` or better."""
    return sum(1 for r in rows if r["rank"] <= TOP)


def listed(key: str, rows: list[dict], qualifying: int) -> dict:
    """A list's fields in the file: its rows (``key``), the rows shown first (``<key>_first``) and
    how many players qualify (``<key>_qualifying``)."""
    return {key: rows, f"{key}_first": first(rows), f"{key}_qualifying": qualifying}


def _rows(eligible: list[tuple[str, float, float, int]], names: dict[str, str]) -> list[dict]:
    """The best ``MAX_PLACES`` ranks of ``(code, price, average, games)`` on the exact ratio; inside
    a shared rank, the higher average, then name A to Z."""
    return [
        {
            "player_code": code,
            "rank": place,
            "credits": round(price, 1),
            "fantasy_points_avg": round(avg, 1),
            "games": count,
            "ratio": round(avg / price, 2),
        }
        for place, (code, price, avg, count) in ranking.ranked(
            eligible, lambda r: r[2] / r[1], top=MAX_PLACES,
            then=lambda r: (-ranking.exact(r[2]), _name_key(names[r[0]])))
    ]


def build(lines: list[Line], prices: dict[str, float | None], names: dict[str, str], players: list[dict],
          games: list[dict], out: set[str] = frozenset()) -> dict:
    """The content of ``value-board.json``.

    ``prices`` maps a league player code to his current price, ``None`` where the fantasy game
    has none; ``names`` maps it to his display name. ``players`` and ``games`` are the lists of
    ``players.json`` and ``games.json``; ``out`` holds the players the injury list has as out.
    """
    season: dict[str, list[float]] = defaultdict(list)
    for line in lines:
        if line.played:
            season[line.player_code].append(line.game_points)
    pool = []
    for code, points in season.items():
        price = prices.get(code)
        if len(points) >= MIN_GAMES and price is not None and price > 0 and code not in out:
            pool.append((code, price, len(points)))

    by_tipoff = all_players.played_games(lines, players, games)
    club = {p["code"]: p["club"] for p in players}
    club_last3 = fantasy_analysis.club_last_three(games)
    recent = []
    for code, price, count in pool:
        last5 = by_tipoff[code][-5:]
        if any(l.game_code in club_last3.get(club[code], set()) for l in last5):
            recent.append((code, price, sum(l.game_points for l in last5) / len(last5), count))

    return {
        "min_games": MIN_GAMES,
        "max_places": MAX_PLACES,
        **listed("rows", _rows([(code, price, sum(season[code]) / count, count) for code, price, count in pool], names),
                 len(pool)),
        **listed("last5_rows", _rows(recent, names), len(recent)),
    }
