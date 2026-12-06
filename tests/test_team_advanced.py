"""``team-advanced.json``: per-possession and share numbers of every club and its opponents, with ranks.

Most tests call ``team_advanced.build`` on small made-up games and box-score lines. The export tests
run ``elfantasy site-data`` on the season's whole captured games feed, as in ``test_site_data``, with
box-score lines made here. Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import team_advanced
from elfantasy.models import Game
from test_site_club_profile import season  # noqa: F401  (fixture)
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "team-advanced.schema.json").read_text(encoding="utf-8"))
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"
KEYS = (
    "pace", "off_rating", "def_rating", "net_rating", "efg_pct", "tov_pct", "oreb_pct", "dreb_pct",
    "opp_oreb", "opp_oreb_pct", "fouls", "fouls_drawn", "ft_rate", "opp_ft_rate", "opp_tov_pct",
)
#: True when rank 1 is the highest value, False when it is the lowest.
HIGH_FIRST = {
    "pace": True, "off_rating": True, "def_rating": False, "net_rating": True, "efg_pct": True,
    "tov_pct": False, "oreb_pct": True, "dreb_pct": True, "opp_oreb": False, "opp_oreb_pct": False,
    "fouls": False, "fouls_drawn": True, "ft_rate": True, "opp_ft_rate": False, "opp_tov_pct": True,
}
ABASS, LONATI, BALDWIN = "003527", "012113", "012597"


def line(club: str, game_code: int, player: str = "P1", **numbers: float):
    """A box-score line of ``club`` in game ``game_code``; every number not given is 0."""
    base = test_site_data.line(player, "SAMPLE, PLAYER", club, game_code, 1)
    zero = {f.name: 0.0 for f in dataclasses.fields(base) if f.type in ("float", float) and f.name != "plus_minus"}
    return dataclasses.replace(base, **{**zero, **numbers})


def game(code: int, home: str, away: str, home_score: int, away_score: int, played: bool = True) -> Game:
    return Game(game_code=code, season="E2026", round_number=1, phase="RS", date=None, home_code=home,
                away_code=away, played=played, home_score=home_score, away_score=away_score)


def rows(clubs, games, lines) -> dict[str, dict]:
    doc = team_advanced.build(clubs, games, lines)
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return {r["club"]: r for r in doc["clubs"]}


def value(row: dict, key: str) -> float | None:
    return row[key]["value"]


# --- Formulas --------------------------------------------------------------------------

#: AAA beat BBB 90–80 after overtime; the lines hold the whole game, extra period included.
ONE_GAME = [game(1, "AAA", "BBB", 90, 80)]
ONE_GAME_LINES = [
    # AAA: FGA 40 + 20 = 60, FGM 20 + 8 = 28, 3PM 8, FTA 20, OREB 10, DREB 30, TOV 12, fouls 18, drawn 22.
    line("AAA", 1, "A1", two_points_made=12, two_points_attempted=25, three_points_made=5, three_points_attempted=12,
         free_throws_attempted=12, offensive_rebounds=6, defensive_rebounds=18, turnovers=7, fouls_committed=10, fouls_drawn=13),
    line("AAA", 1, "A2", two_points_made=8, two_points_attempted=15, three_points_made=3, three_points_attempted=8,
         free_throws_attempted=8, offensive_rebounds=4, defensive_rebounds=12, turnovers=5, fouls_committed=8, fouls_drawn=9),
    # BBB: FGA 50 + 25 = 75, FGM 22 + 9 = 31, 3PM 9, FTA 15, OREB 14, DREB 25, TOV 10, fouls 21, drawn 17.
    line("BBB", 1, "B1", two_points_made=22, two_points_attempted=50, three_points_made=9, three_points_attempted=25,
         free_throws_attempted=15, offensive_rebounds=14, defensive_rebounds=25, turnovers=10, fouls_committed=21, fouls_drawn=17),
]


def test_each_formula_follows_its_definition_from_the_player_lines_and_final_scores():
    aaa = rows(["AAA", "BBB"], ONE_GAME, ONE_GAME_LINES)["AAA"]

    own = 60 + 0.44 * 20 - 10 + 12
    opp = 75 + 0.44 * 15 - 14 + 10
    assert aaa["games"] == 1
    assert value(aaa, "pace") == pytest.approx(own)
    assert value(aaa, "off_rating") == pytest.approx(100 * 90 / own)
    assert value(aaa, "def_rating") == pytest.approx(100 * 80 / opp)
    assert value(aaa, "net_rating") == pytest.approx(100 * 90 / own - 100 * 80 / opp)
    assert value(aaa, "efg_pct") == pytest.approx(100 * (28 + 0.5 * 8) / 60)
    assert value(aaa, "tov_pct") == pytest.approx(100 * 12 / own)
    assert value(aaa, "oreb_pct") == pytest.approx(100 * 10 / (10 + 25))
    assert value(aaa, "dreb_pct") == pytest.approx(100 * 30 / (30 + 14))
    assert value(aaa, "opp_oreb") == pytest.approx(14)
    assert value(aaa, "opp_oreb_pct") == pytest.approx(100 * 14 / (14 + 30))
    assert value(aaa, "fouls") == pytest.approx(18)
    assert value(aaa, "fouls_drawn") == pytest.approx(22)
    assert value(aaa, "ft_rate") == pytest.approx(100 * 20 / 60)
    assert value(aaa, "opp_ft_rate") == pytest.approx(100 * 15 / 75)
    assert value(aaa, "opp_tov_pct") == pytest.approx(100 * 10 / opp)


def test_dreb_pct_and_opponent_oreb_pct_add_up_to_100():
    for row in rows(["AAA", "BBB"], ONE_GAME, ONE_GAME_LINES).values():
        assert value(row, "dreb_pct") + value(row, "opp_oreb_pct") == pytest.approx(100)


def test_ratios_are_season_sums_divided_once_not_averages_of_game_ratios():
    games = [game(1, "AAA", "BBB", 80, 70), game(2, "BBB", "AAA", 70, 80)]
    lines = [
        line("AAA", 1, two_points_made=10, two_points_attempted=10),
        line("AAA", 2, two_points_made=10, two_points_attempted=90),
        line("BBB", 1, two_points_attempted=10),
        line("BBB", 2, two_points_attempted=10),
    ]

    aaa = rows(["AAA", "BBB"], games, lines)["AAA"]

    # Averaging the two games' eFG% would give (100 + 11.1) ÷ 2.
    assert value(aaa, "efg_pct") == pytest.approx(100 * 20 / 100)
    assert value(aaa, "off_rating") == pytest.approx(100 * 160 / 100)
    assert value(aaa, "pace") == pytest.approx(50)


def test_a_played_game_with_no_box_score_and_an_unplayed_game_are_left_out_of_every_sum_and_of_games():
    games = [*ONE_GAME, game(2, "BBB", "AAA", 50, 120), game(3, "AAA", "BBB", 0, 0, played=False)]
    lines = [*ONE_GAME_LINES, line("AAA", 3, two_points_attempted=99, fouls_committed=99)]

    with_extra = rows(["AAA", "BBB"], games, lines)
    alone = rows(["AAA", "BBB"], ONE_GAME, ONE_GAME_LINES)

    assert with_extra == alone


def test_the_export_counts_team_rebounds_turnovers_and_bench_fouls_from_the_official_totals(season, tmp_path):  # noqa: F811
    played = sorted(
        (g for g in SEASON_FEED["data"] if g["played"] and "VIR" in (g["local"]["club"]["code"], g["road"]["club"]["code"])),
        key=lambda g: g["gameCode"],
    )
    first = played[0]["gameCode"]
    other = played[0]["road"]["club"]["code"] if played[0]["local"]["club"]["code"] == "VIR" else played[0]["local"]["club"]["code"]
    # The players hold 20 defensive rebounds and 18 fouls; the official totals 24 and 19.
    season.lines = [
        line("VIR", first, ABASS, defensive_rebounds=20, fouls_committed=18),
        line(other, first, BALDWIN, offensive_rebounds=10),
    ]
    season.totals = [
        test_site_data.total("VIR", first, defensive_rebounds=24, fouls_committed=19, turnovers=12,
                             two_points_attempted=50, three_points_attempted=20),
        test_site_data.total(other, first, offensive_rebounds=11, two_points_attempted=60),
    ]

    assert test_site_data.run(tmp_path) == 0
    vir = {r["club"]: r for r in test_site_data.read(tmp_path, "team-advanced")["clubs"]}["VIR"]

    assert value(vir, "dreb_pct") == pytest.approx(100 * 24 / 35)
    assert value(vir, "opp_oreb") == pytest.approx(11)
    assert value(vir, "fouls") == pytest.approx(19)
    assert value(vir, "tov_pct") == pytest.approx(100 * 12 / 82)


def test_pace_equals_the_team_ratings_pace_of_every_club(season, tmp_path):  # noqa: F811
    played = sorted(
        (g for g in SEASON_FEED["data"] if g["played"] and "VIR" in (g["local"]["club"]["code"], g["road"]["club"]["code"])),
        key=lambda g: g["gameCode"],
    )
    first, second = played[0]["gameCode"], played[1]["gameCode"]
    opponent = lambda g: g["road"]["club"]["code"] if g["local"]["club"]["code"] == "VIR" else g["local"]["club"]["code"]
    total = test_site_data.total
    season.totals = [
        total("VIR", first, two_points_attempted=30, three_points_attempted=20, free_throws_attempted=15,
              offensive_rebounds=5, turnovers=10),
        total("VIR", second, two_points_attempted=30, three_points_attempted=20, offensive_rebounds=5, turnovers=10),
        total(opponent(played[0]), first, two_points_attempted=40, free_throws_attempted=7, turnovers=3),
    ]

    assert test_site_data.run(tmp_path) == 0
    advanced = {r["club"]: r for r in test_site_data.read(tmp_path, "team-advanced")["clubs"]}
    ratings = {r["club"]: r for r in test_site_data.read(tmp_path, "team-ratings")["clubs"]}

    assert advanced["VIR"]["games"] == 2
    for club in ratings:
        assert advanced[club]["pace"]["value"] == ratings[club]["pace"]["value"]


# --- Ranks -----------------------------------------------------------------------------


def test_rank_1_is_the_better_end_of_each_stat():
    games = [game(1, "AAA", "BBB", 90, 80), game(2, "CCC", "DDD", 70, 75)]
    lines = [
        line("AAA", 1, two_points_made=30, two_points_attempted=60, free_throws_attempted=20, offensive_rebounds=12,
             defensive_rebounds=28, turnovers=10, fouls_committed=18, fouls_drawn=24),
        line("BBB", 1, two_points_made=25, two_points_attempted=62, free_throws_attempted=24, offensive_rebounds=9,
             defensive_rebounds=30, turnovers=14, fouls_committed=22, fouls_drawn=18),
        line("CCC", 2, two_points_made=20, two_points_attempted=55, three_points_made=6, three_points_attempted=20,
             free_throws_attempted=10, offensive_rebounds=7, defensive_rebounds=25, turnovers=17, fouls_committed=25,
             fouls_drawn=15),
        line("DDD", 2, two_points_made=22, two_points_attempted=50, three_points_made=4, three_points_attempted=18,
             free_throws_attempted=14, offensive_rebounds=11, defensive_rebounds=24, turnovers=8, fouls_committed=15,
             fouls_drawn=25),
    ]

    by_club = rows(["AAA", "BBB", "CCC", "DDD"], games, lines)

    for key, high_first in HIGH_FIRST.items():
        values = {c: value(r, key) for c, r in by_club.items()}
        for club, v in values.items():
            better = sum(1 for o in values.values() if (o > v if high_first else o < v))
            assert by_club[club][key]["rank"] == 1 + better, key


def test_clubs_with_the_same_value_share_the_better_rank():
    games = [game(1, "AAA", "BBB", 80, 80), game(2, "CCC", "DDD", 80, 80)]
    lines = [
        line("AAA", 1, fouls_committed=20),
        line("BBB", 1, fouls_committed=18),
        line("CCC", 2, fouls_committed=18),
        line("DDD", 2, fouls_committed=25),
    ]

    by_club = rows(["AAA", "BBB", "CCC", "DDD"], games, lines)

    assert {c: r["fouls"]["rank"] for c, r in by_club.items()} == {"BBB": 1, "CCC": 1, "AAA": 3, "DDD": 4}
    assert {c: r["fouls_drawn"]["rank"] for c, r in by_club.items()} == {"AAA": 1, "BBB": 1, "CCC": 1, "DDD": 1}


def test_a_club_with_no_played_game_with_a_box_score_has_no_values_no_ranks_and_0_games():
    games = [*ONE_GAME, game(2, "CCC", "AAA", 70, 60), game(3, "AAA", "CCC", 0, 0, played=False)]

    by_club = rows(["AAA", "BBB", "CCC"], games, ONE_GAME_LINES)

    assert by_club["CCC"]["games"] == 0
    assert all(by_club["CCC"][k] == {"value": None, "rank": None} for k in KEYS)
    assert by_club["AAA"]["off_rating"]["rank"] == 1


def test_a_divisor_of_0_gives_a_null_value_and_rank_for_that_stat_only():
    # AAA takes no shot and grabs no rebound; BBB has no line at all, so AAA's opponent sums are 0.
    games = [game(1, "AAA", "BBB", 2, 0), game(2, "CCC", "AAA", 80, 70)]
    lines = [
        line("AAA", 1, turnovers=5, free_throws_attempted=4, fouls_committed=10),
        line("CCC", 2, two_points_made=30, two_points_attempted=60, defensive_rebounds=20, offensive_rebounds=5),
        line("AAA", 2, turnovers=10, fouls_committed=12),
    ]

    by_club = rows(["AAA", "BBB", "CCC"], games, lines)
    aaa = by_club["AAA"]

    assert aaa["games"] == 2
    assert aaa["efg_pct"] == {"value": None, "rank": None}
    assert aaa["ft_rate"] == {"value": None, "rank": None}
    assert value(aaa, "fouls") == pytest.approx(11)
    assert value(aaa, "oreb_pct") == pytest.approx(0)
    assert aaa["oreb_pct"]["rank"] is not None


def test_a_null_def_rating_makes_net_rating_null():
    games = [game(1, "AAA", "BBB", 10, 0)]
    lines = [line("AAA", 1, two_points_made=5, two_points_attempted=10)]

    aaa = rows(["AAA", "BBB"], games, lines)["AAA"]

    assert value(aaa, "off_rating") == pytest.approx(100)
    assert aaa["def_rating"] == {"value": None, "rank": None}
    assert aaa["net_rating"] == {"value": None, "rank": None}


# --- The export ------------------------------------------------------------------------


def test_site_data_writes_every_club_in_code_order_with_every_stat_key(season, tmp_path):  # noqa: F811
    assert test_site_data.run(tmp_path) == 0
    doc = test_site_data.read(tmp_path, "team-advanced")
    clubs = [c["code"] for c in test_site_data.read(tmp_path, "clubs")["clubs"]]

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert [r["club"] for r in doc["clubs"]] == sorted(clubs) and len(clubs) == 20
    for row in doc["clubs"]:
        assert set(row) == {"club", "games", *KEYS}


@pytest.mark.parametrize(
    "edit",
    [
        lambda d: d["clubs"][0].pop("opp_tov_pct"),
        lambda d: d["clubs"][0]["efg_pct"].update(extra=1),
        lambda d: d["clubs"][0]["pace"].update(rank=0),
        lambda d: d["clubs"][0].update(extra={"value": 1, "rank": 1}),
        lambda d: d["clubs"][0].pop("games"),
        lambda d: d.update(extra=1),
    ],
)
def test_the_team_advanced_schema_is_strict(season, tmp_path, edit):  # noqa: F811
    assert test_site_data.run(tmp_path) == 0
    doc = test_site_data.read(tmp_path, "team-advanced")
    edit(doc)

    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)


def test_the_committed_sample_holds_every_club_with_the_pace_of_its_team_ratings():
    read = lambda name: json.loads((SAMPLE / name).read_text(encoding="utf-8"))
    doc = read("team-advanced.json")
    ratings = {r["club"]: r for r in read("team-ratings.json")["clubs"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert [r["club"] for r in doc["clubs"]] == sorted(c["code"] for c in read("clubs.json")["clubs"])
    for row in doc["clubs"]:
        assert row["pace"]["value"] == pytest.approx(ratings[row["club"]]["pace"]["value"], abs=1e-6)
        for key in KEYS:
            assert row[key]["rank"] is None or 1 <= row[key]["rank"] <= len(doc["clubs"])
