"""``member/compare.json``: the numbers of the player comparison page.

The rules (the round chart, the next game, the league ranks) are proven on ``compare.build`` with
small made-up games and box-score lines. The command is then run on the captured season feed
through the package's own readers, as in ``test_site_player_profile``, so the file is checked
against the files the same run writes. Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import all_players, compare
from elfantasy.fantasy_join import FantasyValues
from elfantasy.models import Player
from test_all_players_export import totals_of
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI, with_prices
from test_site_player_fantasy_points import abass, game_line, season  # noqa: F401  (fixture)
from test_site_player_profile import player_file, slugs

SCHEMA = json.loads((test_site_data.SCHEMAS / "member" / "compare.schema.json").read_text(encoding="utf-8"))
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"
#: The fields copied from his all-players.json row.
ROW = ["credits", "ownership_pct", "games", "fantasy_points", "last3", "last5", "points_per_credit", "minutes",
       "pir", "points", "rebounds", "assists", "steals", "blocks", "turnovers", "consistency"]
PERCENTILES = ["fantasy_points", "points_per_credit", "points", "rebounds", "assists", "steals_blocks", "minutes"]


# ---- made-up seasons for compare.build ----


def line(code: str, rnd: int, minutes: float = 20.0, club: str = "VIR", **numbers: float):
    """His line in game ``rnd`` of round ``rnd``; nothing but minutes unless given."""
    base = test_site_data.line(code, code, club, rnd, rnd)
    zero = dict(pir=0.0, points=0.0, rebounds=0.0, assists=0.0, steals=0.0, blocks=0.0, turnovers=0.0,
                fouls_drawn=0.0, fouls_committed=0.0, won=False)
    return dataclasses.replace(base, **(zero | {"minutes": minutes} | numbers))


def game(rnd: int, played: bool = True, home: str = "VIR", away: str = "BAR") -> dict:
    return {"id": f"E2026-{rnd}", "game_code": rnd, "round": rnd, "date": f"2026-10-{rnd:02d}T18:00:00Z",
            "home": home, "away": away, "played": played}


def person(code: str, name: str | None = None, club: str = "VIR") -> dict:
    name = name or f"Sam {code}"
    return {"code": code, "slug": code.lower(), "name": name, "surname": name.split()[-1], "club": club,
            "position": "Forward", "fantasy_id": None, "left_club_on": None}


def fixture(game_code: int, rnd: int, opponent: str = "BAR", home: bool = True, level: int | None = 3) -> dict:
    return {"game_code": game_code, "round": rnd, "opponent": opponent, "home": home, "level": level,
            "pct": None, "points": None, "reason": None}


def build(lines, games=None, people=None, prices=None, clubs=None, difficulty=None, roster=()):
    """``compare.build`` over these lines, with the all-players rows the package computes from them."""
    people = people or [person(code) for code in dict.fromkeys(l.player_code for l in lines)]
    games = games if games is not None else [game(r) for r in sorted({l.round_number for l in lines})]
    fantasy = {code: FantasyValues(price=price) for code, price in (prices or {}).items()}
    rows = all_players.build(lines, people, games, fantasy, {"entries": []}, totals_of(lines))
    played = all_players.played_games(lines, people, games)
    clubs = clubs or {}
    difficulty = difficulty or {"players": []}
    doc = compare.build(people, played, games, rows, {"clubs": clubs}, difficulty, list(roster))
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


def entry(doc: dict, code: str) -> dict:
    return next(p for p in doc["players"] if p["code"] == code)


def ranked_season(**per_game: dict[str, float]) -> list:
    """Five games of 20 minutes for each player, with the numbers given per player."""
    return [line(code, r, **numbers) for code, numbers in per_game.items() for r in range(1, 6)]


# ---- the round chart ----


def test_by_round_covers_the_last_12_rounds_with_a_played_game_with_null_where_he_did_not_play():
    # Rounds 1-15 played and round 16 not yet: the chart is rounds 4-15.
    games = [game(r) for r in range(1, 16)] + [game(16, played=False)]
    lines = [line("A", r, pir=float(r)) for r in range(1, 16) if r not in (6, 7)]
    lines += [line("B", 15, pir=8.0)]

    doc = build(lines, games)

    a = entry(doc, "A")["by_round"]
    assert [r["round"] for r in a] == list(range(4, 16))
    assert [r["points"] for r in a] == [4.0, 5.0, None, None, 8.0, 9.0, 10.0, 11.0, 12.0, 13.0, 14.0, 15.0]
    assert [r["points"] for r in entry(doc, "B")["by_round"]] == [None] * 11 + [8.0]


def test_by_round_holds_his_fantasy_points_with_the_tenth_for_a_win_and_fewer_rounds_early_on():
    lines = [line("A", 1, pir=10.0, won=True), line("A", 2, pir=-5.0, won=True), line("A", 3, pir=7.0)]

    doc = build(lines)

    assert entry(doc, "A")["by_round"] == [
        {"round": 1, "points": 11.0}, {"round": 2, "points": -4.5}, {"round": 3, "points": 7.0},
    ]


# ---- the spread ----


def test_spread_is_the_standard_deviation_of_his_pir_over_games_played_and_null_under_5_games():
    lines = [line("A", r, pir=p) for r, p in enumerate([10.0, 20.0, 30.0, 10.0, 30.0], start=1)]
    lines += [line("B", r, pir=12.0) for r in range(1, 5)]

    doc = build(lines)

    assert entry(doc, "A")["spread"] == pytest.approx(8.94427191)
    assert entry(doc, "B")["spread"] is None


# ---- the next game ----


def test_next_is_his_clubs_first_unplayed_game_with_his_own_difficulty_level():
    clubs = {
        "VIR": [fixture(16, 16, "BAR", True), fixture(17, 17, "MAD", False)],
        "MAD": [fixture(18, 17, "VIR", True)],
        "PAN": [],
    }
    people = [person("A"), person("B", club="MAD"), person("C", club="PAN"), person("D")]
    difficulty = {"players": [
        {"code": "A", "average": None, "fixtures": [fixture(16, 16, "BAR", True, level=2), fixture(17, 17, "MAD", False)]},
        {"code": "B", "average": None, "fixtures": [fixture(18, 17, "VIR", True, level=None)]},
        {"code": "C", "average": None, "fixtures": []},
    ]}
    lines = [line(code, 1, club=p["club"]) for code, p in zip("ABCD", people)]

    doc = build(lines, people=people, clubs=clubs, difficulty=difficulty)

    assert entry(doc, "A")["next"] == {"round": 16, "opponent": "BAR", "home": True, "difficulty": 2}
    # A null level stays null; a club with no unplayed game has no next game.
    assert entry(doc, "B")["next"] == {"round": 17, "opponent": "VIR", "home": True, "difficulty": None}
    assert entry(doc, "C")["next"] is None
    # No entry in player-difficulty.json: the game, with no difficulty.
    assert entry(doc, "D")["next"] == {"round": 16, "opponent": "BAR", "home": True, "difficulty": None}


# ---- the league ranks ----


def test_each_percentile_ranks_him_among_all_ranked_players_with_ties_counting_half():
    doc = build(ranked_season(
        A=dict(pir=30.0, points=20.0, rebounds=2.0, assists=6.0, steals=2.0, blocks=0.0),
        B=dict(pir=20.0, points=10.0, rebounds=8.0, assists=6.0, steals=0.0, blocks=1.0),
        C=dict(pir=10.0, points=10.0, rebounds=4.0, assists=1.0, steals=1.0, blocks=1.0, minutes=30.0),
    ), prices={"A": 20.0, "B": 10.0, "C": 10.0})

    assert doc["ranked_players"] == 3
    assert list(entry(doc, "A")["percentiles"]) == PERCENTILES
    # Two others each: lower counts 50, an equal 25.
    assert entry(doc, "A")["percentiles"] == {
        "fantasy_points": 100, "points_per_credit": 50, "points": 100, "rebounds": 0, "assists": 75,
        "steals_blocks": 75, "minutes": 25,
    }
    assert entry(doc, "B")["percentiles"]["points_per_credit"] == 100
    assert entry(doc, "B")["percentiles"]["points"] == 25
    assert entry(doc, "C")["percentiles"]["steals_blocks"] == 75
    assert entry(doc, "C")["percentiles"]["minutes"] == 100


def test_steals_and_blocks_are_added_before_dividing_so_players_exactly_level_stay_level():
    # A: 1 steal and 11 blocks in 15 games; B: 12 steals. Both have 0.8 a game, but
    # 1/15 + 11/15 is 0.7999999999999999 in floats.
    lines = [line("A", r, steals=float(r == 1), blocks=float(r <= 11)) for r in range(1, 16)]
    lines += [line("B", r, steals=float(r <= 12)) for r in range(1, 16)]

    doc = build(lines, games=[game(r) for r in range(1, 16)])

    assert entry(doc, "A")["percentiles"]["steals_blocks"] == entry(doc, "B")["percentiles"]["steals_blocks"] == 50


def test_a_missing_value_has_no_percentile_and_is_left_out_of_the_others_group():
    doc = build(ranked_season(A=dict(pir=30.0), B=dict(pir=20.0), C=dict(pir=10.0)),
                prices={"A": 10.0, "C": 10.0})

    assert entry(doc, "B")["percentiles"]["points_per_credit"] is None
    # A is compared with C alone.
    assert entry(doc, "A")["percentiles"]["points_per_credit"] == 100
    assert entry(doc, "B")["percentiles"]["fantasy_points"] == 50


def test_a_player_who_is_not_ranked_has_no_percentiles_and_is_in_nobody_s_group():
    lines = ranked_season(A=dict(pir=30.0), B=dict(pir=10.0))
    lines += [line("Short", r, pir=50.0) for r in range(1, 5)]  # 4 games
    lines += [line("Brief", r, minutes=9.0, pir=50.0) for r in range(1, 6)]  # under 10 minutes a game

    doc = build(lines)

    assert doc["ranked_players"] == 2
    for code in ("Short", "Brief"):
        assert entry(doc, code)["percentiles"] == dict.fromkeys(PERCENTILES)
    assert entry(doc, "A")["percentiles"]["fantasy_points"] == 100


def test_a_lone_ranked_player_has_no_percentiles():
    doc = build(ranked_season(A=dict(pir=30.0)) + [line("Short", 1, pir=5.0)])

    assert doc["ranked_players"] == 1
    assert entry(doc, "A")["percentiles"] == dict.fromkeys(PERCENTILES)


# ---- who is in the file, and the name and bio fields ----


def test_every_all_players_row_has_an_entry_by_code_with_its_name_parts_and_bio():
    people = [person("Z1", "Kevin De Colo"), person("A1", "Nando De Colo"), person("M1", "Edy")]
    people[1]["surname"] = "De Colo"
    people[2]["surname"] = "Edy"
    lines = [line(p["code"], 1) for p in people]
    roster = [Player(code="A1", name="DE COLO, NANDO", team_code="VIR", position="Guard", height=196, weight=93),
              Player(code="Z1", name="DE COLO, KEVIN", team_code="VIR", position="Guard", height=0, weight=88)]

    doc = build(lines, people=[*people, person("Idle")], roster=roster)

    assert [p["code"] for p in doc["players"]] == ["A1", "M1", "Z1"]
    a1, m1, z1 = doc["players"]
    assert (a1["first_names"], a1["surname"], a1["height_cm"], a1["weight_kg"]) == ("Nando", "De Colo", 196, 93)
    # Unknown bio values are null, never 0; a name that is the surname alone has no first names.
    assert (z1["height_cm"], z1["weight_kg"]) == (None, 88)
    assert (m1["first_names"], m1["surname"], m1["height_cm"]) == (None, "Edy", None)


# ---- the command ----


def lonati(rnd: int, **numbers: float):
    return game_line(LONATI, "LONATI, ACHILLE", "VIR", rnd, **numbers)


def test_the_command_writes_the_file_with_the_all_players_values_and_it_passes_the_schema(
    season, monkeypatch, tmp_path  # noqa: F811
):
    season.lines = [
        *(abass(r, pir=12.0, points=10.0, steals=1.0, blocks=1.0, turnovers=2.0) for r in range(1, 7)),
        *(lonati(r, pir=6.0, points=4.0, assists=3.0) for r in range(1, 6)),
    ]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 10.0, LONATI: 3.0})
    out = tmp_path / "out"
    assert test_site_data.run(out) == 0

    doc = json.loads((out / "member" / "compare.json").read_text(encoding="utf-8"))
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    rows = {r["code"]: r for r in test_site_data.read(out, "all-players")["players"]}
    assert [p["code"] for p in doc["players"]] == sorted(rows)
    assert doc["ranked_players"] == 2
    profiles = {code: player_file(out, slug)["profile"] for code, slug in slugs(out).items()}
    difficulty = {p["code"]: p for p in test_site_data.read(out, "player-difficulty")["players"]}
    for p in doc["players"]:
        assert {k: p[k] for k in ROW} == {k: rows[p["code"]][k] for k in ROW}
        assert p["spread"] == player_file(out, slugs(out)[p["code"]])["consistency"]["spread"]
        profile = profiles[p["code"]]
        assert [p[k] for k in ("first_names", "surname", "height_cm", "weight_kg")] == [
            profile[k] for k in ("first_names", "surname", "height_cm", "weight_kg")]
        first = difficulty[p["code"]]["fixtures"][0]
        assert p["next"] == {"round": first["round"], "opponent": first["opponent"], "home": first["home"],
                             "difficulty": first["level"]}
    abass_entry = next(p for p in doc["players"] if p["code"] == ABASS)
    assert abass_entry["percentiles"]["steals_blocks"] == 100
    assert [r["round"] for r in abass_entry["by_round"]] == sorted({g["round"] for g in test_site_data.read(
        out, "games")["games"] if g["played"]})[-12:]


@pytest.mark.parametrize(
    "edit",
    [
        lambda d: d.update(extra=1),
        lambda d: d.pop("ranked_players"),
        lambda d: d["players"][0].update(extra=1),
        lambda d: d["players"][0]["percentiles"].update(minutes=101),
        lambda d: d["players"][0]["percentiles"].update(minutes=50.5),
        lambda d: d["players"][0]["by_round"][0].update(extra=1),
        lambda d: d["players"][0].update(next={"round": 1, "opponent": "BAR", "home": True}),
        lambda d: d["players"][0].update(consistency="SAFE"),
        lambda d: d["players"][0].pop("spread"),
        lambda d: d["players"][0].update(spread="8.9"),
    ],
)
def test_the_compare_schema_is_strict(edit):
    doc = build(ranked_season(A=dict(pir=30.0), B=dict(pir=10.0)), games=[*(game(r) for r in range(1, 6)), game(6, False)],
                clubs={"VIR": [fixture(6, 6)]})
    edit(doc)

    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)


def test_the_committed_sample_has_one_entry_per_sample_player_by_code_and_passes_the_schema():
    doc = json.loads((SAMPLE / "member" / "compare.json").read_text(encoding="utf-8"))
    players = {p["code"] for p in json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    codes = [p["code"] for p in doc["players"]]
    assert codes == sorted(codes) and set(codes) <= players
    assert doc["ranked_players"] > 100
    assert any(p["next"] is not None for p in doc["players"])


def test_the_committed_sample_spread_is_the_one_on_each_sample_player_file():
    doc = json.loads((SAMPLE / "member" / "compare.json").read_text(encoding="utf-8"))
    files = [json.loads(f.read_text(encoding="utf-8")) for f in (SAMPLE / "players").glob("*.json")]
    spreads = {f["code"]: f["consistency"]["spread"] for f in files}

    assert {p["code"]: p["spread"] for p in doc["players"]} == {p["code"]: spreads[p["code"]] for p in doc["players"]}
    assert any(p["spread"] is not None for p in doc["players"])
