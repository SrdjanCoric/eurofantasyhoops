"""``elfantasy site-data`` writes the box score of every final game to ``box-scores/<game id>.json``.

The command runs on the captured, cut-down games feed (``samples/E2026-games.json``) through the
package's own readers, as in ``test_site_data``; box-score lines are the package's own
``gamelog.Line``, and one test reads a captured stats payload (``samples/E2026-game-1-stats.json``)
through the package's own box-score reader. Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json

import jsonschema

import test_site_data
from elfantasy import gamelog
from elfantasy.models import Game
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_match_header import game

SCHEMA = json.loads((test_site_data.SCHEMAS / "box-score.schema.json").read_text(encoding="utf-8"))
ROW = ["player", "starter", "seconds", "points", "two_made", "two_attempted", "three_made", "three_attempted",
       "free_throws_made", "free_throws_attempted", "rebounds", "assists", "steals", "turnovers", "blocks", "pir",
       "fouls", "fouls_drawn", "off_rebounds", "def_rebounds", "fantasy_points", "fantasy_points_computed", "plus_minus"]
TEAM = ["points", "two_made", "two_attempted", "three_made", "three_attempted", "free_throws_made",
        "free_throws_attempted", "rebounds", "assists", "steals", "turnovers", "blocks", "pir",
        "fouls", "fouls_drawn", "off_rebounds", "def_rebounds"]

#: Game 149 of the sample: Virtus (home) 83, Partizan 89. Codes and spellings of real players there.
VIR, PAR = "VIR", "PAR"


def box(league, code: str, club: str, *, name: str = "", won: bool, **numbers) -> gamelog.Line:  # noqa: F811
    """A line of game 149 for player ``code`` of ``club``."""
    base = test_site_data.line(code, name or code, club, 149, 15)
    return dataclasses.replace(base, opponent=PAR if club == VIR else VIR, home=club == VIR, won=won, **numbers)


def written(tmp_path) -> dict[str, dict]:
    """Every box-score file the command wrote, by game id, each checked against the schema."""
    assert test_site_data.run(tmp_path) == 0
    found = {}
    for path in sorted((tmp_path / "box-scores").iterdir()):
        doc = json.loads(path.read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        found[path.stem] = doc
    return found


def player_codes(league) -> list[str]:  # noqa: F811
    return [r["person"]["code"] for r in test_site_data.sample_players()]


def test_one_file_per_final_game_and_none_for_a_game_not_final(league, tmp_path):  # noqa: F811
    game(league, 136)["local"]["score"] = None

    files = written(tmp_path)

    matches = test_site_data.read(tmp_path, "matches")["matches"]
    finals = [gid for gid, m in matches.items() if m["state"] == "final"]
    assert sorted(files) == sorted(finals)
    assert len(finals) == 21 and "E2026-136" not in files and "E2026-158" not in files
    assert files["E2026-149"]["game"] == "E2026-149"
    assert (files["E2026-149"]["home"]["club"], files["E2026-149"]["away"]["club"]) == (VIR, PAR)


def test_a_final_game_with_no_lines_read_yet_has_a_null_box_score_for_both_clubs(league, tmp_path):  # noqa: F811
    side = written(tmp_path)["E2026-149"]

    assert side["home"] == {"club": VIR, "players": None, "team": None}
    assert side["away"] == {"club": PAR, "players": None, "team": None}


def test_a_club_with_no_line_or_no_line_with_minutes_has_a_null_box_score(league, tmp_path):  # noqa: F811
    codes = player_codes(league)
    league.lines = [box(league, codes[0], VIR, won=False, minutes=0.0)]

    side = written(tmp_path)["E2026-149"]

    assert side["home"]["players"] is None and side["home"]["team"] is None
    assert side["away"]["players"] is None


def test_a_row_carries_the_lines_own_numbers_minutes_in_whole_seconds_and_fantasy_points(league, tmp_path):  # noqa: F811
    codes = player_codes(league)
    league.lines = [
        box(league, codes[0], PAR, won=True, started=True, minutes=24.6, points=17.0, two_points_made=4.0,
            two_points_attempted=7.0, three_points_made=2.0, three_points_attempted=5.0, free_throws_made=3.0,
            free_throws_attempted=4.0, rebounds=6.0, assists=3.0, steals=2.0, turnovers=1.0, blocks=1.0, pir=-5.0,
            fouls_committed=4.0, fouls_drawn=5.0, offensive_rebounds=2.0, defensive_rebounds=4.0, plus_minus=-7.0),
        box(league, codes[1], VIR, won=False, minutes=1415.4 / 60, pir=15.0, plus_minus=0.0),
        box(league, codes[2], VIR, won=False, minutes=10.0, plus_minus=None),
    ]

    files = written(tmp_path)["E2026-149"]

    (winner,) = files["away"]["players"]
    assert list(winner) == ROW
    assert winner == {
        "player": codes[0], "starter": True, "seconds": 1476, "points": 17, "two_made": 4, "two_attempted": 7,
        "three_made": 2, "three_attempted": 5, "free_throws_made": 3, "free_throws_attempted": 4, "rebounds": 6,
        "assists": 3, "steals": 2, "turnovers": 1, "blocks": 1, "pir": -5, "fouls": 4, "fouls_drawn": 5,
        "off_rebounds": 2, "def_rebounds": 4, "fantasy_points": -4.5, "fantasy_points_computed": True, "plus_minus": -7,
    }
    loser, unknown = files["home"]["players"]
    assert (loser["starter"], loser["seconds"], loser["pir"], loser["fantasy_points"]) == (False, 1415, 15, 15.0)
    # 0 is a real plus-minus; a line the feed gave none keeps null, never 0.
    assert (loser["plus_minus"], unknown["plus_minus"]) == (0, None)


def test_players_who_did_not_play_are_left_out_and_the_rest_come_in_the_default_order(league, tmp_path):  # noqa: F811
    a, b, c, d, e, f = player_codes(league)[:6]
    league.lines = [
        box(league, a, PAR, name="ZETA, ANA", won=True, pir=10.0, minutes=20.0),
        box(league, b, PAR, name="ALPHA, BEN", won=True, pir=10.0, minutes=20.0),
        box(league, c, PAR, name="MID, CAL", won=True, pir=10.0, minutes=25.0),
        box(league, d, PAR, name="TOP, DAN", won=True, pir=11.0, minutes=5.0),
        box(league, e, PAR, name="BENCH, EDD", won=True, pir=0.0, minutes=0.0),
        box(league, f, PAR, name="LOW, FAY", won=True, pir=-2.0, minutes=3.0),
    ]

    assert test_site_data.run(tmp_path) == 0
    names = {p["code"]: p["name"] for p in test_site_data.read(tmp_path, "players")["players"]}
    rows = json.loads((tmp_path / "box-scores" / "E2026-149.json").read_text(encoding="utf-8"))["away"]["players"]

    ties = sorted([a, b], key=lambda code: names[code].casefold())
    assert [r["player"] for r in rows] == [d, c, *ties, f]
    assert e not in [r["player"] for r in rows]


def total(club: str, **numbers: float) -> gamelog.TeamTotal:
    """An official team total of ``club`` in game 149; every number not given is 0."""
    zero = {f.name: 0.0 for f in dataclasses.fields(gamelog.TeamTotal) if f.type in ("float", float)}
    return gamelog.TeamTotal(team_code=club, game_code=149, round_number=15, **{**zero, **numbers})


def test_the_team_row_is_the_official_team_total_not_the_sum_of_the_listed_players(league, tmp_path):  # noqa: F811
    a, b = player_codes(league)[:2]
    numbers = dict(points=10.0, rebounds=5.0, offensive_rebounds=1.0, defensive_rebounds=4.0, turnovers=3.0,
                   pir=9.0, fouls_committed=2.0)
    league.lines = [box(league, a, VIR, won=False, **numbers), box(league, b, VIR, won=False, **numbers)]
    # The official total holds 3 team rebounds, a team turnover and a bench foul the rows do not.
    league.totals = [total(VIR, points=20.0, two_points_made=6.0, two_points_attempted=12.0, three_points_made=2.0,
                           three_points_attempted=8.0, free_throws_made=2.0, free_throws_attempted=4.0, rebounds=13.0,
                           offensive_rebounds=3.0, defensive_rebounds=10.0, assists=4.0, steals=2.0, turnovers=7.0,
                           blocks=2.0, pir=19.0, fouls_committed=5.0, fouls_drawn=6.0)]

    side = written(tmp_path)["E2026-149"]

    assert list(side["home"]["team"]) == TEAM
    assert side["home"]["team"] == {
        "points": 20, "two_made": 6, "two_attempted": 12, "three_made": 2, "three_attempted": 8,
        "free_throws_made": 2, "free_throws_attempted": 4, "rebounds": 13, "assists": 4, "steals": 2,
        "turnovers": 7, "blocks": 2, "pir": 19, "fouls": 5, "fouls_drawn": 6, "off_rebounds": 3, "def_rebounds": 10,
    }
    # A club with listed players and no team total read has no Team row rather than a made-up one.
    assert side["away"]["team"] is None


def test_captured_box_scores_run_through_the_readers_into_the_official_team_rows(league, tmp_path):  # noqa: F811
    # Game 1 of the season (Crvena Zvezda 77, Zalgiris 83), played here as game 149.
    payload = json.loads((test_site_data.SAMPLES / "E2026-game-1-stats.json").read_text(encoding="utf-8"))
    official = json.loads((test_site_data.SAMPLES / "E2026-game-1-live-boxscore.json").read_text(encoding="utf-8"))
    row = game(league, 149)
    row["local"]["score"], row["road"]["score"] = 77, 83
    row["local"]["partials"] = row["road"]["partials"] = None
    feed_game = Game(game_code=149, season="E2026", round_number=15, phase="RS", date=None, home_code=VIR,
                     away_code=PAR, played=True, home_score=77, away_score=83)
    league.lines = gamelog._lines(feed_game, payload)
    league.totals = gamelog._official_totals(feed_game, official)

    doc = written(tmp_path)["E2026-149"]

    home, away = doc["home"], doc["away"]
    assert (home["team"]["points"], away["team"]["points"]) == (77, 83)
    for side in (home, away):
        listed = side["players"]
        assert listed and all(r["seconds"] > 0 for r in listed)
        assert side["team"]["points"] == sum(r["points"] for r in listed)
        assert any(r["starter"] for r in listed)
        assert all(r["off_rebounds"] + r["def_rebounds"] == r["rebounds"] for r in listed)
    # Crvena Zvezda's players hold 34 rebounds (14 + 20) and 26 fouls; the league's total, 39 (15 + 24)
    # and 27, with the team rebounds and a bench foul.
    assert sum(r["rebounds"] for r in home["players"]) == 34 and sum(r["fouls"] for r in home["players"]) == 26
    assert (home["team"]["rebounds"], home["team"]["off_rebounds"], home["team"]["def_rebounds"]) == (39, 15, 24)
    assert (home["team"]["fouls"], home["team"]["turnovers"]) == (27, 14)


def test_the_command_says_how_many_box_scores_it_wrote(league, tmp_path, capsys):  # noqa: F811
    assert test_site_data.run(tmp_path) == 0

    said = " ".join(capsys.readouterr().out.split())
    assert "head-to-head.json, news.json, accuracy-warnings.json, latest-video.json and 70 player files, 70 shot files, 70 on/off files and 22 box scores to" in said


def test_the_committed_sample_has_a_checked_box_score_per_final_game_and_its_points_add_up():
    sample = test_site_data.REPO / "web" / "sample-data"
    games = {g["id"]: g for g in json.loads((sample / "games.json").read_text(encoding="utf-8"))["games"]}
    matches = json.loads((sample / "matches.json").read_text(encoding="utf-8"))["matches"]
    players = {p["code"] for p in json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]}
    files = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in (sample / "box-scores").glob("*.json")}

    assert sorted(files) == sorted(gid for gid, m in matches.items() if m["state"] == "final")
    for gid, doc in files.items():
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert doc["game"] == gid
        for side in ("home", "away"):
            assert doc[side]["club"] == games[gid][side]
            if doc[side]["players"] is None:
                continue
            assert {r["player"] for r in doc[side]["players"]} <= players
            assert abs(sum(r["points"] for r in doc[side]["players"]) - games[gid][f"{side}_score"]) <= 1
