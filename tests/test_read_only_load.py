"""Loading the league state without changing any file in the repository.

The site build loads everything the private commands load, but must leave
every tracked file as it found it. These tests run ``analyze.load`` against a
small fake league: the network is stubbed out, and the absences file lives in
a temporary directory, so a regression cannot touch the real ``data/``.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import requests

from elfantasy import absences, analyze, api, fantasy_join, gamelog, overrides, prices, scrape
from elfantasy.models import Game, Injury, InjuryStatus, Player, Team

REPO = Path(__file__).resolve().parents[1]
#: Played rounds are in the past and the coming one in the future, whenever the tests run.
START = datetime.now(timezone.utc) - timedelta(days=14)

TEAMS = [
    Team(code="AAA", name="Alpha", alias="Alpha", country="X"),
    Team(code="BBB", name="Beta", alias="Beta", country="Y"),
]
PLAYERS = [
    Player(code="p1", name="CORDINIER, ISAIA", team_code="AAA", position="Guard"),
    Player(code="p2", name="NUNN, KENDRICK", team_code="BBB", position="Guard"),
]


def game(code: int, rnd: int, home: str, away: str, played: bool, season: str = "E2026") -> Game:
    return Game(
        game_code=code, season=season, round_number=rnd, phase="RS",
        date=START + timedelta(days=7 * rnd), home_code=home, away_code=away,
        played=played, home_score=85 if played else 0, away_score=80 if played else 0,
    )


GAMES = [
    game(1, 1, "AAA", "BBB", True),
    game(2, 2, "BBB", "AAA", True),
    game(3, 3, "AAA", "BBB", False),
]
BASELINE_GAMES = [game(9, 1, "AAA", "BBB", True, season="E2025")]


def line(code: str, name: str, team: str, game_code: int, rnd: int, opponent: str) -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=name, team_code=team, game_code=game_code,
        round_number=rnd, opponent=opponent, home=game_code == 1, won=team == "AAA",
        started=True, minutes=25.0, pir=12.0, points=10.0, rebounds=4.0, assists=3.0,
        steals=1.0, turnovers=2.0, blocks=0.0, fouls_drawn=3.0, fouls_committed=2.0,
    )


#: Nunn plays round 1 and misses round 2; Cordinier plays both.
LINES = [
    line("p1", "CORDINIER, ISAIA", "AAA", 1, 1, "BBB"),
    line("p2", "NUNN, KENDRICK", "BBB", 1, 1, "AAA"),
    line("p1", "CORDINIER, ISAIA", "AAA", 2, 2, "BBB"),
]

#: The report explains Nunn's round-2 miss as an injury.
NUNN_HURT = Injury(
    "Kendrick Nunn", "BBB", InjuryStatus.OUT, note="Ankle sprain", round_label="Round 2-3"
)

#: Already recorded before the load: Cordinier was excused for round 1.
RECORDED = {("p1", 1): "Back spasms"}


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    def refuse(*args, **kwargs):
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(requests.Session, "request", refuse)


@pytest.fixture
def league(monkeypatch):
    """A two-club league with one injury-explained miss, and no network."""
    monkeypatch.setattr(api, "get_teams", lambda season, **k: list(TEAMS))
    monkeypatch.setattr(api, "get_players", lambda season, **k: list(PLAYERS))
    monkeypatch.setattr(
        api, "get_games", lambda season, **k: list(GAMES if season == "E2026" else BASELINE_GAMES)
    )
    monkeypatch.setattr(api, "get_player_stats", lambda season, *a, **k: [])
    monkeypatch.setattr(api, "get_coaches", lambda season: [])
    monkeypatch.setattr(
        gamelog, "fetch", lambda season, games, **k: list(LINES) if season == "E2026" else []
    )
    monkeypatch.setattr(
        gamelog, "fetch_season", lambda season, games, **k: (list(LINES) if season == "E2026" else [], [])
    )
    # The fantasy game's own round scores are read from the game, which this test does not ask.
    monkeypatch.setattr(fantasy_join, "line_points", lambda season, **k: {})
    monkeypatch.setattr(scrape, "fetch_injuries", lambda teams, **k: [NUNN_HURT])
    monkeypatch.setattr(scrape, "fetch_preseason", lambda teams, **k: [])


@pytest.fixture
def isolated_rosters(monkeypatch):
    """Keep the committed roster files out of the comparison tests."""
    monkeypatch.setattr(overrides, "apply", lambda players, *a, **k: players)
    monkeypatch.setattr(overrides, "supplement", lambda players: players)
    monkeypatch.setattr(overrides, "injuries", lambda *a, **k: [])
    monkeypatch.setattr(overrides, "game_injuries", lambda *a, **k: [])


def recorded_file(path: Path) -> bytes:
    absences.save(RECORDED, {p.code: p.name for p in PLAYERS}, path)
    return path.read_bytes()


def load(monkeypatch, path: Path, **kwargs) -> analyze.LeagueState:
    monkeypatch.setattr(absences, "PATH", path)
    return analyze.load(with_preseason=False, **kwargs)


# --- Read-only load: same state, absences file untouched -----------------------------


def test_read_only_load_returns_the_newly_explained_absence_without_saving_it(
    league, isolated_rosters, monkeypatch, tmp_path
):
    path = tmp_path / "absences.json"
    before = recorded_file(path)
    stat_before = path.stat().st_mtime_ns

    state = load(monkeypatch, path, read_only=True)

    assert state.excused == {**RECORDED, ("p2", 2): "Ankle sprain"}
    assert path.read_bytes() == before
    assert path.stat().st_mtime_ns == stat_before


def test_read_only_load_returns_the_same_state_as_a_normal_load(
    league, isolated_rosters, monkeypatch, tmp_path
):
    normal_path = tmp_path / "normal.json"
    read_only_path = tmp_path / "read-only.json"
    recorded_file(normal_path)
    recorded_file(read_only_path)

    normal = load(monkeypatch, normal_path)
    read_only = load(monkeypatch, read_only_path, read_only=True)

    assert read_only == normal
    assert ("p2", 2) in read_only.excused


def test_read_only_load_does_not_create_a_missing_absences_file(
    league, isolated_rosters, monkeypatch, tmp_path
):
    path = tmp_path / "absences.json"

    state = load(monkeypatch, path, read_only=True)

    assert state.excused == {("p2", 2): "Ankle sprain"}
    assert not path.exists()
    assert list(tmp_path.iterdir()) == []


def test_read_only_load_without_injuries_keeps_only_the_recorded_absences(
    league, isolated_rosters, monkeypatch, tmp_path
):
    path = tmp_path / "absences.json"
    before = recorded_file(path)

    state = load(monkeypatch, path, read_only=True, with_injuries=False)

    assert state.excused == RECORDED
    assert path.read_bytes() == before


def test_read_only_load_with_nothing_new_writes_nothing(
    league, isolated_rosters, monkeypatch, tmp_path
):
    path = tmp_path / "absences.json"
    absences.save(
        {**RECORDED, ("p2", 2): "Ankle sprain"}, {p.code: p.name for p in PLAYERS}, path
    )
    before = path.read_bytes()
    stat_before = path.stat().st_mtime_ns

    state = load(monkeypatch, path, read_only=True)

    assert state.excused == {**RECORDED, ("p2", 2): "Ankle sprain"}
    assert path.read_bytes() == before
    assert path.stat().st_mtime_ns == stat_before


# --- Default load: still records newly excused absences ------------------------------


def test_a_normal_load_still_records_the_newly_explained_absence(
    league, isolated_rosters, monkeypatch, tmp_path
):
    path = tmp_path / "absences.json"
    recorded_file(path)

    state = load(monkeypatch, path)

    rows = json.loads(path.read_text(encoding="utf-8"))["excused"]
    assert {(row["code"], row["round"]): row["reason"] for row in rows} == state.excused
    assert state.excused == {**RECORDED, ("p2", 2): "Ankle sprain"}
    assert {"code": "p2", "player": "NUNN, KENDRICK", "round": 2, "reason": "Ankle sprain"} in rows


def test_a_normal_load_creates_the_absences_file_when_it_is_missing(
    league, isolated_rosters, monkeypatch, tmp_path
):
    path = tmp_path / "absences.json"

    load(monkeypatch, path)

    rows = json.loads(path.read_text(encoding="utf-8"))["excused"]
    assert rows == [
        {"code": "p2", "player": "NUNN, KENDRICK", "round": 2, "reason": "Ankle sprain"}
    ]


# --- The whole read-only build leaves the repository alone ---------------------------

#: Not project files: tool caches and environments that running Python touches.
_SKIP = {".git", ".venv", "node_modules", "__pycache__", ".pytest_cache"}


def snapshot(root: Path) -> dict[str, tuple[int, int]]:
    """Size and modification time of every file under ``root``."""
    out: dict[str, tuple[int, int]] = {}
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in _SKIP]
        for name in files:
            path = Path(folder, name)
            stat = path.stat()
            out[str(path.relative_to(root))] = (stat.st_size, stat.st_mtime_ns)
    return out


def test_a_read_only_build_changes_no_file_in_the_repository(league, monkeypatch, tmp_path):
    # The committed roster, injury and price files are read for real here.
    path = tmp_path / "absences.json"
    before_absences = recorded_file(path)
    before = snapshot(REPO)

    state = load(monkeypatch, path, read_only=True)
    projections = analyze.project_round(state)
    fantasy_join.join(state.players)
    overrides.fantasy()
    overrides.game_injuries()

    assert projections
    assert ("p2", 2) in state.excused
    assert prices.HISTORY.exists()
    assert path.read_bytes() == before_absences
    assert snapshot(REPO) == before
