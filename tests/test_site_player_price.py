"""``players/<slug>.json``: the ``price`` block of the player page.

The price history is the test's own file in the committed file's shape (round -> fantasy id ->
price), put where the package reads ``data/price-history.json``. The autouse ``no_network``
fixture fails any request, so the block comes from that file alone.
"""

from __future__ import annotations

import copy
import json

import pytest

import test_site_data
from elfantasy import prices
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, FANTASY_ID, LONATI, with_prices
from test_site_player_profile import player_file, slugs
from test_standings import SEASON_FEED

#: On the roster, with no fantasy id in the identity file.
NO_FANTASY_ID = "014277"
EMPTY = {"current": None, "season_change": None, "highest": None, "lowest": None, "rounds": []}


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def with_history(monkeypatch, tmp_path, rounds: range, his: dict[int, float]) -> None:
    """History rounds ``rounds``, with Abass priced in the rounds of ``his`` and Lonati in none."""
    doc = {str(r): {"99999": 5.0} for r in rounds}
    for r, price in his.items():
        doc[str(r)][str(FANTASY_ID[ABASS])] = price
    tmp_path.mkdir(parents=True, exist_ok=True)
    path = tmp_path / "price-history.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    monkeypatch.setattr(prices, "HISTORY", path)


def price(out, code: str = ABASS) -> dict:
    return player_file(out, slugs(out)[code])["price"]


def run(monkeypatch, tmp_path, rounds: range, his: dict[int, float]) -> dict:
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 9.9, LONATI: 4.0})
    with_history(monkeypatch, tmp_path / "in", rounds, his)
    assert test_site_data.run(tmp_path / "out") == 0
    return price(tmp_path / "out")


def test_the_chart_is_the_last_12_history_rounds_with_a_gap_and_a_move_from_his_previous_priced_round(
    season, monkeypatch, tmp_path
):
    his = {2: 13.0, 3: 14.0, 4: 14.0, 5: 14.7, 6: 14.6, 7: 14.7, 9: 14.5, 10: 14.5, 11: 13.7, 12: 13.0,
           13: 13.2, 14: 14.2, 15: 15.1}
    block = run(monkeypatch, tmp_path, range(1, 16), his)

    assert list(block) == ["current", "season_change", "highest", "lowest", "rounds"]
    assert block["rounds"] == [
        {"round": 4, "price": 14.0, "move": "same"},  # the same as round 3, left of the chart
        {"round": 5, "price": 14.7, "move": "rose"},
        {"round": 6, "price": 14.6, "move": "fell"},
        {"round": 7, "price": 14.7, "move": "rose"},
        {"round": 8, "price": None, "move": None},
        {"round": 9, "price": 14.5, "move": "fell"},  # against round 7, across the gap
        {"round": 10, "price": 14.5, "move": "same"},
        {"round": 11, "price": 13.7, "move": "fell"},
        {"round": 12, "price": 13.0, "move": "fell"},
        {"round": 13, "price": 13.2, "move": "rose"},
        {"round": 14, "price": 14.2, "move": "rose"},
        {"round": 15, "price": 15.1, "move": "rose"},
    ]
    assert block["current"] == 15.1
    assert block["season_change"] == pytest.approx(2.1)  # from round 2, his first priced round
    assert (block["highest"], block["lowest"]) == (15.1, 13.0)


def test_the_first_charted_dot_rises_or_falls_against_the_round_before_the_chart(season, monkeypatch, tmp_path):
    his = {r: 10.0 for r in range(1, 16)} | {3: 9.5}
    rounds = run(monkeypatch, tmp_path, range(1, 16), his)["rounds"]
    assert rounds[0] == {"round": 4, "price": 10.0, "move": "rose"}


def test_charted_rounds_start_no_earlier_than_his_first_priced_round(season, monkeypatch, tmp_path):
    block = run(monkeypatch, tmp_path, range(1, 16), {10: 6.0, 11: 6.2, 12: 6.2, 13: 6.1, 14: 6.5, 15: 6.4})

    assert [(r["round"], r["move"]) for r in block["rounds"]] == [
        (10, "same"), (11, "rose"), (12, "same"), (13, "fell"), (14, "rose"), (15, "fell"),
    ]
    assert (block["current"], block["season_change"], block["highest"], block["lowest"]) == (
        6.4, pytest.approx(0.4), 6.5, 6.0,
    )


def test_with_no_price_for_the_latest_round_current_and_over_the_season_are_null(season, monkeypatch, tmp_path):
    block = run(monkeypatch, tmp_path, range(1, 16), {r: 8.0 + r / 10 for r in range(3, 11)})

    assert (block["current"], block["season_change"]) == (None, None)
    assert [r["round"] for r in block["rounds"]] == list(range(4, 16))
    assert [r["price"] for r in block["rounds"][-5:]] == [None] * 5
    assert (block["highest"], block["lowest"]) == (9.0, 8.4)


def test_with_one_priced_round_that_is_not_the_latest_over_the_season_is_still_null(season, monkeypatch, tmp_path):
    block = run(monkeypatch, tmp_path, range(1, 16), {14: 7.0})

    assert (block["current"], block["season_change"], block["highest"], block["lowest"]) == (None, None, 7.0, 7.0)
    assert block["rounds"] == [{"round": 14, "price": 7.0, "move": "same"}, {"round": 15, "price": None, "move": None}]


def test_one_priced_round_that_is_the_latest_gives_one_unchanged_dot_and_0_over_the_season(
    season, monkeypatch, tmp_path
):
    block = run(monkeypatch, tmp_path, range(1, 16), {15: 7.0})

    assert block == {"current": 7.0, "season_change": 0.0, "highest": 7.0, "lowest": 7.0,
                     "rounds": [{"round": 15, "price": 7.0, "move": "same"}]}


def test_a_fantasy_id_with_no_priced_round_and_a_player_with_no_fantasy_id_have_nothing_to_show(
    season, monkeypatch, tmp_path
):
    run(monkeypatch, tmp_path, range(1, 16), {15: 7.0})

    out = tmp_path / "out"
    players = {p["code"]: p for p in test_site_data.read(out, "players")["players"]}
    assert players[LONATI]["fantasy_id"] is not None and price(out, LONATI) == EMPTY
    assert players[NO_FANTASY_ID]["fantasy_id"] is None and price(out, NO_FANTASY_ID) == EMPTY


def test_with_no_history_file_every_block_is_empty(season, monkeypatch, tmp_path):
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 9.9})
    monkeypatch.setattr(prices, "HISTORY", tmp_path / "in" / "absent.json")

    assert test_site_data.run(tmp_path / "out") == 0

    assert price(tmp_path / "out") == EMPTY


def test_the_committed_sample_has_price_charts_for_players_with_a_fantasy_id_and_none_without():
    sample = test_site_data.REPO / "web" / "sample-data"
    players = json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]
    shown = 0
    for listed in players:
        block = json.loads((sample / "players" / f"{listed['slug']}.json").read_text(encoding="utf-8"))["price"]
        if listed["fantasy_id"] is None:
            assert block == EMPTY
            continue
        known = [r["price"] for r in block["rounds"] if r["price"] is not None]
        assert len(block["rounds"]) <= 12
        if block["rounds"]:
            assert (block["highest"], block["lowest"]) == (max(known), min(known))
        shown += block["current"] is not None
    assert shown > 100
