"""``status.json`` tells the hourly check what the live site already has.

The four fields after the status bar's: when the data was built, when the injury press pages in use
were downloaded, which played games have box-score lines, and the highest round with prices; then
the day the prices were read, which the "Prices as of" lines show. The
command runs on the captured season feed as in ``test_site_data``; the press pages are served
locally, through the package's own download folder where a test needs real download times.
Nothing reaches the network.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone

import jsonschema
import pytest

import test_site_data
from elfantasy import config, http, injury_list, overrides, prices
from test_injury_list import REPORT
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_injuries import DOWNLOADED, EMPTY_SPHERE, sources  # noqa: F401  (fixtures)

SCHEMA = json.loads((test_site_data.SCHEMAS / "status.schema.json").read_text(encoding="utf-8"))
#: The package's own page readers, kept before the ``sources`` fixture replaces them.
REAL_FETCH = {"report": injury_list.fetch_report, "sphere": injury_list.fetch_sphere}
REFRESH_FIELDS = ["built_at", "injuries_updated_at", "games_with_stats", "price_round"]


def status(tmp_path) -> dict:
    assert test_site_data.run(tmp_path / "out") == 0
    return test_site_data.read(tmp_path / "out", "status")


def keep(url: str, body: str, saved: datetime) -> None:
    """Put ``body`` in the download folder as the copy of ``url`` downloaded at ``saved``."""
    path = http._cache_path(url, None, ".html")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8")
    os.utime(path, (saved.timestamp(), saved.timestamp()))


def test_the_four_fields_follow_the_status_bars_and_pass_the_schema(league, sources, tmp_path):
    doc = status(tmp_path)

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert list(doc)[-5:-1] == REFRESH_FIELDS
    assert doc["built_at"] == test_site_data.read(tmp_path / "out", "meta")["generated_at"]


def test_injuries_are_dated_by_the_newest_download_among_the_press_pages_read(league, sources, tmp_path):
    sources["report"] = (REPORT, datetime(2026, 12, 4, 6, 10, 5, tzinfo=timezone.utc))
    sources["sphere"] = (EMPTY_SPHERE, datetime(2026, 12, 4, 7, 2, 0, tzinfo=timezone.utc))

    assert status(tmp_path)["injuries_updated_at"] == "2026-12-04T07:02:00Z"


def test_a_press_page_not_read_does_not_date_the_injuries(league, sources, tmp_path):
    sources["report"] = (REPORT, datetime(2026, 12, 4, 6, 10, 5, tzinfo=timezone.utc))
    sources["sphere"] = RuntimeError("refused")

    assert status(tmp_path)["injuries_updated_at"] == "2026-12-04T06:10:05Z"


def test_a_downloaded_page_with_no_readable_rows_is_a_source_not_read(league, sources, tmp_path):
    sources["report"] = ("<html><body>nothing here</body></html>", datetime(2026, 12, 4, 7, 30, tzinfo=timezone.utc))
    sources["sphere"] = (EMPTY_SPHERE, datetime(2026, 12, 4, 6, 0, tzinfo=timezone.utc))

    assert status(tmp_path)["injuries_updated_at"] == "2026-12-04T06:00:00Z"


def test_the_manual_file_and_the_fantasy_flags_never_date_the_injuries(league, sources, tmp_path):
    sources["manual"].write_text(json.dumps({"injuries": [{
        "player": "Shane Hunter", "club": "TEL", "status": "out", "round": "Round 16",
        "until": "2099-01-01", "source": "x", "source_url": "https://example.org/h", "checked": "2026-12-01",
    }]}), encoding="utf-8")
    sources["report"] = RuntimeError("down")
    sources["sphere"] = RuntimeError("down")

    assert status(tmp_path)["injuries_updated_at"] is None


def test_kept_copies_carry_their_own_download_times_over(league, sources, tmp_path, monkeypatch):
    # The real readers, answered from the download folder: a build that does not refresh injuries.
    monkeypatch.setattr(injury_list, "fetch_report", REAL_FETCH["report"])
    monkeypatch.setattr(injury_list, "fetch_sphere", REAL_FETCH["sphere"])
    monkeypatch.setenv(http.ANY_AGE_SETTING, "1")
    keep(config.BASKETNEWS_INJURY_URL, REPORT, datetime(2026, 12, 3, 6, 40, 1, tzinfo=timezone.utc))
    keep(config.BASKETBALLSPHERE_INJURY_URL, EMPTY_SPHERE, datetime(2026, 12, 2, 18, 0, tzinfo=timezone.utc))

    assert status(tmp_path)["injuries_updated_at"] == "2026-12-03T06:40:01Z"


def test_games_with_stats_are_the_played_games_with_box_score_lines_sorted(league, sources, tmp_path):
    played = [g for g in league.feed["games"]["data"] if g["played"]]
    unplayed = next(g for g in league.feed["games"]["data"] if not g["played"])
    with_lines = [played[3], played[0], played[7]]
    league.lines = [
        test_site_data.line("003469", "SOMEONE, A", "MAD", g["gameCode"], g["round"]) for g in [*with_lines, with_lines[0]]
    ] + [test_site_data.line("003469", "SOMEONE, A", "MAD", unplayed["gameCode"], unplayed["round"])]

    doc = status(tmp_path)

    assert doc["games_with_stats"] == sorted(f"E2026-{g['gameCode']}" for g in with_lines)


def test_the_price_round_is_the_highest_round_with_prices(league, sources, tmp_path, monkeypatch):
    history = tmp_path / "price-history.json"
    history.write_text(json.dumps({"1": {"11549": 10.0}, "15": {"11549": 10.4}, "9": {"11549": 9.8}}), encoding="utf-8")
    monkeypatch.setattr(prices, "HISTORY", history)

    assert status(tmp_path)["price_round"] == 15


def test_the_price_round_is_null_without_a_price_history(league, sources, tmp_path, monkeypatch):
    monkeypatch.setattr(prices, "HISTORY", tmp_path / "absent.json")

    assert status(tmp_path)["price_round"] is None


def positions_fetched(monkeypatch, tmp_path, fetched: str | None) -> None:
    """Point the command at a copy of ``fantasy-positions.json`` read on ``fetched``, or with no date."""
    doc = json.loads(overrides.FANTASY.read_text(encoding="utf-8"))
    doc.pop("fetched", None)
    if fetched is not None:
        doc["fetched"] = fetched
    path = tmp_path / "fantasy-positions.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    monkeypatch.setattr(overrides, "FANTASY", path)


def test_prices_are_dated_by_the_day_the_price_list_was_read(league, sources, tmp_path, monkeypatch):
    positions_fetched(monkeypatch, tmp_path, "2026-11-26")

    doc = status(tmp_path)

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc["prices_as_of"] == "2026-11-26"
    assert list(doc)[-1] == "prices_as_of"


def test_prices_are_undated_when_the_price_list_has_no_date(league, sources, tmp_path, monkeypatch):
    positions_fetched(monkeypatch, tmp_path, None)

    doc = status(tmp_path)

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc["prices_as_of"] is None


@pytest.mark.parametrize(
    "field, value, where",
    [
        ("built_at", "2026-12-04 06:00", "$.built_at"),
        ("injuries_updated_at", "yesterday", "$.injuries_updated_at"),
        ("games_with_stats", ["141"], "$.games_with_stats[0]"),
        ("price_round", "15", "$.price_round"),
        ("prices_as_of", "26 Nov 2026", "$.prices_as_of"),
        ("prices_as_of", "2026-11-26T06:00:00Z", "$.prices_as_of"),
    ],
)
def test_the_schema_refuses_a_malformed_refresh_field(league, sources, tmp_path, field, value, where):
    doc = status(tmp_path)
    doc[field] = value

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert [e.json_path for e in errors] == [where]


@pytest.mark.parametrize("field", [*REFRESH_FIELDS, "prices_as_of"])
def test_the_schema_requires_each_refresh_field(league, sources, tmp_path, field):
    doc = status(tmp_path)
    doc.pop(field)

    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))


def test_the_committed_sample_status_carries_the_four_fields_and_the_prices_date():
    sample = json.loads((test_site_data.REPO / "web" / "sample-data" / "status.json").read_text(encoding="utf-8"))
    meta = json.loads((test_site_data.REPO / "web" / "sample-data" / "meta.json").read_text(encoding="utf-8"))
    games = json.loads((test_site_data.REPO / "web" / "sample-data" / "games.json").read_text(encoding="utf-8"))

    jsonschema.Draft202012Validator(SCHEMA).validate(sample)
    assert list(sample)[-5:] == [*REFRESH_FIELDS, "prices_as_of"]
    assert sample["built_at"] == meta["generated_at"]
    played = {g["id"] for g in games["games"] if g["played"]}
    assert set(sample["games_with_stats"]) <= played
    assert sample["games_with_stats"] == sorted(sample["games_with_stats"])
