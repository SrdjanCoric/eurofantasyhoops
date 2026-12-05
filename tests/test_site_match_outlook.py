"""``matches.json``, per game and side: the form before tip-off and the match difficulty model's numbers.

The form and rounding rules are checked on small hand-made seasons of ``Game`` objects, with
fixtures in the shape ``difficulty.json`` holds them. One test runs the whole command on the
captured, cut-down games feed (``samples/E2026-games.json``) as in ``test_site_data``, so the
numbers are read from the file the model really writes. Nothing reaches the network.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

import test_site_data
from elfantasy import match_pages
from elfantasy.models import Game
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_match_header import written

NO_INJURIES = {"updated_at": None, "sources": [], "entries": []}
START = datetime(2026, 10, 1, 18, 0, tzinfo=timezone.utc)


def day(n: int) -> datetime:
    return START + timedelta(days=n)


def played(code: int, home: str, away: str, home_score: int, away_score: int, when: datetime | None) -> Game:
    return Game(game_code=code, season="E2026", round_number=code, phase="RS", date=when, home_code=home,
                away_code=away, played=True, home_score=home_score, away_score=away_score)


def upcoming(code: int, home: str, away: str, when: datetime | None, rnd: int = 30) -> Game:
    return Game(game_code=code, season="E2026", round_number=rnd, phase="RS", date=when, home_code=home, away_code=away)


def fixture(code: int, opponent: str, home: bool, team: dict | None, rnd: int = 30) -> dict:
    """A fixture as difficulty.json holds it."""
    return {"game_code": code, "round": rnd, "date": None, "opponent": opponent, "home": home, "team": team,
            "positions": {p: {"level": None, "conceded": None} for p in "GFC"}}


def build(games: list[Game], difficulty: dict | None = None) -> dict:
    order = [f"E2026-{g.game_code}" for g in games]
    return match_pages.build(order, games, difficulty_doc=difficulty or {"clubs": {}}, injuries_doc=NO_INJURIES,
                             names={}, display_name=str)["matches"]


# --- Form --------------------------------------------------------------------------------


def test_form_is_the_last_five_results_before_tipoff_oldest_first_from_each_clubs_side():
    season = [
        played(1, "MAD", "BAR", 80, 70, day(0)),   # MAD W
        played(2, "OLY", "MAD", 90, 70, day(7)),   # MAD L
        played(3, "MAD", "PAN", 81, 79, day(14)),  # MAD W
        played(4, "ZAL", "MAD", 60, 61, day(21)),  # MAD W
        played(5, "MAD", "IST", 70, 75, day(28)),  # MAD L
        played(6, "MAD", "PAR", 99, 70, day(35)),  # MAD W
        upcoming(7, "MAD", "BAR", day(42)),
        played(8, "MAD", "ASV", 60, 90, day(49)),  # after the game: not counted
    ]

    match = build(season)["E2026-7"]

    assert match["home"]["form"] == ["L", "W", "W", "L", "W"]
    assert match["away"]["form"] == ["L"]


def test_a_club_with_no_game_before_tipoff_has_no_form_and_fewer_than_five_shows_what_there_is():
    season = [played(1, "MAD", "BAR", 80, 70, day(0)), upcoming(2, "MAD", "OLY", day(7)), upcoming(3, "OLY", "BAR", day(1))]

    matches = build(season)

    assert matches["E2026-2"]["home"]["form"] == ["W"]
    assert matches["E2026-2"]["away"]["form"] == []
    assert matches["E2026-3"]["away"]["form"] == ["L"]


def test_a_finished_games_form_leaves_the_game_itself_out():
    season = [played(1, "MAD", "BAR", 80, 70, day(0)), played(2, "BAR", "MAD", 90, 70, day(7))]

    match = build(season)["E2026-2"]

    assert (match["home"]["form"], match["away"]["form"]) == (["L"], ["W"])


def test_a_played_game_with_no_date_or_no_score_is_not_counted_before_a_dated_game():
    no_score = played(3, "MAD", "PAN", 81, 79, day(2))
    no_score.scores_known = False
    season = [played(1, "MAD", "BAR", 80, 70, day(0)), played(2, "OLY", "MAD", 90, 70, None), no_score,
              upcoming(4, "MAD", "ZAL", day(7))]

    assert build(season)["E2026-4"]["home"]["form"] == ["W"]


def test_with_no_tipoff_form_is_the_last_five_played_of_the_season_leaving_the_game_out():
    season = [played(n, "MAD", "BAR", score, 80, day(n)) for n, score in enumerate((70, 70, 70, 70, 90, 90), start=1)]
    season.append(upcoming(7, "MAD", "OLY", None))
    season.append(played(8, "MAD", "PAN", 70, 90, None))  # itself played, with no date

    matches = build(season)

    assert matches["E2026-7"]["home"]["form"] == ["L", "L", "W", "W", "L"]
    assert matches["E2026-8"]["home"]["form"] == ["L", "L", "L", "W", "W"]


# --- Difficulty, win chance and margin ----------------------------------------------------------


def outlook(home_team: dict | None, away_team: dict | None) -> dict:
    game = upcoming(9, "MAD", "BAR", day(3))
    clubs = {"MAD": [fixture(9, "BAR", True, home_team)] if home_team else [],
             "BAR": [fixture(9, "MAD", False, away_team)] if away_team else []}
    match = build([game], {"clubs": clubs})["E2026-9"]
    keys = ("level", "win_chance", "expected_margin")
    return {side: tuple(match[side][k] for k in keys) for side in ("home", "away")}


def test_each_side_gets_its_level_and_the_two_win_chances_add_up_to_100():
    sides = outlook({"level": 2, "win_chance": 0.745, "expected_margin": 6.44},
                    {"level": 5, "win_chance": 0.255, "expected_margin": -6.44})

    assert sides == {"home": (2, 75, 6.4), "away": (5, 25, -6.4)}


@pytest.mark.parametrize(
    "chance, home, away",
    [(0.735, 74, 26), (0.0049, 0, 100), (0.995, 100, 0), (0.5, 50, 50), (0.505, 51, 49)],
)
def test_the_home_chance_is_rounded_halves_up_and_the_away_side_is_the_rest(chance, home, away):
    sides = outlook({"level": 3, "win_chance": chance, "expected_margin": 0.0},
                    {"level": 3, "win_chance": 1 - chance, "expected_margin": 0.0})

    assert (sides["home"][1], sides["away"][1]) == (home, away)


def test_the_margin_has_one_decimal_with_opposite_signs_and_zero_is_plain():
    sides = outlook({"level": 3, "win_chance": 0.5, "expected_margin": 0.04},
                    {"level": 3, "win_chance": 0.5, "expected_margin": -0.04})
    assert (sides["home"][2], sides["away"][2]) == (0.0, 0.0)
    assert str(sides["away"][2]) == "0.0"

    sides = outlook({"level": 1, "win_chance": 0.9, "expected_margin": 12.25},
                    {"level": 5, "win_chance": 0.1, "expected_margin": -12.25})
    assert (sides["home"][2], sides["away"][2]) == (12.3, -12.3)


def test_with_only_the_away_clubs_fixture_its_numbers_are_rounded_and_the_home_side_is_the_rest():
    sides = outlook(None, {"level": 4, "win_chance": 0.265, "expected_margin": -6.35})

    assert sides == {"home": (None, 73, 6.4), "away": (4, 27, -6.4)}


def test_with_no_fixture_for_either_club_every_value_is_null():
    assert outlook(None, None) == {"home": (None, None, None), "away": (None, None, None)}


def test_the_numbers_are_read_from_the_difficulty_file_the_model_writes(league, tmp_path):  # noqa: F811
    matches = written(tmp_path)["matches"]

    difficulty = test_site_data.read(tmp_path, "difficulty")["clubs"]
    home = next(f["team"] for f in difficulty["VIR"] if f["game_code"] == 158)
    away = next(f["team"] for f in difficulty["TEL"] if f["game_code"] == 158)
    vir, tel = matches["E2026-158"]["home"], matches["E2026-158"]["away"]
    assert (vir["level"], tel["level"]) == (home["level"], away["level"])
    assert vir["win_chance"] == int(home["win_chance"] * 100 + 0.5)
    assert vir["win_chance"] + tel["win_chance"] == 100
    assert vir["expected_margin"] == round(home["expected_margin"], 1) == -tel["expected_margin"]
    # A played game is in no club's fixtures.
    assert {k: matches["E2026-149"]["home"][k] for k in ("level", "win_chance", "expected_margin")} == {
        "level": None, "win_chance": None, "expected_margin": None}
    # The cut-down feed holds seven Virtus home games played before round 16.
    assert len(vir["form"]) == 5
