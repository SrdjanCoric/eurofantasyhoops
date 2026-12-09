"""The news feed of injury status changes, written as ``news.json`` by ``elfantasy site-data``.

Each run compares the injury list it just built with the statuses of the ``news.json`` the site
published last time (``--previous-news``), and writes the changes as items in front of the earlier
items. A player is his league code in ``players.json``; his status is his ``injuries.json`` status,
or ``fit`` when the list has no entry for him. Only out, doubtful and game-time decision make news.

Every item, this run's and the carried ones, also gets ``post_text`` (one factual line ready for
X), ``page_url`` (his player page) and ``image`` (null here; :mod:`.news_images` fills it in when
it draws the item's picture). They are made again on every run from the item's own fields, so an
item of a file written before they existed gains them, and a player who has left loses his link.

``data/news-backfill.json`` holds items added by hand for changes no run saw as a change; a run with
a previous file adds each one it does not already carry, and the 30-day window ages them out.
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
#: Items added by hand, in a run's items until they are older than :data:`KEEP`.
BACKFILL = Path(__file__).resolve().parents[2] / "data" / "news-backfill.json"
#: Items taken out by hand (wrong news), as ``{"player_code", "seen_at"}`` pairs.
RETRACTED = Path(__file__).resolve().parents[2] / "data" / "news-retracted.json"
#: Seconds the previous file's address may take to answer.
TIMEOUT = 20

NEWS = ("out", "doubtful", "gtd")
_BACK = (FIT, "expected")
_SCHEMA = SCHEMAS / "news.schema.json"
#: The item fields each run makes again; a previous file without them is still read.
MADE_EACH_RUN = ("image", "post_text", "page_url")
#: Item fields a previous file may lack because it was written before items carried them.
ADDED_LATER = ("note_parts",)
SITE = "https://eurofantasyhoops.com"
_IS = {"out": "is Out", "doubtful": "is Doubtful", "gtd": "is a game-time decision"}
_WHY = {
    "illness": "illness", "coach": "coach's decision", "personal": "personal reasons",
    "family": "family reasons", "rest": "rest", "suspension": "suspension",
}


def _previous_schema() -> dict:
    """The published schema without :data:`MADE_EACH_RUN` and :data:`ADDED_LATER` among an item's
    required fields."""
    schema = json.loads(_SCHEMA.read_text(encoding="utf-8"))
    item = schema["properties"]["items"]["items"]
    item["required"] = [name for name in item["required"] if name not in MADE_EACH_RUN + ADDED_LATER]
    return schema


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
    problem = next(Draft202012Validator(_previous_schema()).iter_errors(doc), None)
    if problem is not None:
        return None, f"{where} does not match the news.json schema: {problem.json_path}: {problem.message}"
    return doc, None


def read_retracted(path: Path | None = None) -> set[tuple[str, str]]:
    """The ``(player_code, seen_at)`` pairs of ``data/news-retracted.json``; none when it is missing."""
    path = RETRACTED if path is None else path
    if not path.exists():
        return set()
    return {(row["player_code"], row["seen_at"]) for row in json.loads(path.read_text(encoding="utf-8"))["items"]}


def read_backfill(path: Path | None = None) -> list[dict]:
    """The items of ``data/news-backfill.json`` (none when it is missing), each checked against the
    schema's item without :data:`MADE_EACH_RUN`; one that does not match raises."""
    path = BACKFILL if path is None else path
    if not path.exists():
        return []
    items = json.loads(path.read_text(encoding="utf-8"))["items"]
    schema = _previous_schema()
    Draft202012Validator({**schema["properties"]["items"], "$defs": schema["$defs"]}).validate(items)
    return items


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
        "note_parts": entry["note_parts"] if entry else None,
        "source": _source(entry) if entry else before["source"],
    }


def post_text(item: dict, club_name: str) -> str:
    """The item's line for X, from its own fields and its club's ``club_name``; a part whose field
    the item lacks (round, reason, source) is left out."""
    who = f"{item['player_name']} ({club_name})"
    if item["kind"] == "back":
        if item["to"] == FIT:
            line = f"\u2705 {who} is no longer on the injury report"
        else:
            line = f"\u2705 {who} is listed as expected to play"
            if item["round"] is not None:
                line += f" in round {item['round']}"
    else:
        line = f"\U0001f6a8 {who} {_IS[item['to']]}"
        if item["round"] is not None:
            line += f" for round {item['round']}"
        why = item["injury_type"].lower() if item["injury_type"] else _WHY.get(item["reason"])
        if why:
            line += f" \u2014 {why}"
    line += "."
    if item["source"] is not None:
        line += f" Source: {item['source']['name']}"
    return line


def _made_each_run(item: dict, slugs: dict[str, str], club_names: dict[str, str]) -> dict:
    slug = slugs.get(item["player_code"])
    return {
        **{key: value for key, value in item.items() if key not in MADE_EACH_RUN},
        "note_parts": item.get("note_parts"),
        "image": None,
        "post_text": post_text(item, club_names.get(item["club"], item["club"])),
        "page_url": None if slug is None else f"{SITE}/player/{slug}/",
    }


def new_items(doc: dict) -> list[dict]:
    """The items of ``doc`` found by the run that wrote it."""
    return [item for item in doc["items"] if item["seen_at"] == doc["generated_at"]]


def _seen(item: dict) -> datetime:
    return datetime.strptime(item["seen_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def build(previous: dict | None, players: dict, injuries: dict, now: datetime, clubs: dict,
          backfill: list[dict] | None = None, retracted: set[tuple[str, str]] | None = None) -> dict:
    """``news.json`` for this run: ``previous`` is the last published file, ``None`` for a new
    baseline (no items, this run's statuses only); ``clubs`` is this run's ``clubs.json``;
    ``backfill`` the items added by hand, :func:`read_backfill` when not given."""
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
    carried = {(item["player_code"], item["seen_at"]) for item in previous["items"]}
    added = [item for item in (read_backfill() if backfill is None else backfill)
             if (item["player_code"], item["seen_at"]) not in carried]
    older = sorted([*previous["items"], *added], key=lambda item: item["seen_at"], reverse=True)
    gone = read_retracted() if retracted is None else retracted
    kept = [item for item in older if now - _seen(item) <= KEEP and (item["player_code"], item["seen_at"]) not in gone]
    slugs = {player["code"]: player["slug"] for player in players["players"]}
    club_names = {club["code"]: club["short_name"] for club in clubs["clubs"]}
    items = [_made_each_run(item, slugs, club_names) for item in [*new, *kept]]
    return {"generated_at": generated_at, "statuses": after, "items": items}
