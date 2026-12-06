"""``elfantasy site-data`` writes ``standings.json``.

The command runs on the season's whole captured games feed (``samples/E2026-games-season.json``)
through the package's own readers, as in ``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json
from fractions import Fraction

import jsonschema
import pytest

import test_site_data
from elfantasy import api, standings
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "standings.schema.json").read_text(encoding="utf-8"))


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_writes_standings_that_pass_the_schema_with_every_club_once_per_table(season, tmp_path):
    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "standings")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    clubs = sorted(c["code"] for c in test_site_data.read(tmp_path, "clubs")["clubs"])
    games = test_site_data.read(tmp_path, "games")["games"]
    assert len(clubs) == 20
    for which in ("all", "home", "away"):
        table = doc["tables"][which]
        assert sorted(r["club"] for r in table) == clubs, which
        if which == "all":
            assert [r["position"] for r in table] == list(range(1, 21)), which
        else:
            # Home or away: clubs level on win share share the place of the first of them.
            share = {r["club"]: Fraction(r["wins"], r["wins"] + r["losses"] or 1) for r in table}
            assert [r["position"] for r in table] == [
                1 + sum(1 for v in share.values() if v > share[r["club"]]) for r in table
            ], which
    played = [g for g in games if g["played"] and g["phase"] == "RS"]
    assert doc["after_round"] == max(g["round"] for g in played) == 15
    for row in doc["tables"]["all"]:
        mine = [g for g in played if row["club"] in (g["home"], g["away"])]
        won = sum((g["home_score"] > g["away_score"]) == (g["home"] == row["club"]) for g in mine)
        assert (row["wins"], row["losses"]) == (won, len(mine) - won), row["club"]
    wins = [r["wins"] for r in doc["tables"]["all"]]
    assert wins == sorted(wins, reverse=True)


def test_before_the_first_game_every_club_is_listed_with_zeros_in_short_name_order(season, tmp_path):
    for row in season.feed["games"]["data"]:
        row["played"] = False

    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "standings")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    names = {c["code"]: c["short_name"] for c in test_site_data.read(tmp_path, "clubs")["clubs"]}
    assert doc["after_round"] is None
    for which in ("all", "home", "away"):
        table = doc["tables"][which]
        assert [names[r["club"]] for r in table] == sorted(names.values(), key=str.casefold)
        assert all((r["wins"], r["losses"], r["pct"], r["form"]) == (0, 0, None, []) for r in table)


def _sample_doc() -> dict:
    return standings.build([], {"MAD": "Real Madrid"})


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda d: d.update(extra=1), "$"),
        (lambda d: d["tables"].pop("home"), "$.tables"),
        (lambda d: d["tables"]["all"][0].pop("streak"), "$.tables.all[0]"),
        (lambda d: d["tables"]["all"][0].update(form=["D"]), "$.tables.all[0].form[0]"),
        (lambda d: d["tables"]["home"][0].update(streak=None), "$.tables.home[0]"),
        (lambda d: d["tables"]["all"][0].update(home_record={"wins": 1}), "$.tables.all[0].home_record"),
        (lambda d: d["tables"]["all"][0].update(streak={"result": "W"}), "$.tables.all[0].streak"),
        (lambda d: d["tables"]["all"][0].update(pct="0.500"), "$.tables.all[0].pct"),
    ],
)
def test_the_standings_schema_is_strict(edit, where):
    doc = _sample_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert errors and {e.json_path for e in errors} == {where}


def test_the_committed_sample_standings_match_the_sample_season(monkeypatch):
    sample = test_site_data.REPO / "web" / "sample-data"
    committed = json.loads((sample / "standings.json").read_text(encoding="utf-8"))
    clubs = json.loads((sample / "clubs.json").read_text(encoding="utf-8"))["clubs"]
    monkeypatch.setattr(api, "get_json", lambda url, params=None, **kw: SEASON_FEED if not (params or {}).get("offset") else {"data": [], "total": 0})

    expected = standings.build(api.get_games("E2026"), {c["code"]: c["short_name"] for c in clubs})

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    assert committed == expected


def test_a_standings_file_that_breaks_its_schema_is_refused_and_nothing_is_written(season, monkeypatch, tmp_path, capsys):
    real = standings.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        doc["tables"]["all"][0]["wins"] = "11"
        return doc

    monkeypatch.setattr(standings, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "standings.json $.tables.all[0].wins" in said
