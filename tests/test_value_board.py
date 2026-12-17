"""``value-board.json``: the players with the most fantasy points per credit, the first twelve
shown before "Show 10 more".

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


def game(code: int, date: str, *, home: str = "MAD", away: str = "BAR") -> dict:
    """A played game as ``games.json`` holds it."""
    return {"game_code": code, "date": date, "home": home, "away": away, "played": True}


def build(lines: list[gamelog.Line], prices: dict[str, float | None], names: dict[str, str] | None = None,
          games: list[dict] | None = None, clubs: dict[str, str] | None = None) -> dict:
    """The board with players.json rows for every player in ``lines``, at ``clubs`` (default MAD), and,
    unless ``games`` is given, one played MAD game a day apart for every game code, in code order.
    """
    names = names if names is not None else {code: code for code in prices}
    clubs = clubs or {}
    players = [{"code": c, "name": names.get(c, c), "club": clubs.get(c, "MAD")} for c in sorted({l.player_code for l in lines})]
    if games is None:
        games = [game(g, f"2026-10-{g:02d}T18:00:00Z") for g in sorted({l.game_code for l in lines})]
    return value_board.build(list(lines), prices, names, players, games)


def codes(doc: dict, rows: str = "rows") -> list[str]:
    return [r["player_code"] for r in doc[rows]]


# --- The ratio and who is eligible ---------------------------------------------------------


def test_the_file_holds_the_minimum_and_the_rows():
    doc = build([], {})

    assert doc == {"min_games": 9, "max_places": 50, "rows": [], "rows_first": 0, "rows_qualifying": 0,
                   "last5_rows": [], "last5_rows_first": 0, "last5_rows_qualifying": 0}


def test_the_ratio_is_fantasy_points_per_game_over_current_credits():
    # Nine games: five wins at PIR 20 (22 fantasy points each) and four losses at PIR 10.
    lines = [line("A", g, pir=20, won=True) for g in range(1, 6)] + [line("A", g, pir=10) for g in range(6, 10)]
    # A game he was not on court for does not count.
    lines.append(line("A", 10, pir=50, minutes=0.0))

    doc = build(lines, {"A": 12.0})

    # (5 * 22 + 4 * 10) / 9 = 16.666..., over 12 credits = 1.3888...
    assert doc["rows"] == [{"player_code": "A", "rank": 1, "credits": 12.0, "fantasy_points_avg": 16.7, "games": 9, "ratio": 1.39}]
    assert list(doc["rows"][0]) == ["player_code", "rank", "credits", "fantasy_points_avg", "games", "ratio"]


def test_credits_are_shown_with_one_decimal():
    doc = build(games("A", 9, pir=15), {"A": 12.06})

    assert doc["rows"][0]["credits"] == 12.1
    assert doc["rows"][0]["ratio"] == 1.24


def test_a_player_who_changed_clubs_is_one_player_across_both():
    lines = [line("A", g, club="MAD", pir=10) for g in range(1, 6)] + [line("A", g, club="BAR", pir=19) for g in range(6, 10)]

    doc = build(lines, {"A": 7.0})

    # (5 * 10 + 4 * 19) / 9 = 14.0 over 7 credits.
    assert doc["rows"] == [{"player_code": "A", "rank": 1, "credits": 7.0, "fantasy_points_avg": 14.0, "games": 9, "ratio": 2.0}]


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


def test_the_fifty_best_by_ratio_highest_first_the_first_twelve_shown_first():
    # Fifty-five players at 10 credits; player i scores 10 + i fantasy points a game.
    players = [f"p{i:02d}" for i in range(55)]
    lines = [l for i, code in enumerate(players) for l in games(code, 9, pir=10 + i)]

    doc = build(lines, {code: 10.0 for code in players})

    assert doc["max_places"] == 50
    assert codes(doc) == players[::-1][:50]
    assert [r["ratio"] for r in doc["rows"]] == [round((10 + i) / 10, 2) for i in range(54, 4, -1)]
    assert (doc["rows_first"], doc["rows_qualifying"]) == (12, 55)
    assert (doc["last5_rows_first"], doc["last5_rows_qualifying"]) == (12, 55)


def test_a_player_level_with_the_fiftieth_is_listed_too():
    # p49 and p50 are exactly level in 50th place; p51 is 52nd.
    points = [100 - i for i in range(50)] + [51, 50]
    players = [f"p{i:02d}" for i in range(len(points))]
    lines = [l for code, pts in zip(players, points) for l in games(code, 9, pir=pts)]

    doc = build(lines, {code: 10.0 for code in players})

    assert codes(doc) == players[:51]
    assert [r["rank"] for r in doc["rows"]][-2:] == [50, 50]
    assert doc["rows_qualifying"] == 52


def test_the_rows_shown_first_are_the_twelve_best_ranks_and_everyone_level_with_the_twelfth():
    # p11 to p13 are exactly level in 12th place, so fourteen rows open the list.
    points = [40 - i for i in range(11)] + [20, 20, 20, 10]
    players = [f"p{i:02d}" for i in range(len(points))]
    lines = [l for code, pts in zip(players, points) for l in games(code, 9, pir=pts)]

    doc = build(lines, {code: 10.0 for code in players})

    assert (len(doc["rows"]), doc["rows_first"], doc["rows_qualifying"]) == (15, 14, 15)


def test_fewer_than_twelve_eligible_are_all_listed_and_all_shown_first():
    doc = build(games("A", 9, pir=10) + games("B", 10, pir=30), {"A": 5.0, "B": 10.0})

    assert codes(doc) == ["B", "A"]
    assert (doc["rows_first"], doc["rows_qualifying"]) == (2, 2)


def test_the_exact_ratio_decides_not_the_shown_one():
    # Rich: 15.0 / 10.0 = 1.500. Cheap: 6.01 / 4.0 = 1.5025. Both show 1.50; Cheap's is higher.
    lines = games("Cheap", 9, pir=6.01) + games("Rich", 9, pir=15.0)

    doc = build(lines, {"Cheap": 4.0, "Rich": 10.0})

    assert [(r["player_code"], r["rank"], r["ratio"]) for r in doc["rows"]] == [("Cheap", 1, 1.5), ("Rich", 2, 1.5)]


def test_players_exactly_level_share_a_rank_and_more_fantasy_points_a_game_go_first():
    lines = games("Cheap", 9, pir=6.0) + games("Rich", 9, pir=15.0)

    doc = build(lines, {"Cheap": 4.0, "Rich": 10.0})

    assert [(r["player_code"], r["rank"]) for r in doc["rows"]] == [("Rich", 1), ("Cheap", 1)]


def test_a_player_the_injury_list_has_as_out_is_left_off_both_lists():
    lines = games("A", 9, pir=10) + games("B", 9, pir=30)
    players = [{"code": c, "name": c, "club": "MAD"} for c in "AB"]
    played = [game(g, f"2026-10-{g:02d}T18:00:00Z") for g in range(1, 10)]

    doc = value_board.build(lines, {"A": 5.0, "B": 5.0}, {"A": "A", "B": "B"}, players, played, out={"B"})

    assert codes(doc) == codes(doc, "last5_rows") == ["A"]


def test_level_on_ratio_and_fantasy_points_the_name_decides_ignoring_capitals_and_accents():
    lines = games("x", 9, pir=10) + games("y", 9, pir=10) + games("z", 9, pir=10)
    names = {"x": "Émile Zan", "y": "fabio Yilmaz", "z": "ante Aa"}

    doc = build(lines, {"x": 8.0, "y": 8.0, "z": 8.0}, names)

    assert codes(doc) == ["z", "x", "y"]



# --- The Last 5 list -------------------------------------------------------------------------


def test_a_last_5_row_is_his_average_over_his_last_5_games_against_current_credits():
    # Ten games: five at PIR 10, then five more: a win at PIR 20 (22 points) and four at PIR 12.
    lines = games("A", 5, pir=10) + [line("A", 6, pir=20, won=True)] + [line("A", g, pir=12) for g in range(7, 11)]
    # A game he was not on court for is not one of his last five.
    lines.append(line("A", 11, pir=50, minutes=0.0))

    doc = build(lines, {"A": 8.0})

    # (22 + 4 * 12) / 5 = 14.0, over 8 credits = 1.75.
    assert doc["last5_rows"] == [{"player_code": "A", "rank": 1, "credits": 8.0, "fantasy_points_avg": 14.0, "games": 10, "ratio": 1.75}]
    assert list(doc["last5_rows"][0]) == ["player_code", "rank", "credits", "fantasy_points_avg", "games", "ratio"]
    # The season board keeps his ten-game average: (5 * 10 + 22 + 4 * 12) / 10 = 12.0.
    assert doc["rows"][0]["fantasy_points_avg"] == 12.0


def test_his_last_5_games_are_the_latest_by_tip_off_then_game_code():
    # Game 1 was postponed and played last; games 8 and 9 tipped off at the same moment.
    dates = {1: "2026-11-30", 2: "2026-10-02", 3: "2026-10-03", 4: "2026-10-04", 5: "2026-10-05",
             6: "2026-10-06", 7: "2026-10-07", 8: "2026-10-20", 9: "2026-10-20"}
    played = [game(g, f"{d}T18:00:00Z") for g, d in dates.items()]
    pir = {1: 30.0, 2: 2.0, 3: 3.0, 4: 4.0, 5: 5.0, 6: 6.0, 7: 7.0, 8: 8.0, 9: 9.0}
    lines = [line("A", g, pir=v) for g, v in pir.items()]

    doc = build(lines, {"A": 10.0}, games=played)

    # Games 6, 7, 8, 9 and 1: (6 + 7 + 8 + 9 + 30) / 5 = 12.0.
    assert doc["last5_rows"][0]["fantasy_points_avg"] == 12.0


def test_the_last_5_list_uses_the_season_pool_nine_games_and_a_price_above_zero():
    lines = (
        games("nine", 9)
        + games("eight", 8, pir=40)
        + games("no_row", 9, pir=40)
        + games("zero", 9, pir=40)
        + games("unpriced", 9, pir=40)
    )
    prices = {"nine": 10.0, "eight": 5.0, "no_row": None, "zero": 0.0}

    doc = build(lines, prices, {c: c for c in ["nine", "eight", "no_row", "zero", "unpriced"]})

    assert codes(doc, "last5_rows") == ["nine"]


def test_a_player_with_none_of_his_last_5_among_his_clubs_last_3_games_is_left_off_the_last_5_list():
    # MAD played games 1 to 12. "Gone" stopped after game 9, so his club's last three (10, 11, 12)
    # hold none of his games; "Back" missed 9 to 11 but played game 12.
    lines = (
        games("Gone", 9, pir=30)
        + games("Back", 8, pir=20) + [line("Back", 12, pir=20)]
        + [line("Other", g) for g in range(1, 13)]
    )

    doc = build(lines, {"Gone": 10.0, "Back": 10.0, "Other": 10.0})

    assert codes(doc) == ["Gone", "Back", "Other"]
    assert codes(doc, "last5_rows") == ["Back", "Other"]


def test_lately_is_judged_by_his_current_clubs_last_3_games():
    # He played MAD's games 1 to 9 and then moved to BAR, which has played games 10 to 12 without him.
    played = [game(g, f"2026-10-{g:02d}T18:00:00Z") for g in range(1, 10)]
    played += [game(g, f"2026-10-{g:02d}T18:00:00Z", home="BAR", away="OLY") for g in range(10, 13)]

    doc = build(games("A", 9), {"A": 5.0}, games=played, clubs={"A": "BAR"})

    assert codes(doc) == ["A"]
    assert doc["last5_rows"] == []


def test_the_last_5_list_opens_on_the_twelve_best_ranks_on_the_exact_ratio_then_average_then_name():
    # Fourteen players at 10 credits; player i scores 10 + i fantasy points a game.
    players = [f"p{i:02d}" for i in range(14)]
    lines = [l for i, code in enumerate(players) for l in games(code, 9, pir=10 + i)]
    # Rich: 15.0 / 10.0 = 1.500. Cheap: 6.01 / 4.0 = 1.5025. Both show 1.50; Cheap's is higher.
    lines += games("Cheap", 9, pir=6.01) + games("Rich", 9, pir=15.0)
    # Level on ratio and average: the name decides, ignoring capitals and accents.
    lines += games("x", 9, pir=3) + games("z", 9, pir=3)
    prices = {code: 10.0 for code in players} | {"Cheap": 4.0, "Rich": 10.0, "x": 1.0, "z": 1.0}
    names = {c: c for c in prices} | {"x": "Émile Zan", "z": "ante Aa"}

    doc = build(lines, prices, names)

    # Cheap is 11th; p05 and Rich are exactly level at 1.5 with 15.0 a game, so both are 12th and
    # both listed, "p05" before "Rich".
    rows = doc["last5_rows"]
    assert codes(doc, "last5_rows")[:13] == ["z", "x"] + players[::-1][:8] + ["Cheap", "p05", "Rich"]
    assert [r["rank"] for r in rows][:13] == [1, 1, *range(3, 11), 11, 12, 12]
    assert (len(rows), doc["last5_rows_first"], doc["last5_rows_qualifying"]) == (18, 13, 18)
    rich = build(games("Cheap", 9, pir=6.01) + games("Rich", 9, pir=15.0), {"Cheap": 4.0, "Rich": 10.0})
    assert [(r["player_code"], r["ratio"]) for r in rich["last5_rows"]] == [("Cheap", 1.5), ("Rich", 1.5)]
