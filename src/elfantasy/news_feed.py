"""The news feed of injury status changes, written as ``news.json`` by ``elfantasy site-data``.

Each run compares the injury list it just built with the statuses of the ``news.json`` the site
published last time (``--previous-news``), and writes the changes as items in front of the earlier
items. A player is his league code in ``players.json``; his status is his ``injuries.json`` status,
or ``fit`` when the list has no entry for him. Only out, doubtful and game-time decision make news.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from jsonschema import Draft202012Validator

from . import http
from .injury_list import FIT
from .site_data import SCHEMAS, _utc
from .site_status import _name_key

FILE = "news.json"
#: Items seen more than this long before a run are dropped from it.
KEEP = timedelta(days=30)
#: Seconds the previous file's address may take to answer.
TIMEOUT = 20

NEWS = ("out", "doubtful", "gtd")
_BACK = (FIT, "expected")
_SCHEMA = SCHEMAS / "news.schema.json"


def read_previous(where: str | None) -> tuple[dict | None, str | None]:
    """The previous ``news.json`` at a local path or an https address, or ``None`` and why a new
    baseline starts. An address is fetched on every call, never from the disk cache."""
    if where is None:
        return None, "no previous news.json was given"
    if where.startswith("https://"):
        try:
            response = http.session().get(where, timeout=TIMEOUT)
            response.raise_for_status()
        except requests.RequestException as error:
            return None, f"{where} could not be fetched: {error}"
        text = response.text
    else:
        try:
            text = Path(where).read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as error:
            return None, f"{where} could not be read: {error}"
    try:
        doc = json.loads(text)
    except ValueError as error:
        return None, f"{where} is not valid JSON: {error}"
    problem = next(Draft202012Validator(json.loads(_SCHEMA.read_text(encoding="utf-8"))).iter_errors(doc), None)
    if problem is not None:
        return None, f"{where} does not match the news.json schema: {problem.json_path}: {problem.message}"
    return doc, None


def _source(entry: dict) -> dict:
    return {"name": entry["source"]["name"], "url": entry["source"]["url"]}


def statuses(players: dict, injuries: dict) -> dict[str, dict]:
    """Player code -> ``{status, club, source}`` for every player of ``players.json`` still at
    his club; an entry whose player is not there is ignored."""
    listed = {entry["player_code"]: entry for entry in injuries["entries"]}
    out = {}
    for player in players["players"]:
        if player.get("left_club_on"):
            continue
        entry = listed.get(player["code"])
        out[player["code"]] = {
            "status": entry["status"] if entry else FIT,
            "club": player["club"],
            "source": _source(entry) if entry else None,
        }
    return out


def change(before: str, after: str) -> tuple[str, bool] | None:
    """The kind of item and whether it is big for a move from ``before`` to ``after``; ``None`` when
    the move is not news (quiet means unknown or not in squad)."""
    if before == after:
        return None
    if after in NEWS:
        if before not in NEWS:
            return "new", True
        if after == "out":
            return "now", True
        return "now", False
    if after in _BACK and before in NEWS:
        return "back", before == "out"
    return None


def _item(now: str, player: dict, before: dict, after: dict, entry: dict | None, kind: str, big: bool) -> dict:
    stamp = now.replace("-", "").replace(":", "")
    return {
        "id": f"{stamp}-{player['code']}",
        "seen_at": now,
        "player_code": player["code"],
        "player_name": player["name"],
        "club": player["club"],
        "from": before["status"],
        "to": after["status"],
        "kind": kind,
        "big": big,
        "round": min(entry["rounds"]) if entry else None,
        "reason": entry["reason"] if entry else None,
        "injury_type": entry["injury_type"] if entry else None,
        "note": entry["note"] if entry else None,
        "source": _source(entry) if entry else before["source"],
    }


def new_items(doc: dict) -> list[dict]:
    """The items of ``doc`` found by the run that wrote it."""
    return [item for item in doc["items"] if item["seen_at"] == doc["generated_at"]]


def _seen(item: dict) -> datetime:
    return datetime.strptime(item["seen_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def build(previous: dict | None, players: dict, injuries: dict, now: datetime) -> dict:
    """``news.json`` for this run: ``previous`` is the last published file, ``None`` for a new
    baseline (no items, this run's statuses only)."""
    now = now.replace(microsecond=0)
    generated_at = _utc(now)
    after = statuses(players, injuries)
    if previous is None:
        return {"generated_at": generated_at, "statuses": after, "items": []}
    listed = {entry["player_code"]: entry for entry in injuries["entries"]}
    new = []
    for player in players["players"]:
        code = player["code"]
        before = previous["statuses"].get(code)
        if before is None or code not in after or before["club"] != after[code]["club"]:
            continue
        found = change(before["status"], after[code]["status"])
        if found is not None:
            new.append(_item(generated_at, player, before, after[code], listed.get(code), *found))
    new.sort(key=lambda item: (_name_key(item["player_name"]), item["player_code"]))
    kept = [item for item in previous["items"] if now - _seen(item) <= KEEP]
    return {"generated_at": generated_at, "statuses": after, "items": [*new, *kept]}
