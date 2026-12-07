"""``elfantasy due``: the hourly check that decides which refresh is due.

The rules are tested on :func:`due.decide` with fixtures and a site status built here; the command
is tested end to end on the captured season feed (``samples/E2026-games.json``) read through the
package's own fixture reader, and on status files the export writes, served by a fake
``requests.Session.request``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import requests

from elfantasy import api, cli, config, due, http, prices

SAMPLES = Path(__file__).parent / "samples"
REPO = Path(__file__).resolve().parents[1]
GAMES_FEED = json.loads((SAMPLES / "E2026-games.json").read_text(encoding="utf-8"))
SAMPLE_STATUS = REPO / "web" / "sample-data" / "status.json"
GAMES_URL = f"{config.API_BASE}/v2/competitions/{config.COMPETITION}/seasons/E2026/games"


def at(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def fx(code: int, rnd: int, tipoff: str | None, played: bool = False) -> due.Fixture:
    return due.Fixture(f"E2026-{code}", rnd, at(tipoff) if tipoff else None, played)


def site(updated: str | None = None, stats=(), price: int | None = None) -> due.SiteStatus:
    return due.SiteStatus(at(updated) if updated else None, frozenset(stats), price)


def decide(now: str, fixtures, status: due.SiteStatus | None = None) -> dict:
    return due.decide(at(now), fixtures, status or site())


# --- Injuries -------------------------------------------------------------------------------

#: Round 15 is played; round 16 starts at 17:45 UTC on 10 December, so T - 6h30 is 11:15 and
#: T - 2h30 is 15:15.
ROUNDS = [
    fx(141, 15, "2026-12-03T17:45:00Z", True),
    fx(142, 15, "2026-12-04T19:00:00Z", True),
    fx(151, 16, "2026-12-10T17:45:00Z"),
    fx(152, 16, "2026-12-10T19:45:00Z"),
    fx(153, 16, "2026-12-11T19:00:00Z"),
    fx(161, 17, "2026-12-17T17:45:00Z"),
]
PLAYED = {"E2026-141", "E2026-142"}


def injuries(now: str, updated: str | None = None, fixtures=ROUNDS) -> dict:
    return decide(now, fixtures, site(updated, PLAYED, 16))["injuries"]


@pytest.mark.parametrize(
    "now, updated, slot",
    [
        ("2026-12-08T06:00:00Z", None, "daily"),
        ("2026-12-08T08:59:59Z", "2026-12-08T05:59:59Z", "daily"),
        ("2026-12-08T07:17:00Z", "2026-12-07T06:30:00Z", "daily"),
        ("2026-12-08T05:59:59Z", None, None),
        ("2026-12-08T09:00:00Z", None, None),
        ("2026-12-08T07:17:00Z", "2026-12-08T06:00:00Z", None),
    ],
)
def test_the_daily_slot_is_due_between_6_and_9_utc_until_injuries_are_updated_after_6(now, updated, slot):
    result = injuries(now, updated)

    assert result["due"] is (slot is not None)
    assert result["slot"] == slot


@pytest.mark.parametrize(
    "now, updated, slot",
    [
        ("2026-12-10T11:15:00Z", "2026-12-10T07:00:00Z", "before-6h"),
        ("2026-12-10T11:47:00Z", "2026-12-10T07:00:00Z", "before-6h"),
        ("2026-12-10T15:14:59Z", None, "before-6h"),
        ("2026-12-10T11:14:59Z", "2026-12-10T07:00:00Z", None),
        ("2026-12-10T12:17:00Z", "2026-12-10T11:20:00Z", None),
        ("2026-12-10T15:15:00Z", "2026-12-10T11:20:00Z", "before-2h"),
        ("2026-12-10T17:44:59Z", "2026-12-10T11:20:00Z", "before-2h"),
        ("2026-12-10T16:17:00Z", "2026-12-10T15:20:00Z", None),
        ("2026-12-10T17:45:00Z", "2026-12-10T11:20:00Z", None),
    ],
)
def test_the_slots_before_a_round_open_half_an_hour_early_and_close_at_the_first_tipoff(now, updated, slot):
    result = injuries(now, updated)

    assert result["due"] is (slot is not None)
    assert result["slot"] == slot


def test_a_whole_slot_skipped_is_gone_and_the_2_hour_slot_still_runs():
    assert injuries("2026-12-10T16:47:00Z", "2026-12-09T07:00:00Z")["slot"] == "before-2h"


def test_the_first_slot_that_is_due_is_reported():
    early = [fx(151, 16, "2026-12-10T12:30:00Z")]

    result = injuries("2026-12-10T07:00:00Z", "2026-12-10T05:50:00Z", early)

    assert result == {"due": True, "slot": "daily", "reason": result["reason"]}
    assert injuries("2026-12-10T09:30:00Z", "2026-12-10T05:50:00Z", early)["slot"] == "before-6h"


def test_the_next_round_is_the_one_whose_first_tipoff_is_soonest_ahead_of_now():
    # Round 16 started yesterday (a game still to come does not make it next); round 17 is next.
    assert injuries("2026-12-17T12:00:00Z", "2026-12-16T07:00:00Z")["slot"] == "before-6h"
    assert injuries("2026-12-11T12:00:00Z", "2026-12-11T07:00:00Z")["due"] is False


def test_with_no_round_ahead_only_the_daily_slot_can_be_due():
    over = [fx(141, 38, "2027-04-15T18:05:00Z", True)]

    assert injuries("2027-04-20T07:17:00Z", "2027-04-19T07:00:00Z", over)["slot"] == "daily"
    assert injuries("2027-04-20T15:17:00Z", None, over)["due"] is False


def test_a_game_with_no_tipoff_does_not_set_a_rounds_start():
    undated = [fx(151, 16, None), fx(152, 16, "2026-12-10T17:45:00Z")]

    assert injuries("2026-12-10T12:17:00Z", "2026-12-10T07:00:00Z", undated)["slot"] == "before-6h"


def test_injuries_never_updated_are_treated_as_older_than_any_slot():
    assert injuries("2026-12-10T12:17:00Z", None)["slot"] == "before-6h"


# --- The injury check -----------------------------------------------------------------------


def check(now: str, fixtures=ROUNDS, updated: str | None = "now") -> dict:
    """The injury check at ``now``; by default the injuries were just updated, so no slot is due."""
    return decide(now, fixtures, site(now if updated == "now" else updated, PLAYED, 16))["injury_check"]


@pytest.mark.parametrize(
    "now, due_",
    [
        # 10 December has round 16's first games: every hour from 10:00 to 22:00 Belgrade (UTC+1).
        ("2026-12-10T09:17:00Z", True),
        ("2026-12-10T10:17:00Z", True),
        ("2026-12-10T14:17:00Z", True),
        ("2026-12-10T21:59:59Z", True),
        ("2026-12-10T08:59:59Z", False),
        ("2026-12-10T22:17:00Z", False),
        ("2026-12-10T23:17:00Z", False),
        # 8 December has no game: the even hours 10, 12, ... 22 only.
        ("2026-12-08T09:17:00Z", True),
        ("2026-12-08T10:17:00Z", False),
        ("2026-12-08T11:17:00Z", True),
        ("2026-12-08T20:17:00Z", False),
        ("2026-12-08T21:17:00Z", True),
        ("2026-12-08T08:17:00Z", False),
        ("2026-12-08T22:17:00Z", False),
    ],
)
def test_the_injury_check_runs_hourly_on_a_game_day_and_every_2_hours_otherwise_from_10_to_22_belgrade(now, due_):
    assert check(now)["due"] is due_


def test_in_summer_belgrade_time_is_utc_plus_2():
    summer = [fx(301, 33, "2027-04-15T18:00:00Z")]

    assert check("2027-04-15T08:17:00Z", summer)["due"] is True
    assert check("2027-04-15T07:17:00Z", summer)["due"] is False
    assert check("2027-04-14T09:17:00Z", summer)["due"] is False
    assert check("2027-04-14T10:17:00Z", summer)["due"] is True


def test_a_game_day_is_the_belgrade_date_of_a_tipoff():
    # 23:30 UTC on 10 December is 00:30 on 11 December in Belgrade.
    late = [fx(401, 16, "2026-12-10T23:30:00Z")]

    assert check("2026-12-11T10:17:00Z", late)["due"] is True
    assert check("2026-12-10T10:17:00Z", late)["due"] is False


def test_a_game_with_no_tipoff_makes_no_game_day():
    assert check("2026-12-08T10:17:00Z", [fx(501, 16, None)])["due"] is False


def test_no_injury_check_while_a_full_injury_refresh_is_due():
    # 15:17 UTC on 10 December is in round 16's 2-hour slot and injuries were last read at 07:00.
    result = decide("2026-12-10T15:17:00Z", ROUNDS, site("2026-12-10T07:00:00Z", PLAYED, 16))

    assert result["injuries"]["due"] is True
    assert result["injury_check"]["due"] is False
    assert "full injury refresh is due" in result["injury_check"]["reason"]


def test_the_injury_check_says_the_belgrade_time_the_day_and_the_rhythm():
    assert check("2026-12-10T13:17:00Z")["reason"] == (
        "An injury check is due: it is 14:17 Belgrade time on a game day, and the checks run every hour "
        "from 10:00 to 22:00.")
    assert check("2026-12-08T10:17:00Z")["reason"] == (
        "No injury check this hour: it is 11:17 Belgrade time on a day with no game, and the checks run "
        "every 2 hours from 10:00 to 22:00.")


# --- Stats ----------------------------------------------------------------------------------


def stats(now: str, fixtures, with_stats=(), status: due.SiteStatus | None = None) -> dict:
    return decide(now, fixtures, status or site("2026-12-10T07:00:00Z", with_stats, 16))["stats"]


def test_stats_are_due_for_played_games_of_a_complete_game_day_missing_from_the_site():
    day = [fx(151, 16, "2026-12-10T17:45:00Z", True), fx(152, 16, "2026-12-10T19:45:00Z", True),
           fx(153, 16, "2026-12-11T19:00:00Z")]

    result = stats("2026-12-10T22:17:00Z", day)

    assert result["due"] is True and result["games"] == ["E2026-151", "E2026-152"]
    assert stats("2026-12-10T22:17:00Z", day, {"E2026-151"})["games"] == ["E2026-152"]
    assert stats("2026-12-10T22:17:00Z", day, {"E2026-151", "E2026-152"}) == {
        "due": False, "games": [], "reason": stats("2026-12-10T22:17:00Z", day, {"E2026-151", "E2026-152"})["reason"]}


def test_a_game_in_progress_holds_its_game_day_open():
    day = [fx(151, 16, "2026-12-10T17:45:00Z", True), fx(152, 16, "2026-12-10T19:45:00Z")]

    result = stats("2026-12-10T21:17:00Z", day)

    assert result["due"] is False and result["games"] == []


def test_a_game_not_marked_played_4_hours_after_tipoff_stops_holding_its_day():
    day = [fx(151, 16, "2026-12-10T17:45:00Z", True), fx(152, 16, "2026-12-10T19:45:00Z")]

    assert stats("2026-12-10T23:45:00Z", day)["due"] is False
    assert stats("2026-12-10T23:45:01Z", day)["games"] == ["E2026-151"]


def test_a_game_day_finished_after_midnight_utc_is_the_day_of_its_tipoff():
    days = [fx(151, 16, "2026-12-10T20:30:00Z", True), fx(152, 16, "2026-12-11T18:00:00Z")]

    result = stats("2026-12-11T00:17:00Z", days)

    assert result["due"] is True and result["games"] == ["E2026-151"]


def test_a_played_game_with_no_tipoff_is_ignored():
    assert stats("2026-12-11T00:17:00Z", [fx(151, 16, None, True)])["due"] is False


def test_stats_due_for_more_than_a_day_are_tried_only_at_the_quiet_hours():
    # Due since the oldest listed game's tip-off plus 4 hours: 23:00 on 9 December.
    late = [fx(151, 16, "2026-12-09T19:00:00Z", True), fx(152, 16, "2026-12-10T19:00:00Z", True)]

    assert stats("2026-12-10T23:00:00Z", late)["due"] is True
    held = stats("2026-12-11T01:17:00Z", late)
    assert held["due"] is False and held["games"] == []
    assert stats("2026-12-11T06:17:00Z", late)["games"] == ["E2026-151", "E2026-152"]


# --- Credits --------------------------------------------------------------------------------

SEASON = [
    fx(141, 14, "2026-11-26T17:45:00Z", True),
    fx(142, 14, "2026-11-27T19:00:00Z", True),
    fx(143, 15, "2026-12-03T17:45:00Z", True),
    fx(144, 15, "2026-12-04T19:00:00Z", True),
    fx(151, 16, "2026-12-10T17:45:00Z"),
]


def credits(now: str, fixtures=SEASON, price: int | None = 15, status: due.SiteStatus | None = None) -> dict:
    return decide(now, fixtures, status or site("2026-12-05T07:00:00Z", [], price))["credits"]


def test_credits_are_due_after_a_fully_played_round_until_the_next_rounds_prices_are_on_the_site():
    assert credits("2026-12-05T07:17:00Z") == {
        "due": True, "round": 16, "reason": credits("2026-12-05T07:17:00Z")["reason"]}
    assert credits("2026-12-05T07:17:00Z", price=None)["round"] == 16
    assert credits("2026-12-05T07:17:00Z", price=16) == {
        "due": False, "round": None, "reason": credits("2026-12-05T07:17:00Z", price=16)["reason"]}


def test_a_round_with_a_game_still_to_play_is_not_fully_played():
    playing = [*SEASON[:3], fx(144, 15, "2026-12-04T19:00:00Z")]

    assert credits("2026-12-04T18:17:00Z", playing, price=15)["due"] is False
    assert credits("2026-12-04T18:17:00Z", playing, price=14)["round"] == 15


def test_a_game_moved_more_than_4_days_after_the_rounds_start_does_not_hold_the_round_open():
    postponed = [*SEASON, fx(145, 15, "2026-12-07T17:46:00Z")]
    inside = [*SEASON, fx(145, 15, "2026-12-07T17:45:00Z")]

    assert credits("2026-12-05T07:17:00Z", postponed)["round"] == 16
    assert credits("2026-12-05T06:17:00Z", inside, price=14)["round"] == 15


def test_a_called_off_game_keeps_its_round_from_counting_and_the_next_fully_played_round_takes_over():
    called_off = [*SEASON[:3], fx(144, 15, "2026-12-04T19:00:00Z"), fx(151, 16, "2026-12-10T17:45:00Z")]

    assert credits("2026-12-05T07:17:00Z", called_off, price=15)["due"] is False
    later = [*called_off[:-1], fx(151, 16, "2026-12-10T17:45:00Z", True), fx(161, 17, "2026-12-17T17:45:00Z")]
    assert credits("2026-12-11T07:17:00Z", later, price=16)["round"] == 17


def test_credits_are_not_due_after_the_last_round():
    assert credits("2026-12-05T07:17:00Z", SEASON[:4], price=15)["due"] is False


def test_credits_are_not_due_before_any_round_is_fully_played():
    assert credits("2026-11-26T20:17:00Z", [fx(141, 1, "2026-11-26T17:45:00Z")], price=None)["due"] is False


def test_credits_due_for_more_than_a_day_are_tried_only_at_the_quiet_hours():
    # Due since the last tip-off of round 15 plus 4 hours: 23:00 on 4 December.
    assert credits("2026-12-05T23:00:00Z")["due"] is True
    assert credits("2026-12-06T03:17:00Z")["due"] is False
    assert credits("2026-12-06T12:17:00Z")["round"] == 16


# --- The site status ------------------------------------------------------------------------


def test_a_status_file_written_by_the_export_is_read_for_its_four_fields(tmp_path):
    status = due.read_status(str(SAMPLE_STATUS))
    sample = json.loads(SAMPLE_STATUS.read_text(encoding="utf-8"))

    assert status.problem is None
    assert status.injuries_updated_at == at(sample["injuries_updated_at"])
    assert status.games_with_stats == frozenset(sample["games_with_stats"])
    assert status.price_round == sample["price_round"]


@pytest.mark.parametrize(
    "content, problem",
    [
        (None, "could not be read"),
        ("{not json", "not valid JSON"),
        ("[]", "$"),
        (lambda doc: doc.pop("games_with_stats"), "games_with_stats"),
        (lambda doc: doc.update(price_round="16"), "price_round"),
        (lambda doc: doc.update(injuries_updated_at="2026-12-05 07:41"), "injuries_updated_at"),
        (lambda doc: doc.update(built_at=None), "built_at"),
    ],
)
def test_a_status_that_cannot_be_read_or_is_not_valid_counts_as_empty_and_says_why(tmp_path, content, problem):
    path = tmp_path / "status.json"
    if isinstance(content, str):
        path.write_text(content, encoding="utf-8")
    elif content is not None:
        doc = json.loads(SAMPLE_STATUS.read_text(encoding="utf-8"))
        content(doc)
        path.write_text(json.dumps(doc), encoding="utf-8")

    status = due.read_status(str(path))

    assert (status.injuries_updated_at, status.games_with_stats, status.price_round) == (None, frozenset(), None)
    assert problem in status.problem


def test_only_the_four_fields_are_read():
    doc = json.loads(SAMPLE_STATUS.read_text(encoding="utf-8"))
    doc.update(leaders="anything", latest_round="x", run="rm -rf /")

    status = due.parse_status(json.dumps(doc))

    assert status.problem is None and status.price_round == doc["price_round"]


def test_a_null_injuries_time_is_never_updated():
    doc = json.loads(SAMPLE_STATUS.read_text(encoding="utf-8"))
    doc["injuries_updated_at"] = None

    assert due.parse_status(json.dumps(doc)).injuries_updated_at is None


def test_an_unreadable_status_still_keeps_to_the_slots_and_the_quiet_hours_and_says_so():
    unreadable = due.SiteStatus(problem="status.json could not be fetched: 404")
    season = [*SEASON, fx(152, 16, "2026-12-10T19:00:00Z")]

    result = due.decide(at("2026-12-08T13:17:00Z"), season, unreadable)

    assert result["injuries"]["due"] is False
    assert result["stats"]["due"] is False
    assert result["credits"]["due"] is False
    for part in ("injuries", "stats", "credits"):
        assert "status could not be read" in result[part]["reason"]
        assert "404" in result[part]["reason"]
    at_quiet = due.decide(at("2026-12-08T12:17:00Z"), season, unreadable)
    assert at_quiet["stats"]["games"] == ["E2026-141", "E2026-142", "E2026-143", "E2026-144"]
    assert at_quiet["credits"]["round"] == 16
    assert due.decide(at("2026-12-08T07:17:00Z"), season, unreadable)["injuries"]["slot"] == "daily"


def test_each_reason_is_one_plain_sentence():
    for now in ("2026-12-05T07:17:00Z", "2026-12-06T03:17:00Z", "2026-12-10T12:17:00Z", "2026-12-10T22:17:00Z"):
        for status in (site("2026-12-05T07:00:00Z", [], 15), due.SiteStatus(problem="it was gone")):
            for part in due.decide(at(now), SEASON, status).values():
                if isinstance(part, dict):
                    reason = part["reason"]
                    assert reason[0].isupper() and reason.endswith(".") and ". " not in reason[:-1], reason


# --- The command ----------------------------------------------------------------------------


class Site:
    """The league feed and the live site: each URL answers with its body, or raises its exception."""

    def __init__(self) -> None:
        self.feed = copy.deepcopy(GAMES_FEED)
        self.status: str | Exception = SAMPLE_STATUS.read_text(encoding="utf-8")
        self.feed_error: Exception | None = None
        self.asked: list[str] = []

    def request(self, method, url, params=None, **kwargs):
        self.asked.append(url)
        if url == GAMES_URL:
            if self.feed_error is not None:
                raise self.feed_error
            offset = (params or {}).get("offset", 0)
            body = json.dumps({**self.feed, "data": self.feed["data"][offset:offset + 500]})
        elif url == due.STATUS_ADDRESS:
            if isinstance(self.status, Exception):
                raise self.status
            body = self.status
        else:
            raise AssertionError(f"asked an unexpected address: {url}")
        response = requests.Response()
        response.status_code = 200
        response._content = body.encode()
        response.encoding = "utf-8"
        response.url = url
        return response


@pytest.fixture
def served(monkeypatch, tmp_path) -> Site:
    site_ = Site()
    monkeypatch.setattr(requests.Session, "request", site_.request)
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(http.time, "sleep", lambda seconds: None)
    monkeypatch.delenv(http.ANY_AGE_SETTING, raising=False)
    http._session = None
    return site_


def run_due(capsys, *flags: str) -> tuple[int, str, str]:
    code = cli.main(["due", *flags])
    printed = capsys.readouterr()
    return code, printed.out, printed.err


def test_the_command_prints_one_json_object_with_the_four_parts_and_exits_0(served, capsys):
    code, out, _ = run_due(capsys, "--status", str(SAMPLE_STATUS), "--now", "2026-12-08T13:17:00Z")

    assert code == 0
    assert len(out.strip().splitlines()) == 1
    decision = json.loads(out)
    assert list(decision) == ["now", "injuries", "stats", "credits", "injury_check"]
    assert list(decision["injury_check"]) == ["due", "reason"]
    assert decision["now"] == "2026-12-08T13:17:00Z"
    assert list(decision["injuries"]) == ["due", "slot", "reason"]
    assert list(decision["stats"]) == ["due", "games", "reason"]
    assert list(decision["credits"]) == ["due", "round", "reason"]


def test_the_command_reads_the_live_status_once_by_default_and_never_keeps_it(served, capsys):
    code, out, _ = run_due(capsys, "--now", "2026-12-08T13:17:00Z")

    assert code == 0 and json.loads(out)["credits"]["due"] is False
    assert served.asked.count(due.STATUS_ADDRESS) == 1
    assert served.asked.count(GAMES_URL) == 1
    assert not any(path.read_text(encoding="utf-8", errors="ignore") == served.status
                   for path in config.CACHE_DIR.rglob("*") if path.is_file())


def test_the_daily_slot_is_due_at_6_20_when_the_files_injuries_are_older_than_6(served, capsys, tmp_path):
    doc = json.loads(SAMPLE_STATUS.read_text(encoding="utf-8"))
    doc["injuries_updated_at"] = "2026-12-04T05:40:00Z"
    path = tmp_path / "status.json"
    path.write_text(json.dumps(doc), encoding="utf-8")

    code, out, _ = run_due(capsys, "--status", str(path), "--now", "2026-12-04T06:20:00Z")

    assert code == 0
    assert json.loads(out)["injuries"] == {"due": True, "slot": "daily", "reason": json.loads(out)["injuries"]["reason"]}


def test_a_status_address_that_fails_counts_as_empty_and_the_command_still_decides(served, capsys):
    served.status = requests.ConnectionError("refused")

    code, out, _ = run_due(capsys, "--now", "2026-12-08T07:17:00Z")

    decision = json.loads(out)
    assert code == 0 and decision["injuries"]["slot"] == "daily"
    assert "status could not be read" in decision["injuries"]["reason"]
    assert served.asked.count(due.STATUS_ADDRESS) == 1


def decision_from(feed: dict, now: str) -> dict:
    """The decision on ``feed`` read through the package's own fixture reader, with the sample status."""
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(api, "get_json", lambda url, params=None, **kwargs: feed)
        games = api.get_games("E2026")
    return json.loads(json.dumps(due.decide(at(now), due.fixtures(games), due.read_status(str(SAMPLE_STATUS)))))


def test_the_fixture_list_is_read_fresh_even_with_a_kept_copy_of_any_age(served, capsys, monkeypatch):
    monkeypatch.setenv(http.ANY_AGE_SETTING, "1")
    stale = copy.deepcopy(GAMES_FEED)
    for row in stale["data"]:
        row["played"] = False
    path = http._cache_path(GAMES_URL, {"limit": 500, "offset": 0}, ".json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(stale), encoding="utf-8")

    code, out, _ = run_due(capsys, "--status", str(SAMPLE_STATUS), "--now", "2026-12-08T12:17:00Z")

    assert code == 0 and served.asked.count(GAMES_URL) == 1
    assert json.loads(out) == decision_from(GAMES_FEED, "2026-12-08T12:17:00Z")
    assert json.loads(out) != decision_from(stale, "2026-12-08T12:17:00Z")


def test_a_failed_fixture_read_exits_non_zero_with_no_decision_though_a_kept_copy_exists(served, capsys, monkeypatch):
    monkeypatch.setenv(http.ANY_AGE_SETTING, "1")
    path = http._cache_path(GAMES_URL, {"limit": 500, "offset": 0}, ".json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(GAMES_FEED), encoding="utf-8")
    served.feed_error = requests.ConnectionError("down")

    code, out, err = run_due(capsys, "--now", "2026-12-08T13:17:00Z")

    assert code != 0 and out == ""
    assert "fixture list could not be read" in err
    assert due.STATUS_ADDRESS not in served.asked


def test_a_fixture_list_longer_than_two_pages_is_a_failure(served, capsys):
    served.feed["total"] = 1001
    served.feed["data"] = served.feed["data"] * 20

    code, out, err = run_due(capsys, "--status", str(SAMPLE_STATUS))

    assert code != 0 and out == ""
    assert "fixture list could not be read" in err
    assert served.asked.count(GAMES_URL) == 2


def test_the_command_makes_at_most_3_requests_all_to_the_feed_or_the_status_address(served, capsys):
    served.feed["total"] = 520
    served.feed["data"] = (served.feed["data"] * 10)[:520]

    code, _, _ = run_due(capsys, "--now", "2026-12-08T13:17:00Z")

    assert code == 0
    assert len(served.asked) == 3
    assert set(served.asked) == {GAMES_URL, due.STATUS_ADDRESS}


def test_the_command_reads_no_token(served, capsys, monkeypatch):
    secret = "secret-token-7d2a"
    looked_up: list[str] = []

    class Environ(dict):
        def __getitem__(self, key):
            looked_up.append(key)
            return super().__getitem__(key)

        def get(self, key, default=None):
            looked_up.append(key)
            return super().get(key, default)

    monkeypatch.setenv("ELFANTASY_DUNKEST_TOKEN", secret)
    monkeypatch.setattr(os, "environ", Environ(os.environ))

    def refuse(*args, **kwargs):
        raise AssertionError("read the token")

    monkeypatch.setattr(prices, "token", refuse)

    code, out, err = run_due(capsys, "--status", str(SAMPLE_STATUS), "--now", "2026-12-08T13:17:00Z")

    assert code == 0
    assert "ELFANTASY_DUNKEST_TOKEN" not in looked_up
    assert secret not in out + err


def test_now_defaults_to_the_present_moment(served, capsys):
    before = datetime.now(timezone.utc).replace(microsecond=0)

    _, out, _ = run_due(capsys, "--status", str(SAMPLE_STATUS))

    printed = at(json.loads(out)["now"])
    assert before <= printed <= datetime.now(timezone.utc) + timedelta(seconds=1)
