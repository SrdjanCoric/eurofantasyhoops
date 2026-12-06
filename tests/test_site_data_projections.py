"""``elfantasy site-data`` writes ``member/projections.json``.

The command runs on the captured season feed through the package's own readers, as in
``test_site_data``, with the injury sources of ``test_site_data_injuries``: the committed real
BasketNews page and a flags file that rules a rostered player out. The file is checked against the
private report's own projection (``analyze.load`` with injuries, then ``analyze.project_round``).
Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from datetime import date, datetime, timezone
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import analyze, injury_list, overrides, projection_rounds, scrape
from test_injury_list import REPORT
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_injuries import DOWNLOADED, sources  # noqa: F401  (fixture)

SCHEMA = json.loads((test_site_data.SCHEMAS / "member" / "projections.schema.json").read_text(encoding="utf-8"))
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"
#: Daniel Theis, whom the flags file of ``sources`` rules out (chance 0).
THEIS = "004132"
#: Yam Madar, on no report page: only the manual entry a test writes rules him out.
MADAR = "011052"


def run(out: Path) -> dict:
    assert test_site_data.run(out) == 0
    return json.loads((out / "member" / "projections.json").read_text(encoding="utf-8"))


def report_state(monkeypatch) -> analyze.LeagueState:
    """The league state the private report projects from: injuries on, from the same sources."""
    monkeypatch.setattr(scrape, "fetch_injuries", lambda teams, ttl=None: scrape.parse_injuries(REPORT, teams))
    return analyze.load(with_injuries=True, with_preseason=False, read_only=True)


def test_the_command_writes_the_file_and_it_passes_the_schema(league, sources, tmp_path):
    doc = run(tmp_path / "out")

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    rostered = {p.code for p in analyze.load(with_injuries=False, with_preseason=False, read_only=True).players}
    listed = test_site_data.read(tmp_path / "out", "players")["players"]
    # A player who has left his club (players.json `left_club_on`) has no game to project.
    still = {p["code"] for p in listed if p["left_club_on"] is None}
    assert len(still) < len(listed)
    assert [p["code"] for p in doc["players"]] == sorted(rostered & still)
    assert doc["season"] == "E2026"
    assert 1 <= len(doc["rounds"]) <= 3
    assert all(len(p["rounds"]) == len(doc["rounds"]) for p in doc["players"])


def test_round_n_is_the_private_reports_projection_with_the_win_bonus(league, sources, monkeypatch, tmp_path):
    doc = run(tmp_path / "out")
    state = report_state(monkeypatch)
    expected = {
        p.player.code: projection_rounds.fantasy_points(p.projected_pir, p.win_probability)
        for p in analyze.project_round(state, with_preseason=False)
    }
    first = doc["rounds"][0]

    statuses = {p["code"]: p["status"] for p in doc["players"]}
    assert statuses[THEIS] == "out"
    numbers = 0
    for p in doc["players"]:
        entry = p["rounds"][0]
        assert entry["round"] == first
        if p["status"] == "out":
            assert (entry["points"], entry["minutes"]) == (None, None)
            assert entry["reason"] in ("out", "played", "no_game")
        elif entry["points"] is not None:
            numbers += 1
            assert entry["points"] == expected[p["code"]], p["code"]
    assert numbers > 20


def test_the_projection_state_is_the_one_load_with_injuries_gives(league, sources, monkeypatch):
    sources["manual"].write_text(json.dumps({"injuries": [{
        "player": "Yam Madar", "club": "TEL", "status": "out", "round": "Round 16-17",
        "until": "2099-01-01", "source": "club statement (4 Dec)", "source_url": "https://example.org/madar",
        "checked": "2026-12-04",
    }]}), encoding="utf-8")
    today = date(2026, 12, 4)
    inputs = injury_list.load_inputs(overrides.INJURIES, overrides.GAME_INJURIES, ttl=None, today=today)

    built = projection_rounds.loaded_injuries(
        analyze.load(with_injuries=False, with_preseason=False, read_only=True), inputs)
    loaded = report_state(monkeypatch)

    assert built.injuries == loaded.injuries
    assert built._injury_index == loaded._injury_index
    assert built.excused == loaded.excused
    assert {built._injury_index[c].status.value for c in (THEIS, MADAR)} == {"out"}


def test_unread_injury_sources_leave_nobody_out(league):
    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)

    built = projection_rounds.loaded_injuries(state, test_site_data.NO_INJURY_SOURCES)

    assert built.injuries == [] and built._injury_index == {}


def test_a_flags_file_the_injury_list_cannot_read_adds_no_one(league):
    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)
    broken = dataclasses.replace(test_site_data.NO_INJURY_SOURCES, flags={"players": [{"player": "Daniel Theis"}]})

    assert projection_rounds.loaded_injuries(state, broken)._injury_index == {}


def test_the_export_changes_no_file_in_the_repository(league, sources, tmp_path):
    before = snapshot(test_site_data.REPO)

    run(tmp_path / "out")

    assert snapshot(test_site_data.REPO) == before


def _entry(**changes) -> dict:
    return {"round": 16, "opponent": "BAR", "home": True, "difficulty": 3, "points": 12.3, "minutes": 21.4,
            "reason": None} | changes


def _doc() -> dict:
    return {"season": "E2026", "rounds": [16, 17, 18], "players": [{
        "code": "000001", "status": "available", "last5_points": 11.2, "last5_minutes": 20.0, "total": 12.3,
        "rounds_with_number": 1,
        "rounds": [_entry(), _entry(round=17, points=None, minutes=None, reason="unknown"),
                   _entry(round=18, opponent=None, home=None, difficulty=None, points=None, minutes=None,
                          reason="no_game")],
    }]}


def test_a_well_formed_file_passes_the_schema():
    jsonschema.Draft202012Validator(SCHEMA).validate(_doc())


@pytest.mark.parametrize("edit", [
    lambda d: d.update(extra=1),
    lambda d: d.pop("rounds"),
    lambda d: d.update(rounds=[1, 2, 3, 4]),
    lambda d: d["players"][0].update(extra=1),
    lambda d: d["players"][0].pop("total"),
    lambda d: d["players"][0].update(status="gtd"),
    lambda d: d["players"][0].update(rounds_with_number=-1),
    lambda d: d["players"][0]["rounds"][0].update(extra=1),
    lambda d: d["players"][0]["rounds"][0].update(reason="injured"),
    lambda d: d["players"][0]["rounds"][0].update(difficulty=6),
    lambda d: d["players"][0]["rounds"][0].pop("minutes"),
    lambda d: d["players"][0].update(rounds=[_entry()] * 4),
])
def test_the_projections_schema_is_strict(edit):
    doc = _doc()
    edit(doc)

    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)


def test_the_committed_sample_passes_the_schema_and_covers_the_sample_players():
    doc = json.loads((SAMPLE / "member" / "projections.json").read_text(encoding="utf-8"))
    players = {p["code"] for p in json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    codes = [p["code"] for p in doc["players"]]
    assert codes == sorted(codes) and set(codes) <= players and len(codes) > 200
    assert len(doc["rounds"]) == 3
    assert any(p["total"] is not None for p in doc["players"])
