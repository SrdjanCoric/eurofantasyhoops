"""Reading where every shot of a played game was taken.

Every test runs the real cache in ``http`` against a temporary cache folder and a fake session,
so no test reaches the network. ``samples/points-E2026-0001.json`` is the league's unedited
Points answer for E2026 game 1 (Crvena Zvezda 77, Zalgiris 83).
"""

import json
import logging
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import requests

from elfantasy import config, http, shots
from elfantasy.models import Game

SAMPLE = (Path(__file__).parent / "samples" / "points-E2026-0001.json").read_text(encoding="utf-8")
NOW = datetime(2026, 12, 5, 12, tzinfo=timezone.utc)
URL = "https://live.euroleague.net/api/Points?gamecode={code}&seasoncode=E2026"


def _game(code=1, round_number=1, played=True, home=77, away=83, date=datetime(2026, 9, 24, 18, tzinfo=timezone.utc)):
    return Game(game_code=code, season="E2026", round_number=round_number, phase="RS", date=date,
                home_code="RED", away_code="ZAL", played=played, home_score=home, away_score=away)


class _Response:
    def __init__(self, text):
        self.text = text

    def raise_for_status(self):
        pass


class _Session:
    """Answers each URL with the next body queued for it; an exception in the queue is raised."""

    def __init__(self, answers):
        self.answers = {url: list(bodies) for url, bodies in answers.items()}
        self.asked = []

    def get(self, url, params=None, timeout=None):
        self.asked.append(url)
        body = self.answers[url].pop(0)
        if isinstance(body, Exception):
            raise body
        return _Response(body)


@pytest.fixture(autouse=True)
def feed(monkeypatch, tmp_path):
    """Every test runs offline: a URL with no queued answer fails the test instead of going out."""
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(config, "MAX_RETRIES", 1)
    monkeypatch.setattr(http, "_session", _Session({}))

    def install(answers):
        session = _Session(answers)
        monkeypatch.setattr(http, "_session", session)
        return session

    return install


def _rows():
    return json.loads(SAMPLE)["Rows"]


def _body(rows):
    return json.dumps({"Rows": rows})


def test_the_sample_gives_one_record_per_field_goal_attempt_and_none_for_free_throws(feed):
    feed({URL.format(code=1): [SAMPLE]})
    found = shots.fetch("E2026", [_game()], now=NOW)

    assert len(found) == 50 + 37 + 31 + 18
    assert sum(s.made for s in found) == 37 + 18
    assert sum(s.three for s in found) == 31 + 18
    assert sum(s.three and s.made for s in found) == 18
    assert {s.team_code for s in found} == {"RED", "ZAL"}
    assert {(s.game_code, s.round_number) for s in found} == {(1, 1)}
    # The feed's first row: VALANCIUNAS, JONAS, a missed two at (62, 238).
    assert found[0] == shots.Shot(
        player_code="000898", team_code="ZAL", game_code=1, round_number=1, made=False,
        three=False, x=62, y=238, fast_break=False, second_chance=False, off_turnover=False,
    )
    assert found[2].three and found[2].made and (found[2].x, found[2].y) == (526, 652)
    assert all(s.x is not None and s.y is not None for s in found)


def test_play_situation_flags_read_one_as_true(feed):
    rows = _rows()
    first = rows[0]
    first.update(FASTBREAK="1", SECOND_CHANCE="0", POINTS_OFF_TURNOVER="1")
    feed({URL.format(code=1): [_body(rows)]})
    shot = shots.fetch("E2026", [_game()], now=NOW)[0]
    assert (shot.fast_break, shot.second_chance, shot.off_turnover) == (True, False, True)


def test_a_field_goal_with_a_blank_zone_has_no_position(feed):
    rows = _rows()
    rows[0]["ZONE"] = " "
    feed({URL.format(code=1): [_body(rows)]})
    found = shots.fetch("E2026", [_game()], now=NOW)
    assert (found[0].x, found[0].y) == (None, None)
    assert (found[1].x, found[1].y) == (357, 25)


def test_a_row_with_no_player_id_is_skipped_and_its_points_still_count(feed):
    rows = _rows()
    made_two = next(i for i, row in enumerate(rows) if row["ID_ACTION"] == "2FGM")
    rows[made_two]["ID_PLAYER"] = "          "
    del rows[0]["ID_PLAYER"]
    feed({URL.format(code=1): [_body(rows)]})
    found = shots.fetch("E2026", [_game()], now=NOW)
    assert len(found) == 136 - 2


def test_other_actions_give_no_record(feed):
    rows = _rows()
    rows.insert(0, dict(rows[0], ID_ACTION="FTA", POINTS=0))
    rows.insert(0, dict(rows[0], ID_ACTION="AS", POINTS=0))
    feed({URL.format(code=1): [_body(rows)]})
    assert len(shots.fetch("E2026", [_game()], now=NOW)) == 136


@pytest.mark.parametrize("body", ["", "   ", '{"Rows": []}', '{"Rows": null}', "{}"])
def test_an_empty_answer_means_no_shots_yet(feed, caplog, body):
    feed({URL.format(code=1): [body]})
    with caplog.at_level(logging.WARNING):
        assert shots.fetch("E2026", [_game(date=NOW - timedelta(hours=3))], now=NOW) == []
    assert not caplog.records


def test_a_failed_request_is_named_and_the_other_games_are_still_read(feed, caplog):
    feed({
        URL.format(code=1): [SAMPLE],
        URL.format(code=2): [requests.ConnectionError("down")],
    })
    games = [_game(code=2, round_number=1), _game(code=1, round_number=1)]
    with caplog.at_level(logging.WARNING):
        found = shots.fetch("E2026", games, now=NOW)
    assert len(found) == 136
    assert any("game 2" in r.getMessage() for r in caplog.records if r.name == shots.__name__)


def test_an_unplayed_game_is_not_asked_for(feed):
    session = feed({})
    assert shots.fetch("E2026", [_game(played=False, home=0, away=0)], now=NOW) == []
    assert session.asked == []


def test_games_come_oldest_first(feed):
    late = [dict(row, TEAM="RED", ID_ACTION="2FGM", POINTS=2) for row in _rows()[:1]]
    feed({URL.format(code=1): [SAMPLE], URL.format(code=9): [_body(late)]})
    games = [_game(code=9, round_number=2, home=2, away=0), _game(code=1, round_number=1)]
    found = shots.fetch("E2026", games, now=NOW)
    assert [s.game_code for s in found][0] == 1 and found[-1].game_code == 9


def test_the_sample_game_passes_the_score_check(feed, caplog):
    feed({URL.format(code=1): [SAMPLE]})
    with caplog.at_level(logging.WARNING):
        assert shots.fetch("E2026", [_game()], now=NOW)
    assert not caplog.records


@pytest.mark.parametrize("home, away, change", [
    (78, 83, None),        # final score one point higher than the feed's RED total
    (77, 83, "drop_ftm"),  # a free throw missing from the feed
])
def test_a_game_whose_points_do_not_add_up_is_left_out(feed, caplog, home, away, change):
    rows = _rows()
    if change == "drop_ftm":
        rows.remove(next(row for row in rows if row["ID_ACTION"] == "FTM" and row["TEAM"].strip() == "RED"))
    feed({URL.format(code=1): [_body(rows)]})
    with caplog.at_level(logging.WARNING):
        assert shots.fetch("E2026", [_game(home=home, away=away)], now=NOW) == []
    message = " ".join(r.getMessage() for r in caplog.records)
    assert "game 1" in message
    feed_red = 76 if change else 77
    assert f"RED {feed_red}" in message and f"RED {home}" in message and "ZAL 83" in message


def _cache_file(url):
    return http._cache_path(url, None, ".json")


def _age(path, seconds):
    old = time.time() - seconds
    os.utime(path, (old, old))


def test_a_settled_game_is_kept_for_a_year_even_with_the_cache_bypassed(feed):
    session = feed({URL.format(code=1): [SAMPLE]})
    shots.fetch("E2026", [_game()], now=NOW)
    _age(_cache_file(URL.format(code=1)), 300 * 24 * 3600)
    assert len(shots.fetch("E2026", [_game()], ttl=0, now=NOW)) == 136
    assert session.asked == [URL.format(code=1)]


def test_a_settled_game_is_asked_again_after_a_year(feed):
    session = feed({URL.format(code=1): [SAMPLE, SAMPLE]})
    shots.fetch("E2026", [_game()], now=NOW)
    _age(_cache_file(URL.format(code=1)), 366 * 24 * 3600)
    shots.fetch("E2026", [_game()], now=NOW)
    assert len(session.asked) == 2


def test_a_newer_game_follows_the_normal_cache_lifetime_and_no_cache(feed):
    recent = _game(date=NOW - timedelta(days=1))
    session = feed({URL.format(code=1): [SAMPLE, SAMPLE, SAMPLE]})
    shots.fetch("E2026", [recent], now=NOW)
    shots.fetch("E2026", [recent], now=NOW)            # within the normal lifetime: cached
    assert len(session.asked) == 1
    shots.fetch("E2026", [recent], ttl=0, now=NOW)     # --no-cache: asked again
    assert len(session.asked) == 2
    _age(_cache_file(URL.format(code=1)), config.CACHE_TTL + 60)
    shots.fetch("E2026", [recent], now=NOW)            # past the normal lifetime: asked again
    assert len(session.asked) == 3


def test_a_kept_answer_with_no_shots_is_asked_for_again(feed):
    session = feed({URL.format(code=1): ["", SAMPLE]})
    recent = _game(date=NOW - timedelta(hours=3))
    assert shots.fetch("E2026", [recent], now=NOW) == []
    # Days later the game is settled; the empty answer still sits in the cache.
    later = NOW + timedelta(days=3)
    assert len(shots.fetch("E2026", [recent], now=later)) == 136
    assert len(session.asked) == 2

