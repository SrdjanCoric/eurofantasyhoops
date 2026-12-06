"""``rising-minutes.json``: players whose minutes went up lately, and players who started lately
after rarely starting before.

"His games" are his games played this season (minutes above 0), oldest to newest by tip-off; his
last 3 are the last three of them and "before" is every earlier one. A player is listed only with
at least 6 games and while playing lately: one of his games is among his club's (``players.json``
club) last three played games, the rule Min L3 uses. The season average includes his last 3.

The export writes up to ten rows per list so the site can still show five after it leaves out the
players who are Out for the next round.
"""

from __future__ import annotations

from . import fantasy_analysis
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
#: Rows written per list.
TOP = 10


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


def build(played: dict[str, list[Line]], players: list[dict], games: list[dict]) -> dict:
    """The content of ``rising-minutes.json``.

    ``played`` maps a league player code to his games, as :func:`.all_players.played_games` gives
    them; ``players`` and ``games`` are the lists of ``players.json`` and ``games.json``.
    """
    known = {p["code"]: p for p in players}
    club_last3 = fantasy_analysis.club_last_three(games)
    rising, starters = [], []
    for code, lines in played.items():
        player = known[code]
        if len(lines) < MIN_GAMES or not fantasy_analysis.playing_lately(lines, club_last3.get(player["club"], set())):
            continue
        if (row := _rising(code, lines)) is not None:
            rising.append(row)
        if (row := _new_starter(code, lines)) is not None:
            starters.append(row)

    name = lambda r: (_name_key(known[r["player_code"]]["name"]), r["player_code"])
    rising.sort(key=lambda r: (-round(r["change"], 1), -r["minutes_last3"], *name(r)))
    starters.sort(key=lambda r: (-r["starts_last3"], r["starts_before"] / r["games_before"], *name(r)))
    return {"min_games": MIN_GAMES, "rising": rising[:TOP], "new_starters": starters[:TOP]}
