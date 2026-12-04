"""``value-board.json``: the twelve players with the most fantasy points per credit.

The rules are tested on real ``gamelog.Line`` objects with prices as the fantasy join gives them
(league code -> price, ``None`` where the fantasy game has none). The command itself is tested in
``test_site_data_value_board``.
"""

from __future__ import annotations

import dataclasses

from elfantasy import gamelog, value_board


def line(code: str, game: int, *, pir: float = 10.0, won: bool = False, club: str = "MAD", minutes: float = 20.0) -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=code, team_code=club, game_code=game, round_number=game,
        opponent="BAR", home=True, won=won, started=False, minutes=minutes, pir=pir, points=0.0,
        rebounds=0.0, assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0,
        fouls_committed=0.0,
    )


def games(code: str, count: int, **kwargs) -> list[gamelog.Line]:
    """``count`` played games for ``code``, each with the same numbers."""
    return [line(code, g, **kwargs) for g in range(1, count + 1)]


def build(lines: list[gamelog.Line], prices: dict[str, float | None], names: dict[str, str] | None = None) -> dict:
    names = names if names is not None else {code: code for code in prices}
    return value_board.build(list(lines), prices, names)


def codes(doc: dict) -> list[str]:
    return [r["player_code"] for r in doc["rows"]]


# --- The ratio and who is eligible ---------------------------------------------------------


def test_the_file_holds_the_minimum_and_the_rows():
    doc = build([], {})

    assert doc == {"min_games": 9, "rows": []}


def test_the_ratio_is_fantasy_points_per_game_over_current_credits():
    # Nine games: five wins at PIR 20 (22 fantasy points each) and four losses at PIR 10.
    lines = [line("A", g, pir=20, won=True) for g in range(1, 6)] + [line("A", g, pir=10) for g in range(6, 10)]
    # A game he was not on court for does not count.
    lines.append(line("A", 10, pir=50, minutes=0.0))

    doc = build(lines, {"A": 12.0})

    # (5 * 22 + 4 * 10) / 9 = 16.666..., over 12 credits = 1.3888...
    assert doc["rows"] == [{"player_code": "A", "credits": 12.0, "fantasy_points_avg": 16.7, "games": 9, "ratio": 1.39}]
    assert list(doc["rows"][0]) == ["player_code", "credits", "fantasy_points_avg", "games", "ratio"]


def test_credits_are_shown_with_one_decimal():
    doc = build(games("A", 9, pir=15), {"A": 12.06})

    assert doc["rows"][0]["credits"] == 12.1
    assert doc["rows"][0]["ratio"] == 1.24


def test_a_player_who_changed_clubs_is_one_player_across_both():
    lines = [line("A", g, club="MAD", pir=10) for g in range(1, 6)] + [line("A", g, club="BAR", pir=19) for g in range(6, 10)]

    doc = build(lines, {"A": 7.0})

    # (5 * 10 + 4 * 19) / 9 = 14.0 over 7 credits.
    assert doc["rows"] == [{"player_code": "A", "credits": 7.0, "fantasy_points_avg": 14.0, "games": 9, "ratio": 2.0}]


def test_eligibility_needs_nine_games_and_a_price_above_zero():
    lines = (
        games("nine", 9)
        + games("eight", 8, pir=40)
        + [line("eight", 9, minutes=0.0)]
        + games("no_row", 9, pir=40)
        + games("zero", 9, pir=40)
        + games("unpriced", 9, pir=40)
    )
    # "unpriced" has no entry at all; "no_row" has a fantasy id but no row, so no price.
    prices = {"nine": 10.0, "eight": 5.0, "no_row": None, "zero": 0.0}

    doc = build(lines, prices, {c: c for c in ["nine", "eight", "no_row", "zero", "unpriced"]})

    assert codes(doc) == ["nine"]


# --- Order and length ------------------------------------------------------------------------


def test_the_first_twelve_by_ratio_highest_first():
    # Fourteen players at 10 credits; player i scores 10 + i fantasy points a game.
    players = [f"p{i:02d}" for i in range(14)]
    lines = [l for i, code in enumerate(players) for l in games(code, 9, pir=10 + i)]

    doc = build(lines, {code: 10.0 for code in players})

    assert codes(doc) == players[::-1][:12]
    assert [r["ratio"] for r in doc["rows"]] == [round((10 + i) / 10, 2) for i in range(13, 1, -1)]


def test_fewer_than_twelve_eligible_are_all_listed():
    doc = build(games("A", 9, pir=10) + games("B", 10, pir=30), {"A": 5.0, "B": 10.0})

    assert codes(doc) == ["B", "A"]


def test_level_on_the_shown_ratio_more_fantasy_points_a_game_go_first():
    # Rich: 15.0 / 10.0 = 1.500. Cheap: 6.01 / 4.0 = 1.5025, the higher unrounded ratio. Both
    # show 1.50, so Rich goes first for his higher fantasy points a game.
    lines = games("Cheap", 9, pir=6.01) + games("Rich", 9, pir=15.0)

    doc = build(lines, {"Cheap": 4.0, "Rich": 10.0})

    assert [(r["player_code"], r["ratio"]) for r in doc["rows"]] == [("Rich", 1.5), ("Cheap", 1.5)]


def test_level_on_ratio_and_fantasy_points_the_name_decides_ignoring_capitals_and_accents():
    lines = games("x", 9, pir=10) + games("y", 9, pir=10) + games("z", 9, pir=10)
    names = {"x": "Émile Zan", "y": "fabio Yilmaz", "z": "ante Aa"}

    doc = build(lines, {"x": 8.0, "y": 8.0, "z": 8.0}, names)

    assert codes(doc) == ["z", "x", "y"]

