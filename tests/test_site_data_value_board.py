"""``elfantasy site-data`` writes ``value-board.json``.

The command runs on the captured season feed through the package's own readers, with box-score
lines for rostered sample players, as in ``test_site_data``. Prices come through the fantasy join
from a temporary copy of ``data/fantasy-positions.json`` holding only the rows a test names, keyed
by the fantasy ids the committed identity file pins. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import overrides, value_board
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "value-board.schema.json").read_text(encoding="utf-8"))

#: Sample players and the fantasy ids player-identity.json pins for them.
ABASS, LONATI, BALDWIN = "003527", "012113", "012597"
FANTASY_ID = {ABASS: 7230, LONATI: 13965, BALDWIN: 3917}


def played(code: str, name: str, club: str, rnd: int, **numbers: float):
    line = test_site_data.line(code, name, club, 1000 + rnd, rnd)
    return dataclasses.replace(line, **numbers)


def with_prices(monkeypatch, tmp_path, prices: dict[str, float]) -> None:
    """Point the fantasy join at a file holding one row per player in ``prices``."""
    rows = [
        {"player": code, "club": "VIR", "position": "Forward", "price": price, "fantasy_name": code,
         "points": None, "owned": None, "id": FANTASY_ID[code]}
        for code, price in prices.items()
    ]
    tmp_path.mkdir(parents=True, exist_ok=True)
    path = tmp_path / "fantasy-positions.json"
    path.write_text(json.dumps({"players": rows, "coaches": [], "unmatched": []}), encoding="utf-8")
    monkeypatch.setattr(overrides, "FANTASY", path)


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_writes_a_value_board_that_passes_the_schema_and_changes_no_tracked_file(
    season, monkeypatch, tmp_path
):
    # The sample lines are wins at PIR 5: 5.5 fantasy points a game.
    season.lines = (
        [played(ABASS, "ABASS, AWUDU", "VIR", r) for r in range(1, 11)]
        + [played(LONATI, "LONATI, ACHILLE", "VIR", r, pir=10.0) for r in range(1, 10)]
        # Priced, but one game short.
        + [played(BALDWIN, "BALDWIN, KAMAR", "TEL", r, pir=30.0) for r in range(1, 9)]
    )
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 5.0, LONATI: 22.0, BALDWIN: 4.0})
    before = snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert snapshot(test_site_data.REPO) == before
    doc = test_site_data.read(tmp_path / "out", "value-board")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc == {
        "min_games": 9,
        "max_places": 50,
        "rows_first": 2,
        "rows_qualifying": 2,
        "last5_rows_first": 0,
        "last5_rows_qualifying": 0,
        "rows": [
            {"player_code": ABASS, "rank": 1, "credits": 5.0, "fantasy_points_avg": 5.5, "games": 10, "ratio": 1.1},
            {"player_code": LONATI, "rank": 2, "credits": 22.0, "fantasy_points_avg": 11.0, "games": 9, "ratio": 0.5},
        ],
        # The sample lines are in games the season feed does not hold, so neither played lately.
        "last5_rows": [],
    }


#: VIR's played games in the captured season feed, by tip-off: (round, game code).
VIR_GAMES = [(1, 9), (2, 16), (3, 23), (4, 33), (5, 50), (6, 59), (7, 61), (8, 80), (9, 89), (10, 98),
             (11, 109), (12, 119), (13, 125), (14, 131), (15, 149)]


def test_the_last_5_list_comes_from_his_latest_games_in_the_exported_games(season, monkeypatch, tmp_path):
    def at(code: str, name: str, rnd: int, game_code: int, pir: float):
        return dataclasses.replace(test_site_data.line(code, name, "VIR", game_code, rnd), pir=pir)

    season.lines = (
        # All fifteen: ten at PIR 5 (5.5 fantasy points), then five at PIR 10 (11.0).
        [at(ABASS, "ABASS, AWUDU", r, g, 5.0 if r <= 10 else 10.0) for r, g in VIR_GAMES]
        # The first nine only: none of his last five is among VIR's last three games.
        + [at(LONATI, "LONATI, ACHILLE", r, g, 10.0) for r, g in VIR_GAMES[:9]]
    )
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 5.0, LONATI: 22.0})

    assert test_site_data.run(tmp_path / "out") == 0

    doc = test_site_data.read(tmp_path / "out", "value-board")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    # Season: (10 * 5.5 + 5 * 11) / 15 = 7.33 over 5 credits; Last 5: 11.0 over 5 credits.
    assert doc["rows"] == [
        {"player_code": ABASS, "rank": 1, "credits": 5.0, "fantasy_points_avg": 7.3, "games": 15, "ratio": 1.47},
        {"player_code": LONATI, "rank": 2, "credits": 22.0, "fantasy_points_avg": 11.0, "games": 9, "ratio": 0.5},
    ]
    assert doc["last5_rows"] == [
        {"player_code": ABASS, "rank": 1, "credits": 5.0, "fantasy_points_avg": 11.0, "games": 15, "ratio": 2.2},
    ]


def test_a_player_without_a_fantasy_row_is_not_listed(season, monkeypatch, tmp_path):
    season.lines = [played(ABASS, "ABASS, AWUDU", "VIR", r) for r in range(1, 10)] + [
        played(LONATI, "LONATI, ACHILLE", "VIR", r) for r in range(1, 10)
    ]
    with_prices(monkeypatch, tmp_path / "in", {LONATI: 0.0})

    assert test_site_data.run(tmp_path / "out") == 0

    doc = test_site_data.read(tmp_path / "out", "value-board")
    assert (doc["rows"], doc["rows_qualifying"], doc["last5_rows"], doc["last5_rows_qualifying"]) == ([], 0, [], 0)


def test_the_fantasy_game_token_appears_in_no_output(season, monkeypatch, tmp_path, capsys, caplog):
    secret = "test-token-7f3a9c"
    monkeypatch.setenv("ELFANTASY_DUNKEST_TOKEN", secret)
    season.lines = [played(ABASS, "ABASS, AWUDU", "VIR", r) for r in range(1, 10)]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 5.0})

    assert test_site_data.run(tmp_path / "out") == 0

    said = capsys.readouterr()
    assert secret not in said.out + said.err + caplog.text
    assert test_site_data.read(tmp_path / "out", "value-board")["rows"]
    assert all(secret not in path.read_text(encoding="utf-8") for path in (tmp_path / "out").rglob("*.json"))


def _full_doc() -> dict:
    row = {"player_code": "A", "rank": 1, "credits": 12.1, "fantasy_points_avg": 20.2, "games": 14, "ratio": 1.67}
    return {"min_games": 9, "max_places": 50,
            "rows": [dict(row) for _ in range(12)], "rows_first": 12, "rows_qualifying": 200,
            "last5_rows": [dict(row) for _ in range(12)], "last5_rows_first": 12, "last5_rows_qualifying": 190}


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda d: d.update(extra=1), "$"),
        (lambda d: d.pop("min_games"), "$"),
        (lambda d: d.pop("rows"), "$"),
        (lambda d: d.update(min_games=9.5), "$.min_games"),
        (lambda d: d.pop("max_places"), "$"),
        (lambda d: d.pop("rows_first"), "$"),
        (lambda d: d.pop("last5_rows_qualifying"), "$"),
        (lambda d: d.update(max_places=0), "$.max_places"),
        (lambda d: d.update(rows_first=-1), "$.rows_first"),
        (lambda d: d.update(rows_qualifying=2.5), "$.rows_qualifying"),
        (lambda d: d.update(last5_rows_first=None), "$.last5_rows_first"),
        (lambda d: d["rows"][0].update(rank=0), "$.rows[0].rank"),
        (lambda d: d["rows"][0].update(extra=1), "$.rows[0]"),
        (lambda d: d["rows"][0].pop("ratio"), "$.rows[0]"),
        (lambda d: d["rows"][0].update(player_code=""), "$.rows[0].player_code"),
        (lambda d: d["rows"][0].update(credits=0), "$.rows[0].credits"),
        (lambda d: d["rows"][0].update(credits="12.1"), "$.rows[0].credits"),
        (lambda d: d["rows"][0].update(fantasy_points_avg=None), "$.rows[0].fantasy_points_avg"),
        (lambda d: d["rows"][0].update(games=0), "$.rows[0].games"),
        (lambda d: d["rows"][0].update(games=9.5), "$.rows[0].games"),
        (lambda d: d["rows"][0].update(ratio=None), "$.rows[0].ratio"),
        (lambda d: d.pop("last5_rows"), "$"),
        (lambda d: d["last5_rows"][0].pop("rank"), "$.last5_rows[0]"),
        (lambda d: d["last5_rows"][0].update(extra=1), "$.last5_rows[0]"),
        (lambda d: d["last5_rows"][0].pop("games"), "$.last5_rows[0]"),
        (lambda d: d["last5_rows"][0].update(credits=0), "$.last5_rows[0].credits"),
        (lambda d: d["last5_rows"][0].update(ratio="1.5"), "$.last5_rows[0].ratio"),
    ],
)
def test_the_value_board_schema_is_strict(edit, where):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert errors and {e.json_path for e in errors} == {where}


def test_the_committed_sample_value_board_names_sample_players_in_order():
    sample = test_site_data.REPO / "web" / "sample-data"
    committed = json.loads((sample / "value-board.json").read_text(encoding="utf-8"))
    players = {p["code"] for p in json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    rows = committed["rows"]
    assert len(rows) > 12 and rows[11]["rank"] <= 12
    assert committed["rows_first"] == sum(1 for r in rows if r["rank"] <= 12)
    assert rows[-1]["rank"] <= committed["max_places"] < committed["rows_qualifying"]
    assert {r["player_code"] for r in rows} <= players
    assert [r["ratio"] for r in rows] == sorted((r["ratio"] for r in rows), reverse=True)
    assert all(r["games"] >= committed["min_games"] for r in rows)
    recent = committed["last5_rows"]
    assert len(recent) >= 12 and {r["player_code"] for r in recent} <= players
    assert [r["ratio"] for r in recent] == sorted((r["ratio"] for r in recent), reverse=True)
    assert recent != rows
    assert committed["last5_rows_first"] == sum(1 for r in recent if r["rank"] <= 12)
    assert len(recent) <= committed["last5_rows_qualifying"]


def test_a_value_board_that_breaks_its_schema_is_refused_and_nothing_is_written(season, monkeypatch, tmp_path, capsys):
    real = value_board.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        doc["min_games"] = "9"
        return doc

    monkeypatch.setattr(value_board, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "value-board.json $.min_games" in said
