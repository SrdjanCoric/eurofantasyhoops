"""What the fantasy game says about each player, found through his fantasy id.

The path is always league player code -> ``fantasy_id`` in
``data/player-identity.json`` -> the row of ``data/fantasy-positions.json`` and
the entries of ``data/price-history.json`` with that id. Names and clubs play no
part: a missing price is visible, a price matched to the wrong namesake is not.

What the files cannot answer is a warning, given once per run. The failing gate
for the same gaps is ``elfantasy identity-check``, so a new signing does not stop
the private report from being built.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

from . import identity, overrides, prices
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


def join(players: Iterable[Player]) -> dict[str, FantasyValues]:
    """Every player's fantasy values, keyed by his code.

    Raises :class:`identity.FileProblem` when the identity file or the round-player
    snapshot is missing or not in shape: prices are never guessed from names instead.
    """
    doc = identity.load_identity()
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


#: The fantasy game's own score of each line it published, by round and fantasy id.
LINE_POINTS = overrides._DATA / "fantasy-line-points.json"


def line_points(season: str, path: Path | None = None) -> dict[tuple[str, int], float]:
    """(league player code, round) -> the game's own score of his line in ``season``, for every
    published score whose fantasy id the identity file links to a league player. Empty without
    the file or when it holds another season."""
    path = path or LINE_POINTS
    if not path.exists():
        return {}
    doc = json.loads(path.read_text(encoding="utf-8"))
    if doc.get("season") != season:
        return {}
    rounds = doc.get("rounds", {})
    codes = {e["fantasy_id"]: e["code"] for e in identity.load_identity()["players"]
             if e.get("fantasy_id") is not None}
    return {
        (codes[int(fantasy_id)], int(number)): float(points)
        for number, scores in rounds.items()
        for fantasy_id, points in scores.items()
        if int(fantasy_id) in codes
    }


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
