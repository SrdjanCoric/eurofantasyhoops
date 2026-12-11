"""``round-preview.json`` ``absences``: each club of the preview round with its players on the injury list.

The rule is tested on the builder with rows shaped as ``games.json``, ``players.json`` and
``injuries.json`` hold them, then the command is run on the captured season feed with the
committed manual injury file's shape, as in ``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import round_preview
from test_difficulty import game, player
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "round-preview.schema.json").read_text(encoding="utf-8"))
NAMES = {"MAD": "Real Madrid", "BAR": "Barcelona", "ASV": "ASVEL", "OLY": "Olympiacos", "ZAL": "Zalgiris", "PAN": "Panathinaikos"}
STANDINGS = {"after_round": None, "tables": {"all": [], "home": [], "away": []}}


def injury(code: str, club: str, status: str, expected_return: dict | None = None) -> dict:
    """An entry as ``injuries.json`` holds it."""
    return {
        "player_code": code, "club": club, "status": status, "note": "Listed.", "rounds": [9],
        "open_ended": expected_return is None, "reason": "injury", "injury_type": None,
        "expected_return": expected_return, "source": {"name": "Manual", "url": None, "kind": "report"},
        "updated": "2026-12-04T00:00:00Z",
    }


def back(*, round: int | None = None, date: str | None = None, season_over: bool = False) -> dict:
    return {"round": round, "date": date, "season_over": season_over}


def absences(entries: list[dict], players: list[dict], *, played: bool = False) -> list[dict]:
    """The absences of round 9, in which MAD hosts BAR and ASV hosts OLY; ZAL and PAN do not play."""
    games = [
        game(1, 8, "ZAL", "PAN", played=True),
        game(2, 9, "MAD", "BAR", played=played),
        game(3, 9, "ASV", "OLY"),
    ]
    doc = round_preview.build(games, {}, {}, NAMES, {"clubs": {}}, standings=STANDINGS,
                              injuries={"updated_at": None, "sources": [], "entries": entries}, players=players, done=set())
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc["absences"]


def named(code: str, club: str, name: str) -> dict:
    return {**player(code, "Guard", club), "name": name}


def test_every_club_of_the_round_has_a_card_most_listed_first_then_by_name_and_empty_clubs_last():
    players = [named(c, club, c) for c, club in [("M1", "MAD"), ("M2", "MAD"), ("B1", "BAR"), ("B2", "BAR"),
                                                ("O1", "OLY"), ("Z1", "ZAL")]]
    entries = [injury("M1", "MAD", "out"), injury("M2", "MAD", "doubtful"), injury("B1", "BAR", "unknown"),
               injury("B2", "BAR", "not_in_squad"), injury("O1", "OLY", "gtd"), injury("Z1", "ZAL", "out")]

    cards = absences(entries, players)

    assert [(c["club"], len(c["players"])) for c in cards] == [("BAR", 2), ("MAD", 2), ("OLY", 1), ("ASV", 0)]


def test_players_in_a_card_go_by_status_most_serious_first_then_name_a_to_z():
    statuses = ["expected", "unknown", "gtd", "not_in_squad", "doubtful", "out"]
    players = [named(f"P{i}", "MAD", f"Name {i}") for i in range(len(statuses))]
    players += [named("ZOE", "MAD", "Zoë Adams"), named("ABE", "MAD", "abe Brown")]
    entries = [injury(f"P{i}", "MAD", s) for i, s in enumerate(statuses)]
    entries += [injury("ZOE", "MAD", "out"), injury("ABE", "MAD", "out")]

    mad = absences(entries, players)[0]

    assert [(p["player_code"], p["status"]) for p in mad["players"]] == [
        ("ABE", "out"), ("P5", "out"), ("ZOE", "out"), ("P4", "doubtful"), ("P3", "not_in_squad"),
        ("P2", "gtd"), ("P1", "unknown"), ("P0", "expected"),
    ]


@pytest.mark.parametrize(
    "status, expected_return, applies",
    [
        ("out", back(season_over=True), "season_over"),
        ("expected", back(season_over=True), "season_over"),
        ("expected", back(round=9), "expected"),
        ("expected", None, "expected"),
        ("out", back(round=12), "round"),
        ("out", None, "round"),
        ("doubtful", back(date="2026-12-20"), "round"),
        ("not_in_squad", None, "round"),
    ],
)
def test_the_round_a_status_applies_to_follows_the_first_matching_row(status, expected_return, applies):
    entries = [injury("P1", "MAD", status, expected_return)]

    mad = absences(entries, [named("P1", "MAD", "One")])[0]

    assert mad == {"club": "MAD", "players": [{"player_code": "P1", "status": status, "applies": applies}]}


def test_a_listed_player_not_in_players_json_is_left_out():
    cards = absences([injury("GHOST", "MAD", "out")], [])

    assert all(c["players"] == [] for c in cards)


def test_with_no_preview_round_there_are_no_cards():
    assert absences([injury("P1", "MAD", "out")], [named("P1", "MAD", "One")], played=True) == []
    games = [game(1, 8, "ZAL", "PAN", played=True)]
    doc = round_preview.build(games, {}, {}, NAMES, {"clubs": {}}, standings=STANDINGS,
                              injuries={"updated_at": None, "sources": [], "entries": [injury("P1", "ZAL", "out")]},
                              players=[named("P1", "ZAL", "One")], done=set())

    assert doc == {"round": None, "games": [], "difficulty": [], "key_games": [], "absences": []}


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_gives_one_card_per_club_of_the_round_holding_each_listed_player_once(season, tmp_path):
    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "round-preview")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    playing = {g[side] for g in doc["games"] for side in ("home", "away")}
    assert sorted(c["club"] for c in doc["absences"]) == sorted(playing)
    known = {p["code"] for p in test_site_data.read(tmp_path, "players")["players"]}
    listed = [(e["club"], e["player_code"]) for e in test_site_data.read(tmp_path, "injuries")["entries"]
              if e["club"] in playing and e["player_code"] in known]
    assert sorted((c["club"], p["player_code"]) for c in doc["absences"] for p in c["players"]) == sorted(listed)
