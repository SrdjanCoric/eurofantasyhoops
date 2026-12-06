"""``leaders.json``: the season leaders card's top five per statistic.

The rules are tested on real ``gamelog.Line`` objects. The command itself is tested in
``test_site_data_leaders``.
"""

from __future__ import annotations

import dataclasses

import pytest

from elfantasy import gamelog, leaders

KEYS = ["pir", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "min", "fpt"]
NEW_KEYS = ["best_game", "tpm", "fd", "dd", "pm"]
SEASON = "E2025"


def line(code: str, game: int, *, club: str = "MAD", minutes: float = 20.0, won: bool = False, **numbers: float) -> gamelog.Line:
    base = gamelog.Line(
        player_code=code, player_name=code, team_code=club, game_code=game, round_number=game,
        opponent="BAR", home=True, won=won, started=False, minutes=minutes, pir=0.0, points=0.0,
        rebounds=0.0, assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0,
        fouls_committed=0.0,
    )
    return dataclasses.replace(base, **numbers)


def games(code: str, count: int, **numbers: float) -> list[gamelog.Line]:
    """``count`` played games for ``code``, each with the same numbers."""
    return [line(code, g, **numbers) for g in range(1, count + 1)]


def build(lines: list[gamelog.Line], names: dict[str, str] | None = None) -> dict:
    names = names if names is not None else {l.player_code: l.player_code for l in lines}
    return leaders.build(list(lines), names, SEASON)


def figure(doc: dict, key: str, code: str) -> dict:
    return next(r for r in doc["stats"][key] if r["player_code"] == code)


# --- Per-game figures ------------------------------------------------------------------------


def test_the_file_holds_the_minimum_and_the_fifteen_statistics_in_picker_order():
    doc = build([])

    assert list(doc) == ["min_games", "stats"]
    assert doc["min_games"] == 5
    assert list(doc["stats"]) == KEYS + NEW_KEYS
    assert all(rows == [] for rows in doc["stats"].values())


def test_each_figure_is_the_season_total_over_games_played_to_one_decimal():
    numbers = [
        dict(pir=10, points=12, rebounds=5, offensive_rebounds=2, defensive_rebounds=3, assists=4,
             steals=1, blocks=0, minutes=25.5),
        dict(pir=21, points=20, rebounds=8, offensive_rebounds=1, defensive_rebounds=7, assists=1,
             steals=2, blocks=2, minutes=30.25),
    ]
    lines = [line("A", g, **numbers[g % 2]) for g in range(1, 7)]
    # Not on court: a squad game he missed, which does not count as played.
    lines.append(line("A", 7, minutes=0.0, pir=99, points=99))

    doc = build(lines)

    # Six games: three of each line.
    assert {k: figure(doc, k, "A")["value"] for k in KEYS} == {
        "pir": 15.5, "pts": 16.0, "reb": 6.5, "oreb": 1.5, "dreb": 5.0, "ast": 2.5, "stl": 1.5,
        "blk": 1.0, "min": 27.9, "fpt": 15.5,
    }
    assert all(figure(doc, k, "A")["games"] == 6 for k in KEYS)
    assert list(figure(doc, "pir", "A")) == ["player_code", "value", "games", "rank"]


def test_fantasy_points_are_pir_plus_a_tenth_of_its_size_in_a_win():
    lines = [line("A", g, pir=20, won=True) for g in range(1, 4)] + [line("A", g, pir=-10, won=True) for g in range(4, 6)]

    doc = build(lines)

    # (3 * 22 + 2 * -9) / 5
    assert figure(doc, "fpt", "A")["value"] == 9.6
    assert figure(doc, "pir", "A")["value"] == 8.0


def test_a_player_who_changed_clubs_is_one_player_across_both():
    lines = [line("A", g, club="MAD", points=10) for g in range(1, 4)] + [line("A", g, club="BAR", points=20) for g in range(4, 6)]

    doc = build(lines)

    assert doc["stats"]["pts"] == [{"player_code": "A", "value": 14.0, "games": 5, "rank": 1}]


# --- Who is listed and in what order -------------------------------------------------------


def test_only_players_with_five_or_more_games_are_listed():
    lines = games("four", 4, points=40) + games("five", 5, points=10) + [line("five", 6, minutes=0.0)]

    doc = build(lines)

    assert [r["player_code"] for r in doc["stats"]["pts"]] == ["five"]


def test_the_first_five_by_the_figure_highest_first():
    lines = [l for i, code in enumerate("ABCDEFG") for l in games(code, 5, rebounds=float(i))]

    doc = build(lines)

    assert [r["player_code"] for r in doc["stats"]["reb"]] == ["G", "F", "E", "D", "C"]
    assert [r["value"] for r in doc["stats"]["reb"]] == [6.0, 5.0, 4.0, 3.0, 2.0]


def test_players_level_with_the_fifth_are_all_listed_with_the_shared_rank():
    lines = [l for i, code in enumerate("ABCDEFG") for l in games(code, 5, rebounds=float(min(i, 2)))]

    doc = build(lines)

    # C to G are level at 2.0: all five share 1st, and B (1.0) would be 6th.
    assert [(r["player_code"], r["rank"]) for r in doc["stats"]["reb"]] == [
        ("C", 1), ("D", 1), ("E", 1), ("F", 1), ("G", 1)]
    level = [l for i, code in enumerate("ABCDEFG") for l in games(code, 5, rebounds=float(i >= 3))]
    assert [(r["player_code"], r["rank"]) for r in build(level)["stats"]["reb"]] == [
        ("D", 1), ("E", 1), ("F", 1), ("G", 1), ("A", 5), ("B", 5), ("C", 5)]


def test_best_game_lists_every_player_level_with_the_fifth():
    lines = [l for code in "ABCDEFG" for l in games(code, 5, pir=1)]
    for i, pir in enumerate((40, 35, 30, 25, 20, 20, 20)):
        lines[5 * i] = dataclasses.replace(lines[5 * i], pir=pir)

    doc = build(lines)

    assert [(r["player_code"], r["rank"]) for r in doc["stats"]["best_game"]] == [
        ("A", 1), ("B", 2), ("C", 3), ("D", 4), ("E", 5), ("F", 5), ("G", 5)]


def test_fewer_than_five_qualifiers_are_all_listed():
    doc = build(games("A", 5, assists=2) + games("B", 6, assists=3))

    assert doc["stats"]["ast"] == [
        {"player_code": "B", "value": 3.0, "games": 6, "rank": 1},
        {"player_code": "A", "value": 2.0, "games": 5, "rank": 2},
    ]


def test_the_order_follows_the_exact_figure_not_the_shown_one():
    # The season's threes: Walker 25 in 8 games (3.13), Etienne 37 in 12 (3.08); both show 3.1.
    walker = [line("walker", g, three_points_made=n) for g, n in enumerate([3, 3, 3, 3, 3, 3, 3, 4], 1)]
    etienne = [line("etienne", g, three_points_made=n) for g, n in enumerate([3] * 11 + [4], 1)]
    # Steals: Tarpey 14 in 11 (1.27), Thompson 19 in 15 (1.27 too, but lower): both show 1.3.
    tarpey = [line("tarpey", g, steals=n) for g, n in enumerate([1] * 8 + [2] * 3, 1)]
    thompson = [line("thompson", g, steals=n) for g, n in enumerate([1] * 11 + [2] * 4, 1)]

    doc = build(walker + etienne + tarpey + thompson)

    assert [(r["player_code"], r["value"], r["rank"]) for r in doc["stats"]["tpm"]][:2] == [
        ("walker", 3.1, 1), ("etienne", 3.1, 2)]
    assert [(r["player_code"], r["value"], r["rank"]) for r in doc["stats"]["stl"]][:2] == [
        ("tarpey", 1.3, 1), ("thompson", 1.3, 2)]


def test_fantasy_points_fifth_place_goes_to_the_higher_exact_average():
    # Hifi 255.4 over 12 games (21.283) is above Shorts 319.2 over 15 (21.280); both show 21.3.
    hifi = [line("hifi", g, pir=21.0) for g in range(1, 12)] + [line("hifi", 12, pir=24.4)]
    shorts = [line("shorts", g, pir=21.0) for g in range(1, 15)] + [line("shorts", 15, pir=25.2)]

    doc = build(hifi + shorts)

    assert [(r["player_code"], r["value"], r["games"], r["rank"]) for r in doc["stats"]["fpt"]] == [
        ("hifi", 21.3, 12, 1), ("shorts", 21.3, 15, 2)]


def test_players_exactly_level_share_a_rank():
    # A: 51 / 6 = 8.5; B: 42.5 / 5 = 8.5; C below them.
    lines = games("A", 5, rebounds=8) + [line("A", 6, rebounds=11)] + games("B", 5, rebounds=8.5) + games("C", 5, rebounds=2)

    doc = build(lines, {"A": "Zed", "B": "Abe", "C": "Cy"})

    assert [(r["player_code"], r["rank"]) for r in doc["stats"]["reb"]] == [("A", 1), ("B", 1), ("C", 3)]


def test_level_on_the_shown_figure_more_games_go_first():
    # A: 51 / 6 = 8.5 over six games; B: 42.5 / 5 = 8.5 over five, and B's name comes first.
    lines = games("A", 5, rebounds=8) + [line("A", 6, rebounds=11)] + games("B", 5, rebounds=8.5)

    doc = build(lines, {"A": "Zed", "B": "Abe"})

    assert [(r["player_code"], r["value"], r["games"]) for r in doc["stats"]["reb"]] == [("A", 8.5, 6), ("B", 8.5, 5)]


def test_level_on_the_shown_figure_and_games_the_higher_unrounded_figure_goes_first():
    # A: 8.42 shows 8.4; B: 8.38 shows 8.4. Same games.
    lines = games("A", 4, rebounds=8) + [line("A", 5, rebounds=10.1)] + games("B", 4, rebounds=8) + [line("B", 5, rebounds=9.9)]
    names = {"A": "Aaron", "B": "Aaa"}

    doc = build(lines, names)

    assert [(r["player_code"], r["value"]) for r in doc["stats"]["reb"]] == [("A", 8.4), ("B", 8.4)]


def test_level_on_everything_the_name_decides_ignoring_capitals_and_accents():
    lines = games("x", 5, steals=1) + games("y", 5, steals=1) + games("z", 5, steals=1)
    names = {"x": "Émile Zan", "y": "fabio Yilmaz", "z": "ante Aa"}

    doc = build(lines, names)

    assert [r["player_code"] for r in doc["stats"]["stl"]] == ["z", "x", "y"]


@pytest.mark.parametrize("key", KEYS)
def test_every_statistic_has_its_own_list(key):
    attrs = {
        "pir": "pir", "pts": "points", "reb": "rebounds", "oreb": "offensive_rebounds",
        "dreb": "defensive_rebounds", "ast": "assists", "stl": "steals", "blk": "blocks",
        "min": "minutes", "fpt": "pir",
    }
    lines = games("low", 5, **{attrs[key]: 1.0}) + games("high", 5, **{attrs[key]: 3.0})

    doc = build(lines)

    assert [r["player_code"] for r in doc["stats"][key]] == ["high", "low"]


# --- Best game ----------------------------------------------------------------------------------


def test_best_game_is_his_highest_fantasy_points_in_one_game_with_its_round_opponent_and_match():
    lines = games("A", 5, pir=10)
    lines[2] = dataclasses.replace(lines[2], pir=30, won=True, opponent="OLY", home=False, round_number=7, game_code=63)

    doc = build(lines)

    assert doc["stats"]["best_game"] == [
        {"player_code": "A", "value": 33.0, "games": 5, "rank": 1, "round": 7, "opponent": "OLY", "home": False, "game": "E2025-63"},
    ]


def test_best_game_lists_one_row_per_player_and_level_games_keep_the_earlier_round():
    # A's two 25s: round 2 is shown, not round 4; B's best is listed once although every game is level.
    lines = [line("A", g, pir=25 if g in (2, 4) else 5) for g in range(1, 6)] + games("B", 5, pir=12)

    doc = build(lines)

    assert [(r["player_code"], r["value"], r["round"]) for r in doc["stats"]["best_game"]] == [("A", 25.0, 2), ("B", 12.0, 1)]


def test_best_game_level_values_the_higher_pir_in_that_game_goes_first_then_the_name():
    # A: 22 PIR in a win is 24.2; B: 24.2 PIR with no win bonus is 24.2 too, with the higher PIR.
    lines = games("A", 5, pir=1) + games("B", 5, pir=1) + games("C", 5, pir=1) + games("D", 5, pir=1)
    lines[0] = dataclasses.replace(lines[0], pir=22, won=True)
    lines[5] = dataclasses.replace(lines[5], pir=24.2)
    lines[10] = dataclasses.replace(lines[10], pir=24.2)
    lines[15] = dataclasses.replace(lines[15], pir=24.2)

    doc = build(lines, {"A": "Aaa", "B": "Zed", "C": "émile", "D": "Bob"})

    assert [r["player_code"] for r in doc["stats"]["best_game"]] == ["D", "C", "B", "A"]


def test_best_game_needs_five_games_played():
    lines = games("four", 4, pir=40) + games("five", 5, pir=5) + [line("five", 6, minutes=0.0, pir=50)]

    doc = build(lines)

    assert [(r["player_code"], r["value"]) for r in doc["stats"]["best_game"]] == [("five", 5.0)]


# --- Threes made, fouls drawn -------------------------------------------------------------------


@pytest.mark.parametrize("key, attr", [("tpm", "three_points_made"), ("fd", "fouls_drawn")])
def test_threes_made_and_fouls_drawn_are_per_game_with_the_usual_minimum_and_order(key, attr):
    lines = (
        games("four", 4, **{attr: 9.0})
        + games("low", 5, **{attr: 1.0})
        + games("high", 5, **{attr: 3.0})
        + games("more", 5, **{attr: 1.0}) + [line("more", 6, **{attr: 1.0})]
    )

    doc = build(lines)

    assert doc["stats"][key] == [
        {"player_code": "high", "value": 3.0, "games": 5, "rank": 1},
        {"player_code": "more", "value": 1.0, "games": 6, "rank": 2},
        {"player_code": "low", "value": 1.0, "games": 5, "rank": 2},
    ]


# --- Double-doubles -----------------------------------------------------------------------------


def test_double_doubles_count_games_with_ten_in_two_of_points_rebounds_assists_steals_and_blocks():
    dd = dict(points=10, rebounds=10)
    lines = (
        [line("A", 1, **dd), line("A", 2, assists=10, blocks=12), line("A", 3, steals=10, points=10),
         line("A", 4, points=30, rebounds=9), line("A", 5, points=20)]
        + [line("B", g, **dd) for g in range(1, 6)]
    )

    doc = build(lines)

    assert doc["stats"]["dd"] == [
        {"player_code": "B", "value": 5, "games": 5, "rank": 1},
        {"player_code": "A", "value": 3, "games": 5, "rank": 2},
    ]


def test_double_doubles_level_counts_fewer_games_go_first_then_the_name_and_none_is_not_listed():
    dd = dict(points=10, rebounds=10)
    lines = (
        [line("six", 1, **dd)] + [line("six", g) for g in range(2, 7)]
        + [line("five", 1, **dd)] + [line("five", g) for g in range(2, 6)]
        + [line("abe", 1, **dd)] + [line("abe", g) for g in range(2, 7)]
        + games("zero", 5, points=30)
        + [line("four", g, **dd) for g in range(1, 5)]
    )

    doc = build(lines, {"six": "Zed", "five": "Mo", "abe": "Abe", "zero": "Zero", "four": "Four"})

    assert [(r["player_code"], r["games"]) for r in doc["stats"]["dd"]] == [("five", 5), ("abe", 6), ("six", 6)]


# --- Plus-minus ---------------------------------------------------------------------------------


def test_plus_minus_is_per_game_over_games_with_a_feed_plus_minus():
    lines = [line("A", g, plus_minus=v) for g, v in enumerate([4, -2, 0, 6, 3], start=1)] + [line("A", 6)]
    lines += games("B", 5, plus_minus=-3.0)

    doc = build(lines)

    assert doc["stats"]["pm"] == [
        {"player_code": "A", "value": 2.2, "games": 5, "rank": 1},
        {"player_code": "B", "value": -3.0, "games": 5, "rank": 2},
    ]


def test_plus_minus_needs_five_games_with_a_plus_minus():
    lines = [line("A", g, plus_minus=10.0) for g in range(1, 5)] + [line("A", 5), line("A", 6)]

    doc = build(lines)

    assert doc["stats"]["pm"] == []


def test_plus_minus_level_figures_more_games_go_first():
    lines = games("A", 5, plus_minus=1.0) + games("B", 6, plus_minus=1.0)

    doc = build(lines, {"A": "Abe", "B": "Zed"})

    assert [r["player_code"] for r in doc["stats"]["pm"]] == ["B", "A"]
