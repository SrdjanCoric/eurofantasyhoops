"""``elfantasy site-data`` writes ``member/shots/<page slug>.json`` for every player page.

The command runs on the captured season feed as in ``test_site_data``. Shot records are built by
the shot reader itself from the captured scoring events of game 1 (``samples/points-E2026-0001.json``)
or, where a test needs a flag the sample lacks, from the reader's own ``Shot`` record. Nothing
reaches the network.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import analyze, identity, shot_zones, site_data
from elfantasy import shots as shot_reader
from elfantasy.models import Game
from elfantasy.shots import Shot
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)

SCHEMA = json.loads((test_site_data.SCHEMAS / "member" / "shots.schema.json").read_text(encoding="utf-8"))
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"
POINTS_SAMPLE = Path(__file__).parent / "samples" / "points-E2026-0001.json"
VALANCIUNAS = "000898"
ZERO_ROWS = [
    {"situation": "half_court", "baskets": 0, "points": 0},
    {"situation": "fast_break", "baskets": 0, "points": 0},
    {"situation": "second_chance", "baskets": 0, "points": 0},
    {"situation": "off_turnover", "baskets": 0, "points": 0},
]


@pytest.fixture(autouse=True)
def valanciunas(league):
    """Jonas Valanciunas, who shot in the captured game, is on no sample roster: one box-score line
    puts him in players.json."""
    league.lines = [test_site_data.line(VALANCIUNAS, "VALANCIUNAS, JONAS", "ZAL", 1, 1)]


def shot(code: str, *, made: bool, three: bool = False, x: int | None = 0, y: int | None = 100,
         fast_break: bool = False, second_chance: bool = False, off_turnover: bool = False,
         team: str = "ZAL", game_code: int = 1) -> Shot:
    return Shot(
        player_code=code, team_code=team, game_code=game_code, round_number=1, made=made, three=three,
        x=x, y=None if x is None else y, fast_break=fast_break, second_chance=second_chance,
        off_turnover=off_turnover,
    )


def sample_game_shots() -> list[Shot]:
    """The captured scoring events of game 1, read by the shot reader."""
    rows = json.loads(POINTS_SAMPLE.read_text(encoding="utf-8"))["Rows"]
    game = Game(game_code=1, season="E2026", round_number=1, phase="RS", date=None,
                home_code="ZAL", away_code="X")
    return shot_reader._shots(game, rows)


def players(out: Path) -> list[dict]:
    return json.loads((out / "players.json").read_text(encoding="utf-8"))["players"]


def shots_file(out: Path, slug: str) -> dict:
    return json.loads((out / "member" / "shots" / f"{slug}.json").read_text(encoding="utf-8"))


def slug_of(out: Path, code: str) -> str:
    return next(p["slug"] for p in players(out) if p["code"] == code)


# --- One file per player page ---------------------------------------------------------


def test_every_player_page_gets_a_shots_file_that_passes_the_schema(league, tmp_path):
    league.shots = sample_game_shots()

    assert test_site_data.run(tmp_path) == 0

    folder = tmp_path / "member" / "shots"
    assert sorted(p.name for p in folder.iterdir()) == sorted(f"{p['slug']}.json" for p in players(tmp_path))
    for path in folder.iterdir():
        jsonschema.Draft202012Validator(SCHEMA).validate(json.loads(path.read_text(encoding="utf-8")))


def test_a_file_holds_every_placed_attempt_of_the_player_from_the_real_feed_in_feed_order(league, tmp_path):
    read = sample_game_shots()
    league.shots = read
    rows = json.loads(POINTS_SAMPLE.read_text(encoding="utf-8"))["Rows"]
    his_rows = [
        r for r in rows
        if r["ID_PLAYER"].strip() == f"P{VALANCIUNAS}" and r["ID_ACTION"].strip() in shot_reader.FIELD_GOALS
    ]

    assert test_site_data.run(tmp_path) == 0
    doc = shots_file(tmp_path, slug_of(tmp_path, VALANCIUNAS))

    assert doc["code"] == VALANCIUNAS and doc["season"] == "E2026"
    assert doc["shots"] == [
        {"x": r["COORD_X"], "y": r["COORD_Y"], "made": r["ID_ACTION"].strip()[-1] == "M",
         "three": r["ID_ACTION"].strip()[0] == "3"}
        for r in his_rows if r["ZONE"].strip()
    ]
    assert doc["unplaced"] == [
        {"made": r["ID_ACTION"].strip()[-1] == "M", "three": r["ID_ACTION"].strip()[0] == "3"}
        for r in his_rows if not r["ZONE"].strip()
    ]
    assert len(doc["shots"]) > 5


def test_attempts_for_any_club_count_and_attempts_without_a_position_are_kept_apart(league, tmp_path):
    league.shots = [
        shot(VALANCIUNAS, made=True, x=-120, y=40, team="ZAL", game_code=1),
        shot(VALANCIUNAS, made=False, x=None, team="ZAL", game_code=1),
        shot(VALANCIUNAS, made=False, three=True, x=600, y=300, team="MAD", game_code=9),
        shot("000796", made=True, x=0, y=0),
    ]

    assert test_site_data.run(tmp_path) == 0
    doc = shots_file(tmp_path, slug_of(tmp_path, VALANCIUNAS))

    assert doc["shots"] == [
        {"x": -120, "y": 40, "made": True, "three": False},
        {"x": 600, "y": 300, "made": False, "three": True},
    ]
    # TJ Shorts' missed two in game 135 has no court position: still one of his shots.
    assert doc["unplaced"] == [{"made": False, "three": False}]


def test_a_player_with_no_attempts_gets_empty_shots_and_four_zero_rows(league, tmp_path):
    league.shots = [shot(VALANCIUNAS, made=True)]

    assert test_site_data.run(tmp_path) == 0
    other = next(p for p in players(tmp_path) if p["code"] != VALANCIUNAS)
    doc = shots_file(tmp_path, other["slug"])

    zones = doc.pop("zones")
    assert doc == {"code": other["code"], "season": "E2026", "shots": [], "unplaced": [], "situations": ZERO_ROWS}
    assert (zones["total_shots"], zones["placed_shots"], zones["points_per_shot"]) == (0, 0, None)
    assert [z["zone"] for z in zones["by_zone"]] == list(shot_zones.ZONES)
    assert all(z["shots"] == 0 and z["points_per_shot"] is None for z in zones["by_zone"])
    # The league value still comes from everyone's attempts: his one made shot at the rim.
    assert zones["by_zone"][0]["league_points_per_shot"] == 2.0


# --- Points by situation --------------------------------------------------------------


def test_situation_rows_count_made_field_goals_by_their_flags(league, tmp_path):
    league.shots = [
        shot(VALANCIUNAS, made=True),                                         # half court, 2
        shot(VALANCIUNAS, made=True, three=True, x=None),                     # half court, 3, no position
        shot(VALANCIUNAS, made=True, fast_break=True, off_turnover=True),     # two rows, 2 each
        shot(VALANCIUNAS, made=True, three=True, second_chance=True),         # second chance, 3
        shot(VALANCIUNAS, made=False, fast_break=True),                       # a miss counts nowhere
        shot(VALANCIUNAS, made=False),
    ]

    assert test_site_data.run(tmp_path) == 0
    doc = shots_file(tmp_path, slug_of(tmp_path, VALANCIUNAS))

    assert doc["situations"] == [
        {"situation": "half_court", "baskets": 2, "points": 5},
        {"situation": "fast_break", "baskets": 1, "points": 2},
        {"situation": "second_chance", "baskets": 1, "points": 3},
        {"situation": "off_turnover", "baskets": 1, "points": 2},
    ]


def test_situation_rows_of_the_real_feed_count_every_unflagged_basket_as_half_court(league, tmp_path):
    read = sample_game_shots()
    league.shots = read
    mine = [s for s in read if s.player_code == VALANCIUNAS and s.made]

    assert test_site_data.run(tmp_path) == 0
    rows = shots_file(tmp_path, slug_of(tmp_path, VALANCIUNAS))["situations"]

    flagged = [s for s in mine if s.fast_break or s.second_chance or s.off_turnover]
    assert rows[0]["baskets"] == len(mine) - len(flagged)
    assert sum(r["baskets"] for r in rows) >= len(mine)


# --- Shot choice by zone ---------------------------------------------------------------


def test_every_file_carries_the_zones_block_of_its_player_from_the_real_feed(league, tmp_path):
    read = sample_game_shots()
    league.shots = read

    assert test_site_data.run(tmp_path) == 0

    expected = shot_zones.ShotZones(read)
    for player in players(tmp_path):
        doc = shots_file(tmp_path, player["slug"])
        zones = doc["zones"]
        assert zones == expected.block(player["code"])
        assert zones["placed_shots"] == len(doc["shots"])
        assert zones["total_shots"] == len(doc["shots"]) + len(doc["unplaced"])
        assert sum(z["shots"] for z in zones["by_zone"]) == zones["placed_shots"]
    his = shots_file(tmp_path, slug_of(tmp_path, VALANCIUNAS))["zones"]
    assert his["total_shots"] > 5
    assert sum(z["shots"] for z in his["by_zone"] if z["zone"] in ("at_the_rim", "paint")) > 0


def test_the_zones_block_counts_attempts_for_any_club_and_those_with_no_position(league, tmp_path):
    league.shots = [
        shot(VALANCIUNAS, made=True, x=0, y=50, team="ZAL", game_code=1),                  # rim, 2
        shot(VALANCIUNAS, made=True, three=True, x=600, y=300, team="MAD", game_code=9),   # three, 3
        shot(VALANCIUNAS, made=True, three=True, x=None),                                  # no zone, 3
        shot(VALANCIUNAS, made=False, x=0, y=440),                                         # mid-range
    ]

    assert test_site_data.run(tmp_path) == 0
    zones = shots_file(tmp_path, slug_of(tmp_path, VALANCIUNAS))["zones"]

    assert (zones["total_shots"], zones["placed_shots"], zones["points_per_shot"]) == (4, 3, 2.0)
    assert [(z["zone"], z["shots"], z["share"]) for z in zones["by_zone"]] == [
        ("at_the_rim", 1, 25.0), ("paint", 0, 0.0), ("mid_range", 1, 25.0), ("long_two", 0, 0.0), ("three", 1, 25.0),
    ]


def test_a_zones_block_that_breaks_the_schema_is_refused(league):
    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)
    files = site_data.build(
        state, identity.load_identity(), site_data.load_club_table(), now=datetime.now(timezone.utc),
        injuries=test_site_data.NO_INJURY_SOURCES, earlier=[], shots=[shot(VALANCIUNAS, made=True)],
    )
    slug = next(p["slug"] for p in files["players.json"]["players"] if p["code"] == VALANCIUNAS)
    name = f"member/shots/{slug}.json"
    files[name]["zones"]["by_zone"][0]["versus_league"] = "higher"

    with pytest.raises(site_data.Refusal) as refusal:
        site_data.check(files)

    assert any(p.startswith(f"{name} $.zones.by_zone[0].versus_league") for p in refusal.value.problems), refusal.value.problems


# --- The command ----------------------------------------------------------------------


def test_the_command_asks_the_shot_reader_for_this_season_with_the_cache_flag(league, monkeypatch, tmp_path):
    asked = []

    def fetch(season, games, *, ttl=None, **kwargs):
        asked.append((season, len(games), ttl))
        return []

    monkeypatch.setattr(shot_reader, "fetch", fetch)

    assert test_site_data.run(tmp_path / "one") == 0
    assert test_site_data.run(tmp_path / "two", "--no-cache") == 0

    games = len(json.loads((tmp_path / "one" / "games.json").read_text(encoding="utf-8"))["games"])
    assert asked == [("E2026", games, None), ("E2026", games, 0)]


def test_the_export_with_shots_changes_no_file_in_the_repository(league, tmp_path):
    league.shots = sample_game_shots()
    before = snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert snapshot(test_site_data.REPO) == before


def test_a_shots_file_that_breaks_the_schema_is_refused_naming_the_file_and_the_place(league):
    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)
    files = site_data.build(
        state, identity.load_identity(), site_data.load_club_table(), now=datetime.now(timezone.utc),
        injuries=test_site_data.NO_INJURY_SOURCES, earlier=[], shots=[shot(VALANCIUNAS, made=True)],
    )
    site_data.check(files)
    slug = next(p["slug"] for p in files["players.json"]["players"] if p["code"] == VALANCIUNAS)
    name = f"member/shots/{slug}.json"
    files[name]["shots"][0]["x"] = 1.5

    with pytest.raises(site_data.Refusal) as refusal:
        site_data.check(files)

    assert any(p.startswith(f"{name} $.shots[0].x") for p in refusal.value.problems), refusal.value.problems


# --- The committed sample data --------------------------------------------------------


def test_the_sample_data_holds_a_valid_shots_file_for_every_sample_player():
    folder = SAMPLE / "member" / "shots"
    sample_players = json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))["players"]

    assert sorted(p.name for p in folder.iterdir()) == sorted(f"{p['slug']}.json" for p in sample_players)
    threes = placed_threes = 0
    for player in sample_players:
        doc = json.loads((folder / f"{player['slug']}.json").read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert doc["code"] == player["code"]
        for s in doc["shots"]:
            if s["three"]:
                threes += 1
                placed_threes += s["x"] ** 2 + s["y"] ** 2 >= 650 ** 2
    assert threes > 1000
    assert placed_threes >= 0.99 * threes


def test_the_sample_data_zones_add_up_and_rank_only_zones_with_20_or_more_shots():
    folder = SAMPLE / "member" / "shots"
    ranked = 0
    for path in folder.iterdir():
        doc = json.loads(path.read_text(encoding="utf-8"))
        zones = doc["zones"]
        assert zones["placed_shots"] == len(doc["shots"])
        assert sum(z["shots"] for z in zones["by_zone"]) == zones["placed_shots"]
        for z in zones["by_zone"]:
            if z["shots"] < shot_zones.MIN_ATTEMPTS:
                assert (z["frequency_percentile"], z["payoff_percentile"]) == (None, None), path.name
            ranked += z["frequency_percentile"] is not None
    assert ranked > 100
