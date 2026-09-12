from datetime import datetime, timedelta, timezone

from elfantasy.analyze import _index_injuries, _points_conceded
from elfantasy.models import Game, Injury, InjuryStatus, Player

NOW = datetime(2026, 9, 24, tzinfo=timezone.utc)


def played(home, away, home_score, away_score):
    return Game(
        game_code=1, season="E2025", round_number=1, phase="RS", date=NOW,
        home_code=home, away_code=away, played=True,
        home_score=home_score, away_score=away_score,
    )


def test_points_conceded_averages_both_sides_of_every_result():
    conceded = _points_conceded([played("A", "B", 90, 80), played("B", "A", 70, 100)])
    assert conceded["A"] == 75.0   # allowed 80, then 70
    assert conceded["B"] == 95.0   # allowed 90, then 100


def test_points_conceded_skips_games_without_a_result():
    scheduled = played("A", "B", 0, 0)
    scheduled.played = False
    assert _points_conceded([scheduled]) == {}


ROSTER = [
    Player(code="p1", name="CORDINIER, ISAIA", team_code="IST", position="Guard"),
    Player(code="p2", name="NUNN, KENDRICK", team_code="PAN", position="Guard"),
]


def test_injuries_are_attached_to_the_matching_roster_player():
    index = _index_injuries(
        [Injury("Isaia Cordinier", "IST", InjuryStatus.DOUBTFUL)], ROSTER
    )
    assert set(index) == {"p1"}


def test_an_injury_is_dropped_when_its_club_has_no_matching_player():
    index = _index_injuries(
        [Injury("Tosan Evbuomwan", "BAR", InjuryStatus.OUT)], ROSTER
    )
    assert index == {}


def test_matching_is_confined_to_the_club_named_in_the_report():
    # Same name, wrong club: must not attach to the Efes player.
    index = _index_injuries(
        [Injury("Isaia Cordinier", "PAN", InjuryStatus.OUT)], ROSTER
    )
    assert "p1" not in index
