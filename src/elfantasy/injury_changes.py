"""``elfantasy injury-changes``: whether a freshly built injury list differs from the live one.

The hourly injury check (see "Updates" in README.md) builds the site data with ``--refresh
injuries`` into a folder that is never uploaded, and this compares that folder's ``injuries.json``
with the live site's. A change is a player added or removed, or a changed status, expected return or
note; the source's own words, times and row counts are not. The injury refresh is started only on a
change.

A press source the build could not read gave no claims, so its players would look removed: every
player whose live or new entry came from a source not read this time is left out, and the next
check tries again. A live list that cannot be read or does not match the schema counts as changed,
so the refresh puts a good one up; a list that was not built counts as no change.
"""

from __future__ import annotations

import json
from pathlib import Path

import requests
from jsonschema import Draft202012Validator

from . import http
from .site_data import SCHEMAS

#: Where the live site serves its injury list.
LIVE_ADDRESS = "https://eurofantasyhoops.com/data/injuries.json"
#: Seconds the live list's address may take to answer.
TIMEOUT = 20
#: The entry fields compared, and the word the summary uses for each.
COMPARED = {"status": "status", "expected_return": "return", "note": "note", "note_parts": "note"}
NO_CHANGES = "No injury changes"


def _check(doc: object, where: str) -> tuple[dict | None, str | None]:
    schema = json.loads((SCHEMAS / "injuries.schema.json").read_text(encoding="utf-8"))
    problem = next(Draft202012Validator(schema).iter_errors(doc), None)
    if problem is not None:
        return None, f"{where} does not match the injuries.json schema at {problem.json_path}: {problem.message}"
    return doc, None


def read_injuries(where: str) -> tuple[dict | None, str | None]:
    """An ``injuries.json`` at an https address (fetched once, never kept) or a local path, or
    ``None`` and why it could not be read; never raises."""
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
    return _check(doc, where)


def unread(built: dict) -> list[str]:
    """The sources the new list could not read, in rank order."""
    return [source["name"] for source in built["sources"] if not source["read"]]


def changes(live: dict, built: dict) -> list[tuple[str, str]]:
    """``(player code, what changed)`` per changed player: ``added``, ``removed``, or the changed
    facts' words, comma-separated. Players of a source not read for ``built`` are left out."""
    skipped = set(unread(built))
    before = {e["player_code"]: e for e in live["entries"]}
    after = {e["player_code"]: e for e in built["entries"]}
    found = []
    for code in sorted(before.keys() | after.keys()):
        old, new = before.get(code), after.get(code)
        if any(e is not None and e["source"]["name"] in skipped for e in (old, new)):
            continue
        if old is None or new is None:
            found.append((code, "added" if old is None else "removed"))
            continue
        words = list(dict.fromkeys(word for field, word in COMPARED.items() if old[field] != new[field]))
        if words:
            found.append((code, ", ".join(words)))
    return found


def _names(built_dir: Path) -> dict[str, str]:
    try:
        players = json.loads((built_dir / "players.json").read_text(encoding="utf-8"))["players"]
    except (OSError, ValueError, KeyError):
        return {}
    return {p["code"]: p["name"] for p in players}


def verdict(built_dir: Path, live_where: str = LIVE_ADDRESS) -> dict:
    """``{"changed": bool, "summary": one line}`` for the build in ``built_dir`` against the live list."""
    built, problem = read_injuries(str(built_dir / "injuries.json"))
    if built is None:
        return {"changed": False, "summary": f"{NO_CHANGES}: the injury list was not built ({problem})"}
    live, problem = read_injuries(live_where)
    if live is None:
        return {"changed": True,
                "summary": f"Injury refresh started: the live injury list could not be compared ({problem})"}
    found = changes(live, built)
    if not found:
        skipped = unread(built)
        if not skipped:
            return {"changed": False, "summary": NO_CHANGES}
        one = len(skipped) == 1
        return {"changed": False, "summary": (f"{NO_CHANGES} ({' and '.join(skipped)} {'was' if one else 'were'} "
                                              f"not read; {'its' if one else 'their'} players were left out)")}
    names = _names(built_dir)
    listed = sorted((names.get(code, code), what) for code, what in found)
    players = "1 player" if len(listed) == 1 else f"{len(listed)} players"
    return {"changed": True,
            "summary": f"Injury changes for {players}: {', '.join(f'{n} ({w})' for n, w in listed)}."}
