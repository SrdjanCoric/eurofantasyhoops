"""``elfantasy site-data --refresh <parts>``: the scheduled jobs' refresh.

``--refresh injuries`` downloads the two press pages (BasketNews and Basketballsphere) fresh, even
when a fresh kept copy exists, and answers every other read from a kept copy however old. A press
page that cannot be downloaded is a failed source, never answered from a kept copy. When no press
source could be read the command exits non-zero and writes nothing; the manual file and the fantasy
game's flags never count. An unknown part is refused before anything is read.

The league feed and the images come from the fake site of ``test_site_data_network_summary``; the
press pages are served by the same fake site from ``Press.pages``. Nothing reaches the network.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import requests

from elfantasy import cli, config, http, injury_list, overrides
from test_injury_list import REPORT
from test_site_data import league  # noqa: F401  (fixture)
from test_site_data_injuries import EMPTY_SPHERE
from test_site_data_network_summary import line, network  # noqa: F401  (fixture)

#: The package's own page readers, kept before the ``network`` fixture replaces them.
REAL_FETCH = {"fetch_report": injury_list.fetch_report, "fetch_sphere": injury_list.fetch_sphere}
NEWS, SPHERE = config.BASKETNEWS_INJURY_URL, config.BASKETBALLSPHERE_INJURY_URL
PRESS_NAMES = {injury_list.BASKETNEWS.name, injury_list.BASKETBALLSPHERE.name}


class Press:
    """The press pages the fake site serves: a body, or an exception the request raises."""

    def __init__(self, network) -> None:
        self.network = network
        self.pages: dict[str, str | Exception] = {NEWS: REPORT, SPHERE: EMPTY_SPHERE}
        self.asked: list[str] = []

    def request(self, method, url, params=None, **kwargs):
        if url not in self.pages:
            return self.network.site.request(method, url, params=params, **kwargs)
        self.asked.append(url)
        page = self.pages[url]
        if isinstance(page, Exception):
            raise page
        answer = requests.Response()
        answer.status_code = 200
        answer._content = page.encode()
        answer.encoding = "utf-8"
        return answer


@pytest.fixture
def press(network, monkeypatch, tmp_path) -> Press:
    served = Press(network)
    monkeypatch.setattr(requests.Session, "request", served.request)
    for name, fetch in REAL_FETCH.items():
        monkeypatch.setattr(injury_list, name, fetch)
    monkeypatch.setattr(http.time, "sleep", lambda seconds: None)
    manual, flags = tmp_path / "injury-overrides.json", tmp_path / "game-injuries.json"
    manual.write_text(json.dumps({"injuries": []}), encoding="utf-8")
    flags.write_text(json.dumps({"round": 16, "fetched": "2026-12-04", "players": [
        {"player": "Daniel Theis", "club": "TEL", "chance": 0.0},
    ]}), encoding="utf-8")
    monkeypatch.setattr(overrides, "INJURIES", manual)
    monkeypatch.setattr(overrides, "GAME_INJURIES", flags)
    return served


def run(out: Path, capsys, *flags: str) -> tuple[int, str, str]:
    """The exit code, the standard output and the error output."""
    capsys.readouterr()
    code = cli.main(["site-data", "--out", str(out), *flags])
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def sources(out: Path) -> dict[str, dict]:
    doc = json.loads((out / "injuries.json").read_text(encoding="utf-8"))
    return {s["name"]: s for s in doc["sources"]}


def status(out: Path) -> dict:
    return json.loads((out / "status.json").read_text(encoding="utf-8"))


def stamp(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def kept_first(press: Press, tmp_path: Path, capsys, *, age: bool) -> None:
    """A first, ordinary run that leaves a kept copy of everything, made two years old with ``age``."""
    assert run(tmp_path / "first", capsys)[0] == 0
    press.network.forget()
    press.asked.clear()
    if age:
        press.network.age_everything()


# --- What is downloaded ---------------------------------------------------------------------------


def test_the_press_pages_are_downloaded_even_when_fresh_kept_copies_exist(press, tmp_path, capsys):
    kept_first(press, tmp_path, capsys, age=False)

    code, _, _ = run(tmp_path / "out", capsys, "--refresh", "injuries")

    assert code == 0
    assert sorted(press.asked) == sorted([NEWS, SPHERE])


def test_everything_else_is_answered_from_kept_copies_however_old(press, tmp_path, capsys):
    kept_first(press, tmp_path, capsys, age=True)

    code, _, err = run(tmp_path / "out", capsys, "--refresh", "injuries")

    assert code == 0
    assert press.network.site.asked == []
    assert sorted(press.asked) == sorted([NEWS, SPHERE])
    assert err.splitlines()[-1].startswith("network: 2 requests, ")


def test_without_the_flag_old_kept_copies_are_asked_for_again(press, tmp_path, capsys):
    kept_first(press, tmp_path, capsys, age=True)

    assert run(tmp_path / "out", capsys)[0] == 0
    assert press.network.feed_asked != []


def test_a_failed_request_is_a_failed_source_even_with_a_kept_copy(press, tmp_path, capsys):
    kept_first(press, tmp_path, capsys, age=True)
    press.pages[SPHERE] = requests.ConnectionError("refused")
    started = datetime.now(timezone.utc).replace(microsecond=0)

    code, _, _ = run(tmp_path / "out", capsys, "--refresh", "injuries")

    assert code == 0
    found = sources(tmp_path / "out")
    sphere, news = found[injury_list.BASKETBALLSPHERE.name], found[injury_list.BASKETNEWS.name]
    assert sphere["read"] is False and sphere["updated"] is None
    assert "could not be fetched" in sphere["reason"]
    assert news["read"] is True
    assert status(tmp_path / "out")["injuries_updated_at"] >= stamp(started)


@pytest.mark.parametrize("value", ["nonsense", "injuries,nonsense", "", "injuries,"])
def test_an_unknown_part_is_refused_naming_it_and_nothing_is_read_or_written(press, tmp_path, capsys, value):
    with pytest.raises(SystemExit) as stopped:
        cli.main(["site-data", "--out", str(tmp_path / "out"), "--refresh", value])

    assert stopped.value.code != 0
    err = capsys.readouterr().err
    assert "--refresh" in err and "injuries" in err
    if "nonsense" in value:
        assert "'nonsense'" in err
    assert not (tmp_path / "out").exists()
    assert press.network.site.asked == [] and press.asked == []


# --- What the sources read decide ----------------------------------------------------------------


def test_every_press_source_read_writes_the_fresh_list(press, tmp_path, capsys):
    code, out, _ = run(tmp_path / "out", capsys, "--refresh", "injuries")

    assert code == 0
    found = sources(tmp_path / "out")
    assert all(found[name]["read"] for name in PRESS_NAMES)


def test_some_read_writes_the_list_from_the_sources_that_were_read(press, tmp_path, capsys):
    press.pages[NEWS] = requests.ConnectionError("blocked")

    code, _, _ = run(tmp_path / "out", capsys, "--refresh", "injuries")

    assert code == 0
    found = sources(tmp_path / "out")
    assert found[injury_list.BASKETNEWS.name]["read"] is False
    assert found[injury_list.BASKETBALLSPHERE.name]["read"] is True


def test_none_read_writes_nothing_and_exits_non_zero_whatever_the_manual_file_and_flags_say(
    press, tmp_path, capsys
):
    kept_first(press, tmp_path, capsys, age=True)
    overrides.INJURIES.write_text(json.dumps({"injuries": [{
        "player": "Shane Hunter", "club": "TEL", "status": "out", "round": "Round 16",
        "until": "2099-01-01", "source": "x", "source_url": "https://example.org/h", "checked": "2026-12-01",
    }]}), encoding="utf-8")
    press.pages[NEWS] = requests.ConnectionError("blocked")
    press.pages[SPHERE] = requests.ConnectionError("blocked")

    code, out, _ = run(tmp_path / "out", capsys, "--refresh", "injuries")

    assert code == 1
    assert not (tmp_path / "out").exists()
    assert "no injury press source could be read" in out
    # The report still says why, so the run's summary can show it.
    assert f"{injury_list.BASKETNEWS.name} · failed" in out


def test_without_the_flag_none_read_still_writes_as_before(press, tmp_path, capsys):
    press.pages[NEWS] = requests.ConnectionError("blocked")
    press.pages[SPHERE] = requests.ConnectionError("blocked")

    code, _, _ = run(tmp_path / "out", capsys)

    assert code == 0
    assert not any(s["read"] for name, s in sources(tmp_path / "out").items() if name in PRESS_NAMES)


def test_the_per_source_report_is_printed_one_line_per_source(press, tmp_path, capsys):
    press.pages[SPHERE] = requests.ConnectionError("blocked")

    code, out, _ = run(tmp_path / "out", capsys, "--refresh", "injuries")

    assert code == 0
    report = [row for row in out.splitlines() if row.startswith("Injury source · ")]
    found = sources(tmp_path / "out")
    assert len(report) == len(found)
    news = found[injury_list.BASKETNEWS.name]
    assert (f"Injury source · BasketNews · read · {news['rows_read']} rows read, "
            f"{news['rows_skipped']} rows skipped") in report
    sphere_line = next(row for row in report if row.startswith("Injury source · Basketballsphere · failed: "))
    assert "could not be fetched" in sphere_line


# --- Download times ------------------------------------------------------------------------------
# A press source's own ``updated`` is the page's own date where it gives one (task 0015); the
# download times are what ``status.json``'s ``injuries_updated_at`` carries.


def test_the_download_time_moves_when_the_pages_are_downloaded(press, tmp_path, capsys):
    kept_first(press, tmp_path, capsys, age=True)  # the kept press copies now date from two years ago
    started = datetime.now(timezone.utc).replace(microsecond=0)

    assert run(tmp_path / "out", capsys, "--refresh", "injuries")[0] == 0

    assert status(tmp_path / "out")["injuries_updated_at"] >= stamp(started)


def test_a_failed_download_is_not_dated_by_its_kept_copy_and_none_read_moves_nothing(press, tmp_path, capsys):
    kept_first(press, tmp_path, capsys, age=True)
    # A kept BasketNews copy dated a day ahead: had it been used, it would date the list.
    ahead = (datetime.now(timezone.utc) + timedelta(days=1)).timestamp()
    os.utime(http._cache_path(NEWS, None, ".html"), (ahead, ahead))
    press.pages[NEWS] = requests.ConnectionError("blocked")
    started = datetime.now(timezone.utc).replace(microsecond=0)

    assert run(tmp_path / "out", capsys, "--refresh", "injuries")[0] == 0
    assert sources(tmp_path / "out")[injury_list.BASKETNEWS.name]["read"] is False
    moved = status(tmp_path / "out")["injuries_updated_at"]
    assert stamp(started) <= moved <= stamp(datetime.now(timezone.utc))

    press.pages[SPHERE] = requests.ConnectionError("blocked")
    assert run(tmp_path / "none", capsys, "--refresh", "injuries")[0] == 1
    assert not (tmp_path / "none").exists()
