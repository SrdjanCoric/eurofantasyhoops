"""``leaders.json``: the season leaders card's top five per statistic.

The rules are tested on real ``gamelog.Line`` objects. The command itself is tested in
``test_site_data_leaders``.
"""

from __future__ import annotations

import dataclasses

import pytest

from elfantasy import gamelog, leaders

KEYS = ["pir", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "min", "fpt"]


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
    return leaders.build(list(lines), names)


def figure(doc: dict, key: str, code: str) -> dict:
    return next(r for r in doc["stats"][key] if r["player_code"] == code)


# --- Per-game figures ------------------------------------------------------------------------


def test_the_file_holds_the_minimum_and_the_ten_statistics_in_picker_order():
    doc = build([])

    assert list(doc) == ["min_games", "stats"]
    assert doc["min_games"] == 5
    assert list(doc["stats"]) == KEYS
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
    assert list(figure(doc, "pir", "A")) == ["player_code", "value", "games"]


def test_fantasy_points_are_pir_plus_a_tenth_of_its_size_in_a_win():
    lines = [line("A", g, pir=20, won=True) for g in range(1, 4)] + [line("A", g, pir=-10, won=True) for g in range(4, 6)]

    doc = build(lines)

    # (3 * 22 + 2 * -9) / 5
    assert figure(doc, "fpt", "A")["value"] == 9.6
    assert figure(doc, "pir", "A")["value"] == 8.0


def test_a_player_who_changed_clubs_is_one_player_across_both():
    lines = [line("A", g, club="MAD", points=10) for g in range(1, 4)] + [line("A", g, club="BAR", points=20) for g in range(4, 6)]

    doc = build(lines)

    assert doc["stats"]["pts"] == [{"player_code": "A", "value": 14.0, "games": 5}]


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


def test_fewer_than_five_qualifiers_are_all_listed():
    doc = build(games("A", 5, assists=2) + games("B", 6, assists=3))

    assert doc["stats"]["ast"] == [
        {"player_code": "B", "value": 3.0, "games": 6},
        {"player_code": "A", "value": 2.0, "games": 5},
    ]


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
