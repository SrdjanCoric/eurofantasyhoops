"""The price radar's numbers in ``member/prices.json``, added to what :mod:`.price_model` writes.

Per player: ``season_change`` and ``last_change`` against the price history, ``last4_average`` over
his last four games played and ``played_recently`` (one of his club's last two played games). At the
top: the likely ``risers`` and ``fallers`` and the ``featured`` player, whose price series is the
one his player page charts (:func:`.player_price.block`).
"""

from __future__ import annotations

from .fantasy_join import FantasyValues
from .gamelog import Line
from . import player_price, ranking
from .round_picks import _club_last
from .site_status import _name_key

#: Who may be listed: this price or more; places per list (more when players are level with the last).
MIN_CREDITS = 9.0
LISTED = 5
#: A change of this size or more, either way, lists a player.
STEP = 0.1
#: His club's last played games, one of which he must have played in.
RECENT_CLUB_GAMES = 2


def _one(value: float) -> float:
    return round(value, 1) + 0.0


def _log(history: dict[str, dict[str, float]], fantasy_id: int) -> dict[int, float]:
    key = str(fantasy_id)
    return dict(sorted((int(r), prices[key]) for r, prices in history.items() if key in prices))


def _fields(row: dict, log: dict[int, float], lines: list[Line], club_games: set[int],
            prices_round: int | None) -> dict:
    credits = row["credits"]
    before = None if prices_round is None else log.get(prices_round - 1)
    last4 = [l.game_points for l in lines[-4:]]
    return {
        "season_change": _one(credits - log[min(log)]) if log else None,
        "last_change": None if before is None else _one(credits - before),
        "last4_average": _one(sum(last4) / len(last4)) if last4 else None,
        "played_recently": any(l.game_code in club_games for l in lines),
    }


def _eligible(p: dict) -> bool:
    return (p["credits"] >= MIN_CREDITS and p["played_recently"] and not p["out"]
            and p["expected_change"] is not None)


def add(doc: dict, *, history: dict[str, dict[str, float]], played: dict[str, list[Line]],
        games: list[dict], players: list[dict]) -> dict:
    """``doc`` (as :func:`.price_model.build` gives it) with the radar's fields added.

    ``played`` holds each player's games played, oldest first (:func:`.all_players.played_games`);
    ``games`` and ``players`` are the lists of ``games.json`` and ``players.json``.
    """
    clubs = {p["code"]: p["club"] for p in players}
    names = {p["code"]: _name_key(p["name"]) for p in players}
    club_last = _club_last(games, RECENT_CLUB_GAMES)
    logs = {p["code"]: _log(history, p["fantasy_id"]) for p in doc["players"]}
    rows = [
        p | _fields(p, logs[p["code"]], played.get(p["code"], []), club_last.get(clubs.get(p["code"]), set()),
                    doc["prices_round"])
        for p in doc["players"]
    ]
    eligible = [p for p in rows if _eligible(p)]
    # The site's ranking rule: exact values, and everyone level with the last place is listed.
    name = lambda p: (names.get(p["code"], ""),)
    risers = [p for _, p in ranking.ranked((p for p in eligible if p["expected_change"] >= STEP),
                                           lambda p: p["expected_change_raw"], top=LISTED, then=name)]
    fallers = [p for _, p in ranking.ranked((p for p in eligible if p["expected_change"] <= -STEP),
                                            lambda p: p["expected_change_raw"], top=LISTED, then=name,
                                            higher_first=False)]
    first = (risers or fallers or [None])[0]
    featured = None
    if first is not None:
        rounds = sorted(int(r) for r in history)
        chart = player_price.block(FantasyValues(price_log=logs[first["code"]]), rounds)["rounds"]
        featured = {"code": first["code"],
                    "series": [{"round": r["round"], "credits": r["price"], "mark": r["move"]} for r in chart]}
    return doc | {
        "players": rows,
        "risers": [p["code"] for p in risers],
        "fallers": [p["code"] for p in fallers],
        "featured": featured,
    }
