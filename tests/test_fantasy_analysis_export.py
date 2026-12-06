"""The fantasy analysis numbers on each ``all-players.json`` row: form over his last three games, his
fantasy ceiling, and his return against his price.

Tested on the builder with real ``gamelog.Line`` objects and rows shaped as ``players.json`` and
``games.json`` hold them, as in ``test_all_players_export``. "Games" are his games played this
season, oldest to newest; a game's fantasy points are PIR, plus a tenth in a win.
"""

from __future__ import annotations

import dataclasses

import pytest

from elfantasy.fantasy_join import FantasyValues
from test_all_players_export import build, game, line, played_games, player, row


def fours(*pirs: float, club: str = "MAD") -> list:
    """His lines in games 1, 2, … with these PIRs (no wins, so fantasy points = PIR)."""
    return [line("A", i, club=club, pir=p, minutes=10.0 + i) for i, p in enumerate(pirs, start=1)]


# --- Min L3 and Δ L3 ----------------------------------------------------------------------------


def test_min_l3_and_l3_change_use_his_last_three_games():
    lines = fours(10.0, 20.0, 30.0, 40.0)  # minutes 11, 12, 13, 14
    r = row(build(lines, [player("A")]), "A")

    assert r["minutes_last3"] == pytest.approx((12 + 13 + 14) / 3)
    assert r["last3_change"] == pytest.approx(30.0 - 25.0)


def test_with_fewer_than_four_games_min_l3_and_l3_change_are_null():
    r = row(build(fours(10.0, 20.0, 30.0), [player("A")]), "A")

    assert (r["minutes_last3"], r["last3_change"]) == (None, None)


def test_with_none_of_his_clubs_last_three_played_games_min_l3_and_l3_change_are_null():
    lines = fours(10.0, 20.0, 30.0, 40.0)
    games = played_games(1, 2, 3, 4, 5, 6, 7)  # his club played 5, 6 and 7 without him

    r = row(build(lines, [player("A")], games), "A")

    assert (r["minutes_last3"], r["last3_change"]) == (None, None)


def test_one_of_his_clubs_last_three_played_games_is_enough():
    lines = fours(10.0, 20.0, 30.0, 40.0)
    games = played_games(1, 2, 3, 4, 5, 6)  # 4 is the club's third-last game

    r = row(build(lines, [player("A")], games), "A")

    assert r["minutes_last3"] == pytest.approx(13.0)
    assert r["last3_change"] == pytest.approx(5.0)


def test_the_clubs_last_three_games_are_its_own_played_games_by_tip_off():
    # He played games 5-8; his club then played 1, 2 and 3, which come later by tip-off.
    lines = [line("A", c, pir=10.0) for c in (5, 6, 7, 8)]
    later = [game(c, f"2026-11-{c:02d}T18:00:00Z", home="BAR", away="MAD") for c in (1, 2, 3)]
    others = [game(c, f"2026-12-{c:02d}T18:00:00Z", home="PAN", away="OLY") for c in (9, 10, 11)]
    unplayed = [game(12, "2026-12-20T18:00:00Z", played=False)]

    r = row(build(lines, [player("A")], played_games(5, 6, 7, 8) + later + others + unplayed), "A")
    assert (r["minutes_last3"], r["last3_change"]) == (None, None)

    # Without the club's later games, other clubs' games and an unplayed game do not push his out.
    r = row(build(lines, [player("A")], played_games(5, 6, 7, 8) + others + unplayed), "A")
    assert r["minutes_last3"] == pytest.approx(20.0)


def test_the_club_is_his_club_in_players_json():
    # He played games 1-4 for MAD and is listed at TEL, whose last three games did not include him.
    lines = fours(10.0, 20.0, 30.0, 40.0)
    games = played_games(1, 2, 3, 4) + [
        game(c, f"2026-10-{c:02d}T18:00:00Z", home="TEL", away="BAR") for c in (5, 6, 7)
    ]

    r = row(build(lines, [player("A", club="TEL")], games), "A")

    assert (r["minutes_last3"], r["last3_change"]) == (None, None)


# --- Starts L3 -----------------------------------------------------------------------------------


def started(*starts: bool) -> list:
    """His lines in games 1, 2, … with these starts."""
    return [line("A", i, started=s) for i, s in enumerate(starts, start=1)]


@pytest.mark.parametrize(
    "starts, count",
    [
        ((True, True, False, False, False), 0),
        ((False, False, True, False, True), 2),
        ((False, True, True, True), 3),
    ],
)
def test_starts_l3_counts_his_starts_in_his_last_three_games(starts, count):
    r = row(build(started(*starts), [player("A")]), "A")

    assert r["starts_last3"] == count


def test_starts_l3_counts_his_last_three_by_tip_off():
    # Game codes 1-4; games 1 and 2 tipped off last, so his last three are 4, 1 and 2.
    lines = started(True, True, True, False)
    games = [game(c, f"2026-10-{c + 10:02d}T18:00:00Z") for c in (1, 2)] + [
        game(c, f"2026-10-{c:02d}T18:00:00Z") for c in (3, 4)
    ]

    assert row(build(lines, [player("A")], games), "A")["starts_last3"] == 2


def test_starts_l3_is_null_under_the_min_l3_rule():
    too_few = row(build(started(True, True, True), [player("A")]), "A")
    not_lately = row(build(started(True, True, True, True), [player("A")], played_games(1, 2, 3, 4, 5, 6, 7)), "A")

    assert (too_few["starts_last3"], not_lately["starts_last3"]) == (None, None)


# --- FPI -----------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "pirs, ceiling",
    [
        ((30.0, 10.0, 20.0), 26.0),  # spot 1.6 of 10, 20, 30
        ((5.0, 1.0, 4.0, 2.0, 3.0), 4.2),  # spot 3.2 of 1..5
        ((1.0, 2.0, 3.0, 4.0, 5.0, 6.0), 5.0),  # spot 4.0: exactly a game
    ],
)
def test_fpi_is_the_80th_percentile_of_his_fantasy_points(pirs, ceiling):
    r = row(build(fours(*pirs), [player("A")]), "A")

    assert r["ceiling"] == pytest.approx(ceiling)


def test_with_fewer_than_three_games_fpi_is_null():
    r = row(build(fours(10.0, 20.0), [player("A")]), "A")

    assert r["ceiling"] is None


# --- Diff and the hit rates ----------------------------------------------------------------------


def test_diff_and_hit_rates_compare_his_fantasy_points_with_his_credits():
    lines = fours(10.0, 15.0, 9.9, 20.0)
    fantasy = {"A": FantasyValues(fantasy_id=1, price=10.0, owned=1.0)}

    r = row(build(lines, [player("A")], fantasy=fantasy), "A")

    assert r["price_difference"] == pytest.approx(13.725 - 10.0)
    assert r["hit_rate_1x"] == pytest.approx(75.0)  # 10, 15 and 20 reach 10
    assert r["hit_rate_1_5x"] == pytest.approx(50.0)  # 15 and 20 reach 15


@pytest.mark.parametrize("credits, pir", [(8.8, 12.0), (4.4, 6.0)])
def test_a_game_exactly_on_the_line_reaches_it(credits, pir):
    # 12 PIR in a win is 13.2 fantasy points, exactly 1.5 × 8.8; in floats 1.5 × 8.8 is 13.200000000000001.
    lines = [line("A", 1, pir=pir, won=True), line("A", 2, pir=0.0)]
    fantasy = {"A": FantasyValues(fantasy_id=1, price=credits, owned=1.0)}

    r = row(build(lines, [player("A")], fantasy=fantasy), "A")

    assert r["hit_rate_1_5x"] == pytest.approx(50.0)


def test_a_game_scored_by_the_fantasy_game_exactly_on_the_line_reaches_it():
    lines = [dataclasses.replace(line("A", 1), fantasy_points=13.2), line("A", 2, pir=0.0)]
    fantasy = {"A": FantasyValues(fantasy_id=1, price=8.8, owned=1.0)}

    r = row(build(lines, [player("A")], fantasy=fantasy), "A")

    assert (r["hit_rate_1x"], r["hit_rate_1_5x"]) == (pytest.approx(50.0), pytest.approx(50.0))


def test_without_credits_diff_and_hit_rates_are_null():
    r = row(build(fours(10.0, 20.0, 30.0), [player("A")], fantasy={"A": FantasyValues()}), "A")

    assert (r["price_difference"], r["hit_rate_1x"], r["hit_rate_1_5x"]) == (None, None, None)
