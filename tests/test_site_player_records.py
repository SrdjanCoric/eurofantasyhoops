"""``players/<slug>.json``: the ``records``, ``averages`` and ``trend`` blocks.

The player page's cards "Season records", "Per-game averages" and "Form trend". The command is run
on the captured season feed through the package's own readers, as in
``test_site_player_fantasy_points``; nothing reaches the network.
"""

from __future__ import annotations

import json

import jsonschema
import pytest

import test_site_data
import test_site_player_cards
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI
from test_site_player_cards import block, run
from test_site_player_fantasy_points import abass, game_line, row, season  # noqa: F401  (fixture)
from test_site_player_profile import SCHEMA, player_file, slugs

FORM_STATS = ["pir", "points", "rebounds", "assists", "minutes"]
FORM = ["season", "last5", "change"]
RECORDS = ["double_doubles", "max_pir", "max_points", "max_rebounds", "max_assists", "form"]
AVERAGES = [
    "games", "points", "rebounds", "off_rebounds", "def_rebounds", "assists", "steals", "blocks", "turnovers",
    "fouls", "minutes", "pir", "assists_per_turnover", "two_pct", "three_pct", "ft_pct", "effective_fg_pct",
]
TREND_STATS = ["pir", "points", "rebounds", "assists", "steals", "blocks", "turnovers", "minutes", "threes_made"]
TREND_POINT = ["round", "missed", *TREND_STATS]


def empty_records() -> dict:
    return {
        "double_doubles": 0, "max_pir": None, "max_points": None, "max_rebounds": None, "max_assists": None,
        "form": {s: dict.fromkeys(FORM) for s in FORM_STATS},
    }


def empty_averages() -> dict:
    return dict.fromkeys(AVERAGES) | {"games": 0}


# ---- records ----


def test_the_records_block_has_the_four_highs_and_the_form_table(season, monkeypatch, tmp_path):
    pirs = [9.0, 16.0, 19.0, 32.0, 14.0, 7.0, -2.0]
    pts = [6.0, 11.0, 17.0, 23.0, 11.0, 9.0, 5.0]
    reb = [7.0, 7.0, 6.0, 8.0, 3.0, 4.0, 11.0]
    ast = [3.0, 0.0, 1.0, 1.0, 0.0, 1.0, 2.0]
    mins = [28.0, 26.0, 23.0, 27.0, 18.0, 24.5, 20.0]
    lines = [
        abass(r + 1, pir=p, points=s, rebounds=b, assists=a, minutes=m)
        for r, (p, s, b, a, m) in enumerate(zip(pirs, pts, reb, ast, mins))
    ]
    # A squad game with no minutes is no game played, whatever its numbers.
    lines.append(abass(8, minutes=0.0, pir=50.0, points=40.0, rebounds=20.0, assists=12.0))
    out = run(season, monkeypatch, tmp_path, lines)

    records = block(out, "records")
    assert list(records) == RECORDS
    assert (records["max_pir"], records["max_points"], records["max_rebounds"], records["max_assists"]) == (32, 23, 11, 3)
    assert list(records["form"]) == FORM_STATS
    his = row(out)
    for stat, values in zip(FORM_STATS, (pirs, pts, reb, ast, mins)):
        form = records["form"][stat]
        assert list(form) == FORM
        assert form["season"] == his[stat]
        assert form["season"] == pytest.approx(sum(values) / 7)
        assert form["last5"] == pytest.approx(sum(values[-5:]) / 5)
        assert form["change"] == pytest.approx(sum(values[-5:]) / 5 - sum(values) / 7)


def test_with_fewer_than_5_games_last_5_is_the_mean_of_the_games_he_has(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [abass(1, pir=10.0), abass(2, pir=20.0)])

    assert block(out, "records")["form"]["pir"] == {"season": 15.0, "last5": 15.0, "change": 0.0}


@pytest.mark.parametrize(
    "numbers, counts",
    [
        ({"points": 10.0, "rebounds": 10.0}, True),
        ({"assists": 12.0, "steals": 10.0}, True),
        ({"blocks": 10.0, "rebounds": 11.0}, True),
        # Three numbers of 10 or more are one double-double.
        ({"points": 20.0, "rebounds": 10.0, "assists": 10.0}, True),
        ({"points": 30.0, "rebounds": 9.0}, False),
        # Turnovers and fouls are not among the five.
        ({"points": 10.0, "turnovers": 10.0, "fouls_committed": 10.0}, False),
    ],
)
def test_a_double_double_is_10_or_more_in_two_of_the_five(season, monkeypatch, tmp_path, numbers, counts):
    base = {"points": 0.0, "rebounds": 0.0, "assists": 0.0, "steals": 0.0, "blocks": 0.0}
    out = run(season, monkeypatch, tmp_path, [abass(1, **(base | numbers)), abass(2, **base)])

    assert block(out, "records")["double_doubles"] == int(counts)


def test_double_doubles_count_games_played_only(season, monkeypatch, tmp_path):
    dd = {"points": 12.0, "rebounds": 10.0}
    out = run(season, monkeypatch, tmp_path, [abass(1, **dd), abass(2, **dd), abass(3, minutes=0.0, **dd)])

    assert block(out, "records")["double_doubles"] == 2


def test_a_player_with_no_game_played_has_empty_records_averages_and_trend(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [
        abass(1), game_line(LONATI, "LONATI, ACHILLE", "VIR", 1, minutes=0.0, points=10.0),
    ])

    assert block(out, "records", LONATI) == empty_records()
    assert block(out, "averages", LONATI) == empty_averages()
    assert block(out, "trend", LONATI) == []


# ---- averages ----


def test_the_averages_block_has_sixteen_values_over_games_played(season, monkeypatch, tmp_path):
    lines = [
        abass(1, points=10.0, rebounds=6.0, offensive_rebounds=2.0, defensive_rebounds=4.0, assists=1.0, steals=1.0,
              blocks=0.0, turnovers=2.0, fouls_committed=3.0, minutes=24.0, pir=12.0,
              two_points_made=3.0, two_points_attempted=5.0, three_points_made=1.0, three_points_attempted=4.0,
              free_throws_made=1.0, free_throws_attempted=2.0),
        abass(2, points=16.0, rebounds=4.0, offensive_rebounds=1.0, defensive_rebounds=3.0, assists=3.0, steals=0.0,
              blocks=2.0, turnovers=3.0, fouls_committed=1.0, minutes=30.0, pir=20.0,
              two_points_made=5.0, two_points_attempted=7.0, three_points_made=1.0, three_points_attempted=2.0,
              free_throws_made=3.0, free_throws_attempted=3.0),
        abass(3, minutes=0.0, points=30.0, turnovers=9.0),
    ]
    out = run(season, monkeypatch, tmp_path, lines)

    averages = block(out, "averages")
    assert list(averages) == AVERAGES
    assert averages == pytest.approx({
        "games": 2, "points": 13.0, "rebounds": 5.0, "off_rebounds": 1.5, "def_rebounds": 3.5, "assists": 2.0,
        "steals": 0.5, "blocks": 1.0, "turnovers": 2.5, "fouls": 2.0, "minutes": 27.0, "pir": 16.0,
        "assists_per_turnover": 4 / 5, "two_pct": 100 * 8 / 12, "three_pct": 100 * 2 / 6, "ft_pct": 100 * 4 / 5,
        "effective_fg_pct": 100 * (8 + 1.5 * 2) / 18,
    })
    his = row(out)
    for key in AVERAGES[1:12] + AVERAGES[13:]:
        if key != "assists_per_turnover":
            assert averages[key] == his[key], key


def test_no_attempt_gives_0_and_no_turnover_gives_null(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [abass(1, assists=3.0, turnovers=0.0), abass(2, assists=1.0, turnovers=0.0)])

    averages = block(out, "averages")
    assert averages["assists_per_turnover"] is None
    assert [averages[k] for k in ("two_pct", "three_pct", "ft_pct", "effective_fg_pct")] == [0.0, 0.0, 0.0, 0.0]


# ---- trend ----


def test_the_trend_is_every_played_or_missed_game_of_the_season_in_round_order(season, monkeypatch, tmp_path):
    # 13 games played and two missed rounds (4: not in the squad; 6: no minutes): more than the
    # fantasy points chart's 12, and the trend keeps all of them. Round 13 comes before 12.
    rounds = [1, 2, 3, 5, 7, 8, 9, 10, 11, 13, 12, 14, 15]
    lines = [
        abass(r, pir=float(r), points=r + 1.0, rebounds=r + 2.0, assists=r + 3.0, steals=r + 4.0, blocks=r + 5.0,
              turnovers=r + 6.0, minutes=r + 7.5, three_points_made=r + 8.0)
        for r in rounds
    ]
    lines.append(abass(6, minutes=0.0, pir=0.0))
    out = run(season, monkeypatch, tmp_path, lines)

    trend = block(out, "trend")
    assert [p["round"] for p in trend] == list(range(1, 16))
    for point in trend:
        assert list(point) == TREND_POINT
        r = point["round"]
        if r in (4, 6):
            assert point == {"round": r, "missed": True} | dict.fromkeys(TREND_STATS)
        else:
            assert point == {"round": r, "missed": False} | dict(zip(TREND_STATS, (
                float(r), r + 1.0, r + 2.0, r + 3.0, r + 4.0, r + 5.0, r + 6.0, r + 7.5, r + 8.0,
            )))


def test_the_trend_uses_the_missed_game_rule_of_the_fantasy_points_chart(season, monkeypatch, tmp_path):
    # Olympiacos for rounds 1 to 3, VIR from round 5, round 6 for Olympiacos again; VIR's games of
    # round 7 and of rounds 9 to 15 (the last played round of the feed) are missed.
    season.lines = (
        [abass(r, club="OLY") for r in (1, 2, 3)] + [abass(r) for r in (5, 8)] + [abass(6, club="OLY")]
    )
    out = run(season, monkeypatch, tmp_path, season.lines)

    trend = block(out, "trend")
    assert [(p["round"], p["missed"]) for p in trend] == [
        (1, False), (2, False), (3, False), (5, False), (6, False), (7, True), (8, False),
        *((r, True) for r in range(9, 16)),
    ]
    chart = player_file(out, slugs(out)[ABASS])["fantasy_points"]["chart"]
    assert [(p["round"], p["missed"]) for p in chart] == [(p["round"], p["missed"]) for p in trend[-12:]]


# ---- shape ----


def test_every_player_file_with_the_three_blocks_passes_the_schema(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [abass(r, pir=12.0, points=10.0, rebounds=10.0) for r in range(1, 7)])

    for path in (out / "players").iterdir():
        doc = json.loads(path.read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert list(doc)[-5:-2] == ["records", "averages", "trend"]


@pytest.mark.parametrize(
    "where, edit",
    [
        ("records", lambda b: b.update(extra=1)),
        ("records", lambda b: b.update(double_doubles=-1)),
        ("records", lambda b: b.update(double_doubles=1.5)),
        ("records", lambda b: b["form"].pop("minutes")),
        ("records", lambda b: b["form"]["pir"].pop("change")),
        ("averages", lambda b: b.pop("effective_fg_pct")),
        ("averages", lambda b: b.update(games=None)),
        ("averages", lambda b: b.update(pir="16")),
        ("trend", lambda b: b.append({"round": 1, "missed": True})),
        ("trend", lambda b: b.append({"round": 0, "missed": True} | dict.fromkeys(TREND_STATS))),
        ("trend", lambda b: b.append({"round": 1, "missed": False, "won": True} | dict.fromkeys(TREND_STATS))),
    ],
)
def test_the_three_blocks_are_strict(where, edit):
    doc = test_site_player_cards.empty_doc()
    assert (doc["records"], doc["averages"], doc["trend"]) == (empty_records(), empty_averages(), [])
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc[where])
    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))


def test_the_committed_sample_has_the_three_blocks_and_agrees_with_its_all_players_rows():
    sample = test_site_data.REPO / "web" / "sample-data"
    players = json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]
    rows = {r["code"]: r for r in json.loads((sample / "all-players.json").read_text(encoding="utf-8"))["players"]}
    with_games = 0
    for listed in players:
        doc = json.loads((sample / "players" / f"{listed['slug']}.json").read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        listed_row = rows.get(listed["code"])
        if listed_row is None:
            assert doc["records"] == empty_records() and doc["averages"] == empty_averages() and doc["trend"] == []
            continue
        with_games += 1
        assert doc["records"]["form"]["pir"]["season"] == listed_row["pir"]
        assert doc["averages"]["games"] == listed_row["games"]
        assert doc["averages"]["points"] == listed_row["points"]
        assert sum(not p["missed"] for p in doc["trend"]) == listed_row["games"]
    assert with_games > 100
