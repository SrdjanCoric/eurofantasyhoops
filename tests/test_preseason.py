from elfantasy.boxscores import BoxScore, PlayerLine
from elfantasy.models import Player, PreseasonGame
from elfantasy.preseason import PreseasonLine, _our_side, collect

ROSTER = [
    Player(code=f"p{i}", name=name, team_code="ZAL", position="Guard")
    for i, name in enumerate(
        ["VALANCIUNAS, JONAS", "WILLIAMS-GOSS, NIGEL", "TUBELIS, AZUOLAS", "BROWN, STERLING"]
    )
]


def line(name, minutes=20.0, pir=10.0):
    return PlayerLine(name=name, minutes=minutes, reported_pir=pir)


def test_our_side_is_the_half_of_the_box_score_holding_our_squad():
    box = BoxScore("test", "u")
    box.teams["team 1"] = [line("Jonas Valanciunas"), line("Nigel Williams-Goss"), line("Azuolas Tubelis")]
    box.teams["team 2"] = [line("Someone Else"), line("Another Person")]
    assert _our_side(box, ROSTER) is box.teams["team 1"]


def test_our_side_is_refused_when_too_few_players_match():
    # Otherwise a single coincidental name match would import the opponent's
    # numbers as our own.
    box = BoxScore("test", "u")
    box.teams["team 1"] = [line("Jonas Valanciunas"), line("Someone Else")]
    assert _our_side(box, ROSTER) is None


def test_averages_are_per_game_over_the_games_actually_read():
    entry = PreseasonLine("p1", "X", "ZAL", games=2, minutes_total=40.0, pir_total=30.0)
    assert entry.minutes == 20.0
    assert entry.pir == 15.0
    assert entry.pir_per_minute == 0.75


def test_a_player_with_no_games_reports_zero_rather_than_dividing_by_zero():
    assert PreseasonLine("p1", "X", "ZAL").pir_per_minute == 0.0


def test_cancelled_and_unplayed_games_are_not_counted_as_coverage():
    games = [
        PreseasonGame("ZAL", "Someone", "Sep 2", cancelled=True),
        PreseasonGame("ZAL", "Later", "Sep 20"),
    ]
    lines, coverage = collect(games, ROSTER)
    assert lines == {}
    assert coverage == {}


def test_a_game_nobody_linked_is_reported_as_uncovered():
    games = [PreseasonGame("ZAL", "Rigas Zelli", "Aug 29", 97, 85)]
    _, coverage = collect(games, ROSTER)
    assert coverage["ZAL"].unlinked == ["Rigas Zelli (Aug 29)"]
    assert coverage["ZAL"].total == 1


def test_a_game_linked_to_an_unreadable_source_is_reported_separately():
    games = [
        PreseasonGame(
            "ZAL", "Rio Breogan", "Aug 29", 97, 85,
            stats_url="https://basketnews.com/image-476470-orig.jpg",
        )
    ]
    _, coverage = collect(games, ROSTER)
    assert coverage["ZAL"].unreadable == ["Rio Breogan (Aug 29)"]
    assert coverage["ZAL"].read == []


from elfantasy.boxscores import PlayerLine as _PL
from elfantasy.preseason import MAX_TEAM_MINUTES, check


def full_side(minutes=16.7, points=0.0, n=12):
    return [_PL(name=f"P{i}", minutes=minutes, points=points) for i in range(n)]


def test_a_box_score_that_adds_up_is_accepted():
    assert check(full_side(), reported_points=None) is None


def test_a_box_score_left_at_zero_minutes_is_rejected():
    # Live-stat pages are routinely published before anyone fills them in.
    objection = check(full_side(minutes=0.0), reported_points=84)
    assert objection is not None and "player-minutes" in objection


def test_a_half_filled_box_score_is_rejected():
    assert check(full_side(minutes=5.0), reported_points=95) is not None


def test_an_implausibly_long_game_is_rejected():
    assert check(full_side(minutes=MAX_TEAM_MINUTES), reported_points=None) is not None


def test_points_disagreeing_with_the_reported_score_are_rejected():
    # Catches reading the wrong game, or the wrong half of the right one.
    objection = check(full_side(points=10.0), reported_points=85)
    assert objection is not None and "points" in objection


def test_points_matching_the_reported_score_are_accepted():
    assert check(full_side(points=10.0), reported_points=120) is None


def test_the_points_check_is_skipped_when_the_source_gives_no_scoring():
    # Sources that publish only minutes and a rating have nothing to compare.
    assert check(full_side(points=0.0), reported_points=85) is None
