"""Loading the box scores of earlier EuroLeague seasons.

The league's feed is replaced by a fake that answers from three committed samples of season
``E2023``, read whole from the public feed: the schedule (``E2023-games-season.json``), the
club list (``E2023-clubs.json``) and the box score of game 1, Crvena Zvezda 94, ASVEL 73
(``E2023-game-1-stats.json``). The fake stands in for ``requests`` itself, so the package's
own disk cache runs for real, in a temporary folder.
"""

from __future__ import annotations

import dataclasses
import json
import sys
from pathlib import Path

import pytest
import requests

from elfantasy import config, earlier_seasons, gamelog, http

SAMPLES = Path(__file__).parent / "samples"
SCHEDULE = json.loads((SAMPLES / "E2023-games-season.json").read_text(encoding="utf-8"))["data"]
CLUBS = (SAMPLES / "E2023-clubs.json").read_text(encoding="utf-8")
BOX_SCORE = (SAMPLES / "E2023-game-1-stats.json").read_text(encoding="utf-8")
EMPTY_BOX_SCORE = json.dumps({"local": {"players": []}, "road": {"players": []}})
EMPTY_LIVE_BOX_SCORE = json.dumps({"Stats": []})

#: Game 1 of the regular season and one game of each later phase, as the sample has them.
SMALL_CODES = {1} | {
    min(r["gameCode"] for r in SCHEDULE if r["phaseType"]["code"] == phase)
    for phase in ("PI", "PO", "FF")
}
SMALL = [row for row in SCHEDULE if row["gameCode"] in SMALL_CODES]


class Answer:
    def __init__(self, text: str, status: int = 200):
        self.text, self.status_code = text, status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}", response=self)


class Feed:
    """The league's feed for every season, each answered with the E2023 samples.

    ``empty`` holds game codes whose box score the league answers empty in both feeds,
    ``silent`` game codes whose box-score requests get no answer at all, ``refused`` game
    codes the statistics feed answers with an error status, and ``down`` URL parts that
    get no answer (a schedule or a club list).
    """

    def __init__(self, schedule: list[dict] = SMALL):
        self.schedule = schedule
        self.asked: list[str] = []
        self.empty: set[int] = set()
        self.silent: set[int] = set()
        self.refused: set[int] = set()
        self.down: set[str] = set()

    def get(self, url, params=None, timeout=None):
        self.asked.append(url)
        if any(part in url for part in self.down):
            raise requests.ConnectionError("no network")
        if "/api/Boxscore" in url:
            code = int(url.split("gamecode=")[1].split("&")[0])
            if code in self.silent:
                raise requests.Timeout("timed out")
            return Answer(EMPTY_LIVE_BOX_SCORE)
        if url.endswith("/stats"):
            code = int(url.split("/games/")[1].split("/")[0])
            if code in self.silent:
                raise requests.ConnectionError("no network")
            if code in self.refused:
                return Answer("", 404)
            return Answer(EMPTY_BOX_SCORE if code in self.empty else BOX_SCORE)
        if url.endswith("/clubs"):
            return Answer(CLUBS)
        if url.endswith("/people"):
            return Answer(json.dumps({"data": [], "total": 0}))
        if "/statistics/" in url:
            return Answer(json.dumps({"players": [], "total": 0}))
        if url.endswith("/games"):
            offset, limit = params["offset"], params["limit"]
            return Answer(json.dumps({
                "data": self.schedule[offset:offset + limit], "total": len(self.schedule),
            }))
        raise AssertionError(f"unexpected request {url}")

    def seasons_asked(self) -> set[str]:
        return {season for season in ("E2023", "E2024", "E2025") if any(season in u for u in self.asked)}


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    def refuse(*args, **kwargs):
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(requests.Session, "request", refuse)


@pytest.fixture
def feed(monkeypatch, tmp_path):
    """The fake feed, a cache of our own, and the seasons as they stand: E2026 is current."""
    league = Feed()
    monkeypatch.setattr(http, "session", lambda: league)
    monkeypatch.setattr(http.time, "sleep", lambda seconds: None)
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(config, "CURRENT_SEASON", "E2026")
    monkeypatch.setattr(config, "BASELINE_SEASON", "E2025")
    monkeypatch.setattr(config, "FIRST_CAREER_SEASON", "E2023")
    return league


def fields_of(line) -> dict:
    return {f.name: getattr(line, f.name) for f in dataclasses.fields(gamelog.Line)}


# --- What the public call returns ----------------------------------------------------


def test_the_first_career_season_is_a_setting_next_to_the_current_and_baseline_season():
    assert config.FIRST_CAREER_SEASON == "E2023"


def test_one_result_per_earlier_season_oldest_first_each_marked_with_its_season(feed):
    seasons = earlier_seasons.load()

    assert [s.season for s in seasons] == ["E2023", "E2024", "E2025"]
    for result in seasons:
        assert [g.game_code for g in result.games] == sorted(r["gameCode"] for r in SMALL)
        assert {g.season for g in result.games} == {result.season}
        assert {g.phase for g in result.games} == {"RS", "PI", "PO", "FF"}
        assert len(result.lines) == 4 * 24
        assert {line.season for line in result.lines} == {result.season}
        assert result.missing == []


def test_an_earlier_line_has_exactly_the_fields_of_a_current_season_line(feed):
    first = earlier_seasons.load()[0]
    game = next(g for g in first.games if g.game_code == 1)
    current = gamelog._lines(game, json.loads(BOX_SCORE))

    from_game_1 = [line for line in first.lines if line.game_code == 1]
    assert [fields_of(line) for line in from_game_1] == [fields_of(line) for line in current]
    assert all(isinstance(line, gamelog.Line) for line in from_game_1)
    giedraitis = next(line for line in from_game_1 if line.player_code == "006436")
    assert (giedraitis.team_code, giedraitis.opponent, giedraitis.home, giedraitis.won) == (
        "RED", "ASV", True, True,
    )
    assert (giedraitis.pir, giedraitis.points, giedraitis.started) == (20.0, 17.0, True)
    assert giedraitis.minutes == pytest.approx(1671 / 60)


def test_an_earlier_game_keeps_the_details_of_a_current_season_game(feed):
    game = next(g for g in earlier_seasons.load()[0].games if g.game_code == 1)

    assert (game.season, game.round_number, game.phase, game.played) == ("E2023", 1, "RS", True)
    assert (game.home_code, game.away_code, game.home_score, game.away_score) == ("RED", "ASV", 94, 73)
    assert game.date.isoformat() == "2023-10-05T17:00:00+00:00"


def test_each_season_has_its_clubs_with_league_code_and_name(feed):
    clubs = {club.code: club.name for club in earlier_seasons.load()[0].clubs}

    assert len(clubs) == 18
    assert clubs["MCO"] == "AS Monaco"
    assert clubs["BER"] == "ALBA Berlin"


def test_a_whole_season_counts_every_game_of_every_phase(feed, monkeypatch):
    monkeypatch.setattr(config, "CURRENT_SEASON", "E2024")
    feed.schedule = SCHEDULE

    [season] = earlier_seasons.load()

    assert season.season == "E2023"
    assert len(season.games) == 331
    assert sum(g.played for g in season.games) == 331
    assert {g.phase for g in season.games} == {"RS", "PI", "PO", "FF"}
    assert len(season.lines) == 331 * 24


@pytest.mark.parametrize("first, current, expected", [
    ("E2023", "E2026", ["E2023", "E2024", "E2025"]),
    # Set later than the baseline season: nothing older than the setting is loaded.
    ("E2026", "E2028", ["E2026", "E2027"]),
    ("E2026", "E2026", []),
    ("E2027", "E2026", []),
])
def test_earlier_seasons_run_from_the_setting_to_the_season_before_the_current_one(
    feed, monkeypatch, first, current, expected
):
    monkeypatch.setattr(config, "FIRST_CAREER_SEASON", first)
    monkeypatch.setattr(config, "CURRENT_SEASON", current)

    assert earlier_seasons.seasons() == expected
    assert [s.season for s in earlier_seasons.load()] == expected


# --- Cache: a finished season is read once ---------------------------------------------

#: Not project files: tool caches and environments that running Python touches.
_SKIP = {".git", ".venv", "node_modules", "__pycache__", ".pytest_cache"}
REPO = Path(__file__).resolve().parents[1]


def snapshot(root: Path) -> dict[str, tuple[int, int]]:
    """Size and modification time of every file under ``root``."""
    import os

    out: dict[str, tuple[int, int]] = {}
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in _SKIP]
        for name in files:
            path = Path(folder, name)
            stat = path.stat()
            out[str(path.relative_to(root))] = (stat.st_size, stat.st_mtime_ns)
    return out


def test_a_second_load_makes_no_request_even_when_the_cache_is_otherwise_bypassed(feed, monkeypatch):
    feed.empty = {1}
    first = earlier_seasons.load()
    assert feed.asked

    feed.asked.clear()
    monkeypatch.setattr(config, "CACHE_TTL", 0)
    second = earlier_seasons.load()

    assert feed.asked == []
    assert second == first
    assert [s.missing for s in second] == [[1], [1], [1]]


def test_a_box_score_the_league_answered_empty_is_recorded_missing_and_not_asked_again(feed):
    feed.empty = {1}
    first = earlier_seasons.load()

    # Both feeds were asked the first time: the statistics feed, then the live feed.
    assert any(u.endswith("/E2023/games/1/stats") for u in feed.asked)
    assert any("gamecode=1&seasoncode=E2023" in u for u in feed.asked)
    assert [s.missing for s in first] == [[1], [1], [1]]
    assert not any(line.game_code == 1 for s in first for line in s.lines)

    # The cached empty box score alone would not stop the live feed being asked again.
    for cached in config.CACHE_DIR.glob("*.json"):
        if cached.read_text(encoding="utf-8") in (EMPTY_BOX_SCORE, EMPTY_LIVE_BOX_SCORE):
            cached.unlink()
    feed.asked.clear()
    second = earlier_seasons.load()

    assert feed.asked == []
    assert [s.missing for s in second] == [[1], [1], [1]]


def test_a_box_score_the_league_refused_is_recorded_missing_too(feed):
    feed.refused = {1}
    earlier_seasons.load()
    feed.asked.clear()

    assert [s.missing for s in earlier_seasons.load()] == [[1], [1], [1]]
    assert feed.asked == []


def test_a_box_score_request_that_got_no_answer_is_asked_again_on_the_next_load(feed):
    feed.silent = {1}
    assert [s.missing for s in earlier_seasons.load()] == [[1], [1], [1]]

    feed.silent = set()
    feed.asked.clear()
    second = earlier_seasons.load()

    assert sorted(u for u in feed.asked if "/games/1/stats" in u) == [
        f"{config.API_BASE}/v3/competitions/E/seasons/{s}/games/1/stats"
        for s in ("E2023", "E2024", "E2025")
    ]
    assert [s.missing for s in second] == [[], [], []]
    assert all(len(s.lines) == 4 * 24 for s in second)


def test_a_missing_record_is_kept_for_a_year(feed):
    import os
    import time

    feed.empty = {1}
    earlier_seasons.load()
    year_and_a_day = time.time() - earlier_seasons.FINISHED_TTL - 24 * 3600
    for cached in config.CACHE_DIR.rglob("*"):
        if cached.is_file():
            os.utime(cached, (year_and_a_day, year_and_a_day))

    feed.empty = set()
    feed.asked.clear()
    second = earlier_seasons.load()

    assert any(u.endswith("/E2023/games/1/stats") for u in feed.asked)
    assert [s.missing for s in second] == [[], [], []]


def test_loading_earlier_seasons_writes_only_to_the_disk_cache(feed):
    before = snapshot(REPO)

    feed.empty = {1}
    earlier_seasons.load()

    assert snapshot(REPO) == before
    assert any(config.CACHE_DIR.iterdir())


# --- When something cannot be read --------------------------------------------------------


def test_a_season_whose_schedule_cannot_be_read_fails_the_load_naming_the_season(feed):
    feed.down = {"/E2024/games"}

    with pytest.raises(earlier_seasons.ScheduleUnreadable, match="E2024") as failure:
        earlier_seasons.load()

    assert "E2023" not in str(failure.value) and "E2025" not in str(failure.value)


def test_a_schedule_that_could_not_be_read_is_asked_for_again_next_time(feed):
    feed.down = {"/E2024/games"}
    with pytest.raises(earlier_seasons.ScheduleUnreadable):
        earlier_seasons.load()

    feed.down = set()
    feed.asked.clear()

    assert [s.season for s in earlier_seasons.load()] == ["E2023", "E2024", "E2025"]
    # E2023's schedule was kept; E2024's was not, and the first load stopped before E2025.
    assert [u for u in feed.asked if u.endswith("/games")] == [
        f"{config.API_BASE}/v2/competitions/E/seasons/{season}/games" for season in ("E2024", "E2025")
    ]


def test_one_unreadable_box_score_is_one_warning_and_the_load_goes_on(feed, caplog):
    feed.silent = {1}

    with caplog.at_level("WARNING", logger="elfantasy.earlier_seasons"):
        seasons = earlier_seasons.load()

    warnings = [r.getMessage() for r in caplog.records if r.name == "elfantasy.earlier_seasons"]
    assert len(warnings) == 3
    assert all("game 1" in message for message in warnings)
    assert [w.split()[0] for w in warnings] == ["E2023", "E2024", "E2025"]
    assert all(len(s.lines) == 3 * 24 and s.missing == [1] for s in seasons)


@pytest.mark.parametrize("status", [500, 503])
def test_a_server_error_is_not_an_answer_and_the_game_is_asked_for_again(feed, monkeypatch, status):
    answer = Feed.get

    def failing(self, url, params=None, timeout=None):
        if "/games/1/stats" in url or "gamecode=1&" in url:
            self.asked.append(url)
            return Answer("", status)
        return answer(self, url, params, timeout)

    monkeypatch.setattr(Feed, "get", failing)
    assert [s.missing for s in earlier_seasons.load()] == [[1], [1], [1]]

    monkeypatch.setattr(Feed, "get", answer)
    assert [s.missing for s in earlier_seasons.load()] == [[], [], []]


def test_a_player_with_no_league_code_is_skipped_as_today(feed, monkeypatch):
    payload = json.loads(BOX_SCORE)
    payload["local"]["players"][0]["player"]["person"]["code"] = ""
    monkeypatch.setattr(sys.modules[__name__], "BOX_SCORE", json.dumps(payload))

    lines = [line for line in earlier_seasons.load()[0].lines if line.game_code == 1]

    assert len(lines) == 23
    assert "006436" not in {line.player_code for line in lines}


def test_a_club_list_that_cannot_be_read_leaves_clubs_known_by_code_only(feed, caplog):
    feed.down = {"/E2023/clubs"}

    with caplog.at_level("WARNING", logger="elfantasy.earlier_seasons"):
        seasons = earlier_seasons.load()

    clubs = seasons[0].clubs
    codes = {r["local"]["club"]["code"] for r in SMALL} | {r["road"]["club"]["code"] for r in SMALL}
    assert {club.code for club in clubs} == codes
    assert {club.name for club in clubs} == {None}
    assert all(club.name for club in seasons[1].clubs)
    warnings = [r.getMessage() for r in caplog.records if r.name == "elfantasy.earlier_seasons"]
    assert len(warnings) == 1 and "E2023" in warnings[0]


# --- The normal league-state load is unchanged ------------------------------------------------


def test_the_normal_league_state_load_asks_for_no_earlier_season(feed, monkeypatch, tmp_path):
    from elfantasy import absences, analyze

    def refuse():
        raise AssertionError("the normal load asked for the earlier seasons")

    monkeypatch.setattr(earlier_seasons, "load", refuse)
    monkeypatch.setattr(absences, "PATH", tmp_path / "absences.json")

    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)

    assert state.games and state.baseline_log
    assert feed.seasons_asked() == {"E2025"}
    assert not any("E2023" in u or "E2024" in u for u in feed.asked)


def test_the_normal_load_keeps_its_own_cache_lifetimes(feed, monkeypatch, tmp_path):
    from elfantasy import absences, analyze

    monkeypatch.setattr(absences, "PATH", tmp_path / "absences.json")
    earlier_seasons.load()
    feed.asked.clear()

    analyze.load(with_injuries=False, with_preseason=False, read_only=True, ttl=0)
    monkeypatch.setattr(config, "CACHE_TTL", 0)
    analyze.load(with_injuries=False, with_preseason=False, read_only=True, ttl=0)

    # The normal load keeps reading schedules with the normal lifetime: the year the
    # earlier-seasons load gives the baseline season's schedule does not carry over.
    schedules = [u for u in feed.asked if u.endswith("/games")]
    assert schedules.count(f"{config.API_BASE}/v2/competitions/E/seasons/E2025/games") == 1


# --- elfantasy earlier-seasons ------------------------------------------------------------


def rows(out: str) -> dict[str, list[int]]:
    """Per season row: games, played, box scores read, box scores missing, player lines."""
    found = {}
    for text in out.splitlines():
        words = text.replace("│", " ").replace("┃", " ").split()
        if words and words[0] in ("E2023", "E2024", "E2025"):
            found[words[0]] = [int(word) for word in words[1:]]
    return found


def test_the_command_prints_one_row_per_earlier_season_and_exits_0(feed, capsys):
    from elfantasy import cli

    feed.empty = {1}
    assert cli.main(["earlier-seasons"]) == 0

    out = capsys.readouterr().out
    assert rows(out) == {season: [4, 4, 3, 1, 3 * 24] for season in ("E2023", "E2024", "E2025")}
    for heading in ("Season", "Games", "Played", "Read", "Missing", "Player lines"):
        assert heading in out


def test_the_command_run_again_makes_no_request_also_with_no_cache_and_changes_no_file(feed, capsys):
    from elfantasy import cli

    before = snapshot(REPO)
    feed.empty = {1}
    assert cli.main(["earlier-seasons"]) == 0
    first = rows(capsys.readouterr().out)
    feed.asked.clear()

    assert cli.main(["--no-cache", "earlier-seasons"]) == 0

    assert rows(capsys.readouterr().out) == first
    assert feed.asked == []
    assert snapshot(REPO) == before


def test_the_command_exits_non_zero_naming_a_season_whose_schedule_cannot_be_read(feed, capsys):
    from elfantasy import cli

    feed.down = {"/E2024/games"}
    assert cli.main(["earlier-seasons"]) != 0

    out = capsys.readouterr().out
    assert "E2024" in out
    assert rows(out) == {}


def test_the_command_says_so_when_there_are_no_earlier_seasons(feed, monkeypatch, capsys):
    from elfantasy import cli

    monkeypatch.setattr(config, "FIRST_CAREER_SEASON", "E2026")
    assert cli.main(["earlier-seasons"]) == 0

    assert "no earlier seasons" in capsys.readouterr().out
    assert feed.asked == []
