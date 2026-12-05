"""``elfantasy site-data`` writes ``team-ratings.json``: offence, defence, net and pace for every club.

The command runs on the season's whole captured games feed (``samples/E2026-games-season.json``)
through the package's own readers, as in ``test_site_data``, with box-score lines made here.
Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from collections import defaultdict

import jsonschema
import pytest

import test_site_data
from elfantasy import team_ratings
from elfantasy.models import Game
from test_site_club_profile import season  # noqa: F401  (fixture)
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "team-ratings.schema.json").read_text(encoding="utf-8"))
STATS = ("offence", "defence", "net", "pace")
ABASS, LONATI, BALDWIN = "003527", "012113", "012597"


def written(tmp_path) -> dict:
    assert test_site_data.run(tmp_path) == 0
    doc = test_site_data.read(tmp_path, "team-ratings")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


def shots(code: str, club: str, game_code: int, *, two: float, three: float, ft: float, oreb: float, tov: float):
    """A box-score line with the numbers pace counts."""
    return dataclasses.replace(
        test_site_data.line(code, "SAMPLE, PLAYER", club, game_code, 1),
        two_points_attempted=two, three_points_attempted=three, free_throws_attempted=ft,
        offensive_rebounds=oreb, turnovers=tov,
    )


def game(code: int, home: str, away: str, home_score: int, away_score: int, played: bool = True) -> Game:
    return Game(game_code=code, season="E2026", round_number=1, phase="RS", date=None, home_code=home,
                away_code=away, played=played, home_score=home_score, away_score=away_score)


# --- Offence, defence and net ----------------------------------------------------------


def test_every_club_has_points_scored_and_allowed_per_game_with_overtime_unrounded(season, tmp_path):  # noqa: F811
    doc = written(tmp_path)

    scored, allowed, count = defaultdict(int), defaultdict(int), defaultdict(int)
    for g in SEASON_FEED["data"]:
        if not g["played"]:
            continue
        for me, them in (("local", "road"), ("road", "local")):
            club = g[me]["club"]["code"]
            scored[club] += g[me]["score"]
            allowed[club] += g[them]["score"]
            count[club] += 1
    assert [c["club"] for c in doc["clubs"]] == sorted(scored) and len(doc["clubs"]) == 20
    for row in doc["clubs"]:
        club = row["club"]
        assert row["games"] == count[club]
        assert row["offence"]["value"] == scored[club] / count[club]
        assert row["defence"]["value"] == allowed[club] / count[club]
        assert row["net"]["value"] == row["offence"]["value"] - row["defence"]["value"]


def test_ranks_run_over_all_clubs_most_points_fewest_allowed_and_highest_net_first(season, tmp_path):  # noqa: F811
    rows = written(tmp_path)["clubs"]

    for stat, best_first in (("offence", True), ("defence", False), ("net", True)):
        values = [r[stat]["value"] for r in rows]
        for row in rows:
            value = row[stat]["value"]
            better = sum(1 for v in values if (v > value if best_first else v < value))
            assert row[stat]["rank"] == 1 + better
        assert min(r[stat]["rank"] for r in rows) == 1
        best = max(values) if best_first else min(values)
        assert next(r for r in rows if r[stat]["rank"] == 1)[stat]["value"] == best


def test_clubs_with_the_same_value_share_the_better_rank():
    games = [
        game(1, "AAA", "BBB", 80, 70),
        game(2, "CCC", "DDD", 80, 90),
    ]

    rows = {r["club"]: r for r in team_ratings.build(["AAA", "BBB", "CCC", "DDD"], games, [])["clubs"]}

    assert {c: rows[c]["offence"]["rank"] for c in rows} == {"DDD": 1, "AAA": 2, "CCC": 2, "BBB": 4}
    assert {c: rows[c]["defence"]["rank"] for c in rows} == {"AAA": 1, "BBB": 2, "DDD": 2, "CCC": 4}


def test_a_club_with_no_game_played_has_no_values_and_no_ranks():
    games = [game(1, "AAA", "BBB", 80, 70), game(2, "CCC", "AAA", 0, 0, played=False)]

    rows = {r["club"]: r for r in team_ratings.build(["AAA", "BBB", "CCC"], games, [])["clubs"]}

    assert rows["CCC"]["games"] == 0
    assert all(rows["CCC"][s] == {"value": None, "rank": None} for s in STATS)
    assert (rows["AAA"]["net"], rows["BBB"]["net"]) == ({"value": 10.0, "rank": 1}, {"value": -10.0, "rank": 2})


# --- Pace ------------------------------------------------------------------------------


def test_pace_is_estimated_possessions_per_game_with_a_box_score(season, tmp_path):  # noqa: F811
    played = sorted(
        (g for g in SEASON_FEED["data"] if g["played"] and "VIR" in (g["local"]["club"]["code"], g["road"]["club"]["code"])),
        key=lambda g: g["gameCode"],
    )
    first, second = played[0]["gameCode"], played[1]["gameCode"]
    season.lines = [
        shots(ABASS, "VIR", first, two=10, three=5, ft=10, oreb=3, tov=4),
        shots(LONATI, "VIR", first, two=20, three=15, ft=5, oreb=2, tov=6),
        shots(ABASS, "VIR", second, two=30, three=20, ft=0, oreb=5, tov=10),
        # Another club's line in the same game does not count for Virtus.
        shots(BALDWIN, "TEL", first, two=99, three=99, ft=99, oreb=0, tov=99),
    ]

    rows = {r["club"]: r for r in written(tmp_path)["clubs"]}

    # (15 + 4.4 − 3 + 4) + (35 + 2.2 − 2 + 6) + (50 − 5 + 10), over the two games with a box score.
    assert rows["VIR"]["pace"]["value"] == pytest.approx((20.4 + 41.2 + 55) / 2)
    assert rows["VIR"]["games"] == len(played)
    # Clubs with no box score at all have no pace.
    assert rows["ZAL"]["pace"] == {"value": None, "rank": None}


def test_pace_ranks_most_possessions_first():
    games = [game(1, "AAA", "BBB", 80, 70), game(2, "CCC", "AAA", 80, 70)]
    lines = [
        shots("P1", "AAA", 1, two=50, three=0, ft=0, oreb=0, tov=0),
        shots("P1", "AAA", 2, two=70, three=0, ft=0, oreb=0, tov=0),
        shots("P2", "BBB", 1, two=70, three=0, ft=0, oreb=0, tov=0),
        shots("P3", "CCC", 2, two=40, three=0, ft=0, oreb=0, tov=0),
    ]

    rows = {r["club"]: r for r in team_ratings.build(["AAA", "BBB", "CCC"], games, lines)["clubs"]}

    assert {c: (r["pace"]["value"], r["pace"]["rank"]) for c, r in rows.items()} == {
        "BBB": (70.0, 1), "AAA": (60.0, 2), "CCC": (40.0, 3),
    }


# --- Schema ----------------------------------------------------------------------------


@pytest.mark.parametrize(
    "edit",
    [
        lambda d: d["clubs"][0].pop("pace"),
        lambda d: d["clubs"][0]["net"].update(extra=1),
        lambda d: d["clubs"][0]["offence"].update(rank=0),
        lambda d: d.update(extra=1),
    ],
)
def test_the_team_ratings_schema_is_strict(season, tmp_path, edit):  # noqa: F811
    doc = written(tmp_path)
    edit(doc)

    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
