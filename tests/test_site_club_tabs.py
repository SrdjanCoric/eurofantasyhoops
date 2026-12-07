"""``club-pages.json``: each club's place in the table, its season point difference and its injury entries.

The place and the point difference are checked against ``standings.json`` from the same run, on the
season's whole captured games feed as in ``test_site_club_profile``. The injury rules are tested on
the builder with entries shaped as ``injuries.json`` holds them, then the command's output is
checked against its own ``injuries.json``. Nothing reaches the network.
"""

from __future__ import annotations

import json

import jsonschema
import pytest

import test_site_data
from elfantasy import club_pages, injury_list
from elfantasy.injury_page import _as_game
from test_site_club_profile import SCHEMA, home_games, season, written  # noqa: F401  (fixture)
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_round_absences import back, injury

WEB_SAMPLE = test_site_data.REPO / "web" / "sample-data"


def sample(name: str) -> dict:
    return json.loads((WEB_SAMPLE / f"{name}.json").read_text(encoding="utf-8"))


# --- Place -----------------------------------------------------------------------------


def test_each_clubs_place_is_its_row_in_the_all_games_standings(season, tmp_path):
    clubs = written(tmp_path)["clubs"]
    table = test_site_data.read(tmp_path, "standings")["tables"]["all"]

    assert {code: club["place"] for code, club in clubs.items()} == {r["club"]: r["position"] for r in table}
    assert clubs["BAS"]["place"] == 20


def test_before_the_first_regular_season_game_no_club_has_a_place(season, tmp_path):
    for game in season.feed["games"]["data"]:
        if game["phaseType"]["code"] == "RS":
            game["played"] = False

    clubs = written(tmp_path)["clubs"]

    assert all(c["place"] is None for c in clubs.values())


def test_a_club_with_no_standings_row_has_no_place():
    standings = {"after_round": 3, "tables": {"all": [{"club": "MAD", "position": 1, "wins": 1, "losses": 0}]}}

    assert club_pages.place("MAD", standings) == 1
    assert club_pages.place("BAS", standings) is None


# --- Point difference ------------------------------------------------------------------


def test_the_point_difference_totals_the_standings_scores_of_the_regular_season(season, tmp_path):
    clubs = written(tmp_path)["clubs"]
    totals: dict[str, int] = {}
    for g in season.feed["games"]["data"]:
        if not g["played"] or g["phaseType"]["code"] != "RS":
            continue
        home, away = g["local"], g["road"]
        diff = home["standingsScore"] - away["standingsScore"]
        totals[home["club"]["code"]] = totals.get(home["club"]["code"], 0) + diff
        totals[away["club"]["code"]] = totals.get(away["club"]["code"], 0) - diff

    assert totals
    for code, total in totals.items():
        assert clubs[code]["point_difference"] == total
        assert isinstance(clubs[code]["point_difference"], int)


def test_the_point_difference_leaves_overtime_and_other_phases_out(season, tmp_path):
    before = written(tmp_path)["clubs"]["BAS"]["point_difference"]
    lost = next(g for g in home_games(season, "BAS") if g["local"]["score"] < g["road"]["score"])
    # Level after regulation, lost in overtime by four: the standings score counts it as level.
    old = lost["local"]["standingsScore"] - lost["road"]["standingsScore"]
    lost["local"]["standingsScore"] = lost["road"]["standingsScore"] = 80
    lost["local"]["score"], lost["road"]["score"] = 84, 88
    other = next(g for g in home_games(season, "BAS") if g is not lost)
    other_diff = other["local"]["standingsScore"] - other["road"]["standingsScore"]
    other["phaseType"]["code"] = "PO"

    after = written(tmp_path)["clubs"]["BAS"]["point_difference"]

    assert after == before - old - other_diff


def test_with_no_regular_season_game_played_the_point_difference_is_zero(season, tmp_path):
    for game in season.feed["games"]["data"]:
        game["played"] = False

    assert all(c["point_difference"] == 0 for c in written(tmp_path)["clubs"].values())


# --- Injury entries --------------------------------------------------------------------


def listed(entries: list[dict], names: dict[str, str], next_round: int | None = 15, club: str = "MAD") -> list[dict]:
    return club_pages.injuries(club, {"updated_at": None, "sources": [], "entries": entries}, next_round, names)


def test_the_entries_are_the_clubs_own_by_status_then_name_a_to_z():
    statuses = ["expected", "unknown", "gtd", "not_in_squad", "doubtful", "out"]
    names = {f"P{i}": f"Name {i}" for i in range(len(statuses))} | {"ZOE": "Zoë Adams", "ABE": "abe Brown", "B1": "Other"}
    entries = [injury(f"P{i}", "MAD", s) for i, s in enumerate(statuses)]
    entries += [injury("ZOE", "MAD", "out"), injury("ABE", "MAD", "out"), injury("B1", "BAR", "out")]

    rows = listed(entries, names)

    assert [r["player_code"] for r in rows] == ["ABE", "P5", "ZOE", "P4", "P3", "P2", "P1", "P0"]


@pytest.mark.parametrize(
    "status, expected_return, applies",
    [
        ("out", back(season_over=True), {"kind": "season_over", "round": 15}),
        ("expected", back(season_over=True), {"kind": "season_over", "round": 15}),
        ("expected", back(round=16), {"kind": "expected", "round": 15}),
        ("expected", None, {"kind": "expected", "round": 15}),
        ("out", back(round=18), {"kind": "round", "round": 15}),
        ("out", None, {"kind": "round", "round": 15}),
        ("doubtful", back(date="2026-12-20"), {"kind": "round", "round": 15}),
        ("not_in_squad", None, {"kind": "round", "round": 15}),
        ("unknown", None, {"kind": "round", "round": 15}),
    ],
)
def test_which_round_it_applies_to_follows_the_first_matching_row(status, expected_return, applies):
    rows = listed([injury("P1", "MAD", status, expected_return)], {"P1": "One"})

    assert rows == [{"player_code": "P1", "applies": applies}]


@pytest.mark.parametrize("expected_return", [back(season_over=True), None])
def test_a_club_with_no_game_left_has_no_applies_to_text(expected_return):
    rows = listed([injury("P1", "MAD", "out", expected_return)], {"P1": "One"}, next_round=None)

    assert rows == [{"player_code": "P1", "applies": None}]


def test_a_listed_player_not_in_players_json_is_left_out():
    assert listed([injury("GHOST", "MAD", "out")], {}) == []


def test_the_command_lists_each_clubs_entries_with_its_next_round(season, tmp_path):
    clubs = written(tmp_path)["clubs"]
    entries = test_site_data.read(tmp_path, "injuries")["entries"]
    games = [_as_game(g) for g in test_site_data.read(tmp_path, "games")["games"]]
    rounds = injury_list.next_rounds(games)
    known = {p["code"] for p in test_site_data.read(tmp_path, "players")["players"]}

    for code, club in clubs.items():
        own = sorted(e["player_code"] for e in entries if e["club"] == code and e["player_code"] in known)
        assert sorted(r["player_code"] for r in club["injuries"]) == own
        n = rounds[code]
        assert all(r["applies"]["kind"] in ("season_over", "expected", "round") and r["applies"]["round"] == n
                   for r in club["injuries"])


# --- Schema and the committed sample ---------------------------------------------------


@pytest.mark.parametrize(
    "edit",
    [
        lambda d: d["clubs"]["BAS"].pop("place"),
        lambda d: d["clubs"]["BAS"].update(place=0),
        lambda d: d["clubs"]["BAS"].update(point_difference=1.5),
        lambda d: d["clubs"]["BAS"].pop("injuries"),
        lambda d: d["clubs"]["BAS"].update(injuries=[{"player_code": "X", "applies": "Applies to R1", "status": "out"}]),
        lambda d: d["clubs"]["BAS"].update(injuries=[{"player_code": "X"}]),
    ],
)
def test_the_new_fields_are_strict(season, tmp_path, edit):
    doc = written(tmp_path)
    edit(doc)

    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)


def test_the_committed_sample_agrees_with_its_standings_and_injury_list():
    pages = sample("club-pages")["clubs"]
    table = sample("standings")["tables"]["all"]
    entries = sample("injuries")["entries"]
    players = {p["code"] for p in sample("players")["players"]}
    rounds = injury_list.next_rounds([_as_game(g) for g in sample("games")["games"]])
    jsonschema.Draft202012Validator(SCHEMA).validate({"clubs": pages})

    for row in table:
        club = pages[row["club"]]
        assert club["place"] == row["position"]
    for code, club in pages.items():
        own = {e["player_code"] for e in entries if e["club"] == code and e["player_code"] in players}
        assert {r["player_code"] for r in club["injuries"]} == own
        assert all(r["applies"]["kind"] in ("season_over", "expected", "round") and r["applies"]["round"] == rounds[code]
                   for r in club["injuries"])
