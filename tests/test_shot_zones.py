"""Shot choice by zone: which zone each attempt falls in, and each player's ``zones`` block.

Shot records are the shot reader's own ``Shot`` record; positions are centimetres from the centre of
the basket, ``x`` across and ``y`` up the court.
"""

from __future__ import annotations

import pytest

from elfantasy import shot_zones
from elfantasy.shots import Shot

ME = "000001"


def shot(code: str = ME, *, made: bool = False, three: bool = False, x: int | None = 0, y: int | None = 0) -> Shot:
    return Shot(
        player_code=code, team_code="ZAL", game_code=1, round_number=1, made=made, three=three,
        x=x, y=None if x is None else y, fast_break=False, second_chance=False, off_turnover=False,
    )


def zone_row(block: dict, name: str) -> dict:
    return next(z for z in block["by_zone"] if z["zone"] == name)


# --- Which zone ------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("x", "y", "three", "expected"),
    [
        (0, 0, False, "at_the_rim"),
        (125, 0, False, "at_the_rim"),
        (0, -125, False, "at_the_rim"),
        (75, 100, False, "at_the_rim"),          # distance exactly 125
        (0, 126, False, "paint"),
        (245, 422, False, "paint"),
        (-245, 300, False, "paint"),
        (0, -200, False, "paint"),               # behind the basket, inside the lane's width
        (246, 0, False, "mid_range"),
        (-246, 200, False, "mid_range"),
        (0, 423, False, "mid_range"),
        (0, 449, False, "mid_range"),
        (0, 450, False, "long_two"),
        (450, 0, False, "long_two"),
        (-270, 360, False, "long_two"),          # distance exactly 450
        (0, 0, True, "three"),                   # a three by its shot type, wherever it was taken
        (690, 0, True, "three"),
        (0, 300, True, "three"),
    ],
)
def test_each_placed_attempt_lands_in_the_zone_the_table_gives(x, y, three, expected):
    assert shot_zones.zone(shot(x=x, y=y, three=three)) == expected


@pytest.mark.parametrize("three", [False, True])
def test_an_attempt_with_no_position_is_in_no_zone(three):
    assert shot_zones.zone(shot(x=None, three=three)) is None


# --- His numbers per zone --------------------------------------------------------------


def test_the_block_counts_his_shots_and_lists_the_five_zones_in_the_cards_order():
    shots = [
        shot(made=True, x=0, y=50),                       # rim, made
        shot(made=True, x=0, y=60),                       # rim, made
        shot(made=False, x=0, y=70),                      # rim, missed
        shot(made=True, x=100, y=300),                    # paint, made
        shot(made=True, three=True, x=600, y=300),        # three, made
        shot(made=False, three=True, x=-600, y=300),      # three, missed
        shot(made=True, three=True, x=None),              # three with no position: points, no zone
        shot(made=False, x=None),                         # two with no position
        shot("000002", made=True, x=0, y=0),              # someone else
    ]

    block = shot_zones.ShotZones(shots).block(ME)

    assert block["total_shots"] == 8
    assert block["placed_shots"] == 6
    assert block["points_per_shot"] == 1.5                 # 12 points from 8 shots, with or without a position
    assert [z["zone"] for z in block["by_zone"]] == ["at_the_rim", "paint", "mid_range", "long_two", "three"]
    # A share is of all 8 of his shots: the two with no position are in no zone but still his.
    rim = zone_row(block, "at_the_rim")
    assert (rim["shots"], rim["made"], rim["share"], rim["made_pct"], rim["points_per_shot"]) == (3, 2, 37.5, 66.7, 1.33)
    three = zone_row(block, "three")
    assert (three["shots"], three["made"], three["share"], three["made_pct"], three["points_per_shot"]) == (2, 1, 25.0, 50.0, 1.5)
    assert sum(z["shots"] for z in block["by_zone"]) == block["placed_shots"]


def test_a_zone_with_no_shots_has_zero_counts_and_no_rates_but_keeps_the_league_value():
    shots = [shot(made=True, x=0, y=0), shot("000002", made=True, x=0, y=440), shot("000002", made=False, x=0, y=440)]

    mid = zone_row(shot_zones.ShotZones(shots).block(ME), "mid_range")

    assert mid == {
        "zone": "mid_range", "shots": 0, "made": 0, "share": 0.0, "made_pct": None, "points_per_shot": None,
        "league_points_per_shot": 1.0, "versus_league": None, "frequency_percentile": None, "payoff_percentile": None,
    }


def test_a_player_with_no_shots_has_no_rates_at_all():
    block = shot_zones.ShotZones([shot("000002", made=True)]).block(ME)

    assert (block["total_shots"], block["placed_shots"], block["points_per_shot"]) == (0, 0, None)
    for row in block["by_zone"]:
        assert (row["shots"], row["made"], row["share"], row["made_pct"], row["points_per_shot"]) == (0, 0, None, None, None)


def test_shares_are_0_when_none_of_his_shots_has_a_position():
    block = shot_zones.ShotZones([shot(made=True, x=None), shot(made=False, three=True, x=None)]).block(ME)

    assert (block["total_shots"], block["placed_shots"], block["points_per_shot"]) == (2, 0, 1.0)
    assert all(row["share"] == 0.0 for row in block["by_zone"])


def test_league_points_per_shot_counts_every_players_attempts_in_the_zone_and_is_null_with_none():
    shots = [
        shot(made=True, x=0, y=0),
        shot("000002", made=False, x=10, y=10),
        shot("000003", made=True, x=-20, y=0),
        shot("000003", made=False, x=None),          # no position: no zone, not in any league value
    ]

    block = shot_zones.ShotZones(shots).block(ME)

    assert zone_row(block, "at_the_rim")["league_points_per_shot"] == 1.33
    assert zone_row(block, "long_two")["league_points_per_shot"] is None


def test_free_throws_and_threes_are_worth_their_points():
    shots = [shot(made=True, three=True, x=700, y=0), shot(made=True, three=True, x=700, y=0), shot(made=False, three=True, x=700, y=0)]

    block = shot_zones.ShotZones(shots).block(ME)

    assert block["points_per_shot"] == 2.0
    assert zone_row(block, "three")["points_per_shot"] == 2.0


def _versus(mine: tuple[int, int], league: tuple[int, int]) -> str | None:
    """His (made, missed) at the rim against another player's, so the league is both together."""
    shots = [shot(made=True)] * mine[0] + [shot(made=False)] * mine[1]
    shots += [shot("000002", made=True)] * league[0] + [shot("000002", made=False)] * league[1]
    return zone_row(shot_zones.ShotZones(shots).block(ME), "at_the_rim")["versus_league"]


def test_versus_league_compares_unrounded_values_with_a_margin_of_005():
    # 20 shots each: his 2 x made / 20; the league is (his made + other made) * 2 / 40.
    assert _versus((11, 9), (9, 11)) == "above"     # 1.10 against 1.00: 0.10 above
    assert _versus((10, 10), (8, 12)) == "above"    # 1.00 against 0.90: 0.10 above
    assert _versus((10, 10), (9, 11)) == "above"    # 1.00 against 0.95: exactly 0.05 above
    assert _versus((9, 11), (10, 10)) == "below"    # 0.90 against 0.95: exactly 0.05 below
    assert _versus((10, 10), (10, 10)) == "level"
    assert _versus((50, 50), (46, 54)) == "level"   # 1.00 against 0.96: 0.04 above, under the margin
    assert _versus((0, 0), (5, 5)) is None


def test_the_numbers_round_half_up():
    # Rim: 1 of 8 made. Paint: 1 of 16 made, 0.125 points per shot and 6.25% made. Three: 1 of 9 made.
    shots = [shot(made=True)] + [shot(made=False)] * 7
    shots += [shot(made=True, x=0, y=300)] + [shot(made=False, x=0, y=300)] * 15
    shots += [shot(made=True, three=True, x=700, y=0)] + [shot(made=False, three=True, x=700, y=0)] * 8

    block = shot_zones.ShotZones(shots).block(ME)

    rim = zone_row(block, "at_the_rim")
    assert (rim["made_pct"], rim["points_per_shot"], rim["share"]) == (12.5, 0.25, 24.2)    # 8 / 33 = 24.24%
    paint = zone_row(block, "paint")
    assert (paint["made_pct"], paint["points_per_shot"]) == (6.3, 0.13)
    assert zone_row(block, "three")["points_per_shot"] == 0.33
    assert block["points_per_shot"] == 0.21                                                 # 7 / 33


# --- League ranks ----------------------------------------------------------------------


def _player(code: str, rim_made: int, rim_missed: int, threes: int = 0) -> list[Shot]:
    return (
        [shot(code, made=True)] * rim_made
        + [shot(code, made=False)] * rim_missed
        + [shot(code, made=False, three=True, x=700, y=0)] * threes
    )


def _pool(size: int) -> list[Shot]:
    """``size`` other players with 20 rim attempts each: player i makes i of them and also takes i threes."""
    return [s for i in range(size) for s in _player(f"1{i:05d}", i, 20 - i, threes=i)]


def test_no_ranks_with_fewer_than_20_attempts_in_the_zone():
    block = shot_zones.ShotZones(_player(ME, 10, 9) + _pool(12)).block(ME)

    rim = zone_row(block, "at_the_rim")
    assert rim["shots"] == 19
    assert (rim["frequency_percentile"], rim["payoff_percentile"]) == (None, None)


def test_no_ranks_when_fewer_than_10_players_have_20_attempts_in_the_zone():
    # He and 8 others: a pool of 9.
    block = shot_zones.ShotZones(_player(ME, 10, 10) + _pool(8)).block(ME)

    rim = zone_row(block, "at_the_rim")
    assert (rim["frequency_percentile"], rim["payoff_percentile"]) == (None, None)


def test_ranks_count_the_pool_at_or_below_his_value_with_payoff_pulled_toward_the_league():
    # He: 20 rim shots, 15 made, no threes: share 100%, plain 1.5 points per shot.
    # Pool of 9 others: player i makes i of 20 at the rim and takes i threes (share 20 / (20 + i)).
    # With him the pool is 10, which is enough.
    shots = _player(ME, 15, 5) + _pool(9)

    rim = zone_row(shot_zones.ShotZones(shots).block(ME), "at_the_rim")

    # How often: his 100% share is the highest; everyone is at or below it.
    assert rim["frequency_percentile"] == 100
    # Payoff: (points + 20 * league) / (shots + 20). League at the rim: (30 + 2 * (0 + ... + 8)) / 200
    # = 102 / 200 = 0.51. His pulled value (30 + 10.2) / 40 = 1.005, above every other player's.
    assert rim["payoff_percentile"] == 100
    assert rim["points_per_shot"] == 1.5


def test_a_percentile_is_the_share_of_the_pool_at_or_below_his_value_rounded():
    # Pool of 11 others: player i makes i of 20 at the rim (i = 0..10) and takes i threes. He makes
    # 3 of 20 and takes 4 threes: his payoff ties player 3's and his share (20 / 24) ties player 4's.
    shots = _player(ME, 3, 17, threes=4) + _pool(11)

    rim = zone_row(shot_zones.ShotZones(shots).block(ME), "at_the_rim")

    # Payoff at or below his: players 0, 1, 2, 3 and he = 5 of 12 -> 41.67 -> 42.
    assert rim["payoff_percentile"] == 42
    # Share at or below 20/24: players 4..10 (20/24 .. 20/30) and he = 8 of 12 -> 66.67 -> 67.
    assert rim["frequency_percentile"] == 67


def test_the_pool_holds_only_players_with_20_or_more_attempts_in_that_zone():
    # Ten players with 20 rim shots and many with fewer: those under 20 are left out of the pool.
    small = [s for i in range(20) for s in _player(f"2{i:05d}", 0, 5)]
    shots = _player(ME, 0, 20) + _pool(9) + small

    rim = zone_row(shot_zones.ShotZones(shots).block(ME), "at_the_rim")

    # His 0 made ties player 0 at the bottom; the pulled values differ only by made shots.
    assert rim["payoff_percentile"] == 20
