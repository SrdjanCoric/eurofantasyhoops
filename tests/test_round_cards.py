"""``round-cards.json``: player of the round, round in numbers and highest PIR this season.

The rules are tested on games in the shape ``games.json`` writes and on real ``gamelog.Line``
objects. The command itself is tested in ``test_site_data_round_cards``.
"""

from __future__ import annotations

from elfantasy import gamelog, round_cards


def game(code: int, rnd: int, *, played: bool = True) -> dict:
    return {
        "id": f"E2026-{code}",
        "season": "E2026",
        "game_code": code,
        "round": rnd,
        "phase": "RS",
        "date": "2026-12-03T19:00:00Z",
        "home": "MAD",
        "away": "BAR",
        "played": played,
        "home_score": 80 if played else None,
        "away_score": 75 if played else None,
    }


def line(
    code: str, rnd: int, pir: float, *, points: float = 0.0, rebounds: float = 0.0, assists: float = 0.0,
    minutes: float = 20.0, club: str = "MAD",
) -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=code, team_code=club, game_code=rnd, round_number=rnd,
        opponent="BAR", home=True, won=True, started=False, minutes=minutes, pir=pir, points=points,
        rebounds=rebounds, assists=assists, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0,
        fouls_committed=0.0,
    )


def build(games: list[dict], lines: list[gamelog.Line] = (), names: dict[str, str] | None = None) -> dict:
    names = names if names is not None else {l.player_code: l.player_code for l in lines}
    return round_cards.build(games, list(lines), names)


def season(rounds: int) -> list[dict]:
    """``rounds`` complete rounds of one game each, then one unplayed round."""
    return [game(r, r) for r in range(1, rounds + 1)] + [game(rounds + 1, rounds + 1, played=False)]


def history(code: str, pirs: list[float]) -> list[gamelog.Line]:
    """One line per round from round 1, with these PIRs."""
    return [line(code, r, pir) for r, pir in enumerate(pirs, 1)]


# --- Last completed round --------------------------------------------------------------


def test_a_season_with_no_games_played_has_no_round_and_every_card_is_empty():
    cards = build([game(1, 1, played=False), game(2, 2, played=False)])

    assert cards == {"round": None, "player_of_round": None, "top": [], "surprise": None, "season_best": None}


def test_a_season_with_no_games_at_all_has_no_round():
    assert build([])["round"] is None


def test_a_round_is_complete_when_every_game_in_it_has_been_played():
    games = [game(1, 1), game(2, 1), game(3, 2), game(4, 2, played=False)]

    assert round_cards.last_completed_round(games) == 1


def test_a_round_held_back_by_a_postponed_game_counts_once_a_later_round_has_a_played_game():
    held = [game(1, 1), game(2, 1, played=False), game(3, 2, played=False)]
    moved_on = [game(1, 1), game(2, 1, played=False), game(3, 2), game(4, 2, played=False)]

    assert round_cards.last_completed_round(held) is None
    assert round_cards.last_completed_round(moved_on) == 1


def test_the_last_completed_round_is_the_highest_complete_one():
    games = [game(1, 1), game(2, 2), game(3, 3), game(4, 4, played=False)]

    assert round_cards.last_completed_round(games) == 3


def test_lines_of_a_round_in_progress_are_not_the_round_shown():
    games = [game(1, 1), game(2, 2), game(3, 2, played=False)]
    lines = [line("A", 1, 10), line("B", 2, 40)]

    cards = build(games, lines)

    assert cards["round"] == 1
    assert cards["player_of_round"] == {"player_code": "A", "pir": 10}


# --- Player of the round and the top five ------------------------------------------------


def test_the_player_of_the_round_has_the_highest_pir_among_those_who_played_in_it():
    lines = [
        line("A", 1, 22, points=18), line("B", 1, 35, points=29), line("C", 1, 50, minutes=0.0),
        line("D", 2, 60),
    ]

    cards = build(season(1), lines)

    assert cards["round"] == 1
    assert cards["player_of_round"] == {"player_code": "B", "pir": 35}


def test_the_top_five_ranks_by_pir_keep_every_player_level_with_the_fifth():
    lines = [
        line("p1", 1, 20, points=10), line("p2", 1, 30, points=12), line("p3", 1, 20, points=14),
        line("p4", 1, 20, points=10), line("p5", 1, 31, points=1), line("p6", 1, 5),
        line("p7", 1, 20.0, points=10.0, rebounds=7.0, assists=3.0),
    ]
    names = {"p1": "Zed Alpha", "p2": "B", "p3": "Zach Cole", "p4": "émile Brun", "p5": "E", "p6": "F", "p7": "Ernst Adams"}

    cards = build(season(1), lines, names)

    # p3, p4, p7 and p1 all have 20 PIR: they share 3rd, so all four are listed, more points first.
    assert [(r["player_code"], r["rank"]) for r in cards["top"]] == [
        ("p5", 1), ("p2", 2), ("p3", 3), ("p4", 3), ("p7", 3), ("p1", 3)]
    assert cards["top"][4] == {"player_code": "p7", "rank": 3, "pir": 20, "points": 10, "rebounds": 7, "assists": 3}
    assert all(isinstance(r[k], int) for r in cards["top"] for k in ("pir", "points", "rebounds", "assists"))
    assert cards["player_of_round"] == {"player_code": "p5", "pir": 31}


def test_names_are_compared_without_capitals_or_accents():
    lines = [line("x", 1, 10), line("y", 1, 10), line("z", 1, 10)]
    names = {"x": "Émile Zan", "y": "fabio Yilmaz", "z": "ante Aa"}

    cards = build(season(1), lines, names)

    assert [r["player_code"] for r in cards["top"]] == ["z", "x", "y"]


def test_fewer_than_five_players_in_the_round_are_all_listed():
    lines = [line("A", 1, 3), line("B", 1, 9)]

    cards = build(season(1), lines)

    assert [r["player_code"] for r in cards["top"]] == ["B", "A"]


def test_a_negative_pir_rounds_to_a_whole_number():
    cards = build(season(1), [line("A", 1, -3.0)])

    assert cards["top"][0]["pir"] == -3
    assert cards["player_of_round"] == {"player_code": "A", "pir": -3}


# --- The surprise -------------------------------------------------------------------------


def test_the_surprise_is_the_player_furthest_above_his_season_average_including_the_round():
    lines = history("A", [5, 5, 5, 5, 30]) + history("B", [10, 10, 10, 10, 34])

    cards = build(season(5), lines)

    # A: 30 - 10.0 = 20.0; B: 34 - 14.8 = 19.2
    # The 5 games he needs is written with him, so the card can state it.
    assert cards["surprise"] == {"player_code": "A", "pir": 30, "season_avg": 10.0, "delta": 20.0, "min_games": 5}


def test_a_player_with_fewer_than_five_games_is_not_eligible():
    lines = [line("A", r, pir) for r, pir in zip(range(2, 6), [1, 1, 1, 40])] + history("B", [0, 0, 0, 0, 10])

    cards = build(season(5), lines)

    assert cards["surprise"]["player_code"] == "B"


def test_with_nobody_eligible_there_is_no_surprise():
    lines = history("A", [1, 1, 1, 40])

    cards = build(season(4), lines)

    assert cards["surprise"] is None


def test_with_the_largest_margin_zero_or_below_there_is_no_surprise():
    level = history("A", [10, 10, 10, 10, 10])
    below = history("A", [12, 12, 12, 12, 4])

    assert build(season(5), level)["surprise"] is None
    assert build(season(5), below)["surprise"] is None


def test_a_player_who_did_not_play_in_the_round_is_not_the_surprise():
    lines = history("A", [1, 1, 1, 1, 1, 1]) + [line("A", 7, 50, minutes=0.0)] + history("B", [5, 5, 5, 5, 5, 5, 6])

    cards = build(season(7), lines)

    assert cards["surprise"]["player_code"] == "B"


def test_level_margins_go_to_the_higher_pir_in_the_round_then_the_name():
    # A: 25 - 9 = 16 with 25 in the round; B: 21 - 5 = 16 with 21; C level with A.
    lines = (
        history("A", [5, 5, 5, 5, 25]) + history("B", [0, 0, 0, 4, 21])
        + history("C", [5, 5, 5, 5, 25])
    )
    names = {"A": "Zoran Ilic", "B": "Ante Babic", "C": "Ivan Horvat"}

    cards = build(season(5), lines, names)

    assert cards["surprise"]["player_code"] == "C"


def test_the_delta_is_worked_out_from_the_unrounded_average():
    # Average 64 / 6 = 10.666..., shown 10.7; delta 24 - 10.666... = 13.333..., shown 13.3.
    lines = history("A", [8, 8, 8, 8, 8, 24])

    cards = build(season(6), lines)

    assert cards["surprise"] == {"player_code": "A", "pir": 24, "season_avg": 10.7, "delta": 13.3, "min_games": 5}


def test_the_unrounded_margin_decides_the_order():
    # A: 25 - 10.04 = 14.96 (shown 15.0); B: 21 - 6.0 = 15.0. B is truly higher.
    lines = history("A", [6.3, 6.3, 6.3, 6.3, 25.0]) + history("B", [2.25, 2.25, 2.25, 2.25, 21.0])

    cards = build(season(5), lines)

    assert cards["surprise"]["player_code"] == "B"


# --- Highest PIR this season --------------------------------------------------------------


def test_the_season_best_has_the_highest_pir_per_game_among_players_with_eight_games():
    lines = history("A", [20] * 8) + history("B", [30] * 7) + history("C", [10] * 9)

    cards = build(season(9), lines)

    assert cards["season_best"] == {"player_code": "A", "pir_avg": 20.0, "games": 8, "min_games": 8}


def test_games_he_did_not_play_do_not_count_towards_the_eight():
    lines = history("A", [20] * 7) + [line("A", 8, 0, minutes=0.0)]

    assert build(season(8), lines)["season_best"] is None


def test_with_nobody_at_eight_games_there_is_no_season_best():
    lines = history("A", [20] * 7)

    assert build(season(7), lines)["season_best"] is None


def test_the_exact_figure_decides_then_more_games_then_name():
    # A 20.04 over 8 games and B 20.0 over 9 both show 20.0, but A's is higher.
    lines = history("A", [20.0] * 7 + [20.32]) + history("B", [20.0] * 9)
    assert build(season(9), lines)["season_best"]["player_code"] == "A"
    # Exactly level: more games first.
    lines = history("A", [20.0] * 8) + history("B", [20.0] * 9)
    assert build(season(9), lines)["season_best"]["player_code"] == "B"

    # Same games and same figure: the name decides.
    lines = history("A", [20.0] * 8) + history("B", [20.0] * 8)
    names = {"A": "Zeljko Obradovic", "B": "Ante Zizic"}
    assert build(season(8), lines, names)["season_best"]["player_code"] == "B"


def test_a_player_with_two_clubs_counts_as_one_player_across_both():
    lines = [line("A", r, 20, club="MAD") for r in range(1, 5)] + [line("A", r, 20, club="BAR") for r in range(5, 9)]
    lines += history("B", [15] * 8)

    cards = build(season(8), lines)

    assert cards["season_best"] == {"player_code": "A", "pir_avg": 20.0, "games": 8, "min_games": 8}


def test_the_season_average_rounds_to_one_decimal():
    lines = history("A", [10, 10, 10, 10, 10, 10, 10, 11])

    assert build(season(8), lines)["season_best"]["pir_avg"] == 10.1
