"""``players/<slug>.json``: the ``fantasy_points`` and ``games`` blocks of the player page.

The command is run on the captured season feed through the package's own readers, as in
``test_site_data``. Box-score lines are the test's own, built on real games of that feed so a
game his club played can be told from one he played in. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json

import jsonschema
import pytest

import test_site_data
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI, with_prices
from test_site_player_profile import SCHEMA, player_file, slugs
from test_standings import SEASON_FEED

FANTASY_POINTS = ["average", "last3", "last5", "last10", "best", "credits", "points_per_credit", "chart"]
GAME = ["round", "opponent", "home", "minutes", "pir", "points", "rebounds", "assists", "steals", "blocks",
        "fantasy_points", "fantasy_points_computed", "won", "started", "turnovers", "fouls", "fouls_drawn", "three_made",
        "plus_minus"]


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def club_game(club: str, rnd: int) -> dict:
    return next(
        g for g in SEASON_FEED["data"]
        if g["round"] == rnd and club in (g["local"]["club"]["code"], g["road"]["club"]["code"])
    )


def game_line(code: str, name: str, club: str, rnd: int, **numbers: float):
    """His line in ``club``'s real game of round ``rnd``; minutes default to 20."""
    game = club_game(club, rnd)
    home = game["local"]["club"]["code"] == club
    us, them = (game["local"], game["road"]) if home else (game["road"], game["local"])
    line = test_site_data.line(code, name, club, game["gameCode"], rnd)
    line = dataclasses.replace(
        line, opponent=them["club"]["code"], home=home, won=us["score"] > them["score"], minutes=20.0,
    )
    return dataclasses.replace(line, **numbers)


def abass(rnd: int, club: str = "VIR", **numbers: float):
    return game_line(ABASS, "ABASS, AWUDU", club, rnd, **numbers)


def fantasy(out, code: str = ABASS) -> dict:
    return player_file(out, slugs(out)[code])["fantasy_points"]


def row(out, code: str = ABASS) -> dict:
    return next(r for r in test_site_data.read(out, "all-players")["players"] if r["code"] == code)


def won(club: str, rnd: int) -> bool:
    game = club_game(club, rnd)
    home = game["local"]["club"]["code"] == club
    us, them = (game["local"], game["road"]) if home else (game["road"], game["local"])
    return us["score"] > them["score"]


def points(pir: float, win: bool) -> float:
    return pir + abs(pir) * 0.1 if win else pir



def test_the_kpis_follow_their_rules_and_agree_with_the_all_players_row(season, monkeypatch, tmp_path):
    pirs = {1: 10, 2: 4, 3: -2, 4: 30, 5: 12, 6: 8, 7: 20, 8: 15, 9: 5, 10: 9, 11: 14, 12: 22}
    season.lines = [abass(r, pir=float(p)) for r, p in pirs.items()]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 12.5})

    assert test_site_data.run(tmp_path / "out") == 0

    out = tmp_path / "out"
    block = fantasy(out)
    scores = [points(p, won("VIR", r)) for r, p in pirs.items()]
    assert list(block) == FANTASY_POINTS
    assert block["average"] == pytest.approx(sum(scores) / 12)
    assert block["last3"] == pytest.approx(sum(scores[-3:]) / 3)
    assert block["last5"] == pytest.approx(sum(scores[-5:]) / 5)
    assert block["last10"] == pytest.approx(sum(scores[-10:]) / 10)
    assert block["best"] == pytest.approx(33.0)  # 30 PIR in the round-4 win
    assert block["credits"] == 12.5
    assert block["points_per_credit"] == pytest.approx(sum(scores) / 12 / 12.5)
    listed = row(out)
    assert [block[k] for k in ("average", "last3", "last5", "credits", "points_per_credit")] == [
        listed[k] for k in ("fantasy_points", "last3", "last5", "credits", "points_per_credit")
    ]


def test_with_fewer_games_than_n_last_n_is_the_mean_of_the_games_he_has(season, monkeypatch, tmp_path):
    season.lines = [abass(1, pir=10.0), abass(2, pir=20.0)]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 0.0})

    assert test_site_data.run(tmp_path / "out") == 0

    block = fantasy(tmp_path / "out")
    assert block["last3"] == block["last5"] == block["last10"] == block["average"] == pytest.approx(15.0)
    assert block["best"] == pytest.approx(20.0)
    # A price of 0 gives no ratio.
    assert (block["credits"], block["points_per_credit"]) == (0.0, None)


def test_a_player_with_no_game_played_has_only_his_price_and_no_chart(season, monkeypatch, tmp_path):
    season.lines = [game_line(LONATI, "LONATI, ACHILLE", "VIR", 1, minutes=0.0)]
    with_prices(monkeypatch, tmp_path / "in", {LONATI: 3.4})

    assert test_site_data.run(tmp_path / "out") == 0

    out = tmp_path / "out"
    assert fantasy(out, LONATI) == {
        "average": None, "last3": None, "last5": None, "last10": None, "best": None,
        "credits": 3.4, "points_per_credit": None, "chart": [],
    }
    assert player_file(out, slugs(out)[LONATI])["games"] == []


def test_the_chart_is_the_last_12_played_or_missed_games_in_round_order(season, monkeypatch, tmp_path):
    # Rounds 4 and 9: not in the squad. Round 6: in the squad, no minutes. Round 13 is listed
    # before round 12, as the feed may give lines in any order.
    rounds = [1, 2, 3, 5, 7, 8, 10, 11, 13, 12, 14, 15]
    season.lines = [abass(r, pir=float(r)) for r in rounds] + [abass(6, minutes=0.0, pir=0.0)]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 10.0})

    assert test_site_data.run(tmp_path / "out") == 0

    chart = fantasy(tmp_path / "out")["chart"]
    missed = {4, 6, 9}
    assert [p["round"] for p in chart] == list(range(4, 16))
    for point in chart:
        r = point["round"]
        if r in missed:
            assert point == {"round": r, "missed": True, "fantasy_points": None, "won": None}
        else:
            assert point == {
                "round": r, "missed": False,
                "fantasy_points": pytest.approx(points(float(r), won("VIR", r))), "won": won("VIR", r),
            }


def test_missed_games_count_from_his_first_game_for_his_current_club_and_never_in_a_played_round(
    season, monkeypatch, tmp_path
):
    # Rounds 1 to 5 for Olympiacos; VIR's rounds 1 to 5 are before he joined, and so is round 6,
    # which he sat out between clubs. From round 7 he plays for VIR, except round 9, which he
    # plays for Olympiacos (a played round, so VIR's round-9 game is no missed game), and round
    # 11, which he misses.
    season.lines = (
        [abass(r, club="OLY", pir=10.0) for r in range(1, 6)]
        + [abass(r, pir=10.0) for r in (7, 8, 10, 12, 13, 14, 15)]
        + [abass(9, club="OLY", pir=10.0)]
    )
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 10.0})

    assert test_site_data.run(tmp_path / "out") == 0

    chart = fantasy(tmp_path / "out")["chart"]
    assert [(p["round"], p["missed"]) for p in chart] == [
        (3, False), (4, False), (5, False), (7, False), (8, False), (9, False), (10, False),
        (11, True), (12, False), (13, False), (14, False), (15, False),
    ]
    assert [p["won"] for p in chart if p["round"] in (3, 9)] == [won("OLY", 3), won("OLY", 9)]


def test_the_games_block_lists_each_game_played_newest_first_with_its_box_score(season, monkeypatch, tmp_path):
    season.lines = [
        abass(1, minutes=18.5, pir=7.0, points=6.0, rebounds=3.0, assists=1.0, steals=2.0, blocks=0.0,
              started=True, turnovers=2.0, fouls_committed=3.0, fouls_drawn=4.0, three_points_made=2.0, plus_minus=-6.0),
        abass(2, minutes=0.0),
        abass(3, minutes=31.25, pir=-2.0, points=2.0, rebounds=1.0, assists=0.0, steals=0.0, blocks=1.0,
              started=False, turnovers=0.0, fouls_committed=5.0, fouls_drawn=0.0, three_points_made=0.0, plus_minus=0.0),
        abass(4, club="OLY", minutes=12.0, pir=9.0, points=8.0, rebounds=2.0, assists=3.0, steals=1.0, blocks=2.0,
              started=True, turnovers=1.0, fouls_committed=1.0, fouls_drawn=2.0, three_points_made=1.0, plus_minus=None),
    ]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 10.0})

    assert test_site_data.run(tmp_path / "out") == 0

    out = tmp_path / "out"
    games = player_file(out, slugs(out)[ABASS])["games"]
    assert all(list(g) == GAME for g in games)
    # Fantasy points are PIR, plus a tenth of its size when his club won; unrounded, as the block's other numbers.
    fpt = lambda pir, club, rnd: pir + abs(pir) * 0.1 if won(club, rnd) else pir  # noqa: E731
    assert won("OLY", 4) != won("VIR", 1)
    assert games == [
        {"round": 4, "opponent": "IST", "home": True, "minutes": 12.0, "pir": 9.0, "points": 8.0,
         "rebounds": 2.0, "assists": 3.0, "steals": 1.0, "blocks": 2.0,
         "fantasy_points": pytest.approx(fpt(9.0, "OLY", 4)), "fantasy_points_computed": True, "won": won("OLY", 4), "started": True,
         "turnovers": 1.0, "fouls": 1.0, "fouls_drawn": 2.0, "three_made": 1.0, "plus_minus": None},
        {"round": 3, "opponent": "OLY", "home": True, "minutes": 31.25, "pir": -2.0, "points": 2.0,
         "rebounds": 1.0, "assists": 0.0, "steals": 0.0, "blocks": 1.0,
         "fantasy_points": pytest.approx(fpt(-2.0, "VIR", 3)), "fantasy_points_computed": True, "won": won("VIR", 3), "started": False,
         "turnovers": 0.0, "fouls": 5.0, "fouls_drawn": 0.0, "three_made": 0.0, "plus_minus": 0.0},
        {"round": 1, "opponent": "ULK", "home": False, "minutes": 18.5, "pir": 7.0, "points": 6.0,
         "rebounds": 3.0, "assists": 1.0, "steals": 2.0, "blocks": 0.0,
         "fantasy_points": pytest.approx(fpt(7.0, "VIR", 1)), "fantasy_points_computed": True, "won": won("VIR", 1), "started": True,
         "turnovers": 2.0, "fouls": 3.0, "fouls_drawn": 4.0, "three_made": 2.0, "plus_minus": -6.0},
    ]


def test_every_player_file_with_the_new_blocks_passes_the_schema(season, monkeypatch, tmp_path):
    season.lines = [abass(r, pir=12.0) for r in range(1, 5)] + [abass(5, minutes=0.0)]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 10.0})

    assert test_site_data.run(tmp_path / "out") == 0

    for path in (tmp_path / "out" / "players").iterdir():
        doc = json.loads(path.read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert list(doc)[:5] == ["code", "profile", "fantasy_points", "price", "games"]


@pytest.mark.parametrize(
    "where, edit",
    [
        ("fantasy_points", lambda b: b.update(extra=1)),
        ("fantasy_points", lambda b: b["chart"].append({"round": 1, "missed": False})),
        ("games", lambda b: b.append({"round": 1})),
        ("games", lambda b: b.append(dict.fromkeys(GAME, 1) | {"opponent": "IST", "home": True, "won": True,
                                                            "started": True, "plus_minus": "n/a"})),
        ("games", lambda b: b.append({k: v for k, v in (dict.fromkeys(GAME, 1) | {"opponent": "IST", "home": True,
                                                         "won": True, "started": True}).items() if k != "fouls"})),
    ],
)
def test_the_new_blocks_are_strict(where, edit):
    doc = {
        "code": "003527",
        "profile": {k: None for k in SCHEMA["properties"]["profile"]["required"]}
        | {"surname": "Abass", "games": 0},
        "fantasy_points": {k: None for k in FANTASY_POINTS} | {"chart": []},
        "price": {"current": None, "season_change": None, "highest": None, "lowest": None, "rounds": []},
        "games": [],
        **{
            name: dict.fromkeys(SCHEMA["properties"][name]["required"])
            for name in ("minutes_trend", "consistency", "shooting")
        },
        "splits": {
            s: {"games": 0, "pir": None, "points": None, "fantasy_points": None}
            for s in ("home", "away", "wins", "losses", "starter", "bench", "top_half", "bottom_half")
        },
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
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc[where])
    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))


def test_the_committed_sample_agrees_with_its_all_players_rows():
    sample = test_site_data.REPO / "web" / "sample-data"
    players = json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]
    rows = {r["code"]: r for r in json.loads((sample / "all-players.json").read_text(encoding="utf-8"))["players"]}
    charted = 0
    for listed in players:
        doc = json.loads((sample / "players" / f"{listed['slug']}.json").read_text(encoding="utf-8"))
        block, listed_row = doc["fantasy_points"], rows.get(listed["code"])
        if listed_row is None:
            assert (block["average"], block["chart"], doc["games"]) == (None, [], [])
            continue
        assert [block[k] for k in ("average", "last3", "last5", "points_per_credit")] == [
            listed_row[k] for k in ("fantasy_points", "last3", "last5", "points_per_credit")
        ]
        assert len(doc["games"]) == listed_row["games"]
        charted += bool(block["chart"])
    assert charted > 100
