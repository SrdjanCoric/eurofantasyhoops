"""``players/<slug>.json``: one file per player in ``players.json``, holding his ``profile`` block.

The command is run on the captured season feed through the package's own readers, as in
``test_site_data``; box-score lines and fantasy prices are the test's own. Nothing reaches the
network.
"""

from __future__ import annotations

import copy
import json
from datetime import date

import jsonschema
import pytest

import test_site_data
from elfantasy import site_data
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI, played, with_prices
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "player.schema.json").read_text(encoding="utf-8"))
PROFILE = ["first_names", "surname", "age", "height_cm", "weight_kg", "country", "games", "pir", "points",
           "rebounds", "assists", "minutes", "credits"]
AVERAGES = ["pir", "points", "rebounds", "assists", "minutes"]
#: A player the box scores have and no roster lists.
MIROTIC = "000796"


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def player_file(out, slug: str) -> dict:
    return json.loads((out / "players" / f"{slug}.json").read_text(encoding="utf-8"))


def slugs(out) -> dict[str, str]:
    return {p["code"]: p["slug"] for p in test_site_data.read(out, "players")["players"]}


def age_on(born: date, today: date) -> int:
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def test_every_player_in_players_json_gets_a_file_that_passes_the_schema_and_no_one_else(
    season, monkeypatch, tmp_path
):
    season.lines = [played(ABASS, "ABASS, AWUDU", "VIR", r) for r in range(1, 4)]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 5.0})
    before = snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert snapshot(test_site_data.REPO) == before
    out = tmp_path / "out"
    by_code = slugs(out)
    assert sorted(p.name for p in (out / "players").iterdir()) == sorted(f"{s}.json" for s in by_code.values())
    for code, slug in by_code.items():
        doc = player_file(out, slug)
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert list(doc)[:2] == ["code", "profile"]
        assert doc["code"] == code
        assert list(doc["profile"]) == PROFILE


def test_the_profile_takes_each_value_from_its_source(season, monkeypatch, tmp_path):
    season.lines = [
        played(ABASS, "ABASS, AWUDU", "VIR", 1, pir=10.0, points=8.0, rebounds=4.0, assists=1.0, minutes=20.0),
        played(ABASS, "ABASS, AWUDU", "VIR", 2, pir=13.0, points=11.0, rebounds=3.0, assists=2.0, minutes=25.0),
        played(ABASS, "ABASS, AWUDU", "VIR", 3, pir=12.0, points=9.0, rebounds=6.0, assists=0.0, minutes=24.0),
        # In the squad, not on court: not a game played.
        played(ABASS, "ABASS, AWUDU", "VIR", 4, pir=0.0, points=0.0, rebounds=0.0, assists=0.0, minutes=0.0),
    ]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 15.1})

    assert test_site_data.run(tmp_path / "out") == 0

    out = tmp_path / "out"
    profile = player_file(out, slugs(out)[ABASS])["profile"]
    assert profile == {
        "first_names": "Awudu",
        "surname": "Abass",
        "age": age_on(date(1993, 1, 27), date.today()),
        "height_cm": 200,
        "weight_kg": 100,
        "country": "Italy",
        "games": 3,
        "pir": pytest.approx(35 / 3),
        "points": pytest.approx(28 / 3),
        "rebounds": pytest.approx(13 / 3),
        "assists": pytest.approx(1.0),
        "minutes": pytest.approx(23.0),
        "credits": 15.1,
    }
    row = next(r for r in test_site_data.read(out, "all-players")["players"] if r["code"] == ABASS)
    assert [profile[k] for k in ["games", *AVERAGES, "credits"]] == [
        row[k] for k in ["games", *AVERAGES, "credits"]
    ]


def test_a_player_with_no_games_has_0_games_and_null_averages_and_no_price_is_null(
    season, monkeypatch, tmp_path
):
    season.lines = [played(LONATI, "LONATI, ACHILLE", "VIR", 1, minutes=0.0)]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 5.0})

    assert test_site_data.run(tmp_path / "out") == 0

    out = tmp_path / "out"
    lonati = player_file(out, slugs(out)[LONATI])["profile"]
    assert lonati["games"] == 0
    assert [lonati[k] for k in [*AVERAGES, "credits"]] == [None] * 6
    assert player_file(out, slugs(out)[ABASS])["profile"]["credits"] == 5.0


def test_bio_values_the_feed_does_not_have_are_null_never_0(season, monkeypatch, tmp_path):
    person = season.rows("people", ABASS)[0]["person"]
    person.update(birthDate=None, height=0, weight=0, country=None)
    season.lines = [played(MIROTIC, "MIROTIC, NIKOLA", "VIR", 1)]
    with_prices(monkeypatch, tmp_path / "in", {})

    assert test_site_data.run(tmp_path / "out") == 0

    out = tmp_path / "out"
    bio = ["age", "height_cm", "weight_kg", "country"]
    abass = player_file(out, slugs(out)[ABASS])["profile"]
    assert [abass[k] for k in bio] == [None] * 4
    # On no roster, so the feed has no bio for him at all.
    mirotic = player_file(out, slugs(out)[MIROTIC])["profile"]
    assert [mirotic[k] for k in bio] == [None] * 4
    assert (mirotic["first_names"], mirotic["surname"], mirotic["games"]) == ("Nikola", "Mirotic", 1)


@pytest.mark.parametrize(
    "spelling, first_names, surname",
    [
        ("WRIGHT IV, MCKINLEY", "McKinley", "Wright IV"),
        ("FODZO DADA, MARC-OWEN", "Marc-Owen", "Fodzo Dada"),
        ("BRISSETT, O'SHAE J", "O'Shae J", "Brissett"),
        ("NIKOLA MIROTIC", "Nikola", "Mirotic"),
        ("NENE", None, "Nene"),
    ],
)
def test_the_card_name_is_split_into_first_names_and_the_players_json_surname(
    season, monkeypatch, tmp_path, spelling, first_names, surname
):
    season.rows("people", ABASS)[0]["person"]["name"] = spelling
    with_prices(monkeypatch, tmp_path / "in", {})

    assert test_site_data.run(tmp_path / "out") == 0

    out = tmp_path / "out"
    listed = next(p for p in test_site_data.read(out, "players")["players"] if p["code"] == ABASS)
    profile = player_file(out, listed["slug"])["profile"]
    assert (profile["first_names"], profile["surname"]) == (first_names, surname)
    assert profile["surname"] == listed["surname"]


def test_a_per_player_file_that_breaks_the_schema_stops_the_export_naming_the_file(season, tmp_path):
    files = {"players/edwin-jackson.json": {"code": "000229", "profile": {"games": "three"}}}
    with pytest.raises(site_data.Refusal) as refusal:
        site_data.check({**_valid_shared_files(season, tmp_path), **files})
    assert refusal.value.problems
    assert all(p.startswith("players/edwin-jackson.json") for p in refusal.value.problems)


def _valid_shared_files(season, tmp_path) -> dict[str, dict]:
    """The files a real run writes, read back from its output folder."""
    out = tmp_path / "good"
    assert test_site_data.run(out) == 0
    return {
        p.relative_to(out).as_posix(): json.loads(p.read_text(encoding="utf-8"))
        for p in out.rglob("*.json")
    }


def test_the_committed_sample_has_one_file_per_sample_player_agreeing_with_its_all_players_row():
    sample = test_site_data.REPO / "web" / "sample-data"
    players = json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]
    rows = {r["code"]: r for r in json.loads((sample / "all-players.json").read_text(encoding="utf-8"))["players"]}

    assert sorted(p.name for p in (sample / "players").iterdir()) == sorted(f"{p['slug']}.json" for p in players)
    for listed in players:
        doc = json.loads((sample / "players" / f"{listed['slug']}.json").read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert doc["code"] == listed["code"] and doc["profile"]["surname"] == listed["surname"]
        row = rows.get(listed["code"])
        expected = [row[k] for k in ["games", *AVERAGES]] if row else [0, *[None] * 5]
        assert [doc["profile"][k] for k in ["games", *AVERAGES]] == expected
        if row:
            assert doc["profile"]["credits"] == row["credits"]
