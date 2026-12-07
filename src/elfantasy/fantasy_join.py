"""What the fantasy game says about each player, found through his fantasy id.

The path is always league player code -> ``fantasy_id`` in
``data/player-identity.json`` -> the row of ``data/fantasy-positions.json`` and
the entries of ``data/price-history.json`` with that id. Names and clubs play no
part: a missing price is visible, a price matched to the wrong namesake is not.

What the files cannot answer is a warning, given once per run. The failing gate
for the same gaps is ``elfantasy identity-check``, so a new signing does not stop
the private report from being built.

The site export does not wait for a person: :func:`auto_link` adds, for that build
only, the links the identity file's own linking rules make unambiguously, and
names every case it cannot settle as a warning.
"""

from __future__ import annotations

import json
import logging
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Iterable

from . import config, identity, overrides, prices
from .models import Player

log = logging.getLogger(__name__)

_HEAD_COACH = "Head Coach"

#: Warnings already given in this run.
_warned: set[str] = set()


@dataclass(frozen=True)
class FantasyValues:
    """One player's numbers from the fantasy game; ``None`` where it has none."""

    fantasy_id: int | None = None
    price: float | None = None
    owned: float | None = None
    points: float | None = None
    position: str | None = None
    #: Round number -> price at its start, in round order.
    price_log: dict[int, float] = field(default_factory=dict)


def join(players: Iterable[Player], doc: dict | None = None) -> dict[str, FantasyValues]:
    """Every player's fantasy values, keyed by his code, through ``doc`` (the identity
    file when not given).

    Raises :class:`identity.FileProblem` when the identity file or the round-player
    snapshot is missing or not in shape: prices are never guessed from names instead.
    """
    doc = identity.load_identity() if doc is None else doc
    snapshot = identity.load_round_players()
    data = overrides.fantasy()
    rows = _rows(data)
    history = _history()

    entries = {e["code"]: e for e in doc["players"]}
    _warn_unassigned(rows, doc, snapshot)

    placeholders: dict[str, dict] = {}
    for row in data.get("unmatched", []):
        code = overrides.placeholder_code(row)
        if code:
            placeholders.setdefault(code, row)

    out: dict[str, FantasyValues] = {}
    for player in players:
        if player.code.startswith("FG-"):
            row = placeholders.get(player.code)
            fantasy_id = _id(row) if row else None
        elif player.code not in entries:
            _warn(f"league player {player.code} · {player.name} · {player.team_code} has no entry "
                  "in player-identity.json, so he has no fantasy price, ownership or points")
            row = fantasy_id = None
        else:
            fantasy_id = entries[player.code]["fantasy_id"]
            row = rows.get(fantasy_id) if fantasy_id is not None else None
            if fantasy_id is not None and row is None:
                _warn(f"{player.code} · {player.name}: fantasy id {fantasy_id} has no row in "
                      "fantasy-positions.json, so he has no current price, ownership or points")
        out[player.code] = _values(fantasy_id, row, history)
    return out


def line_points(season: str, *, ttl: int | None = None, doc: dict | None = None) -> dict[tuple[str, int], float]:
    """(league player code, round) -> the fantasy game's own points for his line, for every
    player ``doc`` (the identity file when not given) links to a fantasy id, in every round the
    game has scored.

    Read from the game (:func:`.prices.player_round_scores`, cached for ``ttl`` seconds). The game
    covers the current season only, so any other season has none."""
    if season != config.CURRENT_SEASON:
        return {}
    doc = identity.load_identity() if doc is None else doc
    codes = {int(e["fantasy_id"]): e["code"] for e in doc["players"] if e.get("fantasy_id") is not None}
    by_id = prices.player_round_scores(sorted(codes), ttl=ttl)
    return {
        (codes[fantasy_id], number): points
        for fantasy_id, rounds in by_id.items() if fantasy_id in codes
        for number, points in rounds.items()
    }


#: The check name of the linking warnings in ``accuracy-warnings.json``; ``shown`` is one of the kinds below.
LINK_CHECK = "Fantasy link"
CONFLICT = "fantasy id conflict"
TIE = "needs a person: tie"
NO_LEAGUE_PLAYER = "no league player"
UNKNOWN_CLUB = "unknown club"
NO_FANTASY_ID = "no fantasy id"


@dataclass
class AutoLinks:
    """The identity a build uses: the committed file plus the links it could make itself."""

    #: The identity file with this build's links and new entries; the committed one is not changed.
    doc: dict
    #: The entries new or newly given a fantasy id, in code order, as they would be written.
    added: list[dict]
    #: One ``accuracy-warnings.json`` row per case left for a person.
    warnings: list[dict]


def auto_link(
    doc: dict, snapshot: dict, clubs: list[dict], players: Iterable[identity.LeaguePlayer], played: set[str]
) -> AutoLinks:
    """Link every round-list player whose fantasy id the identity file does not hold, by
    :func:`.identity.link`, and give every league player the file lacks an entry.

    A fantasy player is linked only to exactly one league player at his club who has no fantasy id
    and whom no other new fantasy player also matches; anything else is a warning. A new entry's slug
    follows :func:`.identity.new_slugs`. ``clubs`` are the club code rows (league ``code``,
    ``fantasy_code``); ``played`` the league codes with a played game, each warned about when he
    still has no fantasy id.
    """
    players = list(players)
    entries = {e["code"]: dict(e) for e in doc["players"]}
    claimed = {e["fantasy_id"] for e in doc["players"]} | {e["fantasy_id"] for e in doc["fantasy_only"]}
    to_league = {c["fantasy_code"]: c["code"] for c in clubs}
    by_code = {p.code: p for p in players}
    rows = sorted((r for r in snapshot["players"] if r["position"] != _HEAD_COACH and r["id"] not in claimed),
                  key=lambda r: r["id"])
    warnings: list[dict] = []

    def warn(kind: str, item: str, expected: str) -> None:
        warnings.append({"check": LINK_CHECK, "item": item, "shown": kind, "expected": expected})

    def fantasy_item(row: dict) -> str:
        return f"fantasy {row['id']} · {row['first_name']} {row['last_name']} · {row['club']}"

    def league_item(player: identity.LeaguePlayer) -> str:
        return f"{player.code} · {player.name} · {player.club}"

    known = [r for r in rows if r["club"] in to_league]
    links = identity.link(known, players, to_league)
    matched: dict[str, list[int]] = defaultdict(list)
    for fantasy_id, code in links.linked.items():
        matched[code].append(fantasy_id)

    linked: dict[str, int] = {}
    for row in rows:
        fantasy_id = row["id"]
        if row["club"] not in to_league:
            warn(UNKNOWN_CLUB, fantasy_item(row), f"a row for {row['club']} in data/club-codes.json")
        elif fantasy_id in links.ties:
            warn(TIE, fantasy_item(row), "one of " + ", ".join(league_item(p) for p in links.ties[fantasy_id]))
        elif fantasy_id not in links.linked:
            warn(NO_LEAGUE_PLAYER, fantasy_item(row), f"a league player at {to_league[row['club']]}")
        else:
            code = links.linked[fantasy_id]
            held = entries.get(code, {}).get("fantasy_id")
            if held is not None:
                warn(CONFLICT, fantasy_item(row), f"{league_item(by_code[code])} already has fantasy id {held}")
            elif len(matched[code]) > 1:
                others = ", ".join(str(i) for i in matched[code] if i != fantasy_id)
                warn(CONFLICT, fantasy_item(row), f"{league_item(by_code[code])} is also matched by fantasy id {others}")
            else:
                linked[code] = fantasy_id

    newcomers = [(p.code, p.name) for p in players if p.code not in entries]
    slugs = identity.new_slugs({e["slug"] for e in doc["players"]}, newcomers)
    for code, name in newcomers:
        entries[code] = {"code": code, "fantasy_id": None, "slug": slugs[code], "name": name}
    for code, fantasy_id in linked.items():
        entries[code]["fantasy_id"] = fantasy_id
    added = sorted(set(linked) | {code for code, _ in newcomers})

    for player in sorted(players, key=lambda p: p.code):
        if player.code in played and entries[player.code]["fantasy_id"] is None:
            warn(NO_FANTASY_ID, league_item(player), "a fantasy id in data/player-identity.json")
    return AutoLinks(
        doc={**doc, "players": [entries[code] for code in sorted(entries)]},
        added=[entries[code] for code in added],
        warnings=warnings,
    )


def round_point_ids() -> list[int]:
    """Every fantasy id whose round points the committed copy keeps: the identity file's links,
    the newest round list's players, and every row of the fantasy file, head coaches included."""
    doc = identity.load_identity()
    ids = {int(e["fantasy_id"]) for e in doc["players"] if e.get("fantasy_id") is not None}
    ids |= {int(r["id"]) for r in identity.load_round_players()["players"]}
    fantasy = overrides.fantasy()
    ids |= {_id(r) for key in ("players", "unmatched") for r in fantasy.get(key, []) if _id(r) is not None}
    return sorted(ids)


def coach_points(season: str, ids: Iterable[int], *, ttl: int | None = None) -> dict[int, dict[int, float]]:
    """Fantasy id -> round -> the game's own score of a head coach, read like a player's
    (:func:`.prices.player_round_scores`); none for a season the game does not cover."""
    if season != config.CURRENT_SEASON:
        return {}
    return prices.player_round_scores(sorted(set(ids)), ttl=ttl)


def _id(row: dict) -> int | None:
    return int(row["id"]) if row.get("id") is not None else None


def _rows(data: dict) -> dict[int, dict]:
    """Player rows by fantasy id; the matched list wins, then the first row in a list."""
    rows: dict[int, dict] = {}
    for key in ("players", "unmatched"):
        for row in data.get(key, []):
            if row.get("position") != _HEAD_COACH and _id(row) is not None:
                rows.setdefault(_id(row), row)
    return rows


def history_rounds() -> list[int]:
    """The rounds of ``data/price-history.json``, in order; none when the file is absent."""
    return sorted(int(number) for number in _history())


def _history() -> dict[str, dict[str, float]]:
    if not prices.HISTORY.exists():
        return {}
    return json.loads(prices.HISTORY.read_text(encoding="utf-8"))


def _number(row: dict | None, key: str) -> float | None:
    value = (row or {}).get(key)
    return None if value is None else float(value)


def _values(fantasy_id: int | None, row: dict | None, history: dict) -> FantasyValues:
    if fantasy_id is None:
        return FantasyValues()
    key = str(fantasy_id)
    steps = {int(number): prices_[key] for number, prices_ in history.items() if key in prices_}
    return FantasyValues(
        fantasy_id=fantasy_id,
        price=_number(row, "price"),
        owned=_number(row, "owned"),
        points=_number(row, "points"),
        position=(row or {}).get("position") or None,
        price_log=dict(sorted(steps.items())),
    )


def _warn_unassigned(rows: dict[int, dict], doc: dict, snapshot: dict) -> None:
    """Rows of this round's list that neither an entry nor ``fantasy_only`` accounts for.

    Rows absent from the round list are old season-table rows; ``identity-check``
    ignores them too.
    """
    listed = {r["id"] for r in snapshot["players"] if r["position"] != _HEAD_COACH}
    claimed = {e["fantasy_id"] for e in doc["players"]} | {e["fantasy_id"] for e in doc["fantasy_only"]}
    for fantasy_id in sorted(listed - claimed):
        row = rows.get(fantasy_id)
        if row is not None:
            name = row.get("fantasy_name") or row.get("name") or row.get("player")
            _warn(f"fantasy row {fantasy_id} · {name} · {row.get('club')} is in no entry of "
                  "player-identity.json nor in fantasy_only, so it is used for nobody")


def _warn(message: str) -> None:
    if message not in _warned:
        _warned.add(message)
        log.warning(message)
