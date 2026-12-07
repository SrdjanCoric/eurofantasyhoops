"""``players/<slug>.json``: the ``minutes_trend``, ``consistency``, ``shooting`` and ``splits`` blocks.

The four small cards of the player page. The command is run on the captured season feed through
the package's own readers, as in ``test_site_player_fantasy_points``; nothing reaches the network.
"""

from __future__ import annotations

import json
import statistics

import jsonschema
import pytest

import test_site_data
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI, with_prices
from test_site_player_fantasy_points import abass, game_line, points, row, season  # noqa: F401  (fixture)
from test_site_player_profile import SCHEMA, player_file, slugs

from elfantasy import player_cards

MINUTES_TREND = ["last5", "season", "started_pct", "plus_minus", "trend"]
CONSISTENCY = ["captain_score", "min_pir", "max_pir", "spread", "above_average_pct"]
SHOOTING = ["points_per_shot", "two_pct", "three_pct", "ft_pct", "true_shooting_pct", "effective_fg_pct"]
SPLIT = ["games", "pir", "points", "fantasy_points"]
SPLITS = ["home", "away", "wins", "losses", "starter", "bench", "top_half", "bottom_half"]
EMPTY_SPLIT = {"games": 0, "pir": None, "points": None, "fantasy_points": None}


def block(out, name: str, code: str = ABASS):
    return player_file(out, slugs(out)[code])[name]


def run(season, monkeypatch, tmp_path, lines) -> object:  # noqa: F811
    season.lines = lines
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 10.0, LONATI: 3.0})
    assert test_site_data.run(tmp_path / "out") == 0
    return tmp_path / "out"


# ---- minutes_trend ----


def test_the_minutes_trend_follows_its_rules_and_agrees_with_the_all_players_row(season, monkeypatch, tmp_path):
    minutes = [10.0, 12.0, 30.0, 28.0, 26.0, 24.0, 22.0]
    starts = [False, True, True, True, False, True, True]
    plus_minus = [3.0, None, -5.0, 0.0, 8.0, None, -1.0]
    lines = [
        abass(r + 1, minutes=m, started=s, plus_minus=pm)
        for r, (m, s, pm) in enumerate(zip(minutes, starts, plus_minus))
    ]
    # A squad game with no minutes is no game played.
    lines.append(abass(8, minutes=0.0, started=True, plus_minus=-20.0))
    out = run(season, monkeypatch, tmp_path, lines)

    trend = block(out, "minutes_trend")
    assert list(trend) == MINUTES_TREND
    assert trend["last5"] == pytest.approx(sum(minutes[-5:]) / 5)
    assert trend["season"] == pytest.approx(sum(minutes) / 7)
    assert trend["season"] == row(out)["minutes"]
    assert trend["started_pct"] == pytest.approx(100 * 5 / 7)
    assert trend["plus_minus"] == pytest.approx((3 - 5 + 0 + 8 - 1) / 5)
    assert trend["trend"] == pytest.approx(sum(minutes[-5:]) / 5 - sum(minutes) / 7)


def test_with_fewer_than_5_games_last_5_is_their_mean_and_no_plus_minus_gives_null(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [abass(1, minutes=20.0), abass(2, minutes=30.0)])

    trend = block(out, "minutes_trend")
    assert trend == {"last5": 25.0, "season": 25.0, "started_pct": 0.0, "plus_minus": None, "trend": 0.0}


def test_a_player_with_no_game_played_has_null_in_every_card(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [
        abass(1), game_line(LONATI, "LONATI, ACHILLE", "VIR", 1, minutes=0.0, plus_minus=4.0),
    ])

    assert block(out, "minutes_trend", LONATI) == dict.fromkeys(MINUTES_TREND)
    assert block(out, "consistency", LONATI) == dict.fromkeys(CONSISTENCY)
    assert block(out, "shooting", LONATI) == dict.fromkeys(SHOOTING)
    assert block(out, "splits", LONATI) == {s: EMPTY_SPLIT for s in SPLITS}


# ---- consistency ----


def test_the_consistency_block_follows_its_rules_from_5_games(season, monkeypatch, tmp_path):
    pirs = [10.0, -2.0, 36.0, 14.0, 20.0, 8.0]
    lines = [abass(r + 1, pir=p) for r, p in enumerate(pirs)]
    out = run(season, monkeypatch, tmp_path, lines)

    cons = block(out, "consistency")
    assert list(cons) == CONSISTENCY
    spread = statistics.pstdev(pirs)
    average = sum(points(line.pir, line.won) for line in lines) / 6
    assert average == pytest.approx(row(out)["fantasy_points"])
    assert cons["captain_score"] == pytest.approx(average - spread / 2)
    assert (cons["min_pir"], cons["max_pir"]) == (-2.0, 36.0)
    assert cons["spread"] == pytest.approx(spread)
    # The season average PIR is 14.33: 36 and 20 are strictly above it.
    assert cons["above_average_pct"] == pytest.approx(100 * 2 / 6)


def test_with_fewer_than_5_games_only_min_and_max_pir_are_given(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [abass(r + 1, pir=p) for r, p in enumerate([7.0, 3.0, 12.0, 5.0])])

    assert block(out, "consistency") == {
        "captain_score": None, "min_pir": 3.0, "max_pir": 12.0, "spread": None, "above_average_pct": None,
    }


def test_above_average_counts_only_games_strictly_above_his_average(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [abass(r + 1, pir=10.0) for r in range(5)])

    cons = block(out, "consistency")
    assert (cons["spread"], cons["above_average_pct"]) == (0.0, 0.0)


def test_one_function_gives_min_max_spread_and_above_average_from_his_games_and_season_average():
    pirs = [10.0, -2.0, 36.0, 14.0, 20.0, 8.0]
    lines = [abass(r + 1, pir=p) for r, p in enumerate(pirs)]

    got = player_cards.pir_consistency(lines, sum(pirs) / 6)

    assert list(got) == ["min_pir", "max_pir", "spread", "above_average_pct"]
    assert (got["min_pir"], got["max_pir"]) == (-2.0, 36.0)
    assert got["spread"] == player_cards.spread(lines)
    assert got["above_average_pct"] == pytest.approx(100 * 2 / 6)


def test_with_fewer_than_5_games_the_function_gives_only_min_and_max_pir():
    lines = [abass(r + 1, pir=p) for r, p in enumerate([7.0, 3.0, 12.0, 5.0])]

    assert player_cards.pir_consistency(lines, 6.75) == {
        "min_pir": 3.0, "max_pir": 12.0, "spread": None, "above_average_pct": None,
    }


@pytest.mark.parametrize("pirs", [[10.0, -2.0, 36.0, 14.0, 20.0, 8.0], [7.0, 3.0, 12.0, 5.0]])
def test_the_player_page_and_his_all_players_row_show_the_same_four_numbers(season, monkeypatch, tmp_path, pirs):
    out = run(season, monkeypatch, tmp_path, [abass(r + 1, pir=p) for r, p in enumerate(pirs)])

    cons, listed = block(out, "consistency"), row(out)
    assert [listed[k] for k in ("min_pir", "max_pir", "pir_spread", "above_average_pct")] == [
        cons[k] for k in ("min_pir", "max_pir", "spread", "above_average_pct")
    ]


# ---- shooting ----


def test_the_shooting_block_comes_from_season_totals_and_equals_the_all_players_row(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [
        abass(1, two_points_made=1.0, two_points_attempted=1.0, three_points_made=0.0, three_points_attempted=0.0,
              free_throws_made=0.0, free_throws_attempted=0.0, points=2.0),
        abass(2, two_points_made=5.0, two_points_attempted=10.0, three_points_made=2.0, three_points_attempted=6.0,
              free_throws_made=3.0, free_throws_attempted=4.0, points=19.0),
    ])

    shooting = block(out, "shooting")
    assert list(shooting) == SHOOTING
    fga, fta = 17.0, 4.0
    assert shooting["points_per_shot"] == pytest.approx((2 * 6 + 3 * 2) / fga)
    assert shooting["two_pct"] == pytest.approx(100 * 6 / 11)
    assert shooting["three_pct"] == pytest.approx(100 * 2 / 6)
    assert shooting["ft_pct"] == pytest.approx(75.0)
    assert shooting["true_shooting_pct"] == pytest.approx(100 * 21 / (2 * (fga + 0.44 * fta)))
    assert shooting["effective_fg_pct"] == pytest.approx(100 * (6 + 1.5 * 2) / fga)
    listed = row(out)
    assert [shooting[k] for k in SHOOTING] == [listed[k] for k in SHOOTING]


def test_a_shot_he_never_took_gives_no_percentage(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [abass(1, points=0.0)])

    assert block(out, "shooting") == dict.fromkeys(SHOOTING)


# ---- splits ----


def halves(out) -> tuple[set[str], set[str]]:
    """The clubs in places 1 to half the clubs (rounded down) of the exported table, and the rest."""
    table = test_site_data.read(out, "standings")["tables"]["all"]
    cut = len(table) // 2
    return {r["club"] for r in table if r["position"] <= cut}, {r["club"] for r in table if r["position"] > cut}


def test_the_splits_are_in_table_order_and_each_keeps_its_own_games(season, monkeypatch, tmp_path):
    lines = [
        abass(r, pir=float(3 * r - 7), points=float(r), started=r % 3 != 0)
        for r in range(1, 13)
    ]
    out = run(season, monkeypatch, tmp_path, lines)

    top, bottom = halves(out)
    splits = block(out, "splits")
    assert list(splits) == SPLITS
    assert all(list(s) == SPLIT for s in splits.values())
    keeps = (
        lambda l: l.home, lambda l: not l.home, lambda l: l.won, lambda l: not l.won,
        lambda l: l.started, lambda l: not l.started,
        lambda l: l.opponent in top, lambda l: l.opponent in bottom,
    )
    for name, keep in zip(SPLITS, keeps):
        games = [line for line in lines if keep(line)]
        split = splits[name]
        assert split["games"] == len(games), name
        assert games, f"the sample season leaves {name} empty"
        assert split["pir"] == pytest.approx(sum(l.pir for l in games) / len(games))
        assert split["points"] == pytest.approx(sum(l.points for l in games) / len(games))
        assert split["fantasy_points"] == pytest.approx(sum(points(l.pir, l.won) for l in games) / len(games))
    for pair in (("home", "away"), ("wins", "losses"), ("starter", "bench"), ("top_half", "bottom_half")):
        assert sum(splits[s]["games"] for s in pair) == 12


def test_a_split_with_no_games_has_0_games_and_no_averages(season, monkeypatch, tmp_path):
    line = abass(1, pir=-12.0, points=9.0, started=True)
    out = run(season, monkeypatch, tmp_path, [line])

    top, _ = halves(out)
    played = {
        "home" if line.home else "away", "wins" if line.won else "losses", "starter",
        "top_half" if line.opponent in top else "bottom_half",
    }
    for name, split in block(out, "splits").items():
        if name in played:
            assert split == {"games": 1, "pir": -12.0, "points": 9.0, "fantasy_points": points(-12.0, line.won)}
        else:
            assert split == EMPTY_SPLIT


def test_the_halves_use_places_not_records_and_a_club_missing_from_the_table_is_in_neither(
    season, monkeypatch, tmp_path,
):
    lines = [abass(r) for r in range(1, 9)]
    out = run(season, monkeypatch, tmp_path, lines)
    players = test_site_data.read(out, "players")["players"]
    all_players = test_site_data.read(out, "all-players")
    standings = test_site_data.read(out, "standings")
    # A table of five clubs, all level on record, in an order of our choosing: places 1 and 2 are the
    # top half. His last opponent is left out of it.
    opponents = list(dict.fromkeys(line.opponent for line in lines))
    missing = lines[-1].opponent
    clubs = [c for c in opponents if c != missing][:5]
    assert len(clubs) == 5
    flat = {**standings["tables"]["all"][0], "wins": 0, "losses": 0}
    standings["tables"]["all"] = [{**flat, "club": c, "position": i} for i, c in enumerate(reversed(clubs), 1)]
    clubs = clubs[::-1]

    splits = player_cards.build(players, {ABASS: lines}, all_players, standings)[ABASS]["splits"]

    assert splits["top_half"]["games"] == sum(l.opponent in clubs[:2] for l in lines)
    assert splits["bottom_half"]["games"] == sum(l.opponent in clubs[2:] for l in lines)
    assert splits["top_half"]["games"] + splits["bottom_half"]["games"] == sum(l.opponent != missing and l.opponent in clubs for l in lines)
    assert splits["top_half"]["games"] + splits["bottom_half"]["games"] < len(lines)
    assert splits["home"]["games"] + splits["away"]["games"] == len(lines)


# ---- shape ----


def test_every_player_file_with_the_four_blocks_passes_the_schema(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [abass(r, pir=12.0, plus_minus=2.0) for r in range(1, 7)])

    for path in (out / "players").iterdir():
        doc = json.loads(path.read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert list(doc) == [
            "code", "profile", "fantasy_points", "price", "games", "minutes_trend", "consistency", "shooting", "splits",
            "role_profile", "stat_percentiles", "records", "averages", "trend", "career", "opponents",
        ]


def empty_doc() -> dict:
    return {
        "code": "003527",
        "profile": {k: None for k in SCHEMA["properties"]["profile"]["required"]} | {"surname": "Abass", "games": 0},
        "fantasy_points": dict.fromkeys(SCHEMA["properties"]["fantasy_points"]["required"]) | {"chart": []},
        "price": {"current": None, "season_change": None, "highest": None, "lowest": None, "rounds": []},
        "games": [],
        "minutes_trend": dict.fromkeys(MINUTES_TREND),
        "consistency": dict.fromkeys(CONSISTENCY),
        "shooting": dict.fromkeys(SHOOTING),
        "splits": {s: dict(EMPTY_SPLIT) for s in SPLITS},
        "role_profile": {
            "ranked": False,
            "scores": dict.fromkeys(SCHEMA["properties"]["role_profile"]["properties"]["scores"]["required"]),
            "chips": [],
        },
        "stat_percentiles": {
            k: {"value": None, "percentile": None, "grade": None}
            for k in SCHEMA["properties"]["stat_percentiles"]["required"]
        },
        "records": {
            "double_doubles": 0, "max_pir": None, "max_points": None, "max_rebounds": None, "max_assists": None,
            "form": {s: {"season": None, "last5": None, "change": None} for s in ("pir", "points", "rebounds", "assists", "minutes")},
        },
        "averages": dict.fromkeys(SCHEMA["properties"]["averages"]["required"]) | {"games": 0},
        "trend": [],
        "career": {
            "first_season": "E2023", "first_season_label": "2023-24", "seasons": 0, "clubs": 0,
            "totals": {"games": 0, "points": 0.0, "rebounds": 0.0, "assists": 0.0},
            "average": dict.fromkeys(SCHEMA["$defs"]["career_average"]["required"]), "rows": [],
        },
        "opponents": {"season_labels": [], "rows": []},
    }


@pytest.mark.parametrize(
    "where, edit",
    [
        ("minutes_trend", lambda b: b.update(extra=1)),
        ("consistency", lambda b: b.pop("spread")),
        ("shooting", lambda b: b.update(two_pct="50")),
        ("splits", lambda b: b.pop("losses")),
        ("splits", lambda b: b["home"].update(split="home")),
        ("splits", lambda b: b["away"].update(games=-1)),
    ],
)
def test_the_four_blocks_are_strict(where, edit):
    doc = empty_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc[where])
    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))


def test_the_committed_sample_has_the_four_blocks_and_agrees_with_its_all_players_rows():
    sample = test_site_data.REPO / "web" / "sample-data"
    players = json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]
    rows = {r["code"]: r for r in json.loads((sample / "all-players.json").read_text(encoding="utf-8"))["players"]}
    with_five = 0
    for listed in players:
        doc = json.loads((sample / "players" / f"{listed['slug']}.json").read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        listed_row = rows.get(listed["code"])
        if listed_row is None:
            assert doc["minutes_trend"]["season"] is None
            continue
        assert doc["minutes_trend"]["season"] == listed_row["minutes"]
        assert [doc["shooting"][k] for k in SHOOTING] == [listed_row[k] for k in SHOOTING]
        assert doc["splits"]["home"]["games"] + doc["splits"]["away"]["games"] == listed_row["games"]
        with_five += doc["consistency"]["captain_score"] is not None
        assert [listed_row[k] for k in ("min_pir", "max_pir", "pir_spread", "above_average_pct")] == [
            doc["consistency"][k] for k in ("min_pir", "max_pir", "spread", "above_average_pct")
        ]
    assert with_five > 100
