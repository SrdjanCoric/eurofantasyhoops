"""``rising-minutes.json``: players whose minutes went up lately, and players who started lately
after rarely starting before.

"His games" are his games played this season (minutes above 0), oldest to newest by tip-off; his
last 3 are the last three of them and "before" is every earlier one. A player is listed only with
at least 6 games and while playing lately: one of his games is among his club's (``players.json``
club) last three played games, the rule Min L3 uses. The season average includes his last 3.

Players the merged injury list has as out are left off: the card points at players to pick. Each
list follows the site's ranking rule (:mod:`.ranking`) and keeps its best ``MAX_PLACES`` ranks, so a
player level with the last of them is listed too. With each list go how many rows the card shows
first (the five best ranks, ties included) and how many players qualify in all; the site only shows
them.
"""

from __future__ import annotations

from typing import Callable

from . import fantasy_analysis, ranking
from .gamelog import Line
from .site_status import _name_key

#: Games a player needs to be on either list.
MIN_GAMES = 6
#: Minutes his last 3 must average above his season, read at one decimal.
MIN_CHANGE = 3.0
#: Starts in his last 3 that make a new starter.
MIN_STARTS = 2
#: A new starter started under this share of his games before.
MAX_SHARE_BEFORE = 0.25
#: Ranks the card shows before "Show all".
TOP = 5
#: Ranks the file keeps per list.
MAX_PLACES = 50


def _rising(code: str, played: list[Line]) -> dict | None:
    last3 = sum(l.minutes for l in played[-3:]) / 3
    season = sum(l.minutes for l in played) / len(played)
    change = last3 - season
    if round(change, 1) < MIN_CHANGE:
        return None
    return {"player_code": code, "minutes_last3": last3, "minutes_season": season, "change": change,
            "games": len(played)}


def _new_starter(code: str, played: list[Line]) -> dict | None:
    starts = sum(1 for l in played[-3:] if l.started)
    before = played[:-3]
    starts_before = sum(1 for l in before if l.started)
    if starts < MIN_STARTS or starts_before / len(before) >= MAX_SHARE_BEFORE:
        return None
    return {"player_code": code, "starts_last3": starts, "starts_before": starts_before,
            "games_before": len(before)}


def build(played: dict[str, list[Line]], players: list[dict], games: list[dict],
          out: set[str] = frozenset()) -> dict:
    """The content of ``rising-minutes.json``.

    ``played`` maps a league player code to his games, as :func:`.all_players.played_games` gives
    them; ``players`` and ``games`` are the lists of ``players.json`` and ``games.json``; ``out``
    holds the players the injury list has as out.
    """
    known = {p["code"]: p for p in players}
    club_last3 = fantasy_analysis.club_last_three(games)
    rising, starters = [], []
    for code, lines in played.items():
        player = known[code]
        if code in out or len(lines) < MIN_GAMES or not fantasy_analysis.playing_lately(
                lines, club_last3.get(player["club"], set())):
            continue
        if (row := _rising(code, lines)) is not None:
            rising.append(row)
        if (row := _new_starter(code, lines)) is not None:
            starters.append(row)

    name = lambda r: (_name_key(known[r["player_code"]]["name"]), r["player_code"])
    return {
        "min_games": MIN_GAMES,
        "max_places": MAX_PLACES,
        **_listed("rising", rising, lambda r: r["change"],
                  then=lambda r: (-ranking.exact(r["minutes_last3"]), *name(r))),
        # Ranked on both shown figures: more starts in his last 3, then the lower share before.
        **_listed("new_starters", starters, lambda r: (r["starts_last3"], -r["starts_before"] / r["games_before"]),
                  then=name),
    }


def _listed(key: str, rows: list[dict], value: Callable[[dict], float | tuple[float, ...]], *,
            then: Callable[[dict], tuple]) -> dict:
    """One list's fields: its best ``MAX_PLACES`` ranks (``key``), how many of those rank ``TOP`` or
    better, the rows the card shows first (``<key>_first``), and how many players qualify
    (``<key>_qualifying``)."""
    ranked = ranking.ranked(rows, value, top=MAX_PLACES, then=then)
    return {
        key: [r for _, r in ranked],
        f"{key}_first": sum(1 for place, _ in ranked if place <= TOP),
        f"{key}_qualifying": len(rows),
    }
