"""``rising-minutes.json``: the players whose minutes went up, and the players who started lately
after rarely starting before.

The rules are first tested on the builder with real ``gamelog.Line`` objects and rows shaped as
``players.json`` and ``games.json`` hold them, as in ``test_all_players_export``. The command is
then run on the captured season feed, as in ``test_site_data_value_board``. "His games" are his
games played this season (minutes above 0), oldest to newest by tip-off.
"""

from __future__ import annotations

import dataclasses
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import all_players, rising_minutes
from test_all_players_export import game, line, played_games, player
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI, VIR_GAMES, season  # noqa: F401  (fixture)

SCHEMA = json.loads((test_site_data.SCHEMAS / "rising-minutes.schema.json").read_text(encoding="utf-8"))


def his(code: str, minutes: list[float], starts: list[bool] | None = None, *, club: str = "MAD") -> list:
    """His lines in games 1, 2, … with these minutes and starts (no start by default)."""
    starts = starts or [False] * len(minutes)
    return [line(code, i, club=club, minutes=m, started=s) for i, (m, s) in enumerate(zip(minutes, starts), start=1)]


def build(lines: list, players: list[dict], games: list[dict] | None = None) -> dict:
    games = games if games is not None else played_games(*sorted({l.game_code for l in lines}))
    return rising_minutes.build(all_players.played_games(lines, players, games), players, games)


def codes(rows: list[dict]) -> list[str]:
    return [r["player_code"] for r in rows]


# --- Minutes up ---------------------------------------------------------------------------------


def test_a_player_whose_last_3_average_is_3_minutes_or_more_above_his_season_is_listed():
    # Season average 15, last three 20: +5.
    doc = build(his("A", [10, 10, 10, 20, 20, 20]), [player("A")])

    assert doc["min_games"] == 6
    assert doc["rising"] == [
        {"player_code": "A", "minutes_last3": 20.0, "minutes_season": 15.0, "change": 5.0, "games": 6},
    ]
    assert (doc["rising_first"], doc["rising_qualifying"]) == (1, 1)


def test_the_threshold_reads_the_change_at_one_decimal():
    # +3.0 exactly; +2.96 shows as +3.0; +2.9 is short.
    exact = his("A", [10, 10, 10, 16, 16, 16])
    shown = his("B", [10, 10, 10, 15.92, 15.92, 15.92])
    short = his("C", [10, 10, 10, 15.8, 15.8, 15.8])

    doc = build(exact + shown + short, [player("A"), player("B"), player("C")])

    assert codes(doc["rising"]) == ["A", "B"]
    assert doc["rising"][1]["change"] == pytest.approx(2.96)


def test_with_fewer_than_6_games_a_player_is_on_neither_list():
    lines = his("A", [5, 5, 30, 30, 30], [False, False, True, True, True])

    doc = build(lines, [player("A")])

    assert (doc["rising"], doc["new_starters"]) == ([], [])


def test_a_player_not_playing_lately_is_on_neither_list():
    lines = his("A", [10, 10, 10, 20, 20, 20], [False] * 3 + [True] * 3)
    games = played_games(1, 2, 3, 4, 5, 6, 7, 8, 9)  # his club played 7, 8 and 9 without him

    doc = build(lines, [player("A")], games)

    assert (doc["rising"], doc["new_starters"]) == ([], [])


def test_one_of_his_clubs_last_three_played_games_is_enough_to_be_playing_lately():
    lines = his("A", [10, 10, 10, 20, 20, 20])
    games = played_games(1, 2, 3, 4, 5, 6, 7, 8)  # 6 is the club's third-last game

    assert codes(build(lines, [player("A")], games)["rising"]) == ["A"]


def test_rising_is_ordered_by_exact_change_then_minutes_last_3_then_name():
    lines = (
        his("A", [10, 10, 10, 14, 14, 14])  # +2.0: off
        + his("B", [10, 10, 10, 20, 20, 20])  # +5.0, 20.0 last 3
        + his("C", [20, 20, 20, 30, 30, 30])  # +5.0, 30.0 last 3
        + his("D", [10, 10, 10, 24, 24, 24])  # +7.0
        + his("E", [10.04, 10, 10, 20, 20, 20])  # +4.99: +5.0 shown but below the others, name Émile
        + his("F", [10, 10, 10, 20, 20, 20])  # +5.0, 20.0 last 3, name Zed
    )
    players = [player("A"), player("B", name="Bob"), player("C"), player("D"), player("E", name="Émile"),
               player("F", name="Zed")]

    assert codes(build(lines, players)["rising"]) == ["D", "C", "B", "F", "E"]


def test_each_list_keeps_its_fifty_best_ranks_and_everyone_level_with_the_fiftieth():
    # P00 rises most, then one place per player; P49 to P51 are exactly level in 50th place and
    # P52 is 53rd and left off.
    gains = [60 - i * 0.5 for i in range(49)] + [35, 35, 35, 34.5]
    codes_ = [f"P{i:02d}" for i in range(len(gains))]
    lines = [l for c, g in zip(codes_, gains) for l in his(c, [10, 10, 10, 10 + g, 10 + g, 10 + g])]

    doc = build(lines, [player(c) for c in codes_])

    assert doc["max_places"] == 50
    assert codes(doc["rising"]) == codes_[:52]
    assert (doc["rising_first"], doc["rising_qualifying"]) == (5, 53)

    # Every new starter here started 3 of 3 after none before: all level, so all listed and all
    # shown first.
    starters = [f"S{i:02d}" for i in range(55)]
    lines = [l for c in starters for l in his(c, [20] * 6, [False] * 3 + [True] * 3)]
    doc = build(lines, [player(c) for c in starters])
    assert codes(doc["new_starters"]) == starters
    assert (doc["new_starters_first"], doc["new_starters_qualifying"]) == (55, 55)


def test_the_rows_shown_first_are_the_five_best_ranks_and_everyone_level_with_the_fifth():
    # P04 to P06 are exactly level in fifth place, so seven rows open the list; P07 follows them.
    gains = [20, 19, 18, 17, 16, 16, 16, 15]
    codes_ = [f"P{i:02d}" for i in range(len(gains))]
    lines = [l for c, g in zip(codes_, gains) for l in his(c, [10, 10, 10, 10 + g, 10 + g, 10 + g])]

    doc = build(lines, [player(c) for c in codes_])

    assert codes(doc["rising"]) == codes_
    assert (doc["rising_first"], doc["rising_qualifying"]) == (7, 8)


def test_an_empty_list_opens_with_no_rows_and_nobody_qualifying():
    doc = build(his("A", [20] * 6), [player("A")])

    assert (doc["rising"], doc["rising_first"], doc["rising_qualifying"]) == ([], 0, 0)
    assert (doc["new_starters"], doc["new_starters_first"], doc["new_starters_qualifying"]) == ([], 0, 0)


def test_a_player_the_injury_list_has_as_out_is_on_neither_list():
    lines = his("A", [10, 10, 10, 20, 20, 20], [False] * 3 + [True] * 3) + his("B", [10, 10, 10, 20, 20, 20])
    players = [player("A"), player("B")]
    games = played_games(*sorted({l.game_code for l in lines}))

    doc = rising_minutes.build(all_players.played_games(lines, players, games), players, games, out={"A"})

    assert codes(doc["rising"]) == ["B"]
    assert doc["new_starters"] == []


# --- New starters -------------------------------------------------------------------------------


def test_a_player_who_started_2_or_3_of_his_last_3_after_starting_under_a_quarter_before_is_listed():
    three = his("A", [20] * 9, [True] + [False] * 5 + [True] * 3)  # 1 of 6 before
    two = his("B", [20] * 9, [False] * 6 + [True, False, True])  # 0 of 6 before

    doc = build(three + two, [player("A"), player("B")])

    assert doc["new_starters"] == [
        {"player_code": "A", "starts_last3": 3, "starts_before": 1, "games_before": 6},
        {"player_code": "B", "starts_last3": 2, "starts_before": 0, "games_before": 6},
    ]


def test_one_start_in_his_last_3_or_a_quarter_of_starts_before_keeps_him_off():
    one = his("A", [20] * 6, [False] * 5 + [True])
    quarter = his("B", [20] * 7, [True, False, False, False, True, True, True])  # 1 of 4 before
    under = his("C", [20] * 8, [True, False, False, False, False, True, True, True])  # 1 of 5 before

    doc = build(one + quarter + under, [player("A"), player("B"), player("C")])

    assert codes(doc["new_starters"]) == ["C"]


def test_new_starters_are_ordered_by_starts_then_lower_share_before_then_name():
    lines = (
        his("A", [20] * 7, [False] * 4 + [False, True, True])  # 2 starts, 0 of 4
        + his("B", [20] * 8, [True] + [False] * 4 + [True] * 3)  # 3 starts, 1 of 5
        + his("C", [20] * 6, [False] * 3 + [True] * 3)  # 3 starts, 0 of 3
        + his("D", [20] * 6, [False] * 3 + [True] * 3)  # 3 starts, 0 of 3, name Ábel
    )
    players = [player("A"), player("B"), player("C", name="Cid"), player("D", name="Ábel")]

    assert codes(build(lines, players)["new_starters"]) == ["D", "C", "B", "A"]


def test_the_lists_are_independent():
    # Minutes up without a start, and a new starter whose minutes did not move.
    lines = his("A", [10, 10, 10, 20, 20, 20]) + his("B", [20] * 6, [False] * 3 + [True] * 3)

    doc = build(lines, [player("A"), player("B")])

    assert (codes(doc["rising"]), codes(doc["new_starters"])) == (["A"], ["B"])


def test_his_games_run_by_tip_off_not_by_game_code():
    # Game codes 1-6, but games 1-3 tipped off last: those are his last three.
    lines = his("A", [20, 20, 20, 10, 10, 10], [True] * 3 + [False] * 3)
    games = [game(c, f"2026-10-{c + 10:02d}T18:00:00Z") for c in (1, 2, 3)] + [
        game(c, f"2026-10-{c:02d}T18:00:00Z") for c in (4, 5, 6)
    ]

    doc = build(lines, [player("A")], games)

    assert doc["rising"][0]["minutes_last3"] == 20.0
    assert codes(doc["new_starters"]) == ["A"]


# --- The command --------------------------------------------------------------------------------


def test_the_command_writes_rising_minutes_that_pass_the_schema_and_change_no_tracked_file(
    season, tmp_path  # noqa: F811
):
    def at(code: str, name: str, rnd: int, game_code: int, minutes: float, started: bool):
        base = test_site_data.line(code, name, "VIR", game_code, rnd)
        return dataclasses.replace(base, minutes=minutes, started=started)

    last = len(VIR_GAMES) - 3
    season.lines = (
        # Twelve games at 10 minutes off the bench, then three at 22 as a starter.
        [at(ABASS, "ABASS, AWUDU", r, g, 10.0 if i < last else 22.0, i >= last) for i, (r, g) in enumerate(VIR_GAMES)]
        # The first nine only: not playing lately.
        + [at(LONATI, "LONATI, ACHILLE", r, g, 30.0, True) for r, g in VIR_GAMES[:9]]
    )
    before = snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert snapshot(test_site_data.REPO) == before
    doc = test_site_data.read(tmp_path / "out", "rising-minutes")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    # Season: (12 * 10 + 3 * 22) / 15 = 12.4; last three 22.0.
    assert doc["min_games"] == 6
    assert [(r["player_code"], r["games"]) for r in doc["rising"]] == [(ABASS, 15)]
    assert doc["rising"][0]["minutes_last3"] == pytest.approx(22.0)
    assert doc["rising"][0]["minutes_season"] == pytest.approx(12.4)
    assert doc["rising"][0]["change"] == pytest.approx(9.6)
    assert doc["new_starters"] == [{"player_code": ABASS, "starts_last3": 3, "starts_before": 0, "games_before": 12}]
    assert doc["max_places"] == 50
    assert [doc[k] for k in ("rising_first", "rising_qualifying", "new_starters_first", "new_starters_qualifying")] == [1] * 4


def _full_doc() -> dict:
    up = {"player_code": "A", "minutes_last3": 24.1, "minutes_season": 17.8, "change": 6.3, "games": 9}
    start = {"player_code": "A", "starts_last3": 3, "starts_before": 1, "games_before": 9}
    # Ties at the last place can make a list longer than its places, so the schema sets no length.
    return {"min_games": 6, "max_places": 50,
            "rising": [dict(up) for _ in range(12)], "rising_first": 5, "rising_qualifying": 30,
            "new_starters": [dict(start) for _ in range(12)], "new_starters_first": 5, "new_starters_qualifying": 12}


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda d: d.update(extra=1), "$"),
        (lambda d: d.pop("min_games"), "$"),
        (lambda d: d.pop("rising"), "$"),
        (lambda d: d.pop("new_starters"), "$"),
        (lambda d: d.pop("max_places"), "$"),
        (lambda d: d.pop("rising_first"), "$"),
        (lambda d: d.pop("new_starters_qualifying"), "$"),
        (lambda d: d.update(max_places=0), "$.max_places"),
        (lambda d: d.update(rising_first=-1), "$.rising_first"),
        (lambda d: d.update(rising_qualifying=1.5), "$.rising_qualifying"),
        (lambda d: d.update(new_starters_first="5"), "$.new_starters_first"),
        (lambda d: d["rising"][0].update(extra=1), "$.rising[0]"),
        (lambda d: d["rising"][0].pop("change"), "$.rising[0]"),
        (lambda d: d["rising"][0].update(player_code=""), "$.rising[0].player_code"),
        (lambda d: d["rising"][0].update(minutes_last3=None), "$.rising[0].minutes_last3"),
        (lambda d: d["rising"][0].update(games=5), "$.rising[0].games"),
        (lambda d: d["new_starters"][0].update(starts_last3=1), "$.new_starters[0].starts_last3"),
        (lambda d: d["new_starters"][0].update(starts_last3=4), "$.new_starters[0].starts_last3"),
        (lambda d: d["new_starters"][0].update(starts_before=-1), "$.new_starters[0].starts_before"),
        (lambda d: d["new_starters"][0].update(games_before=2.5), "$.new_starters[0].games_before"),
        (lambda d: d["new_starters"][0].pop("games_before"), "$.new_starters[0]"),
    ],
)
def test_the_rising_minutes_schema_is_strict(edit, where):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert errors and {e.json_path for e in errors} == {where}


def test_the_committed_sample_names_sample_players():
    sample = test_site_data.REPO / "web" / "sample-data"
    committed = json.loads((sample / "rising-minutes.json").read_text(encoding="utf-8"))
    players = {p["code"] for p in json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    assert committed["rising"] and committed["new_starters"]
    for key in ("rising", "new_starters"):
        assert committed[f"{key}_first"] <= len(committed[key]) <= committed[f"{key}_qualifying"]
    assert {r["player_code"] for r in committed["rising"] + committed["new_starters"]} <= players
