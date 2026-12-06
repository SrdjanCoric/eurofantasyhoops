"""Reading a game's play-by-play feed and rebuilding who was on the court.

Every test runs the real cache in ``http`` against a temporary cache folder and a fake session, so
no test reaches the network. ``samples/playbyplay-E2026-0001.json`` is the league's unedited
PlayByPlay answer for E2026 game 1 (Crvena Zvezda 77, Zalgiris 83), and
``samples/E2026-game-1-stats.json`` is the same game's unedited box score.
"""

import dataclasses
import json
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from elfantasy import config, gamelog, http, playbyplay
from elfantasy.models import Game

SAMPLES = Path(__file__).parent / "samples"
SAMPLE = (SAMPLES / "playbyplay-E2026-0001.json").read_text(encoding="utf-8")
BOX = json.loads((SAMPLES / "E2026-game-1-stats.json").read_text(encoding="utf-8"))
NOW = datetime(2026, 12, 5, 12, tzinfo=timezone.utc)
URL = "https://live.euroleague.net/api/PlayByPlay?gamecode={code}&seasoncode=E2026"
PERIODS = ("FirstQuarter", "SecondQuarter", "ThirdQuarter", "ForthQuarter")


def _game(code=1, date=datetime(2026, 9, 24, 18, tzinfo=timezone.utc)):
    return Game(game_code=code, season="E2026", round_number=1, phase="RS", date=date,
                home_code="RED", away_code="ZAL", played=True, home_score=77, away_score=83)


def _lines(code=1):
    return gamelog._lines(_game(code), BOX)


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


def _starters(lines):
    return {club: {l.player_code for l in lines if l.team_code == club and l.started} for club in ("RED", "ZAL")}


def _payload():
    return json.loads(SAMPLE)


def _events():
    return playbyplay.parse(SAMPLE)


def _check(payload=None, lines=None):
    body = SAMPLE if payload is None else json.dumps(payload)
    return playbyplay.check(_game(), playbyplay.parse(body), _lines() if lines is None else lines)


# Reading ---------------------------------------------------------------------------------------


def test_the_sample_reads_as_events_in_feed_order_with_period_clock_club_player_and_code(feed):
    feed({URL.format(code=1): [SAMPLE]})
    events = playbyplay.read("E2026", _game(), now=NOW)

    payload = _payload()
    assert len(events) == sum(len(payload[key]) for key in PERIODS)
    assert events[0] == playbyplay.Event(period=1, clock=None, team_code="", player_code="", code="BP")
    assert events[1] == playbyplay.Event(period=1, clock=599, team_code="ZAL", player_code="", code="JB")
    # VALANCIUNAS, JONAS misses a two at 09:43 of the first quarter.
    assert events[2] == playbyplay.Event(period=1, clock=583, team_code="ZAL", player_code="000898", code="2FGA")
    assert [e.period for e in events] == sorted(e.period for e in events)
    assert {e.period for e in events} == {1, 2, 3, 4}
    second = next(e for e in events if e.period == 2 and e.code == "OUT")
    assert (second.clock, second.player_code) == (600, "011157")


def test_extra_time_starts_a_new_period_at_each_begin_period_marker_after_an_end_of_period():
    payload = _payload()
    first, second = payload["FirstQuarter"], payload["SecondQuarter"]
    begin, made, end = first[0], next(e for e in first if e["PLAYTYPE"] == "2FGM"), first[-1]
    change = dict(second[1], MARKERTIME="05:00")  # the feed lists some changes before the begin row
    game_over = dict(end, PLAYTYPE="EG")
    payload["ExtraTime"] = [change, begin, dict(made, MARKERTIME="04:10"), end,
                            change, begin, dict(made, MARKERTIME="03:00"), end, game_over]
    events = playbyplay.parse(json.dumps(payload))
    extra = [e for e in events if e.period > 4]
    assert [(e.period, e.code, e.clock) for e in extra] == [
        (5, "OUT", 300), (5, "BP", None), (5, "2FGM", 250), (5, "EP", None),
        (5, "OUT", 300), (6, "BP", None), (6, "2FGM", 180), (6, "EP", None), (6, "EG", None),
    ]


def test_a_settled_game_is_read_once_and_then_served_from_the_cache_for_a_year(feed, tmp_path):
    session = feed({URL.format(code=1): [SAMPLE]})
    playbyplay.read("E2026", _game(), now=NOW)
    for path in tmp_path.iterdir():  # saved a month ago: older than any normal cache life
        month_ago = time.time() - 30 * 24 * 3600
        os.utime(path, (month_ago, month_ago))
    events = playbyplay.read("E2026", _game(), ttl=0, now=NOW)
    assert session.asked == [URL.format(code=1)]
    assert len(events) == len(_events())


def test_a_game_of_the_last_two_days_is_asked_again_when_the_cache_is_bypassed(feed):
    recent = _game(date=NOW - timedelta(hours=5))
    session = feed({URL.format(code=1): [SAMPLE, SAMPLE]})
    playbyplay.read("E2026", recent, ttl=0, now=NOW)
    playbyplay.read("E2026", recent, ttl=0, now=NOW)
    assert session.asked == [URL.format(code=1)] * 2


def test_a_settled_game_kept_with_no_events_is_asked_again(feed):
    session = feed({URL.format(code=1): ["", SAMPLE]})
    events = playbyplay.read("E2026", _game(), now=NOW)
    assert session.asked == [URL.format(code=1)] * 2
    assert len(events) == len(_events())


@pytest.mark.parametrize("body", ["", "  ", "{}", json.dumps({key: [] for key in PERIODS})])
def test_an_empty_answer_has_no_events(body):
    assert playbyplay.parse(body) == []


# Who is on the court ---------------------------------------------------------------------------


def test_each_players_rebuilt_time_matches_the_sample_box_score():
    lines = _lines()
    rebuilt = playbyplay.rebuild(_events(), _starters(lines))

    assert not rebuilt.bad_substitution and not rebuilt.not_five
    played = {l.player_code: l.minutes * 60 for l in lines if l.minutes > 0}
    assert set(rebuilt.seconds) == set(played)
    for code, seconds in played.items():
        assert abs(rebuilt.seconds[code] - seconds) <= 2, code
    # Two clubs of five for four periods of ten minutes.
    assert sum(rebuilt.seconds.values()) == 2 * 5 * 40 * 60


def test_the_court_follows_the_starters_and_the_substitutions_in_feed_order():
    lines = _lines()
    starters = _starters(lines)
    rebuilt = playbyplay.rebuild(_events(), starters)

    assert rebuilt.stints[0].on_court == frozenset(starters["RED"] | starters["ZAL"])
    assert sum(s.seconds for s in rebuilt.stints) == 40 * 60
    assert all(len(s.on_court) == 10 for s in rebuilt.stints)
    # The second quarter opens with three changes for Crvena Zvezda at 10:00.
    plays = [p for p in rebuilt.plays if p.event.period == 2]
    assert [p.event.code for p in plays[:7]] == ["BP", "OUT", "IN", "OUT", "IN", "IN", "OUT"]
    assert "011157" in plays[0].on_court and "011157" not in plays[1].on_court
    assert "010568" not in plays[1].on_court and "010568" in plays[2].on_court
    # The first foul of the second quarter sees the court after all six changes.
    assert plays[7].event.code == "CM"
    assert {"010568", "014029", "011982"} <= plays[7].on_court
    assert not {"011157", "010391", "012201"} & plays[7].on_court


def test_an_extra_period_lasts_five_minutes():
    payload = _payload()
    payload["ExtraTime"] = [payload["FirstQuarter"][0], payload["FirstQuarter"][-1]]
    lines = _lines()
    rebuilt = playbyplay.rebuild(playbyplay.parse(json.dumps(payload)), _starters(lines))
    assert sum(rebuilt.seconds.values()) == 2 * 5 * (40 * 60 + 5 * 60)


# Checking a game before using it ---------------------------------------------------------------


def test_a_clean_game_is_used():
    result = _check()
    assert isinstance(result, playbyplay.UsedGame)
    assert result.game_code == 1


def test_a_feed_that_cannot_be_read_leaves_the_game_out(feed):
    feed({URL.format(code=1): [OSError("down")]})
    [result] = playbyplay.fetch("E2026", [_game()], _lines(), now=NOW)
    assert result == playbyplay.LeftOut(game_code=1, reason="no-play-by-play")


def test_a_feed_with_no_events_leaves_the_game_out():
    assert _check({key: [] for key in PERIODS}) == playbyplay.LeftOut(1, "no-play-by-play")


@pytest.mark.parametrize("club", ["RED", "ZAL"])
def test_a_club_without_exactly_five_starters_leaves_the_game_out(club):
    lines = _lines()
    first = next(l for l in lines if l.team_code == club and l.started)
    fewer = [dataclasses.replace(l, started=False) if l is first else l for l in lines]
    assert _check(lines=fewer) == playbyplay.LeftOut(1, "no-starters")
    bench = next(l for l in lines if l.team_code == club and not l.started)
    more = [dataclasses.replace(l, started=True) if l is bench else l for l in lines]
    assert _check(lines=more) == playbyplay.LeftOut(1, "no-starters")


def _insert(payload, period, index, **event):
    row = dict(payload[period][1], **event)
    payload[period].insert(index, row)


def test_bringing_on_a_player_already_on_leaves_the_game_out():
    payload = _payload()
    # Jonas Valanciunas started; bring him on again right after the tip.
    _insert(payload, "FirstQuarter", 2, PLAYTYPE="IN", PLAYER_ID="P000898   ", MARKERTIME="09:59")
    assert _check(payload) == playbyplay.LeftOut(1, "bad-substitution")


def test_taking_off_a_player_who_is_not_on_leaves_the_game_out():
    payload = _payload()
    bench = next(l for l in _lines() if l.team_code == "ZAL" and not l.started)
    _insert(payload, "FirstQuarter", 2, PLAYTYPE="OUT", PLAYER_ID=f"P{bench.player_code}   ",
            MARKERTIME="09:59")
    assert _check(payload) == playbyplay.LeftOut(1, "bad-substitution")


def _take_off_at_the_buzzer(payload):
    """Take a Zalgiris player who is on at the end off at 00:00 of the fourth quarter, with no one
    coming on."""
    rebuilt = playbyplay.rebuild(_events(), _starters(_lines()))
    zalgiris = {l.player_code for l in _lines() if l.team_code == "ZAL"}
    leaving = sorted(rebuilt.plays[-1].on_court & zalgiris)[0]
    last = payload["ForthQuarter"]
    end = next(i for i, row in enumerate(last) if row["PLAYTYPE"] in ("EP", "EG"))  # the game ends on EG
    _insert(payload, "ForthQuarter", end, PLAYTYPE="OUT", PLAYER_ID=f"P{leaving}   ",
            CODETEAM="ZAL       ", MARKERTIME="00:00")


def test_a_club_with_four_on_the_court_at_a_period_end_leaves_the_game_out():
    payload = _payload()
    _take_off_at_the_buzzer(payload)
    assert _check(payload) == playbyplay.LeftOut(1, "not-five")


def test_a_bad_substitution_is_named_before_a_wrong_count_at_a_period_end():
    payload = _payload()
    _take_off_at_the_buzzer(payload)
    _insert(payload, "FirstQuarter", 2, PLAYTYPE="IN", PLAYER_ID="P000898   ", MARKERTIME="09:59")
    assert _check(payload) == playbyplay.LeftOut(1, "bad-substitution")


def _with(lines, code, **change):
    return [dataclasses.replace(l, **change) if l.player_code == code else l for l in lines]


def test_rebuilt_time_more_than_90_seconds_off_the_box_score_leaves_the_game_out():
    lines = _lines()
    rebuilt = playbyplay.rebuild(_events(), _starters(lines))
    code = "000898"
    within = _with(lines, code, minutes=(rebuilt.seconds[code] + 90) / 60)
    assert isinstance(_check(lines=within), playbyplay.UsedGame)
    beyond = _with(lines, code, minutes=(rebuilt.seconds[code] - 91) / 60)
    assert _check(lines=beyond) == playbyplay.LeftOut(1, "minutes-mismatch")


def test_a_player_on_the_court_with_no_box_score_line_leaves_the_game_out():
    bench = next(l for l in _lines() if l.team_code == "ZAL" and not l.started and l.minutes > 2)
    lines = [l for l in _lines() if l is not bench and l.player_code != bench.player_code]
    assert _check(lines=lines) == playbyplay.LeftOut(1, "minutes-mismatch")


@pytest.mark.parametrize("field", ["points", "rebounds", "assists"])
def test_any_points_rebounds_or_assists_difference_leaves_the_game_out(field):
    line = next(l for l in _lines() if l.player_code == "000898")
    changed = _with(_lines(), "000898", **{field: getattr(line, field) + 1})
    assert _check(lines=changed) == playbyplay.LeftOut(1, "stats-mismatch")


def test_a_pir_difference_of_one_is_tolerated_and_of_two_is_not():
    line = next(l for l in _lines() if l.player_code == "000898")
    assert isinstance(_check(lines=_with(_lines(), "000898", pir=line.pir + 1)), playbyplay.UsedGame)
    assert isinstance(_check(lines=_with(_lines(), "000898", pir=line.pir - 1)), playbyplay.UsedGame)
    assert _check(lines=_with(_lines(), "000898", pir=line.pir + 2)) == playbyplay.LeftOut(1, "stats-mismatch")


def test_a_minutes_mismatch_is_named_before_a_stats_mismatch():
    line = next(l for l in _lines() if l.player_code == "000898")
    both = _with(_lines(), "000898", minutes=line.minutes + 5, points=line.points + 1)
    assert _check(lines=both) == playbyplay.LeftOut(1, "minutes-mismatch")


def test_fetch_checks_every_played_game_in_order_and_skips_unplayed_ones(feed):
    feed({URL.format(code=1): [SAMPLE], URL.format(code=2): [""]})
    unplayed = dataclasses.replace(_game(3), played=False)
    second = _game(2, date=NOW - timedelta(hours=3))
    results = playbyplay.fetch("E2026", [second, unplayed, _game(1)], _lines(1) + _lines(2), now=NOW)
    assert [type(r).__name__ for r in results] == ["UsedGame", "LeftOut"]
    assert results[1] == playbyplay.LeftOut(2, "no-play-by-play")


def test_a_clock_that_goes_back_up_adds_no_time():
    payload = _payload()
    # Behind the miss at 09:43, a rebound stamped 09:50.
    _insert(payload, "FirstQuarter", 3, PLAYTYPE="D", PLAYER_ID="P011982   ", CODETEAM="RED       ",
            MARKERTIME="09:50")
    rebuilt = playbyplay.rebuild(playbyplay.parse(json.dumps(payload)), _starters(_lines()))
    assert sum(rebuilt.seconds.values()) == 2 * 5 * 40 * 60


@pytest.mark.parametrize("sample, code, pir", [
    # Game 52: Iffe Lundberg's second technical foul (CMT2); the official box score gives him 5 PIR.
    ("playbyplay-E2026-0052-lundberg.json", "010781", 5),
    # Game 82: Yam Madar's throw-in foul (CMTI); the official box score gives him 17 PIR.
    ("playbyplay-E2026-0082-madar.json", "011052", 17),
])
def test_every_kind_of_player_foul_costs_a_pir_point(sample, code, pir):
    events = playbyplay.parse((SAMPLES / sample).read_text(encoding="utf-8"))

    assert playbyplay.tally(events)[code].pir == pir
