"""``elfantasy site-data`` writes each club's upcoming games and last ten results into ``club-pages.json``.

The command runs on the season's whole captured games feed (``samples/E2026-games-season.json``)
through the package's own readers, as in ``test_site_data``. In it rounds 1 to 14 are complete and
round 15 has started. Nothing reaches the network.
"""

from __future__ import annotations

from datetime import datetime, timezone

import test_site_data
from elfantasy import club_pages
from elfantasy.models import Game, Team
from test_site_club_profile import season, written  # noqa: F401  (fixture)
from test_site_data import league, no_network  # noqa: F401  (fixtures)

TEAMS = [Team(code="BAS", name="Baskonia", alias="Baskonia", country="Spain")]
NO_STANDINGS = {"after_round": None, "tables": {"all": [], "home": [], "away": []}}
NO_INJURIES = {"updated_at": None, "sources": [], "entries": []}


def club_games(season, code: str, played: bool) -> list[dict]:  # noqa: F811
    return [
        g for g in season.feed["games"]["data"]
        if code in (g["local"]["club"]["code"], g["road"]["club"]["code"]) and g["played"] is played
    ]


# --- Upcoming games --------------------------------------------------------------------


def test_upcoming_games_are_the_first_six_fixtures_of_difficulty_with_their_team_level(season, tmp_path):  # noqa: F811
    doc = written(tmp_path)

    difficulty = test_site_data.read(tmp_path, "difficulty")["clubs"]
    for code, club in doc["clubs"].items():
        fixtures = difficulty[code][:6]
        assert [u["game"] for u in club["upcoming"]] == [f"E2026-{f['game_code']}" for f in fixtures]
        assert [u["level"] for u in club["upcoming"]] == [f["team"]["level"] for f in fixtures]
    bas = doc["clubs"]["BAS"]["upcoming"]
    assert bas[0] == {"game": "E2026-152", "arena": "Zalgirio Arena", "hour_confirmed": True, "level": bas[0]["level"]}


def test_a_game_with_no_tipoff_comes_after_the_dated_games_of_its_round():
    when = datetime(2026, 12, 10, 18, 0, tzinfo=timezone.utc)
    games = [
        Game(game_code=code, season="E2026", round_number=rnd, phase="RS", date=date, home_code="BAS", away_code="MAD")
        for code, rnd, date in ((3, 16, None), (8, 16, when), (2, 17, when), (5, 16, when))
    ]

    doc = club_pages.build(TEAMS, games, [], display_name=str, players=[], played={}, names={}, standings_doc=NO_STANDINGS, injuries_doc=NO_INJURIES, difficulty={"clubs": {}})

    assert [u["game"] for u in doc["clubs"]["BAS"]["upcoming"]] == ["E2026-5", "E2026-8", "E2026-3", "E2026-2"]


def test_an_unconfirmed_hour_and_a_missing_venue_are_carried(season, tmp_path):  # noqa: F811
    upcoming = sorted(club_games(season, "BAS", False), key=lambda g: g["round"])
    upcoming[0]["confirmedHour"] = False
    upcoming[1]["venue"] = None

    bas = written(tmp_path)["clubs"]["BAS"]["upcoming"]

    assert (bas[0]["hour_confirmed"], bas[1]["hour_confirmed"]) == (False, True)
    assert bas[1]["arena"] is None


def test_with_fewer_than_six_games_left_all_are_listed(season, tmp_path):  # noqa: F811
    left = sorted(club_games(season, "BAS", False), key=lambda g: g["round"])
    for game in left[2:]:
        game["played"] = True

    clubs = written(tmp_path)["clubs"]

    assert [u["game"] for u in clubs["BAS"]["upcoming"]] == [f"E2026-{g['gameCode']}" for g in left[:2]]


def test_with_no_game_left_the_list_is_empty(season, tmp_path):  # noqa: F811
    for game in club_games(season, "ZAL", False):
        game["played"] = True

    assert written(tmp_path)["clubs"]["ZAL"]["upcoming"] == []


def test_a_game_difficulty_has_no_fixture_for_has_no_level():
    game = Game(game_code=7, season="E2026", round_number=3, phase="RS", date=None, home_code="BAS", away_code="MAD")
    doc = club_pages.build(TEAMS, [game], [], display_name=str, players=[], played={}, names={}, standings_doc=NO_STANDINGS, injuries_doc=NO_INJURIES, difficulty={"clubs": {"BAS": []}})

    assert doc["clubs"]["BAS"]["upcoming"] == [{"game": "E2026-7", "arena": None, "hour_confirmed": True, "level": None}]


# --- Last ten results ------------------------------------------------------------------


def test_the_last_ten_are_the_latest_played_games_oldest_first(season, tmp_path):  # noqa: F811
    played = sorted(club_games(season, "BAS", True), key=lambda g: (g["utcDate"], g["gameCode"]))
    assert len(played) == 15

    last_ten = written(tmp_path)["clubs"]["BAS"]["last_ten"]

    assert last_ten == [f"E2026-{g['gameCode']}" for g in played[-10:]]


def test_with_fewer_than_ten_played_all_are_listed_and_with_none_the_list_is_empty(season, tmp_path):  # noqa: F811
    played = sorted(club_games(season, "BAS", True), key=lambda g: (g["utcDate"], g["gameCode"]))
    for game in played[3:]:
        game["played"] = False
    for game in club_games(season, "ZAL", True):
        game["played"] = False

    clubs = written(tmp_path)["clubs"]

    assert clubs["BAS"]["last_ten"] == [f"E2026-{g['gameCode']}" for g in played[:3]]
    assert clubs["ZAL"]["last_ten"] == []


def test_games_at_the_same_time_go_by_game_code():
    when = datetime(2026, 10, 1, 18, 0, tzinfo=timezone.utc)
    games = [
        Game(game_code=code, season="E2026", round_number=1, phase="RS", date=when, home_code="BAS",
             away_code="MAD", played=True, home_score=80, away_score=70)
        for code in (9, 4)
    ]
    doc = club_pages.build(TEAMS, games, [], display_name=str, players=[], played={}, names={}, standings_doc=NO_STANDINGS, injuries_doc=NO_INJURIES, difficulty={"clubs": {}})

    assert doc["clubs"]["BAS"]["last_ten"] == ["E2026-4", "E2026-9"]
