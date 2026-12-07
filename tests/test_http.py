"""``http.get_text``: the league feed's rate limit is waited out, and requests are paced.

A data build with an empty cache, as on GitHub's runner, asks the league feed for hundreds of box
scores. The feed answers "429 Too Many Requests" when asked too fast; a short retry gives up long
before its limit lifts. A warm cache asks nothing and must not wait at all.
"""

from __future__ import annotations

import pytest
import requests

from elfantasy import config, http


class Response:
    def __init__(self, status: int, text: str = "", headers: dict | None = None):
        self.status_code, self.text, self.headers = status, text, headers or {}

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code} error", response=self)


class Feed:
    """Serves ``answers`` in turn and records when each request was made."""

    def __init__(self, clock, answers):
        self.clock, self.answers, self.asked = clock, list(answers), []

    def get(self, url, params=None, timeout=None):
        self.asked.append((url, self.clock.now))
        return self.answers.pop(0)


class Clock:
    """A fake clock that sleeping moves forward, and the waits asked for."""

    def __init__(self):
        self.now, self.waits = 1000.0, []

    def sleep(self, seconds):
        self.waits.append(seconds)
        self.now += seconds

    def monotonic(self):
        return self.now


@pytest.fixture
def clock(monkeypatch, tmp_path):
    clock = Clock()
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(http.time, "sleep", clock.sleep)
    monkeypatch.setattr(http.time, "monotonic", clock.monotonic)
    monkeypatch.setattr(http, "_last_request", {})
    return clock


def serve(monkeypatch, clock, *answers) -> Feed:
    feed = Feed(clock, answers)
    monkeypatch.setattr(http, "session", lambda: feed)
    return feed


URL = "https://live.euroleague.net/api/Boxscore?gamecode=1&seasoncode=E2026"


def test_a_rate_limited_request_waits_the_time_the_feed_asks_for(monkeypatch, clock):
    feed = serve(monkeypatch, clock, Response(429, headers={"Retry-After": "40"}), Response(200, "ok"))

    assert http.get_text(URL) == "ok"
    assert clock.waits == [40]
    assert len(feed.asked) == 2


def test_without_retry_after_the_waits_grow_and_then_the_read_gives_up(monkeypatch, clock):
    serve(monkeypatch, clock, *[Response(429)] * 10)

    with pytest.raises(RuntimeError, match="still rate limited"):
        http.get_text(URL)
    # Far longer than the 1 s and 2 s an ordinary failure waits.
    assert clock.waits == list(config.RATE_LIMIT_BACKOFF) == [15, 30, 60]


def test_a_huge_retry_after_is_capped(monkeypatch, clock):
    serve(monkeypatch, clock, Response(429, headers={"Retry-After": "3600"}), Response(200, "ok"))

    assert http.get_text(URL) == "ok"
    assert clock.waits == [config.MAX_RETRY_AFTER]


def test_the_feed_recovering_after_a_few_waits_gives_the_answer(monkeypatch, clock):
    serve(monkeypatch, clock, Response(429), Response(429), Response(200, "ok"))

    assert http.get_text(URL) == "ok"
    assert clock.waits == [15, 30]


def test_an_ordinary_failure_still_retries_quickly(monkeypatch, clock):
    serve(monkeypatch, clock, Response(503), Response(200, "ok"))

    assert http.get_text(URL) == "ok"
    assert clock.waits == [1]


def test_a_single_attempt_never_waits_on_a_rate_limit(monkeypatch, clock):
    feed = serve(monkeypatch, clock, Response(429), Response(200, "ok"))

    with pytest.raises(RuntimeError):
        http.get_text(URL, attempts=1, allow_stale=False)
    assert clock.waits == [] and len(feed.asked) == 1


def test_requests_to_one_site_are_spaced_but_other_sites_are_not_held_up(monkeypatch, clock):
    monkeypatch.setattr(config, "REQUEST_SPACING", 0.5)
    other = "https://api-live.euroleague.net/v2/competitions/E/seasons/E2026/games/1/stats"
    feed = serve(monkeypatch, clock, *[Response(200, "ok")] * 3)

    http.get_text(URL)
    http.get_text(other)
    http.get_text(URL.replace("gamecode=1", "gamecode=2"))

    times = [at for _, at in feed.asked]
    assert times[1] == times[0]             # another site: no wait
    assert times[2] - times[0] == pytest.approx(0.5)


def test_a_warm_cache_makes_no_request_and_never_waits(monkeypatch, clock):
    monkeypatch.setattr(config, "REQUEST_SPACING", 0.5)
    serve(monkeypatch, clock, Response(200, "ok"))
    http.get_text(URL)
    feed = serve(monkeypatch, clock)
    clock.waits.clear()

    for _ in range(5):
        assert http.get_text(URL) == "ok"
    assert feed.asked == [] and clock.waits == []
