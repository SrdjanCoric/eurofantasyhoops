"""``elfantasy site-data --refresh stats``: the post-game stats job, and the points check every build makes.

``--refresh stats`` downloads the fixture list, the clubs and their rosters fresh, the box score of
every played game not yet kept as settled (both the league's box-score feed and its live feed), and
for the same games the shot positions and the play-by-play record, and the domestic-league games;
everything else is answered from kept copies however old. A failed read of the fixture list, the
clubs or a roster stops the command with nothing written; a game whose box score cannot be read is
a problem game and the others go on.

Every build, with or without ``--refresh``, leaves out the lines of a played league game whose
players' points do not add up to the club's score within 1 for both clubs, and keeps its score.

The box scores are the captured samples of game 1 (Crvena Zvezda 77, Zalgiris 83). Nothing
reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from datetime import datetime, timedelta, timezone

import pytest
import requests

from elfantasy import api, cli, domestic, gamelog, http, playbyplay, shots
from test_gamelog import SAMPLE_GAME, _live_sample, _main_sample
from test_site_data import league, line  # noqa: F401  (fixture)
from test_site_data_network_summary import network  # noqa: F401  (fixture)

#: The real points check, kept before the ``league`` fixture switches it off for its made-up lines.
REAL_ADD_UP = gamelog.add_up

NOW = SAMPLE_GAME.date + timedelta(hours=10)
#: A game of last week, kept as settled: game 1's box score under another code.
OLD_GAME = dataclasses.replace(SAMPLE_GAME, game_code=7, date=NOW - timedelta(days=10))


class Feeds:
    """``gamelog.get_json`` answering the box-score feed and the live feed with game 1's samples,
    or raising for the games listed in ``broken``; records (url, ttl, fresh) of every read."""

    def __init__(self) -> None:
        self.asked: list[tuple[str, int | None, bool]] = []
        #: Feed name ("stats" or "live") -> game codes whose read raises.
        self.broken: dict[str, set[int]] = {"stats": set(), "live": set()}
        #: What the live feed answers instead of the finished sample.
        self.live: dict | None = None

    def __call__(self, url, params=None, *, ttl=None, fresh=False):
        self.asked.append((url, ttl, fresh))
        feed = "live" if "Boxscore" in url else "stats"
        code = int(url.split("gamecode=")[1].split("&")[0]) if feed == "live" else int(url.split("/games/")[1].split("/")[0])
        if code in self.broken[feed]:
            raise RuntimeError(f"GET {url} failed after 3 attempts")
        if feed == "live":
            return self.live or _live_sample()
        return _main_sample()

    def reads(self, game) -> dict[str, list[tuple[int | None, bool]]]:
        stats, live = gamelog._url("E2026", game.game_code), gamelog._live_url("E2026", game.game_code)
        return {"stats": [(t, f) for u, t, f in self.asked if u == stats],
                "live": [(t, f) for u, t, f in self.asked if u == live]}


@pytest.fixture
def feeds(monkeypatch) -> Feeds:
    served = Feeds()
    monkeypatch.setattr(gamelog, "get_json", served)
    return served


# --- Box scores: what is read fresh ---------------------------------------------------------------


def test_a_fresh_read_asks_both_feeds_again_for_a_game_not_yet_settled_and_keeps_a_settled_one(feeds):
    gamelog.fetch_season("E2026", [SAMPLE_GAME, OLD_GAME], now=NOW, strict=True, fresh=True)

    recent, old = feeds.reads(SAMPLE_GAME), feeds.reads(OLD_GAME)
    assert recent["stats"] and all(fresh for _, fresh in recent["stats"])
    assert recent["live"] and all(fresh for _, fresh in recent["live"])
    assert old["stats"] == [(gamelog.SETTLED_TTL, False)]
    assert old["live"] == [(gamelog.SETTLED_TTL, False)]


def test_without_fresh_no_read_is_fresh(feeds):
    gamelog.fetch_season("E2026", [SAMPLE_GAME, OLD_GAME], now=NOW, strict=True)

    assert not any(fresh for _, _, fresh in feeds.asked)


def test_a_game_whose_box_score_feed_fails_takes_its_lines_from_the_live_feed(feeds):
    feeds.broken["stats"].add(SAMPLE_GAME.game_code)
    unread: dict[int, str] = {}

    lines, totals = gamelog.fetch_season("E2026", [SAMPLE_GAME], now=NOW, strict=True, fresh=True, unread=unread)

    assert unread == {}
    live = gamelog._live_lines(SAMPLE_GAME, _live_sample())
    assert sorted(l.player_code for l in lines) == sorted(l.player_code for l in live)
    assert sum(l.points for l in lines) == 77 + 83
    assert [t.points for t in totals] == [77, 83]


def test_a_game_neither_feed_can_be_read_for_is_named_and_the_others_go_on(feeds):
    feeds.broken["stats"].add(SAMPLE_GAME.game_code)
    feeds.broken["live"].add(SAMPLE_GAME.game_code)
    unread: dict[int, str] = {}

    lines, totals = gamelog.fetch_season("E2026", [SAMPLE_GAME, OLD_GAME], now=NOW, strict=True, fresh=True,
                                         unread=unread)

    assert list(unread) == [SAMPLE_GAME.game_code]
    assert "could not be read" in unread[SAMPLE_GAME.game_code] and "failed after 3 attempts" in unread[SAMPLE_GAME.game_code]
    assert {l.game_code for l in lines} == {OLD_GAME.game_code}
    assert {t.game_code for t in totals} == {OLD_GAME.game_code}


def test_a_game_whose_box_score_feed_fails_while_the_live_one_is_not_final_is_named(feeds):
    feeds.broken["stats"].add(SAMPLE_GAME.game_code)
    feeds.live = _live_sample() | {"Live": True}
    unread: dict[int, str] = {}

    lines, _ = gamelog.fetch_season("E2026", [SAMPLE_GAME], now=NOW, strict=True, fresh=True, unread=unread)

    assert lines == []
    assert "not final" in unread[SAMPLE_GAME.game_code]


def test_without_a_record_of_unread_games_a_strict_read_still_stops(feeds):
    feeds.broken["stats"].add(SAMPLE_GAME.game_code)
    feeds.broken["live"].add(SAMPLE_GAME.game_code)

    with pytest.raises(RuntimeError):
        gamelog.fetch_season("E2026", [SAMPLE_GAME], now=NOW, strict=True, fresh=True)


# --- The points check ------------------------------------------------------------------------------


def _sample_lines(feeds) -> tuple[list[gamelog.Line], list[gamelog.TeamTotal]]:
    return gamelog.fetch_season("E2026", [SAMPLE_GAME], now=NOW, strict=True)


def _with_points(lines, team, extra):
    """``lines`` with ``extra`` points on the first line of ``team``."""
    first = next(i for i, l in enumerate(lines) if l.team_code == team)
    return [dataclasses.replace(l, points=l.points + extra) if i == first else l for i, l in enumerate(lines)]


def test_a_box_score_that_adds_up_is_kept_whole(feeds):
    lines, totals = _sample_lines(feeds)

    checked = gamelog.add_up(lines, totals, [SAMPLE_GAME])

    assert checked.lines == lines and checked.totals == totals and checked.problems == []


@pytest.mark.parametrize("team,extra", [("RED", 1), ("ZAL", -1)])
def test_points_within_1_of_the_score_pass(feeds, team, extra):
    lines, totals = _sample_lines(feeds)

    checked = gamelog.add_up(_with_points(lines, team, extra), totals, [SAMPLE_GAME])

    assert checked.problems == [] and len(checked.lines) == len(lines)


@pytest.mark.parametrize("team,extra", [("RED", 2), ("ZAL", -3)])
def test_a_box_score_that_does_not_add_up_loses_its_lines_and_totals_and_is_named(feeds, team, extra):
    lines, totals = _sample_lines(feeds)
    other = dataclasses.replace(OLD_GAME)
    other_lines = [dataclasses.replace(l, game_code=other.game_code) for l in lines]
    other_totals = [dataclasses.replace(t, game_code=other.game_code) for t in totals]

    checked = gamelog.add_up(_with_points(lines, team, extra) + other_lines, totals + other_totals,
                             [SAMPLE_GAME, other])

    assert {l.game_code for l in checked.lines} == {other.game_code}
    assert {t.game_code for t in checked.totals} == {other.game_code}
    assert [p.game_code for p in checked.problems] == [SAMPLE_GAME.game_code]
    reason = checked.problems[0].reason
    shown = {"RED": 77, "ZAL": 83}
    shown[team] += extra
    assert f"RED {shown['RED']:g}" in reason and f"ZAL {shown['ZAL']:g}" in reason and "77-83" in reason


def test_a_played_game_with_no_lines_is_a_problem_and_an_unplayed_one_is_not(feeds):
    unplayed = dataclasses.replace(OLD_GAME, game_code=8, played=False, home_score=0, away_score=0)

    checked = gamelog.add_up([], [], [SAMPLE_GAME, unplayed])

    assert [(p.game_code, p.reason) for p in checked.problems] == [(SAMPLE_GAME.game_code, "no box-score lines")]


def test_a_game_that_could_not_be_read_is_a_problem_with_the_reason(feeds):
    checked = gamelog.add_up([], [], [SAMPLE_GAME], unread={SAMPLE_GAME.game_code: "the box score could not be read: x"})

    assert [(p.game_code, p.reason) for p in checked.problems] == [
        (SAMPLE_GAME.game_code, "the box score could not be read: x")]


# --- The per-game extras and the domestic games: what is read fresh ---------------------------------


class Pages:
    """A module's ``get_text`` answering every address with ``body``; records (url, ttl, fresh)."""

    def __init__(self, body: str | Exception) -> None:
        self.body, self.asked = body, []

    def __call__(self, url, params=None, *, ttl=None, fresh=False, **kwargs):
        self.asked.append((url, ttl, fresh))
        if isinstance(self.body, Exception):
            raise self.body
        return self.body

    def fresh(self, url: str) -> list[bool]:
        return [f for u, _, f in self.asked if u == url]


def test_shot_positions_of_a_game_not_yet_settled_are_read_fresh_and_a_settled_ones_kept(monkeypatch):
    from elfantasy import shots
    from test_shots import SAMPLE, URL, _game

    pages = Pages(SAMPLE)
    monkeypatch.setattr(shots, "get_text", pages)
    recent, old = _game(code=1, date=NOW - timedelta(hours=10)), _game(code=7, date=NOW - timedelta(days=10))

    shots.fetch("E2026", [recent, old], now=NOW, fresh=True)
    assert pages.fresh(URL.format(code=1)) == [True]
    assert pages.fresh(URL.format(code=7)) == [False]

    pages.asked.clear()
    shots.fetch("E2026", [recent, old], now=NOW)
    assert not any(f for _, _, f in pages.asked)


def test_the_play_by_play_of_a_game_not_yet_settled_is_read_fresh_and_a_settled_ones_kept(monkeypatch):
    from elfantasy import playbyplay
    from test_playbyplay import SAMPLE, URL, _game

    pages = Pages(SAMPLE)
    monkeypatch.setattr(playbyplay, "get_text", pages)
    recent, old = _game(code=1, date=NOW - timedelta(hours=10)), _game(code=7, date=NOW - timedelta(days=10))

    playbyplay.fetch("E2026", [recent, old], [], now=NOW, fresh=True)
    assert pages.fresh(URL.format(code=1)) == [True]
    assert pages.fresh(URL.format(code=7)) == [False]

    pages.asked.clear()
    playbyplay.fetch("E2026", [recent, old], [], now=NOW)
    assert not any(f for _, _, f in pages.asked)


def test_the_domestic_calendar_and_a_recent_games_page_are_read_fresh_and_a_settled_page_kept(monkeypatch):
    from elfantasy import boxscores, domestic
    from test_domestic import CALENDAR, PLAYERS, STATS, STATS_URL, TEAMS

    calendar, stats = Pages(CALENDAR), Pages(STATS)
    monkeypatch.setattr(domestic, "get_text", calendar)
    monkeypatch.setattr(boxscores, "get_text", stats)
    start = datetime(2026, 9, 27, 17, tzinfo=timezone.utc)  # matchday 1, the sample statistics page

    domestic.read(TEAMS, PLAYERS, now=start + timedelta(days=1), fresh=True)
    assert calendar.fresh(domestic.CALENDAR_URL) == [True]
    assert stats.fresh(STATS_URL) == [True]

    calendar.asked.clear()
    stats.asked.clear()
    domestic.read(TEAMS, PLAYERS, now=start + timedelta(days=3), fresh=True)
    assert stats.fresh(STATS_URL) == [False]

    calendar.asked.clear()
    stats.asked.clear()
    domestic.read(TEAMS, PLAYERS, now=start + timedelta(days=1))
    assert not any(f for _, _, f in calendar.asked + stats.asked)


def test_a_domestic_calendar_that_cannot_be_read_fresh_leaves_every_club_without_domestic_games(monkeypatch):
    from elfantasy import domestic
    from test_domestic import PLAYERS, TEAMS

    monkeypatch.setattr(domestic, "get_text", Pages(RuntimeError("GET https://acb.com failed after 3 attempts")))

    reports = domestic.read(TEAMS, PLAYERS, fresh=True)

    assert set(reports) == {team.code for team in TEAMS}
    assert all(report.games == [] for report in reports.values())


# --- The command ------------------------------------------------------------------------------------
# The league feed (fixture list, clubs, rosters) comes from the fake site of
# ``test_site_data_network_summary`` through the package's own disk cache; the box scores, shot
# positions, play-by-play and domestic games from stand-ins that record how they were asked.


class Job:
    """The stand-in readers and what they were asked."""

    def __init__(self, league, network) -> None:
        self.league, self.network = league, network
        #: Reader name -> the ``fresh`` it was asked with, this season.
        self.fresh: dict[str, list[bool]] = {}
        #: Game codes whose box score neither feed can read.
        self.unreadable: set[int] = set()
        #: Endpoint names ("games", "clubs", "people") whose request fails.
        self.down: set[str] = set()

    def fetch_season(self, season, games, *, ttl=None, strict=False, fresh=False, unread=None, **kwargs):
        if season != self.league.season:
            return [], []
        self.fresh.setdefault("box scores", []).append(fresh)
        for code in sorted(self.unreadable):
            if unread is None:
                raise RuntimeError(f"GET box score of game {code} failed after 3 attempts")
            unread[code] = f"the box score could not be read: GET {code} failed after 3 attempts"
        return list(self.league.lines), list(self.league.totals)

    def recording(self, name, reader):
        def read(*args, fresh=False, **kwargs):
            self.fresh.setdefault(name, []).append(fresh)
            return reader(*args, **kwargs)
        return read

    def request(self, method, url, params=None, **kwargs):
        if any(url.endswith(f"/seasons/{self.league.season}/{name}") for name in self.down):
            self.network.site.asked.append(url)
            raise requests.ConnectionError("the league did not answer")
        return self.network.site.request(method, url, params=params, **kwargs)


@pytest.fixture
def job(league, network, monkeypatch) -> Job:
    served = Job(league, network)

    def through_the_cache(url, params=None, *, ttl=None, fresh=False):
        network.reads += 1
        return http.get_json(url, params, ttl=ttl, fresh=fresh)

    monkeypatch.setattr(api, "get_json", through_the_cache)
    monkeypatch.setattr(requests.Session, "request", served.request)
    monkeypatch.setattr(http.time, "sleep", lambda seconds: None)
    monkeypatch.setattr(gamelog, "add_up", REAL_ADD_UP)
    monkeypatch.setattr(gamelog, "fetch_season", served.fetch_season)
    monkeypatch.setattr(shots, "fetch", served.recording("shots", shots.fetch))
    monkeypatch.setattr(playbyplay, "fetch", served.recording("play-by-play", playbyplay.fetch))
    monkeypatch.setattr(domestic, "read", served.recording("domestic", domestic.read))
    return served


def run(out, capsys, *flags: str) -> tuple[int, str, str]:
    """The exit code, the standard output and the error output."""
    capsys.readouterr()
    code = cli.main(["site-data", "--out", str(out), *flags])
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def read(out, name: str) -> dict:
    return json.loads((out / name).read_text(encoding="utf-8"))


def kept_everything(job: Job, tmp_path, capsys) -> None:
    """A first, ordinary run that keeps a copy of every read, then made two years old."""
    assert run(tmp_path / "first", capsys)[0] == 0
    job.network.forget()
    job.fresh.clear()
    job.network.age_everything()


def league_reads(job: Job) -> list[str]:
    return sorted(url.rsplit("/", 1)[-1] for url in job.network.feed_asked)


def scored(code, name, club, game_code, rnd, points) -> gamelog.Line:
    return dataclasses.replace(line(code, name, club, game_code, rnd), points=float(points))


#: Game 122, round 13: Hapoel Tel Aviv 74, Dubai 80, its lines adding up.
GOOD = [scored("012597", "BALDWIN, KAMAR", "TEL", 122, 13, 74), scored("005942", "DANGUBIC, NEMANJA", "DUB", 122, 13, 80)]
#: Game 6, round 1: ASVEL 84, Hapoel Tel Aviv 74, its ASVEL lines 4 points short.
SHORT = [scored("014277", "BASSOUMBA, YOHAN", "ASV", 6, 1, 80), scored("012597", "BALDWIN, KAMAR", "TEL", 6, 1, 74)]


def test_the_fixture_list_clubs_and_rosters_are_downloaded_however_fresh_their_kept_copies(job, tmp_path, capsys):
    kept_everything(job, tmp_path, capsys)

    code, _, err = run(tmp_path / "out", capsys, "--refresh", "stats")

    assert code == 0
    # The fixture list is read twice: for the games and for each club's home venue.
    assert league_reads(job) == ["clubs", "games", "games", "people"]
    assert job.network.images_asked == []
    assert err.splitlines()[-1].startswith(f"network: {len(job.network.site.asked)} requests, ")


def test_box_scores_extras_and_domestic_games_are_asked_fresh(job, tmp_path, capsys):
    kept_everything(job, tmp_path, capsys)

    assert run(tmp_path / "out", capsys, "--refresh", "stats")[0] == 0

    assert job.fresh == {name: [True] for name in ("box scores", "shots", "play-by-play", "domestic")}


@pytest.mark.parametrize("flags", [(), ("--refresh", "injuries")])
def test_without_stats_nothing_of_the_league_is_asked_fresh(job, tmp_path, capsys, flags):
    kept_everything(job, tmp_path, capsys)

    # With injuries alone the run then stops, as no press page is served here.
    run(tmp_path / "out", capsys, *flags)

    assert job.fresh == {name: [False] for name in ("box scores", "shots", "play-by-play", "domestic")}
    if flags:
        assert league_reads(job) == []


def test_injuries_and_stats_together_refresh_both(job, tmp_path, capsys):
    kept_everything(job, tmp_path, capsys)

    code, out, _ = run(tmp_path / "out", capsys, "--refresh", "injuries,stats")

    assert job.fresh["box scores"] == [True]
    # No press page is served here, so the injury part refuses the run, as it would alone.
    assert code == 1 and "no injury press source could be read" in out


@pytest.mark.parametrize("down", ["games", "clubs", "people"])
def test_a_league_read_that_fails_stops_the_run_with_nothing_written_even_with_a_kept_copy(
    job, tmp_path, capsys, down
):
    kept_everything(job, tmp_path, capsys)
    job.down.add(down)

    code, out, err = run(tmp_path / "out", capsys, "--refresh", "stats")

    assert code == 1
    assert not (tmp_path / "out").exists()
    assert "The league data could not be read" in out and f"/{down}" in out
    assert err.splitlines()[-1].startswith("network: ")


def test_without_the_refresh_a_failed_league_read_is_answered_from_the_kept_copy(job, tmp_path, capsys):
    kept_everything(job, tmp_path, capsys)
    job.down.add("games")

    assert run(tmp_path / "out", capsys)[0] == 0


def _problems(out: str) -> dict[str, str]:
    rows = [row.split(" · ", 2) for row in out.splitlines() if row.startswith("Box score problem · ")]
    return {game: reason for _, game, reason in rows}


@pytest.mark.parametrize("flags", [("--refresh", "stats"), ()])
def test_a_box_score_that_does_not_add_up_is_left_out_named_and_keeps_its_score(job, league, tmp_path, capsys, flags):
    league.lines = GOOD + SHORT

    code, out, _ = run(tmp_path / "out", capsys, *flags)

    assert code == 0
    assert _problems(out)["E2026-6"] == "the players' points add up to ASV 80, TEL 74; the score is 84-74"
    assert "E2026-122" not in _problems(out)
    assert read(tmp_path / "out", "status.json")["games_with_stats"] == ["E2026-122"]
    game = next(g for g in read(tmp_path / "out", "games.json")["games"] if g["id"] == "E2026-6")
    assert (game["played"], game["home_score"], game["away_score"]) == (True, 84, 74)
    baldwin = read(tmp_path / "out", "players/kamar-baldwin.json")
    assert [g["round"] for g in baldwin["games"] if g.get("points") is not None] == [13]


def test_a_problem_game_is_neither_played_nor_missed_on_a_players_charts(job, league, tmp_path, capsys):
    earlier = [scored("014277", "BASSOUMBA, YOHAN", "ASV", 6, 1, 84), scored("012597", "BALDWIN, KAMAR", "TEL", 6, 1, 74)]
    short_later = [scored("005942", "DANGUBIC, NEMANJA", "DUB", 122, 13, 75), scored("012597", "BALDWIN, KAMAR", "TEL", 122, 13, 74)]
    league.lines = earlier + short_later

    assert run(tmp_path / "out", capsys, "--refresh", "stats")[0] == 0

    baldwin = read(tmp_path / "out", "players/kamar-baldwin.json")
    assert [r["round"] for r in baldwin["fantasy_points"]["chart"]] == [1]
    assert [r["round"] for r in baldwin["trend"]] == [1]


def test_a_game_whose_box_score_cannot_be_read_is_named_and_the_others_go_on(job, league, tmp_path, capsys):
    league.lines = GOOD
    job.unreadable.add(149)

    code, out, _ = run(tmp_path / "out", capsys, "--refresh", "stats")

    assert code == 0
    assert _problems(out)["E2026-149"] == "the box score could not be read: GET 149 failed after 3 attempts"
    assert read(tmp_path / "out", "status.json")["games_with_stats"] == ["E2026-122"]


def test_a_played_game_with_no_lines_is_a_problem_game(job, league, tmp_path, capsys):
    league.lines = GOOD

    code, out, _ = run(tmp_path / "out", capsys, "--refresh", "stats")

    assert code == 0
    assert _problems(out)["E2026-136"] == "no box-score lines"


def test_every_id_in_games_with_stats_is_a_played_game(job, league, tmp_path, capsys):
    league.lines = GOOD + SHORT

    assert run(tmp_path / "out", capsys, "--refresh", "stats")[0] == 0

    played = {g["id"] for g in read(tmp_path / "out", "games.json")["games"] if g["played"]}
    assert set(read(tmp_path / "out", "status.json")["games_with_stats"]) <= played


@pytest.mark.parametrize("value", ["stats", "injuries,stats", "stats,injuries"])
def test_stats_is_a_part_the_flag_accepts(value):
    assert cli._refresh_parts(value) == frozenset(value.split(","))


def test_an_unknown_part_is_refused_naming_both_parts(job, tmp_path, capsys):
    with pytest.raises(SystemExit):
        cli.main(["site-data", "--out", str(tmp_path / "out"), "--refresh", "credits"])

    err = capsys.readouterr().err
    assert "'credits'" in err and "injuries" in err and "stats" in err
