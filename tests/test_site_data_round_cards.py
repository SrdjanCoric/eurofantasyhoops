"""``elfantasy site-data`` writes ``round-cards.json``.

The command runs on the season's whole captured games feed (``samples/E2026-games-season.json``)
through the package's own readers, with box-score lines for rostered sample players, as in
``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import round_cards
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "round-cards.schema.json").read_text(encoding="utf-8"))

ABASS, LONATI, BALDWIN = "003527", "012113", "012597"


def played(code: str, name: str, club: str, rnd: int, pir: float, **numbers: float):
    line = test_site_data.line(code, name, club, 1000 + rnd, rnd)
    return dataclasses.replace(line, pir=pir, **numbers)


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_writes_round_cards_that_pass_the_schema_with_the_picks(season, tmp_path):
    # In the captured feed round 14 is complete and round 15 is in progress (7 of 10 played).
    season.lines = (
        [played(ABASS, "ABASS, AWUDU", "VIR", r, 20) for r in range(6, 15)]
        + [played(LONATI, "LONATI, ACHILLE", "VIR", 14, 30, points=21, rebounds=6, assists=4)]
        + [played(LONATI, "LONATI, ACHILLE", "VIR", 15, 60)]
        + [played(BALDWIN, "BALDWIN, KAMAR", "TEL", r, pir) for r, pir in zip(range(10, 15), [2, 2, 2, 2, 25])]
    )

    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "round-cards")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc == {
        "round": 14,
        "player_of_round": {"player_code": LONATI, "pir": 30},
        "top": [
            {"player_code": LONATI, "rank": 1, "pir": 30, "points": 21, "rebounds": 6, "assists": 4},
            {"player_code": BALDWIN, "rank": 2, "pir": 25, "points": 4, "rebounds": 2, "assists": 1},
            {"player_code": ABASS, "rank": 3, "pir": 20, "points": 4, "rebounds": 2, "assists": 1},
        ],
        "surprise": {"player_code": BALDWIN, "pir": 25, "season_avg": 6.6, "delta": 18.4, "min_games": 5},
        "season_best": {"player_code": ABASS, "pir_avg": 20.0, "games": 9, "min_games": 8},
    }
    players = {p["code"] for p in test_site_data.read(tmp_path, "players")["players"]}
    assert {ABASS, LONATI, BALDWIN} <= players


def test_before_the_first_game_every_pick_is_empty(season, tmp_path):
    for row in season.feed["games"]["data"]:
        row["played"] = False

    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "round-cards")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc == {"round": None, "player_of_round": None, "top": [], "surprise": None, "season_best": None}


def _full_doc() -> dict:
    return {
        "round": 3,
        "player_of_round": {"player_code": "A", "pir": 30},
        "top": [{"player_code": "A", "rank": 1, "pir": 30, "points": 20, "rebounds": 5, "assists": 2}],
        "surprise": {"player_code": "A", "pir": 30, "season_avg": 10.0, "delta": 20.0, "min_games": 5},
        "season_best": {"player_code": "A", "pir_avg": 20.0, "games": 8, "min_games": 8},
    }


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda d: d.update(extra=1), "$"),
        (lambda d: d.pop("surprise"), "$"),
        (lambda d: d.update(round="3"), "$.round"),
        (lambda d: d["player_of_round"].update(pir=30.5), "$.player_of_round"),
        (lambda d: d["top"][0].pop("assists"), "$.top[0]"),
        (lambda d: d["top"][0].update(points=20.0 + 0.5), "$.top[0].points"),
        (lambda d: d["top"][0].update(rank=0), "$.top[0].rank"),
        (lambda d: d["surprise"].update(delta="20"), "$.surprise"),
        (lambda d: d["season_best"].update(games=None), "$.season_best"),
        (lambda d: d["season_best"].update(extra=1), "$.season_best"),
    ],
)
def test_the_round_cards_schema_is_strict(edit, where):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert errors and {e.json_path for e in errors} == {where}


def test_the_committed_sample_round_cards_fit_the_sample_games_and_players():
    sample = test_site_data.REPO / "web" / "sample-data"
    committed = json.loads((sample / "round-cards.json").read_text(encoding="utf-8"))
    games = json.loads((sample / "games.json").read_text(encoding="utf-8"))["games"]
    players = {p["code"] for p in json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    assert committed["round"] == round_cards.last_completed_round(games)
    picks = [committed["player_of_round"], *committed["top"], committed["surprise"], committed["season_best"]]
    assert all(pick is not None for pick in picks)
    assert {pick["player_code"] for pick in picks} <= players
    assert len(committed["top"]) >= 5 and committed["top"][4]["rank"] <= 5
    assert committed["player_of_round"]["player_code"] == committed["top"][0]["player_code"]


def test_a_round_cards_file_that_breaks_its_schema_is_refused_and_nothing_is_written(season, monkeypatch, tmp_path, capsys):
    real = round_cards.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        doc["round"] = "15"
        return doc

    monkeypatch.setattr(round_cards, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "round-cards.json $.round" in said
