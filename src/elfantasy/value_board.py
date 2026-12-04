"""``value-board.json``: the players who return the most fantasy points for each credit they cost.

Fantasy points per game are the season's fantasy points over the games the player was on court
in; a player is one league code, so a player who changed clubs counts once across both. Credits
are his current fantasy price, joined by fantasy id. A player with no price, or a price of zero,
is left off: the ratio cannot be worked out and a price is never guessed. The site only shows the
board; every rule is applied here.
"""

from __future__ import annotations

from collections import defaultdict

from .gamelog import Line
from .site_status import _name_key

TOP = 12
#: Games a player needs to be listed.
MIN_GAMES = 9


def build(lines: list[Line], prices: dict[str, float | None], names: dict[str, str]) -> dict:
    """The content of ``value-board.json``.

    ``prices`` maps a league player code to his current price, ``None`` where the fantasy game
    has none; ``names`` maps it to his display name.
    """
    season: dict[str, list[float]] = defaultdict(list)
    for line in lines:
        if line.played:
            season[line.player_code].append(line.game_points)
    eligible = []
    for code, points in season.items():
        price = prices.get(code)
        if len(points) >= MIN_GAMES and price is not None and price > 0:
            avg = sum(points) / len(points)
            eligible.append((code, price, avg, len(points)))
    # Ranked by the ratio as shown, so two players who show the same ratio are level on it.
    eligible.sort(key=lambda r: (-round(r[2] / r[1], 2), -r[2], _name_key(names[r[0]])))
    rows = [
        {
            "player_code": code,
            "credits": round(price, 1),
            "fantasy_points_avg": round(avg, 1),
            "games": count,
            "ratio": round(avg / price, 2),
        }
        for code, price, avg, count in eligible[:TOP]
    ]
    return {"min_games": MIN_GAMES, "rows": rows}
