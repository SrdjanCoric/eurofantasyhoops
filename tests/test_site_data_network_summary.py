"""``elfantasy site-data`` ends with ``network: <n> requests, <m> answered from kept copies``.

``n`` is every request really sent, images included; ``m`` every read answered from a kept copy
without sending anything. With ``ELFANTASY_CACHE_ANY_AGE=1`` a kept download is used however old.

The league feed is the captured samples (see ``test_site_data``), read here through the package's
own disk cache: the fake site behind ``requests.Session.request`` answers the feed's addresses with
the samples and every other address with a small PNG. Nothing reaches the network.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest
import requests

from elfantasy import api, cli, config, http, injury_list
from test_site_data import League, league  # noqa: F401
from test_site_images import response

TWO_YEARS = 2 * 365 * 24 * 3600
#: Players with a photo address and clubs with a crest address in the samples.
IMAGES = 69 + 20


class Site:
    """Answers the league feed's addresses from the samples and any other address with a PNG."""

    def __init__(self, feed) -> None:
        self.feed = feed
        self.asked: list[str] = []

    def request(self, method, url, params=None, **kwargs):
        self.asked.append(url)
        if not url.startswith(config.API_BASE):
            return response()
        answer = requests.Response()
        answer.status_code = 200
        answer._content = json.dumps(self.feed(url, params)).encode()
        answer.encoding = "utf-8"
        return answer


class Network:
    def __init__(self, site: Site, cache: Path) -> None:
        self.site, self.cache, self.reads = site, cache, 0

    @property
    def feed_asked(self) -> list[str]:
        return [url for url in self.site.asked if url.startswith(config.API_BASE)]

    @property
    def images_asked(self) -> list[str]:
        return [url for url in self.site.asked if not url.startswith(config.API_BASE)]

    def forget(self) -> None:
        self.site.asked.clear()
        self.reads = 0

    def age_everything(self, seconds: int = TWO_YEARS) -> None:
        for path in self.cache.rglob("*"):
            if path.is_file():
                when = path.stat().st_mtime - seconds
                os.utime(path, (when, when))


@pytest.fixture
def network(monkeypatch, league, tmp_path_factory) -> Network:
    site = Site(api.get_json)  # the league fixture's fake feed
    net = Network(site, tmp_path_factory.mktemp("download-folder"))
    monkeypatch.setattr(requests.Session, "request", site.request)
    monkeypatch.setattr(config, "CACHE_DIR", net.cache)

    def through_the_cache(url, params=None, *, ttl=None, fresh=False):
        net.reads += 1
        return http.get_json(url, params, ttl=ttl)

    monkeypatch.setattr(api, "get_json", through_the_cache)

    def no_report(ttl=None, fresh=False):
        raise OSError("the injury report is not served in these tests")

    monkeypatch.setattr(injury_list, "fetch_report", no_report)
    monkeypatch.setattr(injury_list, "fetch_sphere", no_report)
    monkeypatch.delenv("EFH_IMAGES", raising=False)
    monkeypatch.delenv(http.ANY_AGE_SETTING, raising=False)
    return net


def run(out: Path, capsys) -> tuple[int, str]:
    """The exit code and the last line of the error output."""
    capsys.readouterr()
    code = cli.main(["site-data", "--out", str(out)])
    lines = [line for line in capsys.readouterr().err.splitlines() if line.strip()]
    return code, lines[-1] if lines else ""


def line(n: int, m: int) -> str:
    return f"network: {n} requests, {m} answered from kept copies"


# --- The network: line ------------------------------------------------------------------------


def test_a_run_with_nothing_kept_fetches_everything_and_says_so(network, tmp_path, capsys):
    code, last = run(tmp_path / "out", capsys)

    assert code == 0
    assert len(network.images_asked) == IMAGES
    sent = len(network.site.asked)
    assert sent > IMAGES
    # Every read the run makes either sends a request or is answered by a copy kept earlier in the run.
    assert last == line(sent, network.reads + IMAGES - sent)


def test_a_run_answered_fully_from_kept_copies_sends_nothing(network, monkeypatch, tmp_path, capsys):
    assert run(tmp_path / "first", capsys)[0] == 0
    network.forget()
    network.age_everything()
    monkeypatch.setenv(http.ANY_AGE_SETTING, "1")

    code, last = run(tmp_path / "second", capsys)

    assert code == 0
    assert network.site.asked == []
    assert last == line(0, network.reads + IMAGES)


def test_a_mixed_run_fetches_only_what_is_missing(network, monkeypatch, tmp_path, capsys):
    assert run(tmp_path / "first", capsys)[0] == 0
    network.forget()
    network.age_everything()
    monkeypatch.setenv(http.ANY_AGE_SETTING, "1")
    one_download = next(network.cache.glob("*.json"))
    one_image = next((network.cache / "images").iterdir())
    one_download.unlink()
    one_image.unlink()

    code, last = run(tmp_path / "second", capsys)

    assert code == 0
    assert len(network.feed_asked) == 1 and len(network.images_asked) == 1
    assert last == line(2, network.reads + IMAGES - 2)


def test_a_failed_run_still_ends_with_the_line(network, monkeypatch, tmp_path, capsys):
    def unreadable(url, params=None, *, ttl=None, fresh=False):
        raise RuntimeError(f"GET {url} failed after 3 attempts")

    monkeypatch.setattr(api, "get_json", unreadable)

    code, last = run(tmp_path / "out", capsys)

    assert code == 1
    assert last == line(0, 0)


# --- ELFANTASY_CACHE_ANY_AGE ---------------------------------------------------------------------


@pytest.mark.parametrize("value", [None, "0"])
def test_unset_or_0_asks_again_for_old_downloads_as_today(network, monkeypatch, tmp_path, capsys, value):
    assert run(tmp_path / "first", capsys)[0] == 0
    first_feed = sorted(set(network.feed_asked))
    network.forget()
    network.age_everything()
    if value is not None:
        monkeypatch.setenv(http.ANY_AGE_SETTING, value)

    code, last = run(tmp_path / "second", capsys)

    assert code == 0
    assert sorted(set(network.feed_asked)) == first_feed
    # A kept image is never refreshed while its address stays the same.
    assert network.images_asked == []
    assert last == line(len(network.site.asked), network.reads + IMAGES - len(network.site.asked))


def test_1_uses_a_kept_download_whatever_lifetime_the_read_asks_for(network, monkeypatch):
    url = f"{config.API_BASE}/v2/competitions/E/seasons/E2026/clubs"
    http.get_json(url)
    network.forget()
    network.age_everything()
    monkeypatch.setenv(http.ANY_AGE_SETTING, "1")

    for ttl in (0, -1, 1, None):
        http.get_json(url, ttl=ttl)

    assert network.site.asked == []


@pytest.mark.parametrize("value", ["yes", "2", "", "true"])
def test_any_other_value_stops_the_command_naming_the_setting_and_its_values(
    network, monkeypatch, tmp_path, capsys, value
):
    monkeypatch.setenv(http.ANY_AGE_SETTING, value)

    assert cli.main(["site-data", "--out", str(tmp_path / "out")]) == 1

    err = capsys.readouterr().err
    assert http.ANY_AGE_SETTING in err and "'0'" in err and "'1'" in err
    assert network.site.asked == []
    assert not (tmp_path / "out").exists()
