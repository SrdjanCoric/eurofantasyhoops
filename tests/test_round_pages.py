"""``round-pages.json``: the top fantasy scorers and fantasy points per credit of every finished round.

Most tests call :func:`round_pages.build` with games in the shape ``games.json`` writes them and
box-score lines in the reader's shape, as ``test_round_awards`` does. The last ones run
``elfantasy site-data`` on the season's captured games feed. Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import round_awards, round_pages
from test_round_awards import _round_lines, _with_history, game, season  # noqa: F401  (fixture)
from test_site_data import league, no_network  # noqa: F401  (fixtures)

SCHEMA = json.loads((test_site_data.SCHEMAS / "round-pages.schema.json").read_text(encoding="utf-8"))
NAMES = {code: f"Player {code}" for code in "ABCDEFGH"}


def ln(code: str, game_code: int, rnd: int, *, pir: float = 0.0, won: bool = False, minutes: float = 20.0,
       club: str = "VIR"):
    base = test_site_data.line(code, f"{code}, X", club, game_code, rnd)
    return dataclasses.replace(base, pir=pir, won=won, minutes=minutes)


def build(games, lines, names=NAMES, price_logs=None) -> dict:
    return round_pages.build(games, lines, names, price_logs or {})


def entry(doc: dict, rnd: int) -> dict:
    [found] = [r for r in doc["rounds"] if r["round"] == rnd]
    return found


ONE_ROUND = [game(1, 1), game(2, 1)]


# --- Which rounds --------------------------------------------------------------------------


def test_every_round_with_awards_gets_an_entry_and_no_other_round_does():
    games = [game(1, 1), game(2, 2), game(3, 3), game(4, 3, played=False), game(5, 4, played=False)]
    lines = [ln("A", 1, 1, pir=5), ln("A", 2, 2, pir=6), ln("A", 3, 3, pir=7)]

    doc = build(games, lines)

    awarded = [r["round"] for r in round_awards.build(games, lines, NAMES, {})["rounds"]]
    assert [r["round"] for r in doc["rounds"]] == awarded == [1, 2]


def test_with_no_finished_round_the_list_is_empty():
    assert build([game(1, 1, played=False)], []) == {"value_min_minutes": 15, "rounds": []}


# --- Top fantasy scorers -------------------------------------------------------------------


def test_top_scorers_are_the_five_with_most_fantasy_points_a_double_round_counting_both_games():
    lines = [
        ln("A", 1, 1, pir=20, won=True),  # 22.0
        ln("B", 1, 1, pir=12), ln("B", 2, 1, pir=12),  # 24.0 over two games
        ln("C", 2, 1, pir=21),
        ln("D", 2, 1, pir=5),
        ln("E", 1, 1, pir=8),
        ln("F", 2, 1, pir=3),
    ]

    rows = entry(build(ONE_ROUND, lines), 1)["top_scorers"]

    assert [r["player_code"] for r in rows] == ["B", "A", "C", "E", "D"]
    assert rows[0] == {"player_code": "B", "rank": 1, "club": "VIR", "fantasy_points": 24.0, "pir": 24, "minutes": 40.0}
    assert rows[1]["fantasy_points"] == 22.0 and rows[1]["pir"] == 20


def test_players_level_on_fantasy_points_share_a_rank_ordered_by_higher_pir_then_name():
    names = {"A": "Zed Ames", "B": "Ana Bell", "C": "Ćiro Cole", "D": "ana Dunn"}
    lines = [
        ln("A", 1, 1, pir=20, won=True),  # 22.0 with PIR 20
        ln("B", 1, 1, pir=22),  # 22.0 with PIR 22
        ln("C", 2, 1, pir=10), ln("D", 2, 1, pir=10),  # level: name decides, accents and case ignored
    ]

    rows = entry(build(ONE_ROUND, lines, names=names), 1)["top_scorers"]

    assert [(r["player_code"], r["rank"]) for r in rows] == [("B", 1), ("A", 1), ("D", 3), ("C", 3)]


def test_every_player_level_with_the_fifth_is_listed():
    lines = [ln(code, 1 + i % 2, 1, pir=pir) for i, (code, pir) in enumerate(zip("ABCDEFG", (30, 25, 20, 15, 10, 10, 9)))]

    rows = entry(build(ONE_ROUND, lines), 1)["top_scorers"]

    assert [(r["player_code"], r["rank"]) for r in rows] == [
        ("A", 1), ("B", 2), ("C", 3), ("D", 4), ("E", 5), ("F", 5)]


def test_players_with_no_minutes_are_left_out_and_the_club_is_the_one_he_played_for_in_the_round():
    lines = [ln("A", 1, 1, pir=5, minutes=0.0), ln("B", 1, 1, pir=4, club="TEL", minutes=12.5)]

    rows = entry(build([game(1, 1)], lines), 1)["top_scorers"]

    assert rows == [{"player_code": "B", "rank": 1, "club": "TEL", "fantasy_points": 4.0, "pir": 4, "minutes": 12.5}]


# --- Fantasy points per credit -------------------------------------------------------------


def test_best_value_is_fantasy_points_per_credit_at_that_rounds_start_price():
    lines = [ln("A", 1, 1, pir=20, won=True), ln("B", 1, 1, pir=12), ln("C", 2, 1, pir=30)]
    logs = {"A": {1: 10.0, 2: 99.0}, "B": {1: 4.0}, "C": {1: 20.0}}

    rows = entry(build(ONE_ROUND, lines, price_logs=logs), 1)["best_value"]

    assert rows == [
        {"player_code": "B", "rank": 1, "club": "VIR", "fantasy_points": 12.0, "credits": 4.0, "ratio": 3.0},
        {"player_code": "A", "rank": 2, "club": "VIR", "fantasy_points": 22.0, "credits": 10.0, "ratio": 2.2},
        {"player_code": "C", "rank": 3, "club": "VIR", "fantasy_points": 30.0, "credits": 20.0, "ratio": 1.5},
    ]


def test_best_value_needs_15_minutes_and_a_price_above_0_for_the_round_and_keeps_five():
    lines = [
        ln("A", 1, 1, pir=30, minutes=14.9),  # too few minutes
        ln("B", 1, 1, pir=30),  # no price at all
        ln("C", 1, 1, pir=30),  # price 0
        ln("D", 1, 1, pir=30),  # price only for another round
        *[ln(code, 2, 1, pir=10 + i, minutes=15.0) for i, code in enumerate("EFGH")],
        ln("I", 2, 1, pir=5),
        ln("J", 2, 1, pir=1),
    ]
    logs = {"A": {1: 5.0}, "C": {1: 0.0}, "D": {2: 5.0}, **{c: {1: 5.0} for c in "EFGHIJ"}}
    names = {**NAMES, "I": "Player I", "J": "Player J"}

    rows = entry(build(ONE_ROUND, lines, names=names, price_logs=logs), 1)["best_value"]

    assert [r["player_code"] for r in rows] == ["H", "G", "F", "E", "I"]


def test_players_level_on_the_exact_ratio_share_a_rank_ordered_by_more_fantasy_points_then_name():
    lines = [ln("A", 1, 1, pir=10), ln("B", 1, 1, pir=20), ln("C", 2, 1, pir=11), ln("D", 2, 1, pir=10)]
    logs = {"A": {1: 5.0}, "B": {1: 10.0}, "C": {1: 5.5}, "D": {1: 5.0}}

    rows = entry(build(ONE_ROUND, lines, price_logs=logs), 1)["best_value"]

    assert [(r["player_code"], r["rank"]) for r in rows] == [("B", 1), ("C", 1), ("A", 1), ("D", 1)]
    assert {r["ratio"] for r in rows} == {2.0}
    # Level at two decimals but not exactly: the exact ratio decides.
    lines = [ln("A", 1, 1, pir=13.3), ln("B", 2, 1, pir=13.4)]
    rows = entry(build(ONE_ROUND, lines, price_logs={"A": {1: 6.6}, "B": {1: 6.7}}), 1)["best_value"]
    assert [(r["player_code"], r["rank"], r["ratio"]) for r in rows] == [("A", 1, 2.02), ("B", 2, 2.0)]


def test_best_value_is_null_when_no_player_with_15_minutes_has_a_price_for_the_round():
    games = [game(1, 1), game(2, 2)]
    lines = [ln("A", 1, 1, pir=10), ln("A", 2, 2, pir=10), ln("B", 2, 2, pir=8, minutes=10.0)]

    doc = build(games, lines, price_logs={"A": {2: 5.0}, "B": {1: 5.0}})

    assert entry(doc, 1)["best_value"] is None
    assert [r["player_code"] for r in entry(doc, 2)["best_value"]] == ["A"]


# --- The file and its schema ---------------------------------------------------------------


def test_rounds_are_in_round_order_with_fields_in_a_fixed_order_and_pass_the_schema():
    games = [game(5, 3), game(1, 1), game(3, 2)]
    lines = [ln("C", 5, 3, pir=3), ln("A", 1, 1, pir=5), ln("B", 3, 2, pir=7)]

    doc = build(games, lines, price_logs={"A": {1: 5.0}})

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert [r["round"] for r in doc["rounds"]] == [1, 2, 3]
    first = doc["rounds"][0]
    assert list(first) == ["round", "top_scorers", "best_value"]
    assert list(first["top_scorers"][0]) == ["player_code", "rank", "club", "fantasy_points", "pir", "minutes"]
    assert list(first["best_value"][0]) == ["player_code", "rank", "club", "fantasy_points", "credits", "ratio"]


def _full_doc() -> dict:
    scorer = {"player_code": "A", "rank": 1, "club": "VIR", "fantasy_points": 22.0, "pir": 20, "minutes": 30.5}
    value = {"player_code": "A", "rank": 1, "club": "VIR", "fantasy_points": 22.0, "credits": 10.0, "ratio": 2.2}
    return {"value_min_minutes": 15, "rounds": [{"round": 1, "top_scorers": [scorer], "best_value": [value]}]}


@pytest.mark.parametrize(
    "edit",
    [
        lambda d: d.update(extra=1),
        lambda d: d.pop("value_min_minutes"),
        lambda d: d.update(value_min_minutes=0),
        lambda d: d["rounds"][0].update(extra=1),
        lambda d: d["rounds"][0].update(round=0),
        lambda d: d["rounds"][0]["top_scorers"][0].update(rank=0),
        lambda d: d["rounds"][0]["best_value"][0].pop("rank"),
        lambda d: d["rounds"][0]["top_scorers"][0].pop("pir"),
        lambda d: d["rounds"][0]["best_value"][0].update(credits=0),
        lambda d: d["rounds"][0]["best_value"][0].update(extra=1),
        lambda d: d["rounds"][0].update(best_value=[]),
    ],
)
def test_the_schema_refuses_a_file_out_of_shape(edit):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)
    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))


def test_the_schema_takes_a_null_best_value():
    doc = _full_doc()
    doc["rounds"][0]["best_value"] = None
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)


# --- The command ---------------------------------------------------------------------------


def test_the_command_writes_round_pages_for_every_finished_round_passing_its_schema(season, monkeypatch, tmp_path):  # noqa: F811
    # In the captured feed round 14 is complete and round 15 has 3 of its 10 games to play.
    monkeypatch.delenv("ELFANTASY_DUNKEST_TOKEN", raising=False)
    lines, used = _round_lines(14)
    late, _ = _round_lines(15)
    season.lines = lines + late
    first = next(iter(used.values()))
    _with_history(monkeypatch, tmp_path, {"14": {str(first["fantasy_id"]): 2.5}})

    assert test_site_data.run(tmp_path / "out") == 0

    doc = test_site_data.read(tmp_path / "out", "round-pages")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    awarded = test_site_data.read(tmp_path / "out", "round-awards")
    assert [r["round"] for r in doc["rounds"]] == [r["round"] for r in awarded["rounds"]] == [14]
    top = entry(doc, 14)["top_scorers"]
    assert top[0]["player_code"] == lines[-1].player_code and top[0]["pir"] == round(lines[-1].pir)
    [value] = entry(doc, 14)["best_value"]
    assert value["player_code"] == first["code"] and value["credits"] == 2.5
