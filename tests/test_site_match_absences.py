"""``matches.json``, per game and side: the club's absences when the game is its next one.

The rule is tested on the builder with ``Game`` objects and rows shaped as ``difficulty.json`` and
``injuries.json`` hold them, then the command is run on the captured season feed with the
committed injury files, as in ``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import copy

import pytest

import test_site_data
from elfantasy import match_pages
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_round_absences import back, injury
from test_site_match_header import written
from test_site_match_outlook import day, fixture, played, upcoming
from test_standings import SEASON_FEED

NAMES = {"M1": "Zoe Abel", "M2": "Ádám Bach", "M3": "adam Able", "M4": "Carl Diaz", "M5": "Eli Fox", "M6": "Gus Hale",
         "M7": "Hal Ink", "B1": "Ivan Jung"}


def build(entries: list[dict], *, updated_at: str | None = "2026-12-03T17:40:00Z") -> dict:
    """MAD hosts BAR in round 16 (game 2), MAD's next game; BAR plays OLY first (game 3), and game 1 is played."""
    games = [played(1, "MAD", "OLY", 80, 70, day(0)), upcoming(2, "MAD", "BAR", day(7), rnd=16),
             upcoming(3, "OLY", "BAR", day(5), rnd=16), upcoming(4, "BAR", "MAD", day(14), rnd=17)]
    clubs = {"MAD": [fixture(2, "BAR", True, None, rnd=16), fixture(4, "BAR", False, None, rnd=17)],
             "BAR": [fixture(3, "OLY", False, None, rnd=16), fixture(2, "MAD", False, None, rnd=16),
                     fixture(4, "MAD", True, None, rnd=17)],
             "OLY": [fixture(3, "BAR", True, None, rnd=16)]}
    injuries = {"updated_at": updated_at, "sources": [], "entries": entries}
    return match_pages.build([f"E2026-{g.game_code}" for g in games], games, difficulty_doc={"clubs": clubs},
                             injuries_doc=injuries, names=NAMES, display_name=str)


def test_a_club_has_its_entries_only_on_its_next_game():
    doc = build([injury("M1", "MAD", "out"), injury("B1", "BAR", "out")])["matches"]

    assert doc["E2026-2"]["home"]["absences"] == [{"player_code": "M1", "applies": {"kind": "round", "round": 16}}]
    # Game 2 is not Barcelona's next game: game 3 is.
    assert doc["E2026-2"]["away"]["absences"] is None
    assert doc["E2026-3"]["away"]["absences"] == [{"player_code": "B1", "applies": {"kind": "round", "round": 16}}]
    assert doc["E2026-4"]["home"]["absences"] is None and doc["E2026-4"]["away"]["absences"] is None
    # A final game is never a next game.
    assert doc["E2026-1"]["home"]["absences"] is None


def test_a_club_with_no_entries_on_its_next_game_has_an_empty_list():
    doc = build([injury("B1", "BAR", "out")])["matches"]

    assert doc["E2026-2"]["home"]["absences"] == []


def test_entries_are_by_status_then_name_a_to_z_without_case_or_accents():
    entries = [injury("M1", "MAD", "expected"), injury("M2", "MAD", "out"), injury("M3", "MAD", "out"),
               injury("M4", "MAD", "unknown"), injury("M5", "MAD", "gtd"), injury("M6", "MAD", "not_in_squad"),
               injury("M7", "MAD", "doubtful")]

    listed = build(entries)["matches"]["E2026-2"]["home"]["absences"]

    assert [e["player_code"] for e in listed] == ["M3", "M2", "M7", "M6", "M5", "M4", "M1"]


@pytest.mark.parametrize(
    "status, expected_return, applies",
    [
        ("out", back(season_over=True), {"kind": "season_over", "round": 16}),
        ("expected", back(season_over=True), {"kind": "season_over", "round": 16}),
        ("expected", back(round=16), {"kind": "expected", "round": 16}),
        ("expected", None, {"kind": "expected", "round": 16}),
        ("doubtful", back(round=18), {"kind": "round", "round": 16}),
        ("unknown", None, {"kind": "round", "round": 16}),
    ],
)
def test_which_round_it_applies_to_uses_this_games_round(status, expected_return, applies):
    listed = build([injury("M1", "MAD", status, expected_return)])["matches"]["E2026-2"]["home"]["absences"]

    assert listed == [{"player_code": "M1", "applies": applies}]


def test_a_player_not_in_players_json_is_left_out():
    assert build([injury("GHOST", "MAD", "out")])["matches"]["E2026-2"]["home"]["absences"] == []


@pytest.mark.parametrize("updated_at", ["2026-12-03T17:40:00Z", "2026-12-03", None])
def test_the_merged_lists_updated_time_is_kept_as_it_is(updated_at):
    assert build([], updated_at=updated_at)["updated_at"] == updated_at


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_lists_every_known_entry_of_each_club_on_its_next_game_only(season, tmp_path):
    doc = written(tmp_path)

    injuries = test_site_data.read(tmp_path, "injuries")
    known = {p["code"] for p in test_site_data.read(tmp_path, "players")["players"]}
    nexts = {club: f"E2026-{fixtures[0]['game_code']}"
             for club, fixtures in test_site_data.read(tmp_path, "difficulty")["clubs"].items() if fixtures}
    assert doc["updated_at"] == injuries["updated_at"]
    games = {g["id"]: g for g in test_site_data.read(tmp_path, "games")["games"]}
    # Offline here the injury list may be empty; when it has entries, some show on a match.
    assert any(match[side]["absences"] for match in doc["matches"].values() for side in ("home", "away")) \
        or not injuries["entries"]
    for gid, match in doc["matches"].items():
        game = games[gid]
        for side in ("home", "away"):
            club = game[side]
            listed = match[side]["absences"]
            if nexts.get(club) != gid:
                assert listed is None
                continue
            assert sorted(e["player_code"] for e in listed) == sorted(
                e["player_code"] for e in injuries["entries"] if e["club"] == club and e["player_code"] in known)
