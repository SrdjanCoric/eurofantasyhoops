from datetime import datetime, timedelta, timezone

from elfantasy.analyze import LeagueState, _index_injuries, _points_conceded, _with_game
from elfantasy.models import Game, Injury, InjuryStatus, Player, PlayerStats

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


def state_with(games, current):
    return LeagueState(
        season="E2026", teams=[], players=[], games=games, stats={},
        stats_season="E2025", injuries=[], preseason=[], elo={}, form={},
        defence={}, current=current,
    )


def season_line(team, games_played):
    return PlayerStats(
        player_code=f"{team}1", player_name="X", team_code=team,
        season="E2026", games_played=games_played, minutes=20.0, pir=10.0,
    )


def test_a_club_game_counts_once_its_player_stats_are_published():
    state = state_with([played("PAR", "MIL", 92, 76)], {"PAR1": season_line("PAR", 1.0)})
    assert state.club_games("PAR") == 1


def test_a_final_score_without_player_stats_does_not_count_yet():
    # The schedule can close a game before its box score reaches the stats feed;
    # counting it would read the whole squad as having sat it out.
    state = state_with([played("PAR", "MIL", 92, 76)], {})
    assert state.club_games("PAR") == 0
    assert state.club_games("MIL") == 0


def fixture(code, round_number, when):
    return Game(
        game_code=code, season="E2026", round_number=round_number, phase="RS",
        date=when, home_code="AAA", away_code="BBB",
    )


def test_a_round_over_two_days_has_two_turns():
    from elfantasy.analyze import round_turns

    turns = round_turns([
        fixture(11, 2, datetime(2026, 9, 29, 16, 0, tzinfo=timezone.utc)),
        fixture(12, 2, datetime(2026, 9, 29, 18, 45, tzinfo=timezone.utc)),
        fixture(19, 2, datetime(2026, 9, 30, 18, 5, tzinfo=timezone.utc)),
        fixture(21, 3, datetime(2026, 10, 6, 18, 0, tzinfo=timezone.utc)),
    ])
    assert turns[11][0] == turns[12][0] == 1
    assert turns[19][0] == 2
    assert turns[21][0] == 1


def test_game_days_are_counted_in_league_time_not_utc():
    from elfantasy.analyze import round_turns

    # 22:30 UTC on the 29th is already the 30th in Belgrade and Madrid.
    turns = round_turns([
        fixture(1, 2, datetime(2026, 9, 29, 18, 0, tzinfo=timezone.utc)),
        fixture(2, 2, datetime(2026, 9, 29, 22, 30, tzinfo=timezone.utc)),
    ])
    assert turns[2][0] == 2


def test_an_injury_matches_when_only_the_given_name_differs():
    players = [
        Player(code="j", name="HERNANGOMEZ, JUANCHO", team_code="PAN", position="Forward"),
        Player(code="n", name="NUNN, KENDRICK", team_code="PAN", position="Guard"),
    ]
    injury = Injury(player_name="Juan Hernangomez", team_code="PAN", status=InjuryStatus.OUT)
    assert "j" in _index_injuries([injury], players)


def test_a_shared_first_name_is_not_enough_to_match_an_injury():
    players = [Player(code="d", name="DOBRIC, OGNJEN", team_code="RED", position="Guard")]
    injury = Injury(player_name="Ognjen Simjanovski", team_code="RED", status=InjuryStatus.DOUBTFUL)
    assert _index_injuries([injury], players) == {}


def test_last_round_reads_the_end_of_a_report_entry():
    from elfantasy.analyze import _last_round

    assert _last_round("Round 3") == 3
    assert _last_round("Round 2-3") == 3
    assert _last_round("Rounds 2-4") == 4
    assert _last_round("Indefinitely") is None
    assert _last_round("Long-term") is None


def test_current_injuries_drops_entries_from_finished_rounds():
    from elfantasy.analyze import _current_injuries
    from elfantasy.models import Injury, InjuryStatus

    old = Injury("A", "MIL", InjuryStatus.OUT, round_label="Round 3")
    ongoing = Injury("B", "MIL", InjuryStatus.OUT, round_label="Round 2-4")
    open_ended = Injury("C", "MIL", InjuryStatus.OUT, round_label="Indefinitely")
    kept = _current_injuries([old, ongoing, open_ended], 4)
    assert kept == [ongoing, open_ended]


def test_game_flags_fill_gaps_and_rule_out_a_vague_doubt():
    reported = [
        Injury("Kendrick Nunn", "PAN", InjuryStatus.DOUBTFUL, note="Meniscus tear", source="basketnews"),
        Injury("Donta Hall", "OLY", InjuryStatus.AVAILABLE, note="Played on Saturday", source="basketnews"),
    ]
    game = [
        Injury("Kendrick Nunn", "PAN", InjuryStatus.OUT, note="Fantasy game: 0% chance of playing", source="game"),
        Injury("Donta Hall", "OLY", InjuryStatus.DOUBTFUL, note="Fantasy game: 25% chance of playing", source="game"),
        Injury("Nadir Hifi", "PRS", InjuryStatus.DOUBTFUL, source="game"),
    ]
    by_name = {i.player_name: i for i in _with_game(reported, game)}
    assert by_name["Kendrick Nunn"].status is InjuryStatus.OUT
    assert "Meniscus tear" in by_name["Kendrick Nunn"].note
    assert by_name["Donta Hall"].status is InjuryStatus.AVAILABLE
    assert by_name["Nadir Hifi"].status is InjuryStatus.DOUBTFUL


def test_dress_chance_follows_the_last_five_counted_games():
    from elfantasy.analyze import _dress_chance

    assert _dress_chance([True] * 8) == 0.93
    assert _dress_chance([False, False, False, True, True, True, False, True]) == 0.82
    assert _dress_chance([]) == 0.91


def test_last_season_rate_is_pulled_toward_the_position_by_its_minutes():
    from elfantasy.analyze import _last_rate
    from elfantasy.models import PlayerStats

    cameo = PlayerStats("p", "P", "AAA", "E2025", games_played=2, minutes=10.0, pir=10.0)
    regular = PlayerStats("p", "P", "AAA", "E2025", games_played=30, minutes=25.0, pir=15.0)

    assert _last_rate(cameo, 0.4) == (1.0 * 20 + 100 * 0.4) / 120
    assert _last_rate(regular, 0.4) == (0.6 * 750 + 100 * 0.4) / 850
    assert _last_rate(None, 0.4) is None
