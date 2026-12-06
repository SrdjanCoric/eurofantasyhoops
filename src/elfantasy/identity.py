"""The player identity file, ``data/player-identity.json``.

It pins three things together for every league player: the league player code
(the identity), the fantasy game's player id (for prices and ownership) and the
page slug. Entries are never removed, so a slug never changes owner;
``elfantasy identity-check`` says what is missing or inconsistent, and with
``--write`` saves the links the site export makes by itself
(:func:`.fantasy_join.auto_link`) for a person to commit.
"""

from __future__ import annotations

import json
import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

from . import api, config, gamelog, overrides, prices

IDENTITY = overrides._DATA / "player-identity.json"
#: League club code -> the fantasy game's abbreviation for the same club.
CLUB_CODES = overrides._DATA / "club-codes.json"

#: Dropped before comparing names: "Patrick Baldwin Jr" is BALDWIN, PATRICK.
_SUFFIXES = {"jr", "ii", "iii", "iv"}


@dataclass(frozen=True)
class LeaguePlayer:
    """A player the league feed lists, on a roster or on a box score."""

    code: str
    name: str
    club: str
    jersey: str = ""


@dataclass
class Links:
    """What the linking rules made of a round list."""

    #: Fantasy id -> league player code.
    linked: dict[int, str] = field(default_factory=dict)
    #: Fantasy id -> the league players the first matching rule could not choose between.
    ties: dict[int, list[LeaguePlayer]] = field(default_factory=dict)
    #: Fantasy ids no rule gave a league player.
    unlinked: list[int] = field(default_factory=list)


def _ascii(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def _reading_order(name: str) -> str:
    """``SURNAME, FIRST NAMES`` -> ``FIRST NAMES SURNAME``; no comma, as it is."""
    surname, comma, first = name.partition(",")
    return f"{first} {surname}" if comma else name


def slug(name: str) -> str:
    """The page slug for a league name: ``WRIGHT, MOSES`` -> ``moses-wright``."""
    text = _ascii(_reading_order(name)).lower()
    text = re.sub(r"['’`.]", "", text)
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def new_slugs(taken: set[str], newcomers: Iterable[tuple[str, str]]) -> dict[str, str]:
    """Slugs for players added at once, as ``code -> slug``.

    ``taken`` holds the slugs already in the file, whose owners keep them. A
    newcomer whose plain slug is taken gets his league code appended; among
    newcomers sharing a plain slug, the lowest code gets the plain one.
    """
    by_plain: dict[str, list[str]] = defaultdict(list)
    for code, name in newcomers:
        by_plain[slug(name)].append(code)
    out: dict[str, str] = {}
    for plain, codes in by_plain.items():
        for index, code in enumerate(sorted(codes)):
            out[code] = plain if index == 0 and plain not in taken else f"{plain}-{code}"
    return out


def _name_key(text: str) -> str:
    """A name without accents, punctuation, case, spaces or suffixes."""
    text = re.sub(r"['’`.]", "", _ascii(text).lower())
    return "".join(part for part in re.split(r"[^a-z0-9]+", text) if part not in _SUFFIXES)


def _surname(name: str) -> str:
    return name.partition(",")[0] if "," in name else name


def link(
    rows: Iterable[dict], players: Iterable[LeaguePlayer], clubs: dict[str, str]
) -> Links:
    """Link round-list rows to league players at the same club.

    ``clubs`` maps the fantasy game's club abbreviation to the league code. The
    rules run in order; the first one any league player satisfies decides: one
    player is a link, two or more are a tie for a person to settle.
    """
    by_club: dict[str, list[LeaguePlayer]] = defaultdict(list)
    for player in players:
        by_club[player.club].append(player)

    links = Links()
    for row in rows:
        at_club = by_club.get(clubs.get(row["club"], ""), [])
        full = _name_key(f"{row['first_name']} {row['last_name']}")
        surname = _name_key(row["last_name"])
        jersey = (row.get("jersey") or "").strip()
        same_surname = [p for p in at_club if _name_key(_surname(p.name)) == surname]
        rules = (
            [p for p in at_club if _name_key(_reading_order(p.name)) == full],
            [p for p in same_surname if jersey and p.jersey.strip() == jersey],
            same_surname if len(same_surname) == 1 else [],
        )
        found = next((hits for hits in rules if hits), [])
        if len(found) == 1:
            links.linked[row["id"]] = found[0].code
        elif found:
            links.ties[row["id"]] = sorted(found, key=lambda p: p.code)
        else:
            links.unlinked.append(row["id"])
    return links


def league_players(season: str = config.CURRENT_SEASON, *, ttl: int | None = None) -> list[LeaguePlayer]:
    """Everyone the league lists for ``season``: the roster, then box-score players not on it.

    A box-score player's club is the one of his latest game. Raises when the
    league data cannot be read, box scores included, so a check never passes
    on part of the season.
    """
    players = {
        p.code: LeaguePlayer(p.code, p.name, p.team_code, p.dorsal or "")
        for p in api.get_players(season)
        if p.code
    }
    lines = gamelog.fetch(season, api.get_games(season), ttl=ttl, strict=True)
    latest: dict[str, LeaguePlayer] = {}
    for line in sorted(lines, key=lambda l: (l.round_number, l.game_code)):
        if line.player_code and line.player_code not in players:
            latest[line.player_code] = LeaguePlayer(line.player_code, line.player_name, line.team_code)
    return [*players.values(), *latest.values()]


# The kinds of problem the check reports, each printed as one group.
NO_ENTRY = "League players with no entry"
UNACCOUNTED = "Fantasy players neither linked nor listed in fantasy_only"
NO_CLUB = "Clubs missing from data/club-codes.json"
DUPLICATE = "The same code, slug or fantasy id on two entries"
BOTH_LISTS = "Fantasy ids both on an entry and in fantasy_only"
UNKNOWN_ID = "Fantasy ids found in neither fantasy-positions.json nor price-history.json"
BAD_SLUG = "Slugs that are empty or not only a-z, 0-9 and hyphens"
NOT_LINKED = "Entries with no fantasy id that the season table links to an unused fantasy id"

_HEAD_COACH = "Head Coach"


@dataclass(frozen=True)
class Problem:
    kind: str
    detail: str


def check(
    doc: dict,
    snapshot: dict,
    clubs: list[dict],
    players: list[LeaguePlayer],
    known_ids: set[int],
    table: Iterable[dict] = (),
) -> list[Problem]:
    """Every problem with the identity file, in the order the kinds are listed above.

    ``doc`` is the identity file, ``snapshot`` the round-player snapshot,
    ``clubs`` the rows of the club code table, ``players`` the league side,
    ``known_ids`` every fantasy id in the committed fantasy data and ``table`` the
    matched rows of the game's season table (``fantasy-positions.json`` ``players``),
    each naming its league player in the league's spelling. A player missing from the
    round list can still be in that table: without his id, the game's own scores of
    his games are never read.
    """
    entries, extra = doc["players"], doc["fantasy_only"]
    rows = [r for r in snapshot["players"] if r["position"] != _HEAD_COACH]
    to_league = {c["fantasy_code"]: c["code"] for c in clubs}
    league_codes = set(to_league.values())
    problems: list[Problem] = []

    listed = {e["code"] for e in entries}
    for player in sorted(players, key=lambda p: p.code):
        if player.code in listed:
            continue
        surname = _name_key(_surname(player.name))
        likely = [
            f"{r['id']} {r['first_name']} {r['last_name']}"
            for r in rows
            if to_league.get(r["club"]) == player.club and _name_key(r["last_name"]) == surname
        ]
        hint = f" · fantasy players at the club with that surname: {', '.join(likely)}" if likely else ""
        problems.append(Problem(NO_ENTRY, f"{player.code} · {player.name} · {player.club}{hint}"))

    linked_ids = {e["fantasy_id"] for e in entries if e["fantasy_id"] is not None}
    extra_ids = {e["fantasy_id"] for e in extra}
    for row in sorted(rows, key=lambda r: r["id"]):
        if row["id"] not in linked_ids | extra_ids:
            problems.append(Problem(
                UNACCOUNTED, f"{row['id']} · {row['first_name']} {row['last_name']} · {row['club']}"
            ))

    missing = {p.club for p in players if p.club not in league_codes}
    missing |= {r["club"] for r in rows if r["club"] not in to_league}
    problems += [Problem(NO_CLUB, club) for club in sorted(missing)]

    for key in ("code", "slug", "fantasy_id"):
        counts = defaultdict(int)
        for entry in entries:
            if entry[key] is not None:
                counts[entry[key]] += 1
        problems += [
            Problem(DUPLICATE, f"{key} {value!r} on {n} entries")
            for value, n in sorted(counts.items(), key=lambda kv: str(kv[0]))
            if n > 1
        ]

    problems += [Problem(BOTH_LISTS, str(i)) for i in sorted(linked_ids & extra_ids)]
    problems += [Problem(UNKNOWN_ID, str(i)) for i in sorted((linked_ids | extra_ids) - known_ids)]
    problems += [
        Problem(BAD_SLUG, f"{e['code']} · {e['slug']!r}")
        for e in entries
        if not re.fullmatch(r"[a-z0-9-]+", e["slug"])
    ]
    used = linked_ids | extra_ids
    by_name: dict[str, list[dict]] = defaultdict(list)
    for row in table:
        if row.get("position") != _HEAD_COACH and row.get("id") is not None and row.get("player"):
            by_name[row["player"]].append(row)
    for entry in entries:
        rows = [r for r in by_name.get(entry["name"], []) if int(r["id"]) not in used]
        if entry["fantasy_id"] is None and len(rows) == 1:
            row = rows[0]
            problems.append(Problem(NOT_LINKED, f"{entry['code']} · {entry['name']} · fantasy id {row['id']} at {row.get('club')}"))
    return problems


def summary(doc: dict) -> str:
    """The line printed when the check finds nothing."""
    entries = doc["players"]
    with_id = sum(1 for e in entries if e["fantasy_id"] is not None)
    extra = len(doc["fantasy_only"])
    return (
        f"player-identity.json is consistent: {len(entries)} players, {with_id} with a fantasy id, "
        f"{len(entries) - with_id} without; {extra} fantasy-only row{'' if extra == 1 else 's'}"
    )


class FileProblem(Exception):
    """An input file is missing, is not JSON, or is not in its stated shape."""


_TEXT, _WHOLE, _NULL = "text", "a whole number", "null"
_MISSING = object()


def _is(value, kind: str) -> bool:
    if kind == _TEXT:
        return isinstance(value, str)
    if kind == _WHOLE:
        return isinstance(value, int) and not isinstance(value, bool)
    return value is None


def _shape_error(data, top: dict[str, tuple[str, ...]], lists: dict[str, dict[str, tuple[str, ...]]]) -> str | None:
    """Why ``data`` is not an object with these fields and lists of rows, or None."""
    if not isinstance(data, dict):
        return "the file is not a JSON object"
    for name, kinds in top.items():
        if not any(_is(data.get(name, _MISSING), k) for k in kinds):
            return f"{name} must be {' or '.join(kinds)}"
    for key, fields in lists.items():
        rows = data.get(key)
        if not isinstance(rows, list):
            return f"{key} must be a list"
        for index, row in enumerate(rows):
            if not isinstance(row, dict):
                return f"{key}[{index}] must be an object"
            for name, kinds in fields.items():
                if not any(_is(row.get(name, _MISSING), k) for k in kinds):
                    return f"{key}[{index}].{name} must be {' or '.join(kinds)}"
    return None


def _read(path: Path, top: dict, lists: dict) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise FileProblem(f"{path}: the file is missing") from None
    except (OSError, ValueError) as error:
        raise FileProblem(f"{path}: not readable as JSON ({error})") from None
    reason = _shape_error(data, top, lists)
    if reason:
        raise FileProblem(f"{path}: {reason}")
    return data


def dump(doc: dict) -> str:
    """The identity file's text for ``doc``: one entry per line, as the committed file is kept."""
    def rows(key: str) -> str:
        return ",\n".join(f"  {json.dumps(row, ensure_ascii=False)}" for row in doc[key])

    return f'{{\n "players": [\n{rows("players")}\n ],\n "fantasy_only": [\n{rows("fantasy_only")}\n ]\n}}\n'


def load_identity() -> dict:
    """The identity file, checked for shape."""
    return _read(IDENTITY, {}, {
        "players": {"code": (_TEXT,), "fantasy_id": (_WHOLE, _NULL), "slug": (_TEXT,), "name": (_TEXT,)},
        "fantasy_only": {"fantasy_id": (_WHOLE,), "name": (_TEXT,), "club": (_TEXT,), "reason": (_TEXT,)},
    })


def load_round_players() -> dict:
    """The round-player snapshot, checked for shape."""
    return _read(prices.ROUND_PLAYERS, {"fetched": (_TEXT,), "round": (_WHOLE,)}, {
        "players": {
            "id": (_WHOLE,), "first_name": (_TEXT,), "last_name": (_TEXT,),
            "club": (_TEXT,), "jersey": (_TEXT, _NULL), "position": (_TEXT,),
        },
    })


def load_inputs() -> tuple[dict, dict, list[dict]]:
    """The identity file, the round-player snapshot and the club code rows, checked for shape."""
    doc, snapshot = load_identity(), load_round_players()
    clubs = _read(CLUB_CODES, {}, {"clubs": {"code": (_TEXT,), "fantasy_code": (_TEXT,)}})
    return doc, snapshot, clubs["clubs"]


def known_fantasy_ids() -> set[int]:
    """Every fantasy id in ``fantasy-positions.json`` or ``price-history.json``."""
    fantasy = overrides.fantasy()
    ids = {
        int(row["id"])
        for key in ("players", "unmatched", "coaches")
        for row in fantasy.get(key, [])
        if row.get("id") is not None
    }
    try:
        history = json.loads(prices.HISTORY.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        history = {}
    return ids | {int(i) for prices_ in history.values() for i in prices_}
