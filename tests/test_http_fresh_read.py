"""``http.get_text(..., fresh=True)``: a read that must come from the network.

A fresh read is always sent, a success replaces the kept copy, and a failure is a failure, never
answered from a kept copy, so a job that must publish new data fails instead of publishing old data
as new. An ordinary read still falls back to a kept copy when the source is down. The site is a
fake ``requests.Session.request``; nothing reaches the network.
"""

from __future__ import annotations

import os

import pytest
import requests

from elfantasy import config, http

URL = "https://live.euroleague.net/api/Boxscore?gamecode=1&seasoncode=E2026"


class Site:
    """Answers each request with the next of ``answers``: a body, or an exception to raise."""

    def __init__(self) -> None:
        self.answers: list[str | Exception] = []
        self.asked: list[str] = []

    def request(self, method, url, **kwargs):
        self.asked.append(url)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        response = requests.Response()
        response.status_code = 200
        response._content = answer.encode()
        response.encoding = "utf-8"
        return response


@pytest.fixture
def site(monkeypatch, tmp_path) -> Site:
    served = Site()
    monkeypatch.setattr(requests.Session, "request", served.request)
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(http.time, "sleep", lambda seconds: None)
    monkeypatch.delenv(http.ANY_AGE_SETTING, raising=False)
    http.reset_counts()
    return served


def keep(body: str, *, age: float = 0) -> None:
    """Put ``body`` in the download folder as the kept copy of ``URL``, ``age`` seconds old."""
    path = http._cache_path(URL, None, ".txt")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8")
    when = path.stat().st_mtime - age
    os.utime(path, (when, when))


def kept() -> str:
    return http._cache_path(URL, None, ".txt").read_text(encoding="utf-8")


def test_a_fresh_read_is_sent_even_when_a_young_kept_copy_exists_and_replaces_it(site):
    keep("old")
    site.answers = ["new"]

    assert http.get_text(URL, fresh=True) == "new"

    assert site.asked == [URL]
    assert kept() == "new"
    assert (http.counts.requests, http.counts.kept) == (1, 0)


def test_a_fresh_read_ignores_the_any_age_setting(site, monkeypatch):
    monkeypatch.setenv(http.ANY_AGE_SETTING, "1")
    keep("old")
    site.answers = ["new"]

    assert http.get_text(URL, fresh=True) == "new"
    assert site.asked == [URL]


def test_a_failed_fresh_read_fails_even_when_a_kept_copy_exists_and_keeps_that_copy(site):
    keep("old", age=10 * 3600)
    site.answers = [requests.ConnectionError("down")] * config.MAX_RETRIES

    with pytest.raises(RuntimeError, match="failed after"):
        http.get_text(URL, fresh=True)

    assert len(site.asked) == config.MAX_RETRIES
    assert kept() == "old"
    assert (http.counts.requests, http.counts.kept) == (config.MAX_RETRIES, 0)


def test_an_ordinary_read_still_falls_back_to_a_stale_kept_copy(site):
    keep("old", age=10 * 3600)
    site.answers = [requests.ConnectionError("down")] * config.MAX_RETRIES

    assert http.get_text(URL) == "old"

    assert len(site.asked) == config.MAX_RETRIES
    # The failed requests are counted, and the answer from the kept copy once.
    assert (http.counts.requests, http.counts.kept) == (config.MAX_RETRIES, 1)


def test_get_json_passes_a_fresh_read_on(site):
    keep('{"a": 1}')
    path = http._cache_path(URL, None, ".json")
    path.write_text('{"a": 1}', encoding="utf-8")
    site.answers = ['{"a": 2}']

    assert http.get_json(URL, fresh=True) == {"a": 2}
    assert site.asked == [URL]
