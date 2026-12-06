"""``member/game-projections.json``: the expected score, margin, possessions and fantasy points of
every unplayed game.

Most tests call ``game_projections.build`` on small made-up files in the shapes ``games.json``,
``players.json``, ``team-advanced.json``, ``difficulty.json`` and ``member/projections.json`` hold.
The export tests run ``elfantasy site-data`` on the captured season feed, as in ``test_site_data``,
and check the file against the other files the same run wrote. Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import game_projections
from test_site_club_profile import season  # noqa: F401  (fixture)
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "member" / "game-projections.schema.json").read_text(encoding="utf-8"))
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"


def game(code: int, home: str, away: str, rnd: int = 5, played: bool = False, date: str | None = None) -> dict:
    return {
        "id": f"E2026-{code}", "season": "E2026", "game_code": code, "round": rnd, "phase": "RS",
        "date": date or f"2026-12-{code % 28 + 1:02d}T18:00:00Z", "home": home, "away": away, "played": played,
        "home_score": 80 if played else None, "away_score": 75 if played else None,
    }


def advanced(**clubs: tuple[float | None, float | None, float | None]) -> dict:
    """team-advanced.json with (pace, off_rating, def_rating) per club; the other stats do not matter here."""
    stat = lambda v: {"value": v, "rank": None if v is None else 1}  # noqa: E731
    return {"clubs": [
        {"club": c, "games": 3, "pace": stat(p), "off_rating": stat(o), "def_rating": stat(d)}
        for c, (p, o, d) in sorted(clubs.items())
    ]}


def difficulty(games: list[dict], margins: dict[int, float]) -> dict:
    """difficulty.json with each unplayed game's home margin from ``margins``, the away side negated."""
    clubs: dict[str, list[dict]] = {}
    for g in games:
        if g["played"]:
            continue
        for club, home in ((g["home"], True), (g["away"], False)):
            margin = margins[g["game_code"]]
            clubs.setdefault(club, []).append({
                "game_code": g["game_code"], "round": g["round"], "date": g["date"],
                "opponent": g["away"] if home else g["home"], "home": home,
                "team": {"level": 3, "win_chance": 0.5, "expected_margin": margin if home else -margin},
                "positions": {},
            })
    return {"clubs": clubs}


def entry(rnd: int, opponent: str | None, home: bool | None, points: float | None) -> dict:
    return {"round": rnd, "opponent": opponent, "home": home, "difficulty": None, "points": points, "minutes": None,
            "reason": None if points is not None else "out"}


def projections(rounds: list[int], players: dict[str, list[dict]]) -> dict:
    return {"season": "E2026", "rounds": rounds, "players": [
        {"code": code, "status": "available", "last5_points": None, "last5_minutes": None, "total": None,
         "rounds_with_number": 0, "rounds": listed}
        for code, listed in sorted(players.items())
    ]}


def roster(**clubs: list[str]) -> list[dict]:
    return [{"code": code, "club": club} for club, codes in clubs.items() for code in codes]


ADV = advanced(OLY=(76.0, 118.0, 106.0), ASV=(79.0, 111.0, 122.0), BAR=(80.0, 115.0, 110.0), MAD=(74.0, 120.0, 104.0))


def build(games, *, adv=ADV, margins=None, proj=None, players=None) -> dict:
    doc = game_projections.build(
        games, players or [], adv, difficulty(games, margins or {g["game_code"]: 0.0 for g in games}),
        proj or projections([], {}))
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


def test_one_entry_per_unplayed_game_in_games_json_order_with_id_and_round():
    games = [game(10, "OLY", "ASV", rnd=4, played=True), game(12, "BAR", "MAD", rnd=5), game(11, "OLY", "ASV", rnd=5),
             game(13, "MAD", "OLY", rnd=6)]

    doc = build(games)

    assert [(e["id"], e["round"]) for e in doc["games"]] == [("E2026-12", 5), ("E2026-11", 5), ("E2026-13", 6)]
    assert list(doc["games"][0]) == ["id", "round", "possessions", "home_points", "away_points", "margin",
                                     "home_fantasy", "away_fantasy"]


def test_possessions_total_and_scores_follow_pace_the_ratings_and_the_difficulty_margin():
    # OLY home v ASV: possessions (76 + 79) / 2 = 77.5; OLY per 100 (118 + 122) / 2 = 120,
    # ASV per 100 (111 + 106) / 2 = 108.5; total 77.5 x 228.5 / 100 = 177.0875; margin 6.2.
    doc = build([game(11, "OLY", "ASV")], margins={11: 6.2})

    e = doc["games"][0]
    assert e["possessions"] == 77.5
    assert e["margin"] == 6.2
    assert e["home_points"] == round((177.0875 + 6.2) / 2, 1) == 91.6
    assert e["away_points"] == round((177.0875 - 6.2) / 2, 1) == 85.4


def test_the_margin_is_the_home_sides_and_an_away_favourite_scores_more():
    doc = build([game(11, "OLY", "ASV")], margins={11: -3.04})

    e = doc["games"][0]
    assert e["margin"] == -3.0
    assert e["away_points"] > e["home_points"]


def test_numbers_are_rounded_to_one_decimal():
    adv = advanced(OLY=(76.33, 118.27, 106.11), ASV=(79.21, 111.49, 122.05))
    doc = build([game(11, "OLY", "ASV")], adv=adv, margins={11: 2.345678})

    e = doc["games"][0]
    for key in ("possessions", "home_points", "away_points", "margin"):
        assert e[key] == round(e[key], 1)
    assert e["possessions"] == 77.8


@pytest.mark.parametrize("missing", ["pace", "off_rating", "def_rating"])
@pytest.mark.parametrize("side", ["OLY", "ASV"])
def test_a_side_without_a_rating_gives_no_possessions_or_scores_but_still_a_margin(side, missing):
    values = {"OLY": [76.0, 118.0, 106.0], "ASV": [79.0, 111.0, 122.0]}
    values[side][["pace", "off_rating", "def_rating"].index(missing)] = None
    doc = build([game(11, "OLY", "ASV")], adv=advanced(**{c: tuple(v) for c, v in values.items()}), margins={11: 4.0})

    e = doc["games"][0]
    assert (e["possessions"], e["home_points"], e["away_points"], e["margin"]) == (None, None, None, 4.0)


def test_fantasy_totals_add_up_each_sides_players_numbers_for_this_game():
    players = roster(OLY=["o1", "o2", "o3"], ASV=["a1", "a2"])
    proj = projections([5, 6], {
        "o1": [entry(5, "ASV", True, 20.04), entry(6, "BAR", False, 9.0)],
        "o2": [entry(5, "ASV", True, 11.0), entry(6, "BAR", False, 9.0)],
        "o3": [entry(5, "ASV", True, None), entry(6, "BAR", False, None)],
        "a1": [entry(5, "OLY", False, 7.33), entry(6, "MAD", True, 1.0)],
        "a2": [entry(5, "OLY", False, 8.33), entry(6, "MAD", True, 1.0)],
    })

    doc = build([game(11, "OLY", "ASV", rnd=5)], proj=proj, players=players)

    e = doc["games"][0]
    assert (e["home_fantasy"], e["away_fantasy"]) == (31.0, 15.7)


def test_a_player_whose_round_entry_is_his_clubs_other_game_of_the_round_is_not_counted():
    # OLY plays twice in round 5: home to ASV, then away at BAR. Players' entries name one game each.
    games = [game(11, "OLY", "ASV", rnd=5), game(12, "BAR", "OLY", rnd=5)]
    players = roster(OLY=["o1", "o2"], ASV=["a1"], BAR=["b1"])
    proj = projections([5], {
        "o1": [entry(5, "ASV", True, 10.0)],
        "o2": [entry(5, "BAR", False, 4.0)],
        "a1": [entry(5, "OLY", False, 6.0)],
        "b1": [entry(5, "OLY", True, 8.0)],
    })

    doc = build(games, proj=proj, players=players)

    first, second = doc["games"]
    assert (first["home_fantasy"], first["away_fantasy"]) == (10.0, 6.0)
    assert (second["home_fantasy"], second["away_fantasy"]) == (8.0, 4.0)


def test_a_round_the_projections_do_not_cover_has_no_fantasy_totals():
    players = roster(OLY=["o1"], ASV=["a1"])
    proj = projections([6, 7], {"o1": [entry(6, "BAR", True, 9.0), entry(7, "MAD", True, 9.0)],
                                "a1": [entry(6, "MAD", True, 9.0), entry(7, "BAR", True, 9.0)]})

    e = build([game(11, "OLY", "ASV", rnd=5)], proj=proj, players=players)["games"][0]

    assert (e["home_fantasy"], e["away_fantasy"]) == (None, None)


def test_a_covered_round_where_no_player_of_a_side_has_a_number_leaves_that_side_null():
    players = roster(OLY=["o1"], ASV=["a1"])
    proj = projections([5], {"o1": [entry(5, "ASV", True, 12.5)], "a1": [entry(5, "OLY", False, None)]})

    e = build([game(11, "OLY", "ASV", rnd=5)], proj=proj, players=players)["games"][0]

    assert (e["home_fantasy"], e["away_fantasy"]) == (12.5, None)


def test_a_played_game_has_no_entry():
    doc = build([game(10, "OLY", "ASV", played=True), game(11, "BAR", "MAD")])

    assert [e["id"] for e in doc["games"]] == ["E2026-11"]


# The export


#: The clubs the captured people feed has players for, and their played games against each other.
FED = ("ASV", "DUB", "TEL", "VIR")
BOXED = (6, 98, 122)


def box_lines() -> list:
    """Two lines per club in each game of BOXED, by players of the people feed, so every club in FED
    has a pace and both ratings."""
    people = test_site_data.FEED["people"]["data"]
    lines = []
    for g in (g for g in SEASON_FEED["data"] if g["gameCode"] in BOXED):
        for side in ("local", "road"):
            club = g[side]["club"]["code"]
            rows = [r for r in people if r["typeName"] == "Player" and r["club"]["code"] == club][:2]
            for r in rows:
                base = test_site_data.line(r["person"]["code"], r["person"]["name"], club, g["gameCode"], g["round"])
                lines.append(dataclasses.replace(base, two_points_attempted=12.0, three_points_attempted=6.0,
                                                 free_throws_attempted=4.0, turnovers=3.0, minutes=25.0))
    return lines


def team_totals() -> list:
    """Each club's official total in each game of BOXED: the two lines of ``box_lines`` added up."""
    return [
        test_site_data.total(club, g["gameCode"], g["round"], two_points_attempted=24.0, three_points_attempted=12.0,
                             free_throws_attempted=8.0, turnovers=6.0)
        for g in SEASON_FEED["data"] if g["gameCode"] in BOXED
        for club in (g["local"]["club"]["code"], g["road"]["club"]["code"])
    ]


def run(out: Path) -> dict[str, dict]:
    assert test_site_data.run(out) == 0
    read = lambda name: json.loads((out / name).read_text(encoding="utf-8"))  # noqa: E731
    return {name: read(name) for name in (
        "games.json", "players.json", "team-advanced.json", "difficulty.json", "member/projections.json",
        "member/game-projections.json")}


def test_the_command_writes_the_file_from_the_files_it_writes_with_it(season, tmp_path):  # noqa: F811
    season.lines = box_lines()
    season.totals = team_totals()
    files = run(tmp_path / "out")
    doc = files["member/game-projections.json"]

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    unplayed = [g for g in files["games.json"]["games"] if not g["played"]]
    assert [e["id"] for e in doc["games"]] == [g["id"] for g in unplayed] and doc["games"]
    assert doc == game_projections.build(
        files["games.json"]["games"], files["players.json"]["players"], files["team-advanced.json"],
        files["difficulty.json"], files["member/projections.json"])
    scored = [e for e in doc["games"] if e["home_points"] is not None]
    assert scored and all(abs(e["home_points"] - e["away_points"] - e["margin"]) <= 0.1 + 1e-9 for e in scored)


def test_the_committed_sample_is_built_from_the_other_sample_files():
    read = lambda name: json.loads((SAMPLE / name).read_text(encoding="utf-8"))  # noqa: E731
    doc = read("member/game-projections.json")

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc == game_projections.build(
        read("games.json")["games"], read("players.json")["players"], read("team-advanced.json"),
        read("difficulty.json"), read("member/projections.json"))
