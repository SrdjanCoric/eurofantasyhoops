"""``elfantasy injury-changes``: whether a freshly built injury list differs from the live one.

The lists are the export's own ``injuries.json`` and ``players.json`` from ``web/sample-data``,
changed here one fact at a time. The live list is a local file or an address answered by a fake
``requests.Session.request``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
import requests

from elfantasy import cli, http, injury_changes

REPO = Path(__file__).resolve().parents[1]
SAMPLE = REPO / "web" / "sample-data"
INJURIES = json.loads((SAMPLE / "injuries.json").read_text(encoding="utf-8"))
PLAYERS = json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))
NAMES = {p["code"]: p["name"] for p in PLAYERS["players"]}


def entry(doc: dict, index: int) -> dict:
    return doc["entries"][index]


def built_folder(tmp_path: Path, doc: dict) -> Path:
    out = tmp_path / "built"
    out.mkdir()
    (out / "injuries.json").write_text(json.dumps(doc), encoding="utf-8")
    (out / "players.json").write_text(json.dumps(PLAYERS), encoding="utf-8")
    return out


def live_file(tmp_path: Path, doc: dict) -> str:
    path = tmp_path / "live-injuries.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    return str(path)


def verdict(tmp_path: Path, live: dict, built: dict) -> dict:
    return injury_changes.verdict(built_folder(tmp_path, built), live_file(tmp_path, live))


def test_the_same_list_is_no_change(tmp_path):
    result = verdict(tmp_path, INJURIES, copy.deepcopy(INJURIES))

    assert result == {"changed": False, "summary": "No injury changes"}


def test_a_player_added_or_removed_is_a_change_named_by_his_display_name(tmp_path):
    fewer = copy.deepcopy(INJURIES)
    gone = fewer["entries"].pop(3)

    name = NAMES[gone["player_code"]]

    assert injury_changes.changes(fewer, INJURIES) == [(gone["player_code"], "added")]
    assert injury_changes.changes(INJURIES, fewer) == [(gone["player_code"], "removed")]
    assert verdict(tmp_path, INJURIES, fewer) == {"changed": True,
                                                  "summary": f"Injury changes for 1 player: {name} (removed)."}


@pytest.mark.parametrize(
    "field, value, what",
    [
        ("status", "doubtful", "status"),
        ("expected_return", {"kind": "round", "round": 19}, "return"),
        ("note", "Ankle injury. Out of round 16.", "note"),
        ("note_parts", {"changed": True}, "note"),
    ],
)
def test_a_changed_status_return_or_note_is_a_change(tmp_path, field, value, what):
    after = copy.deepcopy(INJURIES)
    entry(after, 0)[field] = value

    result = injury_changes.changes(INJURIES, after)

    assert result == [(entry(INJURIES, 0)["player_code"], what)]


def test_several_changes_are_listed_by_name_each_player_once(tmp_path):
    after = copy.deepcopy(INJURIES)
    entry(after, 0)["status"], entry(after, 0)["note"] = "out", "Out."
    entry(after, 1)["status"] = "gtd"
    codes = [entry(after, 0)["player_code"], entry(after, 1)["player_code"]]

    result = verdict(tmp_path, INJURIES, after)

    names = sorted([(NAMES[codes[0]], "status, note"), (NAMES[codes[1]], "status")])
    assert result["changed"] is True
    assert result["summary"] == (f"Injury changes for 2 players: {names[0][0]} ({names[0][1]}), "
                                 f"{names[1][0]} ({names[1][1]}).")


def test_other_facts_alone_are_no_change(tmp_path):
    after = copy.deepcopy(INJURIES)
    after["updated_at"] = "2026-12-07T10:00:00Z"
    entry(after, 0)["updated"] = "2026-12-07T10:00:00Z"
    entry(after, 0)["source"]["url"] = "https://basketnews.com/news-1.html"
    entry(after, 0)["evidence"]["said"] = "Other words."
    after["sources"][1]["rows_read"] += 3

    assert verdict(tmp_path, INJURIES, after)["changed"] is False


def _without_basketnews(doc: dict) -> dict:
    """The list as a build that could not read BasketNews writes it: the source not read, no claims."""
    after = copy.deepcopy(doc)
    row = next(s for s in after["sources"] if s["name"] == "BasketNews")
    row.update(read=False, reason="timed out", rows_read=0, rows_skipped=0, updated=None)
    after["entries"] = [e for e in after["entries"] if e["source"]["name"] != "BasketNews"]
    return after


def test_players_of_a_source_not_read_this_time_are_left_out_of_the_comparison(tmp_path):
    result = verdict(tmp_path, INJURIES, _without_basketnews(INJURIES))

    assert result == {"changed": False, "summary": "No injury changes (BasketNews was not read; its players "
                                                   "were left out)"}


def test_a_player_who_moved_to_an_unread_sources_entry_is_left_out_but_others_still_count(tmp_path):
    after = _without_basketnews(INJURIES)
    other = next(e for e in after["entries"] if e["source"]["name"] != "BasketNews")
    other["status"] = "out" if other["status"] != "out" else "doubtful"

    result = verdict(tmp_path, INJURIES, after)

    assert result["changed"] is True
    assert result["summary"] == f"Injury changes for 1 player: {NAMES[other['player_code']]} (status)."


@pytest.mark.parametrize(
    "content, problem",
    [
        (None, "could not be read"),
        ("{not json", "is not valid JSON"),
        (json.dumps({"entries": []}), "does not match the injuries.json schema"),
    ],
)
def test_a_live_list_that_cannot_be_read_counts_as_changed_and_says_why(tmp_path, content, problem):
    live = tmp_path / "live.json"
    if content is not None:
        live.write_text(content, encoding="utf-8")

    result = injury_changes.verdict(built_folder(tmp_path, INJURIES), str(live))

    assert result["changed"] is True
    assert result["summary"].startswith("Injury refresh started: the live injury list could not be compared (")
    assert problem in result["summary"]


def test_a_list_that_was_not_built_is_no_change_and_says_why(tmp_path):
    empty = tmp_path / "empty"
    empty.mkdir()

    result = injury_changes.verdict(empty, live_file(tmp_path, INJURIES))

    assert result["changed"] is False
    assert result["summary"].startswith("No injury changes: the injury list was not built (")


# --- The command ----------------------------------------------------------------------------


class Live:
    """The live site's injury list: the address answers with its body, or raises its exception."""

    def __init__(self) -> None:
        self.body: str | Exception = json.dumps(INJURIES)
        self.asked: list[str] = []

    def request(self, method, url, **kwargs):
        self.asked.append(url)
        if url != injury_changes.LIVE_ADDRESS:
            raise AssertionError(f"asked an unexpected address: {url}")
        if isinstance(self.body, Exception):
            raise self.body
        response = requests.Response()
        response.status_code = 200
        response._content = self.body.encode()
        response.encoding = "utf-8"
        response.url = url
        return response


@pytest.fixture
def live(monkeypatch) -> Live:
    site = Live()
    monkeypatch.setattr(requests.Session, "request", site.request)
    monkeypatch.setattr(http.time, "sleep", lambda seconds: None)
    http._session = None
    return site


def run(capsys, *flags: str) -> tuple[int, str]:
    code = cli.main(["injury-changes", *flags])
    return code, capsys.readouterr().out


def test_the_command_reads_the_live_list_once_by_default_and_prints_one_json_object(live, capsys, tmp_path):
    after = copy.deepcopy(INJURIES)
    entry(after, 0)["status"] = "doubtful" if entry(after, 0)["status"] != "doubtful" else "out"

    code, out = run(capsys, "--built", str(built_folder(tmp_path, after)))

    assert code == 0
    assert len(out.strip().splitlines()) == 1
    assert json.loads(out)["changed"] is True
    assert live.asked == [injury_changes.LIVE_ADDRESS]


def test_the_command_counts_a_live_list_it_cannot_fetch_as_changed_and_exits_0(live, capsys, tmp_path):
    live.body = requests.ConnectionError("no route")

    code, out = run(capsys, "--built", str(built_folder(tmp_path, INJURIES)))

    assert code == 0
    assert json.loads(out)["changed"] is True
    assert "could not be fetched" in json.loads(out)["summary"]


def test_the_command_takes_a_local_live_file(capsys, tmp_path):
    code, out = run(capsys, "--built", str(built_folder(tmp_path, INJURIES)), "--live", live_file(tmp_path, INJURIES))

    assert (code, json.loads(out)) == (0, {"changed": False, "summary": "No injury changes"})
