"""Consistency tags, the small-sample marker, player roles and usage %: our own rules.

The tag, marker and role rules are tested on their own, row by row of their tables; usage and every
field on a row are tested through the all-players builder with real ``gamelog.Line`` objects, so the
inputs are proven to be worked out from his games.
"""

from __future__ import annotations

import pytest

from elfantasy import tags_and_roles
from test_all_players_export import build, line, player, row, totals_of


# --- Consistency tag ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "points, tag",
    [
        ([10.0, 30.0, 0.0, 50.0], "bal"),  # 4 games: too few to decide, whatever the swing
        ([0.0, 0.0, 0.0, 0.0, 0.0], "boom"),  # mean 0: swing cannot be worked out
        ([-2.0, -1.0, 0.0, 1.0, -3.0], "boom"),  # mean below 0
        ([10.0, 10.0, 10.0, 10.0, 10.0], "safe"),  # swing 0
        ([3.0, 17.0, 3.0, 17.0, 10.0], "safe"),  # swing about 0.63
        ([0.0, 20.0, 0.0, 20.0, 10.0, 10.0, 0.0, 20.0], "bal"),  # swing about 0.79
        ([0.0, 0.0, 0.0, 0.0, 50.0], "boom"),  # swing 2.0
    ],
)
def test_the_consistency_tag_follows_its_table_first_row_that_fits(points, tag):
    assert tags_and_roles.consistency(points) == tag


def _five_games_with_swing(swing: float) -> list[float]:
    """Five games with mean 10 and population spread ``10 × swing``."""
    size = 10.0 * swing * (5 / 4) ** 0.5
    return [10.0 + size * x for x in (1.0, -1.0, 1.0, -1.0, 0.0)]


@pytest.mark.parametrize("swing, tag", [(0.699, "safe"), (0.701, "bal"), (0.999, "bal"), (1.001, "boom")])
def test_the_swing_bounds_are_below_0_7_safe_from_0_7_up_to_1_0_bal_and_from_1_0_boom(swing, tag):
    assert tags_and_roles.consistency(_five_games_with_swing(swing)) == tag


@pytest.mark.parametrize("games, small", [(1, True), (7, True), (8, False), (30, False)])
def test_the_small_sample_marker_is_set_below_8_games(games, small):
    assert tags_and_roles.small_sample(games) is small


# --- Role -----------------------------------------------------------------------------------

#: Inputs that fit no row but the last: a role player.
HELPER = dict(games=10, minutes=25.0, pts30=10.0, ast30=2.0, reb30=3.0, three_share=0.35, usage_pct=18.0, position="G")


@pytest.mark.parametrize(
    "inputs, role",
    [
        # 1: too little to decide, even with a scorer's numbers
        (dict(games=3), None),
        (dict(minutes=8.99), None),
        (dict(games=3, usage_pct=30.0, pts30=20.0), None),
        (dict(games=4, minutes=9.0), "helper"),
        # 2: go-to scorer, before creator
        (dict(usage_pct=23.5, pts30=15.0), "scorer"),
        (dict(usage_pct=23.49, pts30=20.0), "helper"),
        (dict(usage_pct=30.0, pts30=14.99), "helper"),
        (dict(usage_pct=30.0, pts30=20.0, ast30=6.0), "scorer"),
        # no usage: row 2 cannot fit and row 3 is next
        (dict(usage_pct=None, pts30=30.0), "helper"),
        (dict(usage_pct=None, pts30=30.0, ast30=4.3), "creator"),
        # 3: creator, before inside
        (dict(ast30=4.3), "creator"),
        (dict(ast30=4.29), "helper"),
        (dict(ast30=5.0, three_share=0.1, position="C"), "creator"),
        # 4: inside scorer — a center or a rebounder who seldom shoots threes
        (dict(three_share=0.32, position="C"), "inside"),
        (dict(three_share=0.32, reb30=5.5, position="G"), "inside"),
        (dict(three_share=0.32, reb30=5.49, position="F"), "helper"),
        (dict(three_share=0.33, position="C", reb30=8.0), "helper"),
        (dict(three_share=0.0, position="C"), "inside"),  # tried no shot: share 0
        (dict(three_share=0.1, position=None), "helper"),  # no position: not a center
        (dict(three_share=0.1, position=None, reb30=6.0), "inside"),
        # 5: shooter
        (dict(three_share=0.4), "shooter"),
        (dict(three_share=0.39), "helper"),
        # 6: anything else
        ({}, "helper"),
    ],
)
def test_the_role_follows_its_table_first_row_that_fits(inputs, role):
    assert tags_and_roles.role(**{**HELPER, **inputs}) == role


# --- Usage % --------------------------------------------------------------------------------


def test_usage_is_his_share_of_his_clubs_attacks_while_on_court_over_all_his_games():
    lines = [
        # Game 1 at MAD, 40 minutes: 200 player minutes.
        line("A", 1, club="MAD", minutes=30.0, two_points_attempted=6.0, three_points_attempted=4.0,
             free_throws_attempted=5.0, turnovers=2.0),  # 14.2 attacks
        line("B", 1, club="MAD", minutes=100.0, two_points_attempted=10.0, turnovers=1.0),  # 11
        line("X", 1, club="MAD", minutes=70.0, three_points_attempted=5.0),  # 5; not in players.json
        line("D", 1, club="BAR", minutes=200.0, two_points_attempted=80.0),  # the other club
        # Game 2 at BAR after a move, with one overtime: 225 player minutes, a length of 45.
        line("A", 2, club="BAR", minutes=40.0, two_points_attempted=8.0),  # 8
        line("D", 2, club="BAR", minutes=185.0, two_points_attempted=10.0, free_throws_attempted=5.0),  # 12.2
        line("B", 2, club="MAD", minutes=225.0, two_points_attempted=50.0),  # the other club
        # Game 3: in the squad, not on court; not one of his games.
        line("A", 3, club="BAR", minutes=0.0, free_throws_attempted=2.0),
        line("D", 3, club="BAR", minutes=200.0, two_points_attempted=10.0),
    ]
    doc = build(lines, [player("A", club="BAR"), player("B"), player("D", club="BAR")])

    his_attacks, club_length = 14.2 + 8.0, 40.0 + 45.0
    his_minutes, club_attacks = 30.0 + 40.0, (14.2 + 11.0 + 5.0) + (8.0 + 12.2)
    assert row(doc, "A")["usage_pct"] == pytest.approx(100 * his_attacks * club_length / (his_minutes * club_attacks))


def test_the_club_attacks_are_its_official_totals_with_the_turnovers_credited_to_the_team():
    # Sylvain Francisco's case: the scorer credits turnovers to the team (a shot-clock violation),
    # which no player line holds. They are attacks the club finished, as in the team ratings.
    lines = [
        line("A", 1, minutes=40.0, two_points_attempted=10.0, turnovers=2.0),  # 12 attacks
        line("B", 1, minutes=160.0, two_points_attempted=36.0),  # 36
    ]
    totals = totals_of(lines, team_turnovers={(1, "MAD"): 2.0})  # 50 attacks for the club

    doc = build(lines, [player("A"), player("B")], team_totals=totals)

    assert row(doc, "A")["usage_pct"] == pytest.approx(100 * 12 * 40 / (40 * 50))


def test_a_game_without_the_clubs_official_totals_is_left_out_of_his_usage():
    lines = [
        line("A", 1, minutes=20.0, two_points_attempted=5.0), line("B", 1, minutes=180.0, two_points_attempted=15.0),
        line("A", 2, minutes=30.0, two_points_attempted=20.0), line("B", 2, minutes=170.0, two_points_attempted=20.0),
    ]
    totals = [t for t in totals_of(lines) if t.game_code == 1]

    doc = build(lines, [player("A"), player("B")], team_totals=totals)

    assert row(doc, "A")["usage_pct"] == pytest.approx(100 * 5 * 40 / (20 * 20))


def test_usage_is_0_when_he_finished_no_attack_and_null_when_his_club_finished_none():
    lines = [
        line("A", 1, minutes=20.0),
        line("B", 1, minutes=20.0, turnovers=1.0),
        line("C", 2, club="PAN", minutes=25.0),
        line("E", 2, club="PAN", minutes=25.0),
    ]
    doc = build(lines, [player("A"), player("B"), player("C", club="PAN")])

    assert row(doc, "A")["usage_pct"] == 0.0
    assert row(doc, "B")["usage_pct"] == pytest.approx(100 * 1 * (40 / 5) / (20 * 1))
    assert row(doc, "C")["usage_pct"] is None


# --- On each all-players row ----------------------------------------------------------------


def test_each_row_carries_the_tag_and_marker_of_his_fantasy_points_and_games():
    lines = (
        [line("A", g, pir=10.0, won=g % 2 == 0) for g in range(1, 9)]  # 10 and 11: steady, 8 games
        + [line("B", g, pir=p) for g, p in enumerate([0.0, 0.0, 0.0, 0.0, 50.0], start=1)]
        + [line("C", 1, pir=40.0)]
    )
    doc = build(lines, [player("A"), player("B"), player("C")])

    assert [(row(doc, c)["consistency"], row(doc, c)["small_sample"]) for c in "ABC"] == [
        ("safe", False), ("boom", True), ("bal", True),
    ]


def test_one_game_gives_bal_small_sample_and_no_role():
    r = row(build([line("A", 1, minutes=35.0, points=30.0, assists=10.0)], [player("A")]), "A")

    assert (r["consistency"], r["small_sample"], r["role"]) == ("bal", True, None)


def test_the_role_reads_per_30_minute_numbers_from_his_per_game_averages():
    # 4 games of 20 minutes: 3 assists a game is 4.5 per 30 minutes; at 25 minutes it is 3.6.
    lines = [line("A", g, minutes=20.0, assists=3.0, two_points_attempted=5.0) for g in range(1, 5)]
    lines += [line("B", g, minutes=25.0, assists=3.0, two_points_attempted=5.0) for g in range(1, 5)]
    doc = build(lines, [player("A"), player("B")])

    assert (row(doc, "A")["role"], row(doc, "B")["role"]) == ("creator", "helper")


def test_a_go_to_scorer_needs_his_usage_and_points_per_30_minutes():
    # He finishes 10 of his club's 20 attacks a game in 20 of its 40 minutes: usage 100.
    # 10 points in 20 minutes is 15 per 30 minutes.
    lines = []
    for g in range(1, 5):
        lines += [
            line("A", g, minutes=20.0, points=10.0, two_points_attempted=10.0),
            line("B", g, minutes=180.0, points=9.0, two_points_attempted=10.0),
        ]
    doc = build(lines, [player("A"), player("B")])

    assert row(doc, "A")["usage_pct"] == pytest.approx(100.0)
    assert row(doc, "A")["role"] == "scorer"


def test_the_three_share_comes_from_season_totals_not_a_mean_of_games():
    # Totals: 13 threes of 41 shots (0.32); the mean of the games' shares would be 0.44, a shooter.
    lines = [line("A", 1, three_points_attempted=1.0)]
    lines += [line("A", g, three_points_attempted=3.0, two_points_attempted=7.0) for g in range(2, 6)]
    doc = build(lines, [player("A", position="Guard")])

    assert row(doc, "A")["role"] == "helper"


@pytest.mark.parametrize("position, role", [("Center", "inside"), ("Guard", "helper"), (None, "helper")])
def test_the_inside_row_reads_the_position_in_players_json_and_no_shot_counts_as_no_three(position, role):
    lines = [line("A", g, minutes=20.0, rebounds=2.0) for g in range(1, 5)]  # never tried a shot

    assert row(build(lines, [player("A", position=position)]), "A")["role"] == role
