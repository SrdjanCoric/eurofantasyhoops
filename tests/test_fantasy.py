from datetime import datetime

import pytest

from elfantasy import config
from elfantasy.fantasy import (
    build_projection, opponent_factor, project_minutes, project_rate, win_factor,
)
from elfantasy.models import Game, Injury, InjuryStatus, Player, PlayerStats
from elfantasy.preseason import PreseasonLine

GAME = Game(
    game_code=1, season="E2026", round_number=1, phase="RS",
    date=datetime(2026, 9, 30), home_code="PAN", away_code="PRS",
)

PLAYER = Player(code="p1", name="NUNN, KENDRICK", team_code="PAN", position="Guard")


def stats(**kwargs):
    base = dict(
        player_code="p1", player_name="NUNN, KENDRICK", team_code="PAN",
        season="E2025", games_played=30.0, minutes=30.0, pir=15.0,
    )
    base.update(kwargs)
    return PlayerStats(**base)


def injury(status):
    return Injury(player_name="NUNN, KENDRICK", team_code="PAN", status=status)


def test_a_settled_rotation_player_keeps_their_baseline_minutes():
    assert project_minutes(stats(), None) == 30.0


def test_a_player_with_no_baseline_gets_the_squad_filler_assumption():
    assert project_minutes(None, None) == config.UNKNOWN_PLAYER_MINUTES


def test_a_small_sample_is_shrunk_toward_the_filler_assumption():
    minutes = project_minutes(stats(games_played=2.0, minutes=34.0), None)
    assert config.UNKNOWN_PLAYER_MINUTES < minutes < 34.0


def test_a_ruled_out_player_is_projected_to_play_nothing():
    assert project_minutes(stats(), injury(InjuryStatus.OUT)) == 0.0


def test_doubtful_and_returning_players_have_their_minutes_cut():
    full = project_minutes(stats(), None)
    assert project_minutes(stats(), injury(InjuryStatus.DOUBTFUL)) < full
    assert project_minutes(stats(), injury(InjuryStatus.EXPECTED)) < full


def test_minutes_adjustments_are_explained_in_the_notes():
    notes: list[str] = []
    project_minutes(stats(games_played=2.0), injury(InjuryStatus.DOUBTFUL), notes=notes)
    assert any("baseline games" in n for n in notes)
    assert any("doubtful" in n for n in notes)


def test_a_generous_opponent_lifts_the_projection_and_a_stingy_one_lowers_it():
    defence = {"PRS": 90.0, "PAN": 70.0, "OLY": 80.0}
    assert opponent_factor("PRS", defence) > 1.0
    assert opponent_factor("PAN", defence) < 1.0


def test_opponent_factor_is_clamped_against_extreme_seasons():
    assert opponent_factor("X", {"X": 200.0, "Y": 70.0}) == 1.15
    assert opponent_factor("X", {"X": 10.0, "Y": 70.0}) == 0.85


def test_opponent_factor_is_neutral_without_defensive_data():
    assert opponent_factor("PRS", None) == 1.0
    assert opponent_factor("UNKNOWN", {"PRS": 90.0}) == 1.0


def test_a_ruled_out_player_projects_zero_fantasy_points():
    projection = build_projection(
        PLAYER, stats(), injury(InjuryStatus.OUT), GAME, win_probability=0.7
    )
    assert projection.projected_pir == 0.0
    assert projection.status is InjuryStatus.OUT


def test_projection_records_the_fixture_from_the_player_s_point_of_view():
    projection = build_projection(PLAYER, stats(), None, GAME, win_probability=0.7)
    assert projection.opponent_code == "PRS"
    assert projection.is_home is True


def test_an_unlisted_player_is_treated_as_available():
    projection = build_projection(PLAYER, stats(), None, GAME, win_probability=0.7)
    assert projection.status is InjuryStatus.AVAILABLE
    assert projection.drivers["availability"] == 1.0


def test_playing_at_home_projects_above_the_same_game_away():
    home = build_projection(PLAYER, stats(), None, GAME, win_probability=0.7)
    away_game = Game(**{**GAME.__dict__, "home_code": "PRS", "away_code": "PAN"})
    away = build_projection(PLAYER, stats(), None, away_game, win_probability=0.3)
    assert home.projected_pir > away.projected_pir


def test_every_factor_behind_a_projection_is_reported():
    projection = build_projection(PLAYER, stats(), None, GAME, win_probability=0.7)
    assert set(projection.drivers) == {
        "projected_minutes", "pir_per_minute", "base_pir",
        "opponent_factor", "home_factor", "win_factor", "availability",
        "team_win_probability",
    }


def test_more_minutes_at_the_same_rate_projects_more_points():
    fewer = build_projection(PLAYER, stats(minutes=15.0, pir=7.5), None, GAME, win_probability=0.5)
    more = build_projection(PLAYER, stats(minutes=30.0, pir=15.0), None, GAME, win_probability=0.5)
    assert more.projected_pir > fewer.projected_pir


PRESEASON = PreseasonLine(
    "p1", "NUNN, KENDRICK", "PAN", games=2, minutes_total=40.0, pir_total=30.0
)


def this_season(**kwargs):
    return stats(**{"season": "E2026", "games_played": 1.0, **kwargs})


def test_preseason_stands_in_only_for_a_player_with_no_euroleague_baseline():
    newcomer = build_projection(
        PLAYER, None, None, GAME, win_probability=0.5, preseason=PRESEASON
    )
    veteran = build_projection(
        PLAYER, stats(), None, GAME, win_probability=0.5, preseason=PRESEASON
    )

    # 0.75 preseason PIR/min x 20 average minutes x 1.03 home factor.
    assert newcomer.projected_minutes == 20.0
    assert newcomer.drivers["pir_per_minute"] == 0.75
    assert newcomer.projected_pir == 15.45
    assert any("preseason" in note for note in newcomer.notes)
    # Last season's 30 minutes at 0.5 per minute are kept.
    assert veteran.projected_minutes == 30.0
    assert veteran.drivers["pir_per_minute"] == 0.5


def test_one_game_this_season_moves_the_minutes_without_replacing_them():
    minutes = project_minutes(
        stats(), None, current=this_season(minutes=12.0), club_games=1
    )
    # Two games' worth of prior against one: (2 x 30 + 1 x 12) / 3.
    assert minutes == pytest.approx(24.0)


def test_a_game_the_player_sat_out_counts_as_zero_minutes():
    minutes = project_minutes(stats(), None, current=None, club_games=1)
    assert minutes == pytest.approx(20.0)


def test_a_newcomer_s_first_game_outweighs_the_filler_assumption():
    minutes = project_minutes(None, None, current=this_season(minutes=32.0), club_games=1)
    assert minutes > 25.0


def test_this_season_s_rate_is_blended_in_by_minutes_seen():
    rate = project_rate(stats(), current=this_season(minutes=25.0, pir=25.0))
    # 25 minutes at 1.0 against 100 prior minutes at 0.5.
    assert rate == pytest.approx(0.6)


def test_a_likely_winner_projects_above_a_likely_loser():
    assert win_factor(0.5) == 1.0
    assert win_factor(0.8) > 1.0 > win_factor(0.2)
    favourite = build_projection(PLAYER, stats(), None, GAME, win_probability=0.8)
    underdog = build_projection(PLAYER, stats(), None, GAME, win_probability=0.2)
    assert favourite.projected_pir > underdog.projected_pir


def test_recent_minutes_weight_newer_games_more():
    from elfantasy.fantasy import recent_minutes

    assert recent_minutes((10.0, 30.0), decay=0.5) == pytest.approx((0.5 * 10 + 30) / 1.5)
    assert recent_minutes((20.0,)) == 20.0


def test_season_rate_is_pulled_toward_the_position_average():
    from elfantasy.fantasy import SeasonForm, season_rate

    form = SeasonForm(minutes=(20.0, 20.0), pir=40.0, minutes_total=40.0, position_rate=0.4)
    rate = season_rate(form)
    assert 0.4 < rate < 1.0


def test_season_rate_leans_on_last_season_when_there_is_one():
    from elfantasy.fantasy import SeasonForm, season_rate

    hot_start = dict(minutes=(20.0,), pir=20.0, minutes_total=20.0, position_rate=0.35)
    own = season_rate(SeasonForm(**hot_start, prior_rate=0.5))
    position = season_rate(SeasonForm(**hot_start))

    assert own == (20.0 + 150 * 0.5) / (20.0 + 150)
    assert position == (20.0 + 30 * 0.35) / (20.0 + 30)
