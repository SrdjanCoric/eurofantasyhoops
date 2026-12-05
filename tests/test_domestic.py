"""Liga ACB regular-season games of the Spanish EuroLeague clubs, and the ``domestic`` command.

The calendar and statistics tests read two unedited pages fetched once:
``samples/acb-calendario.html`` (the season calendar, 5 December 2026) and
``samples/acb-real-madrid-vs-unicaja-105383-estadisticas.html`` (matchday 1, Real Madrid 89-87
Unicaja). The matching-rule tests build small rosters by hand in the league's ``SURNAME, FIRST``
form. No test reaches the network.
"""

from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from elfantasy import cli, config, domestic, http
from elfantasy.analyze import LeagueState
from elfantasy.boxscores import PlayerLine
from elfantasy.models import Player, Team

SAMPLES = Path(__file__).parent / "samples"
CALENDAR = (SAMPLES / "acb-calendario.html").read_text(encoding="utf-8")
STATS = (SAMPLES / "acb-real-madrid-vs-unicaja-105383-estadisticas.html").read_text(encoding="utf-8")
STATS_URL = "https://live.acb.com/en/partidos/real-madrid-vs-unicaja-105383/estadisticas"

#: Real Madrid's EuroLeague roster as the league writes it (5 December 2026).
MADRID = [
    "NDIAYE, ELI", "KUTLUAY, OMER", "SARR, SERIGNE", "MERA, PABLO", "DOLO, SEYDOU", "KAYSER, FABIAN",
    "ROBINSON, RHYS", "SMITH JR, NICK", "JONES, DAMIAN", "LLULL, SERGIO", "JANTUNEN, MIKAEL",
    "PRADILLA, JAIME", "LUWAWU-CABARROT, TIMOTHE", "SHULGA, MAKSYM", "SARR, OLIVIER", "FELIZ, ANDRES",
    "TAVARES, WALTER", "GARUBA, USMAN", "DECK, GABRIEL", "MALEDON, THEO", "PROCIDA, GABRIELE",
    "OKEKE, CHUMA", "CAMPAZZO, FACUNDO", "ABALDE, ALBERTO",
]


def _roster(club, names):
    return [Player(f"{club}{index:02d}", name, club, "G") for index, name in enumerate(names)]


def _team(code, name, country):
    return Team(code, name, code, country)


TEAMS = [
    _team("MAD", "Real Madrid", "Spain"), _team("BAR", "FC Barcelona", "Spain"),
    _team("BAS", "Kosner Baskonia Vitoria-Gasteiz", "Spain"), _team("PAM", "Valencia Basket", "Spain"),
    _team("ZAL", "Zalgiris Kaunas", "Lithuania"),
]


def _game(**changes):
    values = dict(
        game_id=105383, matchday=1, start=datetime(2026, 9, 27, 17, tzinfo=timezone.utc),
        home="Real Madrid", away="Unicaja", home_club="MAD", away_club=None,
        home_score=89, away_score=87, url=STATS_URL,
    )
    values.update(changes)
    return domestic.CalendarGame(**values)


def _line(name, minutes=20.0, points=10.0, rebounds=4.0, assists=2.0, pir=12.0):
    return PlayerLine(name=name, minutes=minutes, points=points, rebounds=rebounds, assists=assists,
                      reported_pir=pir)


# --- The calendar --------------------------------------------------------------------------


def test_the_calendar_gives_every_finished_game_of_a_covered_club_with_its_matchday_time_and_score():
    games = domestic.calendar(CALENDAR)

    sample = next(game for game in games if game.game_id == 105383)
    assert sample == _game()
    assert sample.start.tzinfo == timezone.utc

    # The calendar holds 81 finished games; 33 of them involve one of the four clubs.
    assert len(games) == 33
    assert all(game.home_club or game.away_club for game in games)
    both = next(game for game in games if game.game_id == 105401)
    assert (both.home_club, both.away_club) == ("BAR", "PAM")
    assert both.url == "https://live.acb.com/en/partidos/barca-vs-valencia-basket-105401/estadisticas"
    clubs = {code for game in games for code in (game.home_club, game.away_club) if code}
    assert clubs == {"MAD", "BAR", "BAS", "PAM"}


def test_the_calendar_skips_games_not_yet_finished():
    finished = {game.game_id for game in domestic.calendar(CALENDAR)}
    # Real Madrid v MoraBanc Andorra (matchday 10) is not started; Andorra v Madrid (34) not scheduled.
    assert '\\"id\\":105461,' in CALENDAR and 105461 not in finished
    assert '\\"id\\":105672,' in CALENDAR and 105672 not in finished
    assert all(1 <= game.matchday <= 34 for game in domestic.calendar(CALENDAR))


def test_a_mapped_club_missing_from_the_calendar_fails_with_its_name():
    without_valencia = CALENDAR.replace('\\"clubId\\":13,', '\\"clubId\\":999,')
    assert without_valencia != CALENDAR
    with pytest.raises(domestic.MissingClub, match="Valencia Basket"):
        domestic.calendar(without_valencia)


# --- The statistics page -------------------------------------------------------------------


def test_the_statistics_page_gives_minutes_points_rebounds_assists_and_pir_per_player(monkeypatch):
    monkeypatch.setattr("elfantasy.boxscores.get_text", lambda *a, **k: STATS)

    home, away = domestic.statistics(STATS_URL)

    luwawu = next(line for line in home if line.name == "Luwawu-Cabarrot")
    assert luwawu.minutes == 23 + 56 / 60
    assert (luwawu.points, luwawu.rebounds, luwawu.assists, luwawu.pir) == (14, 5, 1, 12)
    assert sum(line.points for line in home) == 89
    assert sum(line.points for line in away) == 87
    assert "Team" not in {line.name for line in home + away}


def test_the_sample_game_keeps_every_madrid_line_under_its_league_code(monkeypatch):
    monkeypatch.setattr("elfantasy.boxscores.get_text", lambda *a, **k: STATS)
    roster = _roster("MAD", MADRID)
    codes = {player.name: player.code for player in roster}

    game = domestic.club_game(_game(), "MAD", domestic.statistics(STATS_URL), roster)

    assert isinstance(game, domestic.DomesticGame)
    assert (game.matchday, game.opponent, game.home, game.score, game.opponent_score) == (
        1, "Unicaja", True, 89, 87)
    assert game.start == datetime(2026, 9, 27, 17, tzinfo=timezone.utc)
    assert (game.unmatched, game.ambiguous, game.unsure) == (0, 0, [])
    assert len(game.lines) == 12
    luwawu = next(line for line in game.lines if line.player_code == codes["LUWAWU-CABARROT, TIMOTHE"])
    assert (luwawu.points, luwawu.rebounds, luwawu.assists, luwawu.pir) == (14, 5, 1, 12)
    # Two Sarrs on the roster: the initial tells them apart.
    sarr = next(line for line in game.lines if line.player_code == codes["SARR, OLIVIER"])
    assert sarr.pir == -2


# --- Matching a printed name to the roster ----------------------------------------------------


ROSTER = _roster("PAM", [
    "TAYLOR, KAMERON", "SHORTS, TJ", "LAWSON, A.J.", "STEWART, DJ", "SAINT-SUPERY, MARIO",
    "CARDENAS, ALVARO", "MOORE, OMARI", "MOORE, OSCAR", "SMITH JR, NICK",
])
CODE = {player.name: player.code for player in ROSTER}


@pytest.mark.parametrize("printed, expected", [
    ("K. Taylor", "TAYLOR, KAMERON"),
    ("K Taylor", "TAYLOR, KAMERON"),  # no dot: the other form, "K" being his first name's initials
    ("TJ Shorts", "SHORTS, TJ"),
    ("T.J. Shorts", "SHORTS, TJ"),
    ("AJ Lawson", "LAWSON, A.J."),
    ("M. Saint-Supery", "SAINT-SUPERY, MARIO"),
    ("Álvaro Cárdenas", "CARDENAS, ALVARO"),
    ("A. Cárdenas", "CARDENAS, ALVARO"),
    ("Saint-Supery", "SAINT-SUPERY, MARIO"),
    ("Kameron Smith", None),
    ("N. Smith", "SMITH JR, NICK"),  # the page leaves out the suffix the league writes
    ("Nick Smith Jr.", "SMITH JR, NICK"),
    ("N. Smith III", "SMITH JR, NICK"),
    ("B. Taylor", None),
])
def test_a_printed_name_matches_by_surname_and_initial_or_first_name(printed, expected):
    matched = domestic.match(printed, ROSTER)
    assert [player.code for player in matched] == ([CODE[expected]] if expected else [])


def test_initials_of_a_printed_first_name_match_a_first_name_written_with_dots():
    roster = _roster("BAS", ["JAMES, TERRENCE JAMAL"])
    assert domestic.match("TJ James", roster) == roster


def test_a_name_two_roster_players_fit_matches_both():
    assert {player.name for player in domestic.match("O. Moore", ROSTER)} == {"MOORE, OMARI", "MOORE, OSCAR"}


# --- The matching table ------------------------------------------------------------------------


def _pam_game(lines, score):
    return domestic.club_game(
        _game(home="Valencia Basket", away="Unicaja", home_club="PAM", home_score=score),
        "PAM", (lines, [_line("X. Other", points=87)]), ROSTER,
    )


def test_a_line_matching_one_player_is_kept_and_one_matching_nobody_is_dropped_and_counted():
    game = _pam_game([_line("K. Taylor", points=20), _line("J. Domestic", points=6)], 26)

    assert [line.player_code for line in game.lines] == [CODE["TAYLOR, KAMERON"]]
    assert game.lines[0] == domestic.DomesticLine(CODE["TAYLOR, KAMERON"], 20.0, 20, 4, 2, 12)
    assert (game.unmatched, game.ambiguous, game.unsure) == (1, 0, [])


def test_an_ambiguous_line_is_dropped_and_its_players_are_kept_as_unsure():
    game = _pam_game([_line("K. Taylor", points=20), _line("O. Moore", points=6)], 26)

    assert [line.player_code for line in game.lines] == [CODE["TAYLOR, KAMERON"]]
    assert game.ambiguous == 1 and game.unmatched == 0
    assert sorted(game.unsure) == sorted([CODE["MOORE, OMARI"], CODE["MOORE, OSCAR"]])


def test_a_zero_minute_line_is_a_player_who_did_not_play():
    game = _pam_game([_line("K. Taylor", points=26), _line("TJ Shorts", minutes=0, points=0)], 26)
    assert [line.player_code for line in game.lines] == [CODE["TAYLOR, KAMERON"]]
    assert (game.unmatched, game.ambiguous, game.unsure) == (0, 0, [])


def test_points_within_one_of_the_score_keep_the_game_counting_unmatched_lines_too():
    lines = [_line("K. Taylor", points=20), _line("J. Domestic", points=5)]
    assert isinstance(_pam_game(lines, 26), domestic.DomesticGame)
    assert isinstance(_pam_game(lines, 24), domestic.DomesticGame)


def test_points_more_than_one_off_the_score_reject_the_game_for_that_club_naming_it():
    rejected = _pam_game([_line("K. Taylor", points=20), _line("J. Domestic", points=4)], 26)

    assert isinstance(rejected, domestic.Rejected)
    assert (rejected.game_id, rejected.matchday, rejected.opponent) == (105383, 1, "Unicaja")
    assert rejected.reason == "points do not add up: lines 24, score 26"


def test_a_missing_or_unreadable_statistics_page_rejects_the_game_for_that_club():
    unreadable = domestic.club_game(_game(), "MAD", None, ROSTER)
    assert isinstance(unreadable, domestic.Rejected)
    assert unreadable.reason == "statistics page could not be read"

    no_table = domestic.club_game(_game(), "MAD", ([], []), ROSTER)
    assert isinstance(no_table, domestic.Rejected)
    assert no_table.reason == "no statistics table for the club"


def test_the_away_club_reads_the_second_table_and_its_own_score():
    away = domestic.club_game(
        _game(home="Unicaja", away="Valencia Basket", home_club=None, away_club="PAM",
              home_score=87, away_score=26),
        "PAM", ([_line("X. Other", points=87)], [_line("K. Taylor", points=26)]), ROSTER,
    )
    assert (away.home, away.score, away.opponent_score, away.opponent) == (False, 26, 87, "Unicaja")
    assert [line.player_code for line in away.lines] == [CODE["TAYLOR, KAMERON"]]


# --- Reading the season ---------------------------------------------------------------------


class _Response:
    def __init__(self, body):
        self.text = body

    def raise_for_status(self):
        pass


class _Session:
    """Serves the calendar and the one sample statistics page; every other page fails."""

    def __init__(self, calendar=CALENDAR):
        self.calendar = calendar
        self.asked = []

    def get(self, url, params=None, timeout=None):
        self.asked.append(url)
        if url == domestic.CALENDAR_URL:
            return _Response(self.calendar)
        if url == STATS_URL:
            return _Response(STATS)
        raise http.requests.ConnectionError("offline")


@pytest.fixture
def offline(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(config, "MAX_RETRIES", 1)
    session = _Session()
    monkeypatch.setattr(http, "_session", session)
    return session


PLAYERS = _roster("MAD", MADRID) + _roster("PAM", ["TAYLOR, KAMERON"])


def test_a_club_outside_spain_is_not_covered_and_a_covered_club_answers_its_games(offline):
    reports = domestic.read(TEAMS, PLAYERS)

    assert set(reports) == {"MAD", "BAR", "BAS", "PAM", "ZAL"}
    assert reports["ZAL"].league is None and not reports["ZAL"].covered
    assert reports["ZAL"].games == [] and reports["ZAL"].rejected == []

    madrid = reports["MAD"]
    assert madrid.league == "Liga ACB" and madrid.covered
    assert [game.game_id for game in madrid.games] == [105383]
    assert len(madrid.games[0].lines) == 12
    # Every other Madrid page failed to load.
    assert len(madrid.rejected) == 8
    assert {rejected.reason for rejected in madrid.rejected} == {"statistics page could not be read"}


def test_a_game_between_two_covered_clubs_is_fetched_once(offline):
    domestic.read(TEAMS, PLAYERS)
    both = "https://live.acb.com/en/partidos/barca-vs-valencia-basket-105401/estadisticas"
    assert offline.asked.count(both) == 1


def test_a_covered_club_with_no_finished_game_answers_an_empty_list(offline):
    # Valencia's games turned into another club's: Valencia stays in the calendar, unplayed.
    calendar = CALENDAR.replace('\\"homeTeam\\":\\"$4f:props:data:teams:17\\"',
                                '\\"homeTeam\\":\\"$4f:props:data:teams:0\\"')
    calendar = calendar.replace('\\"awayTeam\\":\\"$4f:props:data:teams:17\\"',
                                '\\"awayTeam\\":\\"$4f:props:data:teams:0\\"')
    offline.calendar = calendar

    valencia = domestic.read(TEAMS, PLAYERS)["PAM"]

    assert valencia.covered and valencia.games == [] and valencia.rejected == []


def test_a_mapped_club_missing_from_the_calendar_fails_the_read(offline):
    offline.calendar = CALENDAR.replace('\\"clubId\\":2,', '\\"clubId\\":998,')
    with pytest.raises(domestic.MissingClub, match="Barça"):
        domestic.read(TEAMS, PLAYERS)


def test_a_settled_game_is_kept_in_the_cache_for_a_year_and_a_recent_one_for_the_normal_time(
    offline, monkeypatch
):
    asked = []
    monkeypatch.setattr("elfantasy.boxscores.get_text",
                        lambda url, **options: asked.append((url, options.get("ttl"))) or STATS)
    start = datetime(2026, 9, 27, 17, tzinfo=timezone.utc)

    domestic.read(TEAMS, PLAYERS, now=start + timedelta(days=3))
    domestic.read(TEAMS, PLAYERS, now=start + timedelta(days=1))

    ttls = [ttl for url, ttl in asked if url == STATS_URL]
    assert ttls == [365 * 24 * 3600, None]


# --- The command --------------------------------------------------------------------------------


@pytest.fixture
def command(offline, monkeypatch):
    monkeypatch.setattr(cli.console, "width", 200)
    state = LeagueState(
        season="E2026", teams=TEAMS, players=PLAYERS, games=[], stats={}, stats_season="E2025",
        injuries=[], preseason=[], elo={}, form={}, defence={},
    )
    seen = {}

    def load(args, **options):
        seen.update(options)
        return state

    monkeypatch.setattr(cli, "_state", load)
    return seen


def test_the_command_prints_one_row_per_club_and_the_rejected_games(command, capsys):
    assert cli.main(["domestic"]) == 0
    out = capsys.readouterr().out

    assert command["read_only"] is True
    madrid = next(line for line in out.splitlines() if line.strip().startswith("MAD"))
    assert "Liga ACB" in madrid
    assert madrid.split()[-7:] == ["1", "8", "0", "0", "2026-09-27", "v", "Unicaja"]
    zalgiris = next(line for line in out.splitlines() if line.strip().startswith("ZAL"))
    assert "no domestic data" in zalgiris
    assert "Rejected games" in out
    assert "MAD  matchday 2, 2026-10-04 v Monbus Obradoiro: statistics page could not be read" in out
