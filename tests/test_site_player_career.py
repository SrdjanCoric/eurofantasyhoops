"""``players/<slug>.json``: the ``career`` and ``opponents`` blocks of the player page.

The cards "Career season by season" and "Against each opponent". The command is run on the
captured season feed through the package's own readers, as in ``test_site_player_cards``. The
earlier seasons are built from the loader's own types (``earlier_seasons.EarlierSeason``), and one
test runs the real loader on the committed ``E2023`` samples. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json

import jsonschema
import pytest

import test_earlier_seasons
import test_site_data
import test_site_player_cards
from elfantasy import api, config, earlier_seasons
from elfantasy.models import Game
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI
from test_site_player_cards import block, run
from test_site_player_fantasy_points import abass, game_line, season  # noqa: F401  (fixture)
from test_site_player_profile import SCHEMA, player_file, slugs
from test_standings import SEASON_FEED

CAREER = ["first_season", "first_season_label", "seasons", "clubs", "totals", "average", "rows"]
TOTALS = ["games", "points", "rebounds", "assists"]
AVERAGE = ["minutes", "pir", "points", "rebounds", "assists"]
CAREER_ROW = ["season", "season_label", "current", "club", "club_name", "games", *AVERAGE]
OPPONENTS = ["season_labels", "rows"]
OPPONENT_ROW = ["club", "club_name", "next", "games", "minutes", "points", "rebounds", "assists", "max_pir", "pir"]

#: Virtus's first unplayed game in the captured season, round 16, is at home to Maccabi (TEL).
NEXT = "TEL"


def old(season: str, rnd: int, club: str, opponent: str, *, code: str = ABASS, **numbers: float):
    """His line in an earlier season's game; game codes are made from the round and the clubs."""
    game_code = rnd * 100 + sum(map(ord, club + opponent)) % 97
    line = test_site_data.line(code, "ABASS, AWUDU", club, game_code, rnd)
    line = dataclasses.replace(line, **({"opponent": opponent, "home": True, "minutes": 20.0} | numbers))
    return earlier_seasons.SeasonLine(**test_earlier_seasons.fields_of(line), season=season)


def earlier(season: str, lines: list, names: dict[str, str | None], missing: tuple[int, ...] = ()):
    """An earlier season holding ``lines``, with a played game for each, and its club list."""
    games = {
        line.game_code: Game(
            game_code=line.game_code, season=season, round_number=line.round_number, phase="RS", date=None,
            home_code=line.team_code, away_code=line.opponent, played=True, home_score=80, away_score=70,
        )
        for line in lines
    }
    games |= {
        code: Game(game_code=code, season=season, round_number=1, phase="RS", date=None,
                   home_code="BAR", away_code="MAD", played=True)
        for code in missing
    }
    return earlier_seasons.EarlierSeason(
        season=season,
        games=list(games.values()),
        clubs=[earlier_seasons.Club(code, name) for code, name in sorted(names.items())],
        lines=lines,
        missing=list(missing),
    )


def with_earlier(monkeypatch, *seasons) -> None:
    monkeypatch.setattr(earlier_seasons, "load", lambda: list(seasons))


def career(out, code: str = ABASS) -> dict:
    return block(out, "career", code)


def opponents(out, code: str = ABASS) -> dict:
    return block(out, "opponents", code)


def where(rows: list[dict]) -> list[tuple]:
    return [(r["season"], r["club"]) for r in rows]


# ---- career ----


def test_the_career_has_one_row_per_season_and_club_newest_first_with_averages_and_totals(
    season, monkeypatch, tmp_path
):
    with_earlier(
        monkeypatch,
        earlier("E2023", [], {"BAR": "FC Barcelona"}),
        earlier("E2024", [
            old("E2024", 1, "MCO", "BAR", pir=10.0, points=8.0, rebounds=4.0, assists=1.0, minutes=18.0),
            old("E2024", 2, "MCO", "MAD", pir=20.0, points=12.0, rebounds=6.0, assists=3.0, minutes=22.0),
        ], {"MCO": "AS Monaco", "BAR": "FC Barcelona", "MAD": "Real Madrid"}),
        earlier("E2025", [
            # He starts at Virtus and moves to Milan: Milan's row comes first.
            old("E2025", 1, "VIR", "BAR", pir=4.0, points=2.0, minutes=10.0),
            old("E2025", 2, "VIR", "MAD", pir=6.0, points=4.0, minutes=12.0),
            old("E2025", 3, "VIR", "PAN", minutes=0.0, pir=40.0),
            old("E2025", 5, "MIL", "BAR", pir=30.0, points=25.0, minutes=30.0),
            old("E2025", 6, "MIL", "PAN", pir=10.0, points=9.0, minutes=26.0),
        ], {"VIR": "Virtus", "MIL": "Milan", "BAR": "FC Barcelona", "MAD": "Real Madrid", "PAN": "Pana"}),
    )
    current = [
        abass(1, pir=16.0, points=14.0, rebounds=5.0, assists=2.0, minutes=24.0),
        abass(2, pir=18.0, points=10.0, rebounds=7.0, assists=0.0, minutes=26.0),
        abass(3, minutes=0.0, pir=50.0),
    ]
    out = run(season, monkeypatch, tmp_path, current)

    doc = career(out)
    assert list(doc) == CAREER
    assert (doc["first_season"], doc["first_season_label"]) == ("E2023", "2023-24")
    assert (doc["seasons"], doc["clubs"]) == (3, 3)
    assert where(doc["rows"]) == [("E2026", "VIR"), ("E2025", "MIL"), ("E2025", "VIR"), ("E2024", "MCO")]
    for row in doc["rows"]:
        assert list(row) == CAREER_ROW
    now, milan, virtus, monaco = doc["rows"]
    assert (now["season_label"], now["current"], now["club_name"], now["games"]) == ("2026-27", True, None, 2)
    assert (now["pir"], now["points"], now["rebounds"], now["assists"], now["minutes"]) == (17.0, 12.0, 6.0, 1.0, 25.0)
    assert (milan["season_label"], milan["current"], milan["games"], milan["pir"]) == ("2025-26", False, 2, 20.0)
    assert (virtus["games"], virtus["pir"], virtus["minutes"]) == (2, 5.0, 11.0)
    assert (monaco["season_label"], monaco["club_name"], monaco["points"]) == ("2024-25", "AS Monaco", 10.0)
    assert doc["totals"] == {"games": 8, "points": 84.0, "rebounds": 30.0, "assists": 10.0}
    pirs = [16.0, 18.0, 30.0, 10.0, 4.0, 6.0, 10.0, 20.0]
    minutes = [24.0, 26.0, 30.0, 26.0, 10.0, 12.0, 18.0, 22.0]
    assert list(doc["average"]) == AVERAGE
    # Totals over all games, not the mean of the rows.
    assert doc["average"]["pir"] == pytest.approx(sum(pirs) / 8)
    assert doc["average"]["minutes"] == pytest.approx(sum(minutes) / 8)
    assert doc["average"]["points"] == pytest.approx(84.0 / 8)
    jsonschema.Draft202012Validator(SCHEMA).validate(player_file(out, slugs(out)[ABASS]))


def test_a_player_with_games_only_this_season_gets_one_row_per_club_and_one_season(season, monkeypatch, tmp_path):
    with_earlier(monkeypatch, earlier("E2025", [], {}))
    out = run(season, monkeypatch, tmp_path, [abass(1, club="VIR"), abass(2, club="VIR"), abass(3, club="VIR")])

    doc = career(out)
    assert where(doc["rows"]) == [("E2026", "VIR")]
    assert (doc["seasons"], doc["clubs"], doc["totals"]["games"]) == (1, 1, 3)
    assert (doc["first_season"], doc["first_season_label"]) == ("E2025", "2025-26")


def test_a_player_with_no_game_in_any_loaded_season_has_empty_blocks(season, monkeypatch, tmp_path):
    with_earlier(monkeypatch, earlier("E2023", [], {}), earlier("E2024", [], {}), earlier("E2025", [], {}))
    out = run(season, monkeypatch, tmp_path, [
        abass(1), game_line(LONATI, "LONATI, ACHILLE", "VIR", 1, minutes=0.0),
    ])

    assert career(out, LONATI) == {
        "first_season": "E2023", "first_season_label": "2023-24", "seasons": 0, "clubs": 0,
        "totals": {"games": 0, "points": 0.0, "rebounds": 0.0, "assists": 0.0},
        "average": dict.fromkeys(AVERAGE), "rows": [],
    }
    assert opponents(out, LONATI) == {"season_labels": [], "rows": []}


def test_with_no_earlier_season_the_first_loaded_season_is_the_current_one(season, monkeypatch, tmp_path):
    with_earlier(monkeypatch)
    out = run(season, monkeypatch, tmp_path, [abass(1)])

    assert (career(out)["first_season"], career(out)["first_season_label"]) == ("E2026", "2026-27")


def test_a_played_game_with_no_box_score_is_not_counted(season, monkeypatch, tmp_path):
    lines = [old("E2025", 1, "VIR", "BAR"), old("E2025", 2, "VIR", "MAD")]
    with_earlier(monkeypatch, earlier("E2025", lines, {"VIR": "Virtus"}, missing=(999,)))
    out = run(season, monkeypatch, tmp_path, [abass(1)])

    assert career(out)["rows"][1]["games"] == 2
    assert career(out)["totals"]["games"] == 3


# ---- clubs of earlier seasons ----


def test_a_club_outside_this_season_carries_the_name_of_the_latest_loaded_season_it_played(
    season, monkeypatch, tmp_path
):
    with_earlier(
        monkeypatch,
        earlier("E2023", [old("E2023", 1, "MCO", "BER"), old("E2023", 2, "MCO", "MAD")],
                {"MCO": "Monaco Basket", "BER": "ALBA Berlin", "MAD": "Real Madrid"}),
        earlier("E2024", [old("E2024", 1, "MCO", "BAR"), old("E2024", 3, "BAR", "BER", code=LONATI)],
                {"MCO": "AS Monaco", "BAR": "FC Barcelona", "BER": None}),
        # Monaco is in this club list but played no game this season: its name here is not used.
        earlier("E2025", [old("E2025", 1, "MIL", "BAR")], {"MCO": "Old name", "MIL": "Milan", "BAR": "FC Barcelona"}),
    )
    out = run(season, monkeypatch, tmp_path, [abass(1)])

    rows = career(out)["rows"]
    assert [(r["club"], r["club_name"]) for r in rows] == [
        ("VIR", None), ("MIL", None), ("MCO", "AS Monaco"), ("MCO", "AS Monaco"),
    ]
    against = {r["club"]: r["club_name"] for r in opponents(out)["rows"]}
    # ALBA Berlin played last in 2024-25, whose list does not name it: its code stands in.
    assert against["BER"] == "BER"
    assert against["MAD"] is None and against["BAR"] is None


# ---- opponents ----


def opponent_lines() -> list:
    return [
        old("E2023", 1, "MCO", "BAR", points=10.0),
        old("E2023", 2, "MCO", "BAR", points=10.0),
        old("E2023", 3, "MCO", "BAR", points=10.0),
        old("E2024", 1, "MIL", "PAN", points=12.0, pir=9.0),
        old("E2024", 2, "MIL", "PAN", points=12.0, pir=15.0),
        old("E2024", 3, "MIL", "ZAL", points=12.0),
        old("E2024", 4, "MIL", "ZAL", points=12.0),
        old("E2024", 5, "MIL", "MAD", points=10.0),
        old("E2024", 6, "MIL", "MAD", points=10.0),
        old("E2024", 7, "MIL", "BER", points=11.0),
        old("E2024", 8, "MIL", "BER", points=13.0),
        old("E2024", 9, "MIL", NEXT, points=20.0, pir=25.0, minutes=24.0, rebounds=4.0, assists=1.0),
        old("E2024", 10, "MIL", "PAR", minutes=0.0),
    ]


def opponent_seasons(lines: list) -> list:
    names = {"MCO": "AS Monaco", "BER": "ALBA Berlin", "BAR": "FC Barcelona", "MIL": "Milan"}
    return [earlier(s, [l for l in lines if l.season == s], names) for s in ("E2023", "E2024", "E2025")]


def test_the_opponents_block_has_one_row_per_opponent_next_opponent_first_then_by_games_points_and_name(
    season, monkeypatch, tmp_path
):
    with_earlier(monkeypatch, *opponent_seasons(opponent_lines()))
    out = run(season, monkeypatch, tmp_path, [])

    doc = opponents(out)
    assert list(doc) == OPPONENTS
    # The seasons he played in, newest first; 2025-26 had no game for him.
    assert doc["season_labels"] == ["2024-25", "2023-24"]
    for row in doc["rows"]:
        assert list(row) == OPPONENT_ROW
    # Two games and 12.0 points each for ALBA Berlin, Panathinaikos and Zalgiris: by name A to Z.
    assert [r["club"] for r in doc["rows"]] == [NEXT, "BAR", "BER", "PAN", "ZAL", "MAD"]
    assert [r["next"] for r in doc["rows"]] == [True, False, False, False, False, False]
    first = doc["rows"][0]
    assert (first["games"], first["points"], first["max_pir"], first["pir"], first["minutes"]) == (1, 20.0, 25.0, 25.0, 24.0)
    pan = doc["rows"][3]
    assert (pan["games"], pan["pir"], pan["max_pir"]) == (2, 12.0, 15.0)
    jsonschema.Draft202012Validator(SCHEMA).validate(player_file(out, slugs(out)[ABASS]))


def test_no_row_is_the_next_opponent_when_he_never_played_them(season, monkeypatch, tmp_path):
    with_earlier(monkeypatch, *opponent_seasons([l for l in opponent_lines() if l.opponent != NEXT]))
    out = run(season, monkeypatch, tmp_path, [])

    rows = opponents(out)["rows"]
    assert [r["club"] for r in rows] == ["BAR", "BER", "PAN", "ZAL", "MAD"]
    assert not any(r["next"] for r in rows)


def test_no_row_is_the_next_opponent_when_his_club_has_no_game_left(season, monkeypatch, tmp_path):
    for game in season.feed["games"]["data"]:
        game["played"] = True
    with_earlier(monkeypatch, *opponent_seasons(opponent_lines()))
    out = run(season, monkeypatch, tmp_path, [])

    rows = opponents(out)["rows"]
    assert [r["club"] for r in rows] == ["BAR", "BER", "PAN", "ZAL", "MAD", NEXT]
    assert not any(r["next"] for r in rows)


# ---- the earlier seasons cannot be read ----


def test_when_the_earlier_seasons_cannot_be_read_nothing_is_written(season, monkeypatch, tmp_path, capsys):
    def fail():
        raise earlier_seasons.ScheduleUnreadable("The schedule of season E2024 could not be read: no network")

    monkeypatch.setattr(earlier_seasons, "load", fail)
    out = tmp_path / "out"

    printed = test_site_data.refused(out, capsys)

    assert "The schedule of season E2024 could not be read: no network" in printed


# ---- the real loader, end to end ----


def test_the_career_reads_the_earlier_seasons_through_the_real_loader(season, monkeypatch, tmp_path):
    """Edwin Jackson (ASVEL) sat out game 1 of 2023-24; here he played 20 minutes of it for 10 PIR."""
    box = json.loads(test_earlier_seasons.BOX_SCORE)
    jackson = next(e for e in box["road"]["players"] if e["player"]["person"]["code"] == "000229")
    jackson["stats"] |= {"timePlayed": 1200.0, "valuation": 10.0, "points": 8.0}
    clubs = json.loads(test_earlier_seasons.CLUBS)
    schedule = [copy.deepcopy(r) for r in test_earlier_seasons.SCHEDULE if r["gameCode"] == 1]
    served = api.get_json

    def get_json(url, params=None, **kwargs):
        if "/seasons/E2023/" not in url:
            return served(url, params, **kwargs)
        if (params or {}).get("offset"):
            return {"data": [], "total": 0}
        return {"data": schedule, "total": 1} if url.endswith("/games") else clubs

    def box_score(url, **kwargs):
        assert "/seasons/E2023/games/1/stats" in url
        return box

    monkeypatch.setattr(api, "get_json", get_json)
    monkeypatch.setattr(earlier_seasons, "get_json", box_score)
    monkeypatch.setattr(config, "FIRST_CAREER_SEASON", "E2023")
    out = run(season, monkeypatch, tmp_path, [])

    jackson_code = "000229"
    doc = career(out, jackson_code)
    assert [(r["season"], r["club"], r["games"], r["pir"]) for r in doc["rows"]] == [("E2023", "ASV", 1, 10.0)]
    assert opponents(out, jackson_code)["rows"][0]["club"] == "RED"
    assert opponents(out, jackson_code)["season_labels"] == ["2023-24"]


# ---- schema and the committed sample ----


def career_row() -> dict:
    return {
        "season": "E2025", "season_label": "2025-26", "current": False, "club": "VIR", "club_name": None,
        "games": 1, "minutes": 20.0, "pir": 10.0, "points": 8.0, "rebounds": 2.0, "assists": 1.0,
    }


def opponent_row() -> dict:
    return {
        "club": "BAR", "club_name": None, "next": False, "games": 1, "minutes": 20.0, "points": 8.0,
        "rebounds": 2.0, "assists": 1.0, "max_pir": 10.0, "pir": 10.0,
    }


@pytest.mark.parametrize(
    "where, edit",
    [
        ("career", lambda b: b.update(extra=1)),
        ("career", lambda b: b.pop("first_season_label")),
        ("career", lambda b: b["totals"].update(games=-1)),
        ("career", lambda b: b["average"].pop("pir")),
        ("career", lambda b: b["rows"].append(career_row() | {"games": 0})),
        ("career", lambda b: b["rows"].append(career_row() | {"pir": None})),
        ("career", lambda b: b["rows"].append({k: v for k, v in career_row().items() if k != "club_name"})),
        ("opponents", lambda b: b.update(extra=1)),
        ("opponents", lambda b: b["rows"].append(opponent_row() | {"next": None})),
        ("opponents", lambda b: b["rows"].append(opponent_row() | {"club_name": 1})),
        ("opponents", lambda b: b["rows"].append({k: v for k, v in opponent_row().items() if k != "max_pir"})),
    ],
)
def test_the_two_blocks_are_strict(where, edit):
    doc = test_site_player_cards.empty_doc()
    doc["career"]["rows"].append(career_row())
    doc["opponents"]["rows"].append(opponent_row())
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc[where])
    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))


def test_the_committed_sample_has_both_blocks_with_earlier_seasons_and_former_clubs():
    sample = test_site_data.REPO / "web" / "sample-data"
    players = json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]
    clubs = {c["code"] for c in json.loads((sample / "clubs.json").read_text(encoding="utf-8"))["clubs"]}
    several_seasons = former_clubs = 0
    for listed in players:
        doc = json.loads((sample / "players" / f"{listed['slug']}.json").read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert list(doc)[-2:] == ["career", "opponents"]
        assert doc["career"]["first_season_label"] == "2023-24"
        rows = doc["career"]["rows"] + doc["opponents"]["rows"]
        assert all((r["club_name"] is None) == (r["club"] in clubs) for r in rows)
        several_seasons += len({r["season"] for r in doc["career"]["rows"]}) >= 2
        former_clubs += any(r["club_name"] is not None for r in rows)
    assert several_seasons > 100
    assert former_clubs > 100
