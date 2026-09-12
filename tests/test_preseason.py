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
