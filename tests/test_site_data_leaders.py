"""``elfantasy site-data`` writes ``leaders.json``.

The command runs on the captured season feed through the package's own readers, with box-score
lines for rostered sample players, as in ``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import leaders
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "leaders.schema.json").read_text(encoding="utf-8"))
KEYS = ["pir", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "min", "fpt"]

ABASS, LONATI, BALDWIN = "003527", "012113", "012597"


def played(code: str, name: str, club: str, rnd: int, **numbers: float):
    line = test_site_data.line(code, name, club, 1000 + rnd, rnd)
    return dataclasses.replace(line, **numbers)


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_writes_leaders_that_pass_the_schema_and_changes_no_tracked_file(season, tmp_path):
    season.lines = (
        [played(ABASS, "ABASS, AWUDU", "VIR", r, rebounds=6, offensive_rebounds=2, defensive_rebounds=4) for r in range(1, 7)]
        + [played(LONATI, "LONATI, ACHILLE", "VIR", r, rebounds=9, offensive_rebounds=3, defensive_rebounds=6) for r in range(1, 6)]
        + [played(BALDWIN, "BALDWIN, KAMAR", "TEL", r, rebounds=20) for r in range(1, 5)]
    )
    before = snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert snapshot(test_site_data.REPO) == before
    doc = test_site_data.read(tmp_path / "out", "leaders")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc["min_games"] == 5
    assert list(doc["stats"]) == KEYS
    assert doc["stats"]["reb"] == [
        {"player_code": LONATI, "value": 9.0, "games": 5},
        {"player_code": ABASS, "value": 6.0, "games": 6},
    ]
    assert doc["stats"]["oreb"][0] == {"player_code": LONATI, "value": 3.0, "games": 5}
    assert doc["stats"]["fpt"] == [
        {"player_code": ABASS, "value": 5.5, "games": 6},
        {"player_code": LONATI, "value": 5.5, "games": 5},
    ]


def test_with_no_game_played_every_list_is_empty(season, tmp_path):
    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "leaders")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc == {"min_games": 5, "stats": {key: [] for key in KEYS}}


def _full_doc() -> dict:
    return {
        "min_games": 5,
        "stats": {key: [{"player_code": "A", "value": 8.9, "games": 12}] for key in KEYS},
    }


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda d: d.update(extra=1), "$"),
        (lambda d: d.pop("min_games"), "$"),
        (lambda d: d.update(min_games=5.5), "$.min_games"),
        (lambda d: d["stats"].pop("fpt"), "$.stats"),
        (lambda d: d["stats"].update(tov=[]), "$.stats"),
        (lambda d: d["stats"].update(reb=d["stats"]["reb"] * 6), "$.stats.reb"),
        (lambda d: d["stats"]["reb"][0].pop("games"), "$.stats.reb[0]"),
        (lambda d: d["stats"]["reb"][0].update(extra=1), "$.stats.reb[0]"),
        (lambda d: d["stats"]["reb"][0].update(value="8.9"), "$.stats.reb[0].value"),
        (lambda d: d["stats"]["reb"][0].update(games=0), "$.stats.reb[0].games"),
        (lambda d: d["stats"]["reb"][0].update(player_code=""), "$.stats.reb[0].player_code"),
    ],
)
def test_the_leaders_schema_is_strict(edit, where):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert errors and {e.json_path for e in errors} == {where}


def test_the_committed_sample_leaders_name_sample_players_in_order():
    sample = test_site_data.REPO / "web" / "sample-data"
    committed = json.loads((sample / "leaders.json").read_text(encoding="utf-8"))
    players = {p["code"] for p in json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    assert list(committed["stats"]) == KEYS
    for rows in committed["stats"].values():
        assert len(rows) == 5
        assert {r["player_code"] for r in rows} <= players
        assert [r["value"] for r in rows] == sorted((r["value"] for r in rows), reverse=True)
        assert all(r["games"] >= committed["min_games"] for r in rows)


def test_a_leaders_file_that_breaks_its_schema_is_refused_and_nothing_is_written(season, monkeypatch, tmp_path, capsys):
    real = leaders.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        doc["min_games"] = "5"
        return doc

    monkeypatch.setattr(leaders, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "leaders.json $.min_games" in said
