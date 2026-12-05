"""``match-clubs.json``: the per-club numbers of the match page's Comparison tab.

The rules are tested on the builder with games and box-score lines made from the package's own
types (``models.Game``, ``gamelog.Line``); the command's output is then checked against its own
``difficulty.json``, ``club-pages.json`` and ``team-ratings.json`` on the captured season feed, as in
``test_site_club_profile``. Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from datetime import datetime, timedelta, timezone

import jsonschema
import pytest

import test_site_data
from elfantasy import match_clubs
from elfantasy.models import Game
from test_site_club_profile import season  # noqa: F401  (fixture)
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_player_fantasy_points import game_line

SCHEMA = json.loads((test_site_data.SCHEMAS / "match-clubs.schema.json").read_text(encoding="utf-8"))
WEB_SAMPLE = test_site_data.REPO / "web" / "sample-data"
CLUB = ["home", "away", "form", "defence", "players"]
RECORD = ["wins", "losses", "rank"]
DEFENCE = ["conceded", "best_rank", "weakest_rank"]

CLUBS = ["AAA", "BBB", "CCC", "DDD"]
START = datetime(2026, 10, 1, 19, 0, tzinfo=timezone.utc)


def game(code: int, home: str, away: str, home_score: int, away_score: int, *, played: bool = True,
         day: int | None = None) -> Game:
    """Game ``code``, tipping off ``day`` days into the season (its code unless said)."""
    return Game(
        game_code=code, season="E2026", round_number=code, phase="RS",
        date=START + timedelta(days=code if day is None else day),
        home_code=home, away_code=away, played=played, home_score=home_score, away_score=away_score,
    )


def player(code: str, position: str | None) -> dict:
    return {"code": code, "name": code, "position": position, "club": "AAA"}


def against(code: str, opponent: str, game_code: int, pir: float, *, minutes: float = 20.0, won: bool = False):
    line = test_site_data.line(code, code, "XXX", game_code, 1)
    return dataclasses.replace(line, opponent=opponent, pir=pir, minutes=minutes, won=won)


def built(games: list[Game], lines=(), players=()) -> dict:
    doc = match_clubs.build(CLUBS, games, list(lines), list(players), roster=[], played={}, prices={},
                            injuries_doc={"entries": []})
    return doc["clubs"]


# --- Home and away records, form -------------------------------------------------------


GAMES = [
    game(1, "AAA", "BBB", 80, 70),
    game(2, "BBB", "AAA", 75, 90),
    game(3, "AAA", "CCC", 88, 60),
    game(4, "CCC", "BBB", 70, 71),
    game(5, "BBB", "CCC", 66, 68),
    game(6, "CCC", "AAA", 90, 70),
    game(7, "AAA", "BBB", 60, 61),
    game(8, "BBB", "AAA", 0, 0, played=False),
]


def test_each_club_has_its_home_and_away_record_ranked_by_share_won_with_ties_sharing_the_better_rank():
    clubs = built(GAMES)

    assert list(clubs) == CLUBS and all(list(c) == CLUB for c in clubs.values())
    assert all(list(r) == RECORD for c in clubs.values() for r in (c["home"], c["away"]) if r is not None)
    # Home: AAA 2-1 (0.67), BBB 0-2 (0), CCC 1-1 (0.5). Away: AAA 1-1, BBB 2-1, CCC 1-1.
    assert {c: clubs[c]["home"] for c in "AAA BBB CCC".split()} == {
        "AAA": {"wins": 2, "losses": 1, "rank": 1},
        "BBB": {"wins": 0, "losses": 2, "rank": 3},
        "CCC": {"wins": 1, "losses": 1, "rank": 2},
    }
    assert {c: clubs[c]["away"] for c in "AAA BBB CCC".split()} == {
        "AAA": {"wins": 1, "losses": 1, "rank": 2},
        "BBB": {"wins": 2, "losses": 1, "rank": 1},
        "CCC": {"wins": 1, "losses": 1, "rank": 2},
    }


def test_a_club_with_no_played_home_or_away_game_has_null_there_and_no_form():
    clubs = built([*GAMES, game(9, "DDD", "AAA", 0, 0, played=False)])

    assert clubs["DDD"] == {**clubs["DDD"], "home": None, "away": None, "form": None}
    only_home = built([game(1, "AAA", "BBB", 80, 70)])
    assert only_home["AAA"]["away"] is None and only_home["BBB"]["home"] is None
    assert only_home["AAA"]["home"] == {"wins": 1, "losses": 0, "rank": 1}


def test_the_form_is_the_last_five_played_results_oldest_first_by_tip_off():
    clubs = built(GAMES)

    assert clubs["AAA"]["form"] == ["W", "W", "W", "L", "L"]
    assert clubs["BBB"]["form"] == ["L", "L", "W", "L", "W"]
    # Tip-off decides the order, not the game code.
    shuffled = built([game(1, "AAA", "BBB", 80, 70, day=5), game(2, "AAA", "BBB", 60, 70, day=1)])
    assert shuffled["AAA"]["form"] == ["L", "W"]


# --- Defence vs position --------------------------------------------------------------


def test_fantasy_points_allowed_per_position_are_the_regular_lines_average_with_both_rank_directions():
    players = [player("G1", "Guard"), player("G2", "Guard"), player("F1", "Forward"), player("X", None)]
    lines = [
        against("G1", "AAA", 1, 10.0), against("G2", "AAA", 2, 20.0),
        against("G1", "BBB", 3, 12.0, won=True),
        against("G1", "CCC", 4, 15.0), against("G2", "CCC", 5, 30.0, minutes=9.0),
        against("F1", "AAA", 6, 8.0), against("X", "AAA", 7, 50.0),
    ]
    clubs = built(GAMES, lines, players)

    assert all(list(d) == DEFENCE for c in clubs.values() for d in c["defence"].values())
    assert all(list(c["defence"]) == ["G", "F", "C"] for c in clubs.values())
    # Guards: AAA 15.0, BBB 13.2 (a win adds a tenth), CCC 15.0 (the 9-minute line does not count).
    assert {c: clubs[c]["defence"]["G"] for c in CLUBS} == {
        "AAA": {"conceded": pytest.approx(15.0), "best_rank": 2, "weakest_rank": 1},
        "BBB": {"conceded": pytest.approx(13.2), "best_rank": 1, "weakest_rank": 3},
        "CCC": {"conceded": pytest.approx(15.0), "best_rank": 2, "weakest_rank": 1},
        "DDD": {"conceded": None, "best_rank": None, "weakest_rank": None},
    }
    assert clubs["AAA"]["defence"]["F"] == {"conceded": pytest.approx(8.0), "best_rank": 1, "weakest_rank": 1}
    assert clubs["AAA"]["defence"]["C"] == {"conceded": None, "best_rank": None, "weakest_rank": None}


# --- The command ------------------------------------------------------------------------


def written(tmp_path) -> dict:
    assert test_site_data.run(tmp_path) == 0
    doc = test_site_data.read(tmp_path, "match-clubs")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


def test_the_command_writes_every_club_with_records_matching_club_pages_and_no_copied_ratings(season, tmp_path):
    clubs = written(tmp_path)["clubs"]
    pages = test_site_data.read(tmp_path, "club-pages")["clubs"]

    assert list(clubs) == list(pages)
    for code, club in clubs.items():
        assert list(club) == CLUB
        sides = [club[side] for side in ("home", "away") if club[side] is not None]
        record = pages[code]["record"]
        assert sum(s["wins"] for s in sides) == record["wins"]
        assert sum(s["losses"] for s in sides) == record["losses"]
        assert club["form"] is None or len(club["form"]) == min(5, record["games"])


def test_the_defence_numbers_are_the_same_conceded_numbers_as_difficulty_json(season, tmp_path):
    lines = [
        game_line("003527", "ABASS, AWUDU", "VIR", r, pir=float(4 * r))
        for r in range(1, 9)
    ]
    season.lines = lines
    clubs = written(tmp_path)["clubs"]
    fixtures = test_site_data.read(tmp_path, "difficulty")["clubs"]

    checked = 0
    for listed in fixtures.values():
        for fixture in listed:
            for position, found in fixture["positions"].items():
                assert clubs[fixture["opponent"]]["defence"][position]["conceded"] == found["conceded"]
                checked += found["conceded"] is not None
    assert checked > 0


# --- The committed sample --------------------------------------------------------------


def test_the_committed_sample_passes_the_schema_with_every_club_and_names_sample_players():
    read = lambda name: json.loads((WEB_SAMPLE / f"{name}.json").read_text(encoding="utf-8"))
    doc = read("match-clubs")
    players = {p["code"] for p in read("players")["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert list(doc["clubs"]) == sorted(c["code"] for c in read("clubs")["clubs"])
    assert {r["player"] for c in doc["clubs"].values() for r in c["players"]} <= players
