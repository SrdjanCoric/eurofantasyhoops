"""``round-awards.json``: the six awards of every finished round.

Most tests call :func:`round_awards.build` with games in the shape ``games.json`` writes them (made
by the export's own ``_game``) and box-score lines in the reader's shape. The last ones run
``elfantasy site-data`` on the season's captured games feed, as in ``test_site_data``. Nothing
reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import identity, prices, round_awards, round_cards, site_data
from elfantasy.models import Game
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "round-awards.schema.json").read_text(encoding="utf-8"))
KEYS = ["mvp", "on_fire", "guardian", "conductor", "rebounder", "best_value"]
NAMES = {code: f"Player {code}" for code in "ABCDEFGH"}


def game(code: int, rnd: int, played: bool = True) -> dict:
    return site_data._game(Game(game_code=code, season="E2026", round_number=rnd, phase="RS", date=None,
                                home_code="VIR", away_code="TEL", played=played))


def ln(code: str, game_code: int, rnd: int, **numbers: float):
    """A line of 20 minutes with every number 0 unless given."""
    base = test_site_data.line(code, f"{code}, X", "VIR", game_code, rnd)
    zero = dict(pir=0.0, points=0.0, rebounds=0.0, assists=0.0, steals=0.0, blocks=0.0, minutes=20.0)
    return dataclasses.replace(base, **{**zero, **numbers})


def build(games, lines, names=NAMES, price_logs=None) -> dict:
    return round_awards.build(games, lines, names, price_logs or {})


def awards(doc: dict, rnd: int) -> dict[str, dict]:
    [entry] = [r for r in doc["rounds"] if r["round"] == rnd]
    assert [a["key"] for a in entry["awards"]] == KEYS
    return {a["key"]: {"winners": a["winners"], "value": a["value"]} for a in entry["awards"]}


ONE_ROUND = [game(1, 1), game(2, 1)]


# --- The five box-score awards ----------------------------------------------------------


def test_each_box_score_award_goes_to_the_leader_in_its_measure():
    lines = [
        ln("A", 1, 1, pir=30, points=12, rebounds=4),
        ln("B", 1, 1, pir=20, points=25),
        ln("C", 2, 1, pir=10, steals=3, blocks=2),
        ln("D", 2, 1, pir=15, assists=9),
        ln("E", 2, 1, pir=12, rebounds=11),
    ]

    got = awards(build(ONE_ROUND, lines), 1)

    assert got["mvp"] == {"winners": ["A"], "value": 30}
    assert got["on_fire"] == {"winners": ["B"], "value": 25}
    assert got["guardian"] == {"winners": ["C"], "value": 5}
    assert got["conductor"] == {"winners": ["D"], "value": 9}
    assert got["rebounder"] == {"winners": ["E"], "value": 11}


MEASURES = {
    "on_fire": lambda v: {"points": v},
    "guardian": lambda v: {"steals": v - 1, "blocks": 1},
    "conductor": lambda v: {"assists": v},
    "rebounder": lambda v: {"rebounds": v},
}


@pytest.mark.parametrize("key", list(MEASURES))
def test_a_tie_goes_to_the_higher_pir_then_fewer_minutes_and_is_shared_after_both(key):
    measure = MEASURES[key]
    # B and C are level with A on the measure; B has the higher PIR; D is a long way back.
    by_pir = [ln("A", 1, 1, pir=10, **measure(8)), ln("B", 2, 1, pir=12, **measure(8)), ln("D", 2, 1, pir=40, **measure(2))]
    assert awards(build(ONE_ROUND, by_pir), 1)[key] == {"winners": ["B"], "value": 8}

    by_minutes = [ln("A", 1, 1, pir=12, minutes=30, **measure(8)), ln("B", 2, 1, pir=12, minutes=25.5, **measure(8))]
    assert awards(build(ONE_ROUND, by_minutes), 1)[key] == {"winners": ["B"], "value": 8}

    level = [ln("C", 1, 1, pir=12, minutes=25, **measure(8)), ln("A", 2, 1, pir=12, minutes=25, **measure(8)),
             ln("B", 2, 1, pir=11, minutes=25, **measure(8))]
    assert awards(build(ONE_ROUND, level), 1)[key] == {"winners": ["A", "C"], "value": 8}


def test_mvp_breaks_a_pir_tie_on_points_then_on_the_name_and_is_never_shared():
    more_points = [ln("A", 1, 1, pir=25, points=10), ln("B", 2, 1, pir=25, points=14)]
    assert awards(build(ONE_ROUND, more_points), 1)["mvp"] == {"winners": ["B"], "value": 25}

    # The name is compared without case and accents: "élan" sorts before "Zed", "adam" before "Bob".
    names = {"A": "Zed Zulu", "B": "élan Ernst", "C": "Bob Brown", "D": "adam Abel"}
    level = [ln(code, 1 + i % 2, 1, pir=25, points=10, minutes=20 + i) for i, code in enumerate("ABC")]
    assert awards(build(ONE_ROUND, level, names), 1)["mvp"] == {"winners": ["C"], "value": 25}
    level.append(ln("D", 2, 1, pir=25, points=10))
    assert awards(build(ONE_ROUND, level, names), 1)["mvp"] == {"winners": ["D"], "value": 25}


def test_mvp_is_the_dashboards_player_of_the_round():
    games = [game(1, 1), game(2, 1), game(3, 2), game(4, 2)]
    names = {"A": "Anton Ash", "B": "bruno Bell", "C": "Ćiro Cole"}
    lines = [
        ln("A", 1, 1, pir=20, points=10), ln("B", 2, 1, pir=31, points=18), ln("C", 2, 1, pir=31, points=18),
        ln("A", 3, 2, pir=27, points=22), ln("B", 4, 2, pir=27, points=20), ln("C", 4, 2, pir=19),
    ]

    doc = build(games, lines, names)

    for rnd in (1, 2):
        upto = [g for g in games if g["round"] <= rnd]
        cards = round_cards.build(upto, [l for l in lines if l.round_number <= rnd], names)
        assert awards(doc, rnd)["mvp"]["winners"] == [cards["player_of_round"]["player_code"]]
    assert [awards(doc, r)["mvp"]["winners"] for r in (1, 2)] == [["B"], ["A"]]


def test_a_player_with_lines_in_two_games_of_the_round_counts_both():
    lines = [ln("A", 1, 1, pir=12, points=10), ln("A", 2, 1, pir=12, points=9), ln("B", 2, 1, pir=20, points=16)]

    got = awards(build(ONE_ROUND, lines), 1)

    assert got["mvp"] == {"winners": ["A"], "value": 24}
    assert got["on_fire"] == {"winners": ["A"], "value": 19}


def test_a_player_with_no_minutes_cannot_win_anything():
    lines = [ln("A", 1, 1, pir=5, points=3, rebounds=1), ln("B", 2, 1, minutes=0, pir=9, points=8, rebounds=7, assists=4)]

    got = awards(build(ONE_ROUND, lines, price_logs={"A": {1: 5.0}, "B": {1: 5.0}}), 1)

    assert all(got[k]["winners"] in (["A"], []) for k in KEYS)
    assert got["mvp"]["winners"] == ["A"] and got["conductor"] == {"winners": [], "value": None}


# --- Best value ----------------------------------------------------------------------------


def test_best_value_is_pir_per_credit_at_that_rounds_price():
    lines = [ln("A", 1, 1, pir=30), ln("B", 2, 1, pir=12), ln("C", 2, 1, pir=20)]
    # A's price changed after round 1: the round's own price counts.
    logs = {"A": {1: 25.0, 2: 10.0}, "B": {1: 6.0}, "C": {1: 11.0}}

    assert awards(build(ONE_ROUND, lines, price_logs=logs), 1)["best_value"] == {"winners": ["B"], "value": 2.0}


def test_best_value_needs_15_minutes_a_fantasy_id_and_a_price_above_0():
    lines = [
        ln("A", 1, 1, pir=40, minutes=14.9),  # under 15 minutes
        ln("B", 1, 1, pir=40),  # no fantasy id: no price log at all
        ln("C", 2, 1, pir=40),  # priced in other rounds only
        ln("D", 2, 1, pir=40),  # a price of 0
        ln("E", 2, 1, pir=9, minutes=15),
    ]
    logs = {"A": {1: 5.0}, "C": {2: 5.0}, "D": {1: 0.0}, "E": {1: 6.0}}

    got = awards(build(ONE_ROUND, lines, price_logs=logs), 1)

    assert got["best_value"] == {"winners": ["E"], "value": 1.5}
    assert got["mvp"]["winners"] == ["A"]


def test_a_best_value_tie_goes_to_the_higher_pir_then_fewer_minutes_and_is_shared_after_both():
    logs = {"A": {1: 10.0}, "B": {1: 5.0}, "C": {1: 10.0}}
    by_pir = [ln("A", 1, 1, pir=20), ln("B", 2, 1, pir=10)]
    assert awards(build(ONE_ROUND, by_pir, price_logs=logs), 1)["best_value"] == {"winners": ["A"], "value": 2.0}

    by_minutes = [ln("A", 1, 1, pir=20, minutes=30), ln("C", 2, 1, pir=20, minutes=22)]
    assert awards(build(ONE_ROUND, by_minutes, price_logs=logs), 1)["best_value"] == {"winners": ["C"], "value": 2.0}

    level = [ln("C", 1, 1, pir=20, minutes=22), ln("A", 2, 1, pir=20, minutes=22)]
    assert awards(build(ONE_ROUND, level, price_logs=logs), 1)["best_value"] == {"winners": ["A", "C"], "value": 2.0}


def test_the_best_value_figure_is_rounded_to_two_decimals_and_the_unrounded_one_decides():
    # A: 11 / 6.0 = 1.8333; B: 24 / 13.1 = 1.8321. Both show 1.83, and B has the higher PIR.
    logs = {"A": {1: 6.0}, "B": {1: 13.1}}
    lines = [ln("A", 1, 1, pir=11), ln("B", 2, 1, pir=24)]

    assert awards(build(ONE_ROUND, lines, price_logs=logs), 1)["best_value"] == {"winners": ["A"], "value": 1.83}


# --- Which rounds, and the cases table -----------------------------------------------------


def test_a_round_with_a_game_to_play_and_no_later_round_started_gets_no_awards():
    games = [game(1, 1), game(2, 1), game(3, 2), game(4, 2, played=False)]
    lines = [ln("A", 1, 1, pir=10), ln("B", 2, 1, pir=11), ln("C", 3, 2, pir=30)]

    doc = build(games, lines)

    assert [r["round"] for r in doc["rounds"]] == [1]


def test_a_round_a_later_round_has_started_past_gets_awards_over_its_played_games():
    games = [game(1, 1), game(2, 1, played=False), game(3, 2), game(4, 2, played=False)]
    lines = [ln("A", 1, 1, pir=10, points=8), ln("C", 3, 2, pir=30)]

    doc = build(games, lines)

    assert [r["round"] for r in doc["rounds"]] == [1]
    assert awards(doc, 1)["mvp"] == {"winners": ["A"], "value": 10}


def test_a_postponed_game_played_later_is_added_to_its_round_and_can_change_the_winners():
    lines = [ln("A", 1, 1, pir=10, points=8), ln("C", 3, 2, pir=30), ln("D", 4, 2, pir=5)]
    before = [game(1, 1), game(2, 1, played=False), game(3, 2), game(4, 2)]
    assert awards(build(before, lines), 1)["mvp"]["winners"] == ["A"]

    after = [game(1, 1), game(2, 1), game(3, 2), game(4, 2)]
    later = [*lines, ln("B", 2, 1, pir=22, points=20)]

    got = awards(build(after, later), 1)
    assert got["mvp"] == {"winners": ["B"], "value": 22}
    assert got["on_fire"] == {"winners": ["B"], "value": 20}


def test_a_played_game_with_no_lines_yet_holds_its_round_back():
    games = [game(1, 1), game(2, 1), game(3, 2), game(4, 2)]
    lines = [ln("A", 1, 1, pir=10), ln("C", 3, 2, pir=30), ln("D", 4, 2, pir=5)]

    doc = build(games, lines)

    assert [r["round"] for r in doc["rounds"]] == [2]


def test_a_round_the_price_history_has_no_prices_for_gives_no_best_value_but_the_other_five():
    games = [game(1, 1), game(2, 2)]
    lines = [ln("A", 1, 1, pir=10, points=8, rebounds=3, assists=2, steals=1), ln("A", 2, 2, pir=10, points=8)]

    doc = build(games, lines, price_logs={"A": {2: 5.0}})

    assert awards(doc, 1)["best_value"] == {"winners": [], "value": None}
    assert all(awards(doc, 1)[k]["winners"] == ["A"] for k in KEYS[:5])
    assert awards(doc, 2)["best_value"] == {"winners": ["A"], "value": 2.0}


def test_an_award_whose_highest_value_is_0_or_below_has_no_winner():
    lines = [ln("A", 1, 1, pir=-2, points=0), ln("B", 2, 1, pir=-3, points=0, rebounds=1)]

    got = awards(build(ONE_ROUND, lines, price_logs={"A": {1: 5.0}, "B": {1: 5.0}}), 1)

    assert {k: v["winners"] for k, v in got.items()} == {
        "mvp": [], "on_fire": [], "guardian": [], "conductor": [], "rebounder": ["B"], "best_value": [],
    }
    assert got["mvp"]["value"] is None and got["rebounder"]["value"] == 1


def test_with_no_finished_round_the_list_of_rounds_is_empty():
    assert build([game(1, 1, played=False)], []) == {"rounds": []}
    assert build([game(1, 1), game(2, 1, played=False)], [ln("A", 1, 1, pir=5)]) == {"rounds": []}
    assert build([], []) == {"rounds": []}


def test_rounds_are_in_round_order_and_each_award_is_written_with_its_fields_in_a_fixed_order():
    games = [game(5, 3), game(1, 1), game(3, 2)]
    lines = [ln("C", 5, 3, pir=3, points=2), ln("A", 1, 1, pir=5, points=4), ln("B", 3, 2, pir=7, points=6)]

    doc = build(games, lines)

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert [r["round"] for r in doc["rounds"]] == [1, 2, 3]
    assert list(doc["rounds"][0]) == ["round", "awards"]
    assert [list(a) for a in doc["rounds"][0]["awards"]] == [["key", "winners", "value"]] * 6


# --- The schema ----------------------------------------------------------------------------


def _full_doc() -> dict:
    award = lambda key, value: {"key": key, "winners": ["A"], "value": value}  # noqa: E731
    return {"rounds": [{"round": 1, "awards": [award(k, 2.5 if k == "best_value" else 3) for k in KEYS]}]}


@pytest.mark.parametrize(
    "edit",
    [
        lambda d: d.update(extra=1),
        lambda d: d["rounds"][0].update(extra=1),
        lambda d: d["rounds"][0]["awards"].pop(),
        lambda d: d["rounds"][0]["awards"][0].update(key="debutant"),
        lambda d: d["rounds"][0]["awards"][0].pop("winners"),
        lambda d: d["rounds"][0]["awards"][0].update(winners=[""]),
        lambda d: d["rounds"][0].update(round=0),
    ],
)
def test_the_schema_refuses_a_file_out_of_shape(edit):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)
    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))


# --- The command ---------------------------------------------------------------------------


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def _identity_players(count: int) -> list[dict]:
    return [e for e in json.loads(identity.IDENTITY.read_text(encoding="utf-8"))["players"] if e["fantasy_id"]][:count]


def _round_lines(rnd: int) -> tuple[list, dict]:
    """One line for each side of every played game of ``rnd`` in the captured feed, and the players."""
    rows = [r for r in SEASON_FEED["data"] if r["round"] == rnd and r["played"]]
    people = iter(_identity_players(2 * len(rows)))
    lines, used = [], {}
    for i, row in enumerate(rows):
        for side, home in (("local", True), ("road", False)):
            person = next(people)
            used[person["code"]] = person
            line = test_site_data.line(person["code"], person["name"], row[side]["club"]["code"], row["gameCode"], rnd)
            lines.append(dataclasses.replace(line, home=home, minutes=22.0, pir=float(5 + len(lines)),
                                             points=float(len(lines)), rebounds=3.0))
    return lines, used


def _with_history(monkeypatch, tmp_path, doc: dict) -> None:
    path = tmp_path / "price-history.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    monkeypatch.setattr(prices, "HISTORY", path)


def test_the_command_writes_round_awards_for_every_finished_round_passing_its_schema(season, monkeypatch, tmp_path):
    # In the captured feed round 14 is complete and round 15 has 3 of its 10 games to play.
    monkeypatch.delenv("ELFANTASY_DUNKEST_TOKEN", raising=False)
    lines, used = _round_lines(14)
    late, _ = _round_lines(15)
    season.lines = lines + late
    first = next(iter(used.values()))
    _with_history(monkeypatch, tmp_path, {"14": {str(first["fantasy_id"]): 2.5}})

    assert test_site_data.run(tmp_path / "out") == 0

    doc = test_site_data.read(tmp_path / "out", "round-awards")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert [r["round"] for r in doc["rounds"]] == [14]
    got = awards(doc, 14)
    last = lines[-1].player_code
    assert got["mvp"] == {"winners": [last], "value": round(lines[-1].pir)}
    assert got["on_fire"] == {"winners": [last], "value": round(lines[-1].points)}
    assert got["best_value"] == {"winners": [first["code"]], "value": 2.0}
    codes = {p["code"] for p in test_site_data.read(tmp_path / "out", "players")["players"]}
    assert {c for k in KEYS for c in got[k]["winners"]} <= codes


def test_the_fantasy_game_token_appears_in_no_output(season, monkeypatch, tmp_path, capsys, caplog):
    secret = "test-token-5e1b2d"
    monkeypatch.setenv("ELFANTASY_DUNKEST_TOKEN", secret)
    season.lines, _ = _round_lines(14)

    assert test_site_data.run(tmp_path / "out") == 0

    said = capsys.readouterr()
    assert secret not in said.out + said.err + caplog.text
    assert test_site_data.read(tmp_path / "out", "round-awards")["rounds"]
    assert secret not in (tmp_path / "out" / "round-awards.json").read_text(encoding="utf-8")
