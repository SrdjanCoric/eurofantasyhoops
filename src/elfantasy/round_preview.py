"""``round-preview.json``: the round preview page's games and opponent difficulty by team.

The preview round is the status bar's next round (:func:`.site_status.next_round`), so every game
in it is unplayed. Difficulty, win chance and margin are the match difficulty model's own numbers
(``difficulty.json``), only rounded here for display.
"""

from __future__ import annotations

import re
import unicodedata
from decimal import ROUND_HALF_UP, Decimal
from typing import Mapping

from . import site_status

#: Where a game is played, by game id: the schedule's venue code and name.
Venues = Mapping[str, tuple[str | None, str | None]]
#: Each club's own venue code and city, by league club code, as the clubs feed writes them.
Homes = Mapping[str, tuple[str | None, str | None]]


def recase(text: str) -> str:
    """A name with no lower-case letter gets a capital on each word, also after a hyphen; any other is kept."""
    if any(c.islower() for c in text):
        return text
    return re.sub(r"(^|[\s-])(\w)", lambda m: m.group(1) + m.group(2).upper(), text.lower())


def own_venue(game_venue: str | None, club_venue: str | None) -> bool:
    """Whether a game's venue code is the club's: the same code, or it followed by digits only."""
    if not game_venue or not club_venue:
        return False
    rest = game_venue[len(club_venue):] if game_venue.startswith(club_venue) else None
    return rest is not None and (rest == "" or rest.isdigit())


def one_decimal(value: float) -> float:
    """Rounded to one decimal, halves away from zero, never ``-0.0``."""
    return float(Decimal(repr(value)).quantize(Decimal("0.1"), ROUND_HALF_UP)) + 0.0


def _whole_percent(chance: float) -> int:
    return int((Decimal(repr(chance)) * 100).quantize(Decimal("1"), ROUND_HALF_UP))


def _name_key(name: str) -> str:
    decomposed = unicodedata.normalize("NFKD", name)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def _game(game: dict, venues: Venues, homes: Homes) -> dict:
    code, name = venues.get(game["id"], (None, None))
    club_venue, city = homes.get(game["home"], (None, None))
    return {
        "id": game["id"],
        "home": game["home"],
        "away": game["away"],
        "date": game["date"],
        "arena": recase(name) if name else None,
        "city": recase(city) if city and own_venue(code, club_venue) else None,
    }


def _team(difficulty_doc: dict, club: str, game_code: int) -> dict | None:
    fixtures = difficulty_doc["clubs"].get(club, [])
    return next((f["team"] for f in fixtures if f["game_code"] == game_code), None)


def _sides(game: dict, difficulty_doc: dict) -> list[dict]:
    """The home and away rows of one game; the away side's numbers mirror the home side's."""
    home_team = _team(difficulty_doc, game["home"], game["game_code"])
    away_team = _team(difficulty_doc, game["away"], game["game_code"])
    chance = margin = None
    if home_team is not None:
        chance = _whole_percent(home_team["win_chance"])
        margin = one_decimal(home_team["expected_margin"])
    rows = []
    for club, opponent, home, team in (
        (game["home"], game["away"], True, home_team),
        (game["away"], game["home"], False, away_team),
    ):
        given = team is not None and home_team is not None
        rows.append({
            "club": club,
            "opponent": opponent,
            "home": home,
            "level": team["level"] if team is not None else None,
            "win_chance": None if not given else (chance if home else 100 - chance),
            "expected_margin": None if not given else (margin if home else -margin + 0.0),
        })
    return rows


def _start_order(row: dict, names: Mapping[str, str]) -> tuple:
    level, chance = row["level"], row["win_chance"]
    return (level is None, level or 0, chance is None, -(chance or 0), _name_key(names[row["club"]]))


def build(games: list[dict], venues: Venues, homes: Homes, names: Mapping[str, str], difficulty_doc: dict) -> dict:
    """The file's content.

    ``games`` are rows as ``games.json`` holds them, ``names`` each club's ``short_name`` and
    ``difficulty_doc`` the content of ``difficulty.json``.
    """
    rnd = site_status.next_round(games)
    listed = [_game(g, venues, homes) for g in games if rnd is not None and g["round"] == rnd]
    listed.sort(key=lambda g: (g["date"] is None, g["date"] or "", _name_key(names[g["home"]])))
    by_id = {g["id"]: g for g in games}
    rows = [row for g in listed for row in _sides(by_id[g["id"]], difficulty_doc)]
    rows.sort(key=lambda r: _start_order(r, names))
    return {"round": rnd, "games": listed, "difficulty": rows}
