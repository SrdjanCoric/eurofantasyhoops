"""``elfantasy site-data`` writes ``domestic.json``: EuroLeague clubs' games in their national league.

The end-to-end tests run the command on the captured season feed as in ``test_site_data``, with
Real Madrid's roster added from the identity file and the domestic reader of
:mod:`elfantasy.domestic` reading the captured ACB calendar and statistics page
(``samples/acb-*.html``); every other statistics page fails to load. The rule tests call the
builder with small games made by hand. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json
from datetime import datetime, timezone
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import analyze, config, domestic, domestic_file, http, identity, site_data
from elfantasy.domestic import ClubReport, DomesticGame, DomesticLine
from elfantasy.models import Game
from test_site_data import league, no_network  # noqa: F401  (fixtures)

SCHEMA = json.loads((test_site_data.SCHEMAS / "domestic.schema.json").read_text(encoding="utf-8"))
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"
CALENDAR = (test_site_data.SAMPLES / "acb-calendario.html").read_text(encoding="utf-8")
STATS = (test_site_data.SAMPLES / "acb-real-madrid-vs-unicaja-105383-estadisticas.html").read_text(encoding="utf-8")
STATS_URL = "https://live.acb.com/en/partidos/real-madrid-vs-unicaja-105383/estadisticas"
#: The read before the shared ``league`` fixture replaces it.
REAL_READ = domestic.read

#: Real Madrid's EuroLeague roster as the league writes it (5 December 2026), as in test_domestic.
MADRID = [
    "NDIAYE, ELI", "KUTLUAY, OMER", "SARR, SERIGNE", "MERA, PABLO", "DOLO, SEYDOU", "KAYSER, FABIAN",
    "ROBINSON, RHYS", "SMITH JR, NICK", "JONES, DAMIAN", "LLULL, SERGIO", "JANTUNEN, MIKAEL",
    "PRADILLA, JAIME", "LUWAWU-CABARROT, TIMOTHE", "SHULGA, MAKSYM", "SARR, OLIVIER", "FELIZ, ANDRES",
    "TAVARES, WALTER", "GARUBA, USMAN", "DECK, GABRIEL", "MALEDON, THEO", "PROCIDA, GABRIELE",
    "OKEKE, CHUMA", "CAMPAZZO, FACUNDO", "ABALDE, ALBERTO",
]


def utc(*parts: int) -> datetime:
    return datetime(*parts, tzinfo=timezone.utc)


# --- End to end: the command on the captured feed and the captured ACB pages ----------------------


class _Response:
    def __init__(self, body):
        self.text = body

    def raise_for_status(self):
        pass


class _Session:
    """Serves the captured ACB calendar and the one captured statistics page; every other page fails."""

    def get(self, url, params=None, timeout=None):
        if url == domestic.CALENDAR_URL:
            return _Response(CALENDAR)
        if url == STATS_URL:
            return _Response(STATS)
        raise http.requests.ConnectionError("offline")


def _club(feed: dict, code: str) -> dict:
    return next(
        side["club"] for row in feed["games"]["data"] for side in (row["local"], row["road"])
        if side["club"]["code"] == code
    )


@pytest.fixture
def acb(league, monkeypatch):  # noqa: F811
    """The captured ACB pages read by the real domestic reader, and Real Madrid's roster on the feed."""
    monkeypatch.setattr(domestic, "read", REAL_READ)
    monkeypatch.setattr(config, "MAX_RETRIES", 1)
    monkeypatch.setattr(http, "_session", _Session())
    codes = {entry["name"]: entry["code"] for entry in json.loads(identity.IDENTITY.read_text("utf-8"))["players"]}
    people = league.feed["people"]["data"]
    madrid = _club(league.feed, "MAD")
    for name in MADRID:
        person = copy.deepcopy(people[0])
        person["person"]["code"], person["person"]["name"] = codes[name], name
        person["club"] = copy.deepcopy(madrid)
        people.append(person)
    return codes


def test_the_command_writes_a_checked_domestic_file_with_every_club(acb, league, tmp_path):  # noqa: F811
    out = tmp_path / "out"
    # Two EuroLeague games for Abalde, 12 and 15 minutes: 13.5 a game.
    abalde = acb["ABALDE, ALBERTO"]
    league.lines = [test_site_data.line(abalde, "ABALDE, ALBERTO", "MAD", code, rnd) for code, rnd in ((1, 1), (12, 2))]
    league.lines[1] = dataclasses.replace(league.lines[1], minutes=15.0)

    assert test_site_data.run(out) == 0

    doc = test_site_data.read(out, "domestic")
    jsonschema.validate(doc, SCHEMA)
    clubs = [c["code"] for c in test_site_data.read(out, "clubs")["clubs"]]
    assert sorted(doc["clubs"]) == sorted(clubs)
    assert doc["leagues"] == [{"code": "acb", "name": "Liga ACB"}]
    assert {code for code, club in doc["clubs"].items() if club["league"] == "acb"} == {"MAD", "BAR", "BAS", "PAM"}
    assert doc["clubs"]["ZAL"]["league"] is None and doc["clubs"]["ZAL"]["games"] == []
    # Only the Madrid game whose statistics page was captured is read; every rejected game is left out.
    assert doc["clubs"]["BAR"]["games"] == []
    [game] = doc["clubs"]["MAD"]["games"]
    assert game | {"lines": None} == {
        "round": 1, "date": "2026-09-27T17:00:00Z", "opponent": "Unicaja", "home": True,
        "club_score": 89, "opponent_score": 87, "in_gap": False, "lines": None, "unsure": [],
    }
    tavares = next(line for line in game["lines"] if line["player_code"] == acb["TAVARES, WALTER"])
    assert all(isinstance(tavares[k], int) for k in ("minutes", "points", "rebounds", "assists", "pir"))
    assert doc["players"][abalde]["euroleague_minutes"] == 13.5
    # 19.9 minutes: one decimal in his average, the nearest whole minute in the game. He has no
    # EuroLeague line here.
    assert tavares["minutes"] == 20
    assert doc["players"][acb["TAVARES, WALTER"]] == {
        "games": 1, "minutes": 19.9, "points": float(tavares["points"]),
        "rebounds": float(tavares["rebounds"]), "assists": float(tavares["assists"]), "pir": float(tavares["pir"]),
        "euroleague_minutes": None,
    }
    assert set(doc["players"]) == {line["player_code"] for line in game["lines"]}


def test_a_spanish_club_missing_from_the_acb_calendar_stops_the_command_writing_nothing(league, monkeypatch, tmp_path, capsys):  # noqa: F811
    def missing(teams, players, **kwargs):
        raise domestic.MissingClub("Baskonia is not in the ACB calendar")

    monkeypatch.setattr(domestic, "read", missing)

    said = test_site_data.refused(tmp_path / "out", capsys)
    assert "Baskonia is not in the ACB calendar" in said and "Nothing written" in said


def test_a_domestic_file_missing_a_field_is_refused(league):  # noqa: F811
    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)
    files = site_data.build(
        state, identity.load_identity(), site_data.load_club_table(), now=utc(2026, 12, 4),
        injuries=test_site_data.NO_INJURY_SOURCES, earlier=[],
    )
    del files["domestic.json"]["players"]

    with pytest.raises(site_data.Refusal) as refusal:
        site_data.check(files)
    assert any(problem.startswith("domestic.json") for problem in refusal.value.problems)


def test_the_committed_sample_has_a_checked_domestic_file_naming_known_clubs_and_players():
    doc = json.loads((SAMPLE / "domestic.json").read_text(encoding="utf-8"))
    jsonschema.validate(doc, SCHEMA)
    clubs = {c["code"] for c in json.loads((SAMPLE / "clubs.json").read_text(encoding="utf-8"))["clubs"]}
    players = {p["code"] for p in json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))["players"]}
    assert set(doc["clubs"]) == clubs
    assert set(doc["players"]) <= players
    assert {line["player_code"] for c in doc["clubs"].values() for g in c["games"] for line in g["lines"]} <= players


# --- The rules ------------------------------------------------------------------------------------


def game(code: int, rnd: int, when: datetime | None, home: str, away: str, played: bool) -> Game:
    return Game(game_code=code, season="E2026", round_number=rnd, phase="RS", date=when,
                home_code=home, away_code=away, played=played)


def domestic_game(matchday: int, start: datetime, lines=(), unsure=(), home=True) -> DomesticGame:
    return DomesticGame(matchday * 100, matchday, start, f"Rival {matchday}", home, 90, 80, list(lines),
                        list(unsure), 0, 0)


def dline(code: str, minutes: float, points=10.0, rebounds=4.0, assists=2.0, pir=12.0) -> DomesticLine:
    return DomesticLine(code, minutes, points, rebounds, assists, pir)


#: Madrid played round 13 at 19:00 UTC on 27 November and is due in round 14 at 19:45 UTC on 3 December.
SCHEDULE = [
    game(1, 12, utc(2026, 11, 20, 19, 0), "MAD", "BAR", True),
    game(2, 13, utc(2026, 11, 27, 19, 0), "ZAL", "MAD", True),
    game(3, 14, utc(2026, 12, 3, 19, 45), "MAD", "ZAL", False),
    game(4, 15, utc(2026, 12, 10, 19, 45), "BAR", "MAD", False),
]


def built(games: list[DomesticGame], schedule=SCHEDULE, minutes=None, clubs=("MAD", "ZAL")) -> dict:
    reports = {
        "MAD": ClubReport("MAD", domestic.LEAGUE, games),
        "ZAL": ClubReport("ZAL", None),
    }
    doc = domestic_file.build({c: reports[c] for c in clubs}, list(clubs), schedule, minutes or {})
    jsonschema.validate(doc, SCHEMA)
    return doc


def test_an_uncovered_club_has_a_null_league_and_no_games_and_a_covered_club_its_games_oldest_first():
    late = domestic_game(9, utc(2026, 11, 30, 17))
    early = domestic_game(8, utc(2026, 11, 22, 17), home=False)

    doc = built([late, early])

    assert doc["leagues"] == [{"code": "acb", "name": "Liga ACB"}]
    assert doc["clubs"]["ZAL"]["league"] is None and doc["clubs"]["ZAL"]["games"] == []
    madrid = doc["clubs"]["MAD"]
    assert madrid["league"] == "acb"
    assert [(g["round"], g["date"], g["opponent"], g["home"]) for g in madrid["games"]] == [
        (8, "2026-11-22T17:00:00Z", "Rival 8", False), (9, "2026-11-30T17:00:00Z", "Rival 9", True),
    ]
    assert (madrid["games"][0]["club_score"], madrid["games"][0]["opponent_score"]) == (90, 80)


def test_a_covered_club_with_no_game_read_has_an_empty_list():
    doc = built([])
    assert doc["clubs"]["MAD"]["league"] == "acb" and doc["clubs"]["MAD"]["games"] == []
    assert doc["players"] == {}


def test_averages_are_over_games_played_to_one_decimal_and_single_games_are_whole_numbers():
    games = [
        domestic_game(1, utc(2026, 10, 1, 17), [dline("A", 20.4, points=7, pir=9), dline("B", 30.0)]),
        domestic_game(2, utc(2026, 10, 8, 17), [dline("A", 24.5, points=8, pir=-2)], unsure=["C"]),
        domestic_game(3, utc(2026, 10, 15, 17), [dline("A", 30.0, points=8, rebounds=3, assists=0, pir=13)]),
    ]

    doc = built(games, minutes={"A": 27.89047619047619})

    assert doc["players"]["A"] == {
        "games": 3, "minutes": 25.0, "points": 7.7, "rebounds": 3.7, "assists": 1.3, "pir": 6.7,
        "euroleague_minutes": 27.9,
    }
    # B has played no EuroLeague game; C's only line was dropped as ambiguous, so he has no entry.
    assert doc["players"]["B"]["games"] == 1 and doc["players"]["B"]["euroleague_minutes"] is None
    assert set(doc["players"]) == {"A", "B"}
    lines = [g["lines"] for g in doc["clubs"]["MAD"]["games"]]
    # 20.4 minutes rounds to 20 and 24.5 to 25: half a minute rounds up.
    assert lines[0][0] == {"player_code": "A", "minutes": 20, "points": 7, "rebounds": 4, "assists": 2, "pir": 9}
    assert lines[1] == [{"player_code": "A", "minutes": 25, "points": 8, "rebounds": 4, "assists": 2, "pir": -2}]
    assert [g["unsure"] for g in doc["clubs"]["MAD"]["games"]] == [[], ["C"], []]


def test_the_gap_runs_from_two_hours_after_the_last_tipoff_to_the_next_tipoff():
    games = [
        domestic_game(1, utc(2026, 11, 27, 20, 59)),  # before the gap opens
        domestic_game(2, utc(2026, 11, 27, 21, 0)),  # as it opens
        domestic_game(3, utc(2026, 11, 30, 17, 0)),
        domestic_game(4, utc(2026, 12, 3, 19, 45)),  # as it closes: the EuroLeague game has started
    ]

    doc = built(games)

    madrid = doc["clubs"]["MAD"]
    assert madrid["gap"] == {"next_round": 14, "from": "2026-11-27T21:00:00Z", "to": "2026-12-03T19:45:00Z"}
    assert [g["in_gap"] for g in madrid["games"]] == [False, True, True, False]
    # Zalgiris has its own gap from the same two games.
    assert doc["clubs"]["ZAL"]["gap"] == madrid["gap"]


@pytest.mark.parametrize(
    "schedule",
    [
        pytest.param([g for g in SCHEDULE if g.played], id="no next game"),
        pytest.param([g for g in SCHEDULE if not g.played], id="no played game"),
        pytest.param([*(g for g in SCHEDULE if g.played), game(5, 14, None, "MAD", "ZAL", False)],
                     id="next game with no tip-off"),
    ],
)
def test_with_no_next_game_or_no_played_game_the_gap_is_null_and_no_game_is_in_it(schedule):
    doc = built([domestic_game(3, utc(2026, 11, 30, 17))], schedule=schedule)

    assert doc["clubs"]["MAD"]["gap"] is None
    assert [g["in_gap"] for g in doc["clubs"]["MAD"]["games"]] == [False]
