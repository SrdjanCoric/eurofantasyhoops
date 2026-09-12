from datetime import datetime, timedelta

from elfantasy import config
from elfantasy.models import Game, PreseasonGame
from elfantasy.ratings import (
    carry_over,
    expected_score,
    fit_elo,
    preseason_form,
    win_probability,
)

START = datetime(2025, 10, 1)


def game(n, home, away, home_score, away_score):
    return Game(
        game_code=n, season="E2025", round_number=n, phase="RS",
        date=START + timedelta(days=n), home_code=home, away_code=away,
        played=True, home_score=home_score, away_score=away_score,
    )


def test_equal_ratings_give_even_odds():
    assert expected_score(1500, 1500) == 0.5


def test_winning_raises_a_rating_and_losing_lowers_the_opponent():
    ratings = fit_elo([game(1, "OLY", "MAD", 92, 85)])
    assert ratings["OLY"] > config.ELO_START > ratings["MAD"]


def test_elo_is_zero_sum_between_the_two_clubs():
    ratings = fit_elo([game(1, "OLY", "MAD", 92, 85)])
    total = ratings["OLY"] + ratings["MAD"]
    assert abs(total - 2 * config.ELO_START) < 1e-9


def test_a_bigger_margin_moves_the_rating_further():
    narrow = fit_elo([game(1, "OLY", "MAD", 86, 85)])["OLY"]
    blowout = fit_elo([game(1, "OLY", "MAD", 110, 85)])["OLY"]
    assert blowout > narrow


def test_unplayed_games_are_ignored():
    scheduled = game(1, "OLY", "MAD", 0, 0)
    scheduled.played = False
    assert fit_elo([scheduled]) == {}


def test_carry_over_pulls_ratings_toward_the_mean_without_reordering_them():
    before = {"OLY": 1700.0, "MAD": 1600.0, "ASV": 1300.0}
    after = carry_over(before)
    assert after["OLY"] < before["OLY"]
    assert after["ASV"] > before["ASV"]
    assert after["OLY"] > after["MAD"] > after["ASV"]


def test_home_advantage_favours_the_home_side_between_equal_clubs():
    assert win_probability({"A": 1500.0, "B": 1500.0}, "A", "B") > 0.5


def test_win_probabilities_of_the_two_sides_sum_to_one():
    ratings = {"A": 1620.0, "B": 1430.0}
    home = win_probability(ratings, "A", "B", for_team="A")
    away = win_probability(ratings, "A", "B", for_team="B")
    assert abs(home + away - 1.0) < 1e-12


def test_a_club_with_no_history_is_treated_as_average():
    ratings = {"A": 1500.0}
    assert abs(win_probability(ratings, "A", "NEW") - win_probability(ratings, "A", "B")) < 1e-12


def test_preseason_form_is_a_win_rate_over_decided_friendlies_only():
    results = [
        PreseasonGame("MAD", "Breogan", "Aug 29", 102, 110),
        PreseasonGame("MAD", "Baskonia", "Sep 5", 121, 80),
        PreseasonGame("MAD", "Unicaja", "Sep 20"),          # not yet played
        PreseasonGame("MAD", "Askatuak", "Sep 2", cancelled=True),
    ]
    assert preseason_form(results) == {"MAD": 0.5}


def test_preseason_form_only_nudges_the_win_probability():
    ratings = {"A": 1500.0, "B": 1500.0}
    base = win_probability(ratings, "A", "B")
    tilted = win_probability(ratings, "A", "B", form={"A": 1.0, "B": 0.0})
    assert 0 < tilted - base < 0.10
