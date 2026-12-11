"""``round-preview.json`` ``key_games``: the three best places among the preview round's games,
plus any game level with the third.

First the games where both clubs are in places 1 to 8 of the standings, then every other game; each
group by expected margin, smallest first; ties by earlier tip-off, then the home club's short name.
The rule is tested on the builder with rows shaped as ``games.json``, ``difficulty.json`` and
``standings.json`` hold them, then the command is run on the captured season feed, as in
``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import round_preview
from test_difficulty import game
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "round-preview.schema.json").read_text(encoding="utf-8"))
CLUBS = ["ASV", "BAR", "BAS", "DUB", "HTA", "IST", "MAD", "MIL", "MUN", "OLY", "PAN", "PAR"]
NAMES = {code: f"Club {code}" for code in CLUBS}


def standings(order: list[str], unplayed: tuple[str, ...] = ()) -> dict:
    """``standings.json`` with the clubs in ``order``; a club in ``unplayed`` has played no game."""
    row = lambda club, i: {  # noqa: E731
        "club": club, "position": i, "wins": 0 if club in unplayed else 5, "losses": 0 if club in unplayed else 3,
        "pct": None if club in unplayed else 0.625, "form": [], "home_record": {"wins": 0, "losses": 0},
        "away_record": {"wins": 0, "losses": 0}, "points_for_avg": None, "points_against_avg": None,
        "diff_avg": None, "streak": None,
    }
    return {"after_round": 8, "tables": {"all": [row(c, i) for i, c in enumerate(order, 1)], "home": [], "away": []}}


def key_games(fixtures: list[tuple[int, str, str, str | None, float | None]], order: list[str] = CLUBS,
              unplayed: tuple[str, ...] = ()) -> list[dict]:
    """The key games of round 9 made of ``fixtures``: (game code, home, away, tip-off, home margin or None)."""
    games = [game(1, 8, "ASV", "BAR", played=True)]
    difficulty = {"clubs": {}}
    for code, home, away, date, margin in fixtures:
        games.append(game(code, 9, home, away, date))
        if margin is not None:
            for club, sign in ((home, 1), (away, -1)):
                difficulty["clubs"].setdefault(club, []).append(
                    {"game_code": code, "team": {"level": 3, "win_chance": 0.5, "expected_margin": sign * margin}})
    doc = round_preview.build(games, {}, {}, NAMES, difficulty, standings=standings(order, unplayed),
                              injuries={"updated_at": None, "sources": [], "entries": []}, players=[], done=set())
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc["key_games"]


def test_both_in_the_top_eight_come_first_then_the_rest_each_by_smallest_margin_three_places():
    # Places 1-8: ASV BAR BAS DUB HTA IST MAD MIL; 9-12: MUN OLY PAN PAR.
    rows = key_games([
        (1, "ASV", "BAR", "2026-12-10T18:00:00Z", 7.25),  # top eight, 7.3
        (2, "BAS", "DUB", "2026-12-10T18:00:00Z", -2.0),  # top eight, 2.0
        (3, "HTA", "MUN", "2026-12-10T18:00:00Z", 0.3),  # one of them ninth
        (4, "PAN", "PAR", "2026-12-10T18:00:00Z", 1.0),
        (5, "OLY", "IST", "2026-12-10T18:00:00Z", -0.04),
    ])

    assert rows == [
        {"id": "E2026-2", "top_eight": True, "expected_margin": 2.0},
        {"id": "E2026-1", "top_eight": True, "expected_margin": 7.3},
        {"id": "E2026-5", "top_eight": False, "expected_margin": 0.0},
    ]


def test_with_fewer_than_three_top_eight_games_the_closest_others_fill_in():
    rows = key_games([
        (1, "ASV", "MUN", "2026-12-10T18:00:00Z", 9.0),
        (2, "OLY", "PAN", "2026-12-10T18:00:00Z", 4.0),
    ])

    assert [r["id"] for r in rows] == ["E2026-2", "E2026-1"]


def test_equal_margins_go_by_earlier_tipoff_then_home_short_name_with_no_tipoff_last():
    rows = key_games([
        (1, "MUN", "OLY", None, 3.0),
        (2, "PAR", "PAN", "2026-12-10T19:00:00Z", -3.0),
        (3, "PAN", "MUN", "2026-12-10T18:00:00Z", 3.04),  # shows 3.0 as well
        (4, "OLY", "PAR", "2026-12-10T19:00:00Z", 3.0),
        (5, "ASV", "MUN", "2026-12-10T18:00:00Z", 4.0),
    ])

    # All four at 3.0 are level in first place, so all four are key games; 4.0 is fifth and left off.
    assert [r["id"] for r in rows] == ["E2026-3", "E2026-4", "E2026-2", "E2026-1"]


def test_a_game_level_with_the_third_on_both_figures_is_a_key_game_too():
    rows = key_games([
        (1, "MUN", "OLY", "2026-12-10T18:00:00Z", 1.0),
        (2, "PAR", "PAN", "2026-12-10T18:00:00Z", 2.0),
        (3, "PAN", "MUN", "2026-12-10T18:00:00Z", 3.0),
        (4, "OLY", "PAR", "2026-12-10T19:00:00Z", -3.0),
        (5, "ASV", "MUN", "2026-12-10T19:00:00Z", 3.5),
    ])

    assert [r["id"] for r in rows] == ["E2026-1", "E2026-2", "E2026-3", "E2026-4"]


def test_a_club_that_has_played_no_game_is_not_in_the_top_eight_and_a_game_with_no_margin_is_left_out():
    rows = key_games(
        [(1, "ASV", "BAR", "2026-12-10T18:00:00Z", 5.0), (2, "BAS", "DUB", "2026-12-10T18:00:00Z", None)],
        unplayed=("BAR",),
    )

    assert rows == [{"id": "E2026-1", "top_eight": False, "expected_margin": 5.0}]


def test_no_game_with_a_margin_gives_no_key_games():
    assert key_games([(1, "ASV", "BAR", "2026-12-10T18:00:00Z", None)]) == []


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_writes_the_key_games_from_the_standings_and_the_difficulty_rows(season, tmp_path):
    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "round-preview")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    places = {r["club"]: r for r in test_site_data.read(tmp_path, "standings")["tables"]["all"]}
    top = lambda club: places[club]["position"] <= 8 and places[club]["wins"] + places[club]["losses"] > 0  # noqa: E731
    margins = {r["club"]: r["expected_margin"] for r in doc["difficulty"]}
    games = {g["id"]: g for g in doc["games"]}

    expected = sorted(
        (not (top(g["home"]) and top(g["away"])), abs(margins[g["home"]]), g["date"], g["id"])
        for g in doc["games"]
    )[:3]
    assert len(doc["key_games"]) == 3
    assert [(k["id"], k["top_eight"], k["expected_margin"]) for k in doc["key_games"]] == [
        (game_id, not lower, margin) for lower, margin, _, game_id in expected
    ]
    assert all(k["id"] in games for k in doc["key_games"])
