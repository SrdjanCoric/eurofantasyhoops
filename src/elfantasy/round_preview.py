"""``round-preview.json``: the round preview page's games, opponent difficulty, key games and absences.

The preview round is the round in progress, with only its games still to play, or between rounds
the status bar's next round (:func:`.site_status.preview_games`), so every game listed is unplayed. Difficulty, win chance and margin are the match difficulty model's own numbers
(``difficulty.json``), only rounded here for display. Key games come first when both clubs are in
places 1 to 8 of the standings, then by the size of the expected margin as shown. Absences are the
merged injury list (``injuries.json``) by club, for every club of the round.
"""

from __future__ import annotations

import re
import unicodedata
from decimal import ROUND_HALF_UP, Decimal
from typing import Mapping

from . import ranking, site_status

#: Where a game is played, by game id: the schedule's venue name and the venue's postal address.
Venues = Mapping[str, tuple[str | None, str | None]]
#: Each club's city, by league club code, as the clubs feed writes it.
Homes = Mapping[str, str | None]


#: Words the league writes in capitals that are initials in the official name (LDLC Arena, SAP
#: Garden, BMW Park), so they keep their capitals when a name is recased.
INITIALS = frozenset({"LDLC", "SAP", "BMW"})
#: Joining words written in small letters inside a name (Peace and Friendship Stadium).
SMALL_WORDS = frozenset({"and", "of", "de"})


def recase(text: str) -> str:
    """A name with no lower-case letter gets a capital on each word, also after a hyphen, except
    initials (:data:`INITIALS`), kept in capitals, and joining words (:data:`SMALL_WORDS`) after
    the first word, kept small; a name with any lower-case letter is kept as written."""
    if any(c.islower() for c in text):
        return text

    def word(m: re.Match) -> str:
        sep, w = m.group(1), m.group(2)
        if w in INITIALS:
            return sep + w
        if sep and w.lower() in SMALL_WORDS:
            return sep + w.lower()
        return sep + w[:1].upper() + w[1:].lower()

    return re.sub(r"(^|[\s-])([^\s-]+)", word, text)


def venue_city(city: str | None, address: str | None) -> str | None:
    """The home club's ``city`` when the venue's own ``address`` names it (as a whole word, capitals
    and accents aside), else None: an arena outside the club's city (Milan's in Assago) gets no
    city rather than the club's, and nothing is read out of a free-form address."""
    if not city or not address:
        return None
    pattern = r"(?<!\w)" + re.escape(_name_key(city)) + r"(?!\w)"
    return recase(city) if re.search(pattern, _name_key(address)) else None


def one_decimal(value: float) -> float:
    """Rounded to one decimal, halves away from zero, never ``-0.0``."""
    return float(Decimal(repr(value)).quantize(Decimal("0.1"), ROUND_HALF_UP)) + 0.0


def _whole_percent(chance: float) -> int:
    return int((Decimal(repr(chance)) * 100).quantize(Decimal("1"), ROUND_HALF_UP))


def _name_key(name: str) -> str:
    decomposed = unicodedata.normalize("NFKD", name)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def _game(game: dict, venues: Venues, homes: Homes) -> dict:
    name, address = venues.get(game["id"], (None, None))
    return {
        "id": game["id"],
        "home": game["home"],
        "away": game["away"],
        "date": game["date"],
        "arena": recase(name) if name else None,
        "city": venue_city(homes.get(game["home"]), address),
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


#: Key game places (more when games are level with the last).
KEY_GAMES = 3
#: The standings places that count as "the top eight".
TOP_PLACES = 8
#: The order of a club's absences, most serious first, as on the injury page.
STATUS_ORDER = ("out", "doubtful", "not_in_squad", "gtd", "unknown", "expected")


def _key_games(listed: list[dict], rows: list[dict], standings: dict, names: Mapping[str, str]) -> list[dict]:
    """``listed`` in the file's game order; ``rows`` the difficulty rows; ``standings`` ``standings.json``."""
    # ``pct`` is null exactly when the club has played no game (standings.schema.json).
    top = {r["club"] for r in standings["tables"]["all"] if r["position"] <= TOP_PLACES and r["pct"] is not None}
    margins = {r["club"]: r["expected_margin"] for r in rows if r["home"]}
    found = []
    for g in listed:
        margin = margins.get(g["home"])
        if margin is None:
            continue
        both = g["home"] in top and g["away"] in top
        then = (g["date"] is None, g["date"] or "", _name_key(names[g["home"]]))
        found.append(((float(not both), abs(margin)), then, {"id": g["id"], "top_eight": both, "expected_margin": abs(margin)}))
    # The site's ranking rule: a game level with the last key game on both figures is a key game too.
    return [game for _, (_, _, game) in ranking.ranked(found, lambda f: f[0], top=KEY_GAMES,
                                                       then=lambda f: f[1], higher_first=False)]


def _applies(entry: dict) -> str:
    back = entry["expected_return"]
    if back is not None and back["season_over"]:
        return "season_over"
    return "expected" if entry["status"] == "expected" else "round"


def _absences(listed: list[dict], injuries: dict, players: list[dict], names: Mapping[str, str]) -> list[dict]:
    """One card per club of ``listed``; ``injuries`` is ``injuries.json``, ``players`` the list of ``players.json``."""
    known = {p["code"]: p["name"] for p in players}
    clubs = {g[side] for g in listed for side in ("home", "away")}
    by_club: dict[str, list[dict]] = {club: [] for club in clubs}
    for e in injuries["entries"]:
        if e["club"] in by_club and e["player_code"] in known:
            by_club[e["club"]].append(e)
    cards = []
    for club, entries in by_club.items():
        entries.sort(key=lambda e: (STATUS_ORDER.index(e["status"]), _name_key(known[e["player_code"]]), e["player_code"]))
        cards.append({
            "club": club,
            "players": [{"player_code": e["player_code"], "status": e["status"], "applies": _applies(e)} for e in entries],
        })
    cards.sort(key=lambda c: (-len(c["players"]), _name_key(names[c["club"]])))
    return cards


def build(games: list[dict], venues: Venues, homes: Homes, names: Mapping[str, str], difficulty_doc: dict, *,
          standings: dict, injuries: dict, players: list[dict], done: set[str]) -> dict:
    """The file's content.

    ``games`` are rows as ``games.json`` holds them, ``names`` each club's ``short_name``,
    ``difficulty_doc``, ``standings`` and ``injuries`` the contents of ``difficulty.json``,
    ``standings.json`` and ``injuries.json``, ``players`` the list of ``players.json``, and
    ``done`` the games with their stats in (``status.json`` ``games_with_stats``).
    """
    rnd, of_round = site_status.preview_games(games, done)
    listed = [_game(g, venues, homes) for g in of_round]
    listed.sort(key=lambda g: (g["date"] is None, g["date"] or "", _name_key(names[g["home"]])))
    by_id = {g["id"]: g for g in games}
    rows = [row for g in listed for row in _sides(by_id[g["id"]], difficulty_doc)]
    rows.sort(key=lambda r: _start_order(r, names))
    return {
        "round": rnd,
        "games": listed,
        "difficulty": rows,
        "key_games": _key_games(listed, rows, standings, names),
        "absences": _absences(listed, injuries, players, names),
    }
