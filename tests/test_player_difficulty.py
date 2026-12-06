"""``player-difficulty.json``: how hard each player's next five games are for him.

The rule is tested on the builder with real ``gamelog.Line`` objects, rows shaped as ``games.json``
and ``players.json`` hold them, and fixtures from the real ``difficulty.build``. The command is
then run on the captured season feed through the package's own readers, as in ``test_site_data``.
Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import difficulty, gamelog, player_difficulty
from test_difficulty import game, player
from test_site_data import league, no_network  # noqa: F401  (fixtures)

FIXTURE_FIELDS = ["game_code", "round", "opponent", "home", "level", "pct", "points", "reason"]


def line(code: str, club: str, opponent: str, game_code: int, pir: float, *, home: bool = True,
         minutes: float = 20.0, won: bool = False) -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=code, team_code=club, game_code=game_code, round_number=1,
        opponent=opponent, home=home, won=won, started=False, minutes=minutes, pir=pir, points=0.0,
        rebounds=0.0, assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0,
        fouls_committed=0.0,
    )


class Season:
    """Games as ``games.json`` holds them and the box-score lines of the played ones."""

    def __init__(self) -> None:
        self.games: list[dict] = []
        self.lines: list[gamelog.Line] = []

    def played(self, code: int, home: str, away: str, home_total: float, away_total: float,
               scorers: dict[str, list[tuple[str, float]]] | None = None) -> None:
        """A played game in round 1; each side's fantasy points add up to its total.

        ``scorers`` lists (player code, PIR) per club; a filler line per side makes up the rest.
        """
        self.games.append(game(code, 1, home, away, played=True))
        for club, opponent, is_home, total in ((home, away, True, home_total), (away, home, False, away_total)):
            named = (scorers or {}).get(club, [])
            for who, pir in named:
                self.lines.append(line(who, club, opponent, code, pir, home=is_home))
            rest = total - sum(pir for _, pir in named)
            self.lines.append(line(f"FILL-{club}", club, opponent, code, rest, home=is_home))

    def upcoming(self, code: int, rnd: int, home: str, away: str, date: str | None = "2026-12-10T18:00:00Z") -> None:
        self.games.append(game(code, rnd, home, away, date))

    def build(self, players: list[dict]) -> dict:
        clubs = sorted({g[side] for g in self.games for side in ("home", "away")} | {p["club"] for p in players})
        fixtures = difficulty.build(self.games, self.lines, players, {}, clubs)
        return player_difficulty.build(self.games, self.lines, players, fixtures)


def entry(doc: dict, code: str) -> dict:
    return next(p for p in doc["players"] if p["code"] == code)


# --- The file ---------------------------------------------------------------------------------


def test_every_player_is_listed_by_code_with_the_weight_and_his_clubs_first_five_fixtures_in_order():
    season = Season()
    for code, rnd, home, away, date in [
        (21, 3, "MAD", "BAR", "2026-12-01T18:00:00Z"),
        (22, 2, "MAD", "OLY", None),
        (23, 2, "PAN", "MAD", "2026-11-20T20:00:00Z"),
        (24, 2, "MAD", "ZAL", "2026-11-20T18:00:00Z"),
        (25, 4, "PAR", "MAD", "2026-12-08T18:00:00Z"),
        (26, 5, "MAD", "PAN", "2026-12-15T18:00:00Z"),
        (27, 2, "BAR", "OLY", "2026-11-20T18:00:00Z"),
    ]:
        season.upcoming(code, rnd, home, away, date)
    players = [player("P2", "Guard", "MAD"), player("P1", "Center", "BAR"), player("P3", None, "ASV")]

    doc = season.build(players)

    assert list(doc) == ["weight", "players"]
    assert doc["weight"] == 0.62
    assert [p["code"] for p in doc["players"]] == ["P1", "P2", "P3"]
    mad = entry(doc, "P2")
    assert list(mad) == ["code", "average", "fixtures"]
    # difficulty.json order: round, then tip-off with no time last, then game code; the sixth is left out.
    assert [f["game_code"] for f in mad["fixtures"]] == [24, 23, 22, 21, 25]
    assert all(list(f) == FIXTURE_FIELDS for f in mad["fixtures"])
    assert [(f["round"], f["opponent"], f["home"]) for f in mad["fixtures"]] == [
        (2, "ZAL", True), (2, "PAN", False), (2, "OLY", True), (3, "BAR", True), (4, "PAR", False)]
    # Fewer than five left: as many as there are.
    assert [(f["game_code"], f["opponent"], f["home"]) for f in entry(doc, "P1")["fixtures"]] == [
        (27, "OLY", True), (21, "MAD", False)]
    # A club with no fixture left.
    assert entry(doc, "P3")["fixtures"] == []


def test_a_club_with_no_entry_in_difficulty_gives_an_empty_list():
    season = Season()
    season.upcoming(1, 2, "MAD", "BAR")
    fixtures = difficulty.build(season.games, [], [], {}, ["BAR", "MAD"])

    doc = player_difficulty.build(season.games, [], [player("P1", "Guard", "ZAL")], fixtures)

    assert entry(doc, "P1")["fixtures"] == []


# --- The rule ---------------------------------------------------------------------------------


def generous_and_stingy() -> Season:
    """Every side averages 124 fantasy points, so ``league`` is 124.

    O gives up 153 a game and N 95: edges of +29/124 and −29/124, a ``pct`` of exactly +14.5 and
    −14.5. V has played only two games. X, the club of P, Q, R and S, hosts O, visits N and hosts V.
    """
    season = Season()
    season.played(1, "O", "X", 95, 153, {"X": [("P", 10), ("Q", 20), ("S", -1), ("R", 5)]})
    season.played(2, "O", "Y", 95, 153)
    season.played(3, "Z", "O", 153, 95)
    season.played(4, "X", "Y", 124, 124, {"X": [("P", 10), ("Q", 20), ("S", -1), ("R", 5)]})
    season.played(5, "X", "Z", 124, 124, {"X": [("P", 10), ("Q", 20), ("S", -1)]})
    season.played(6, "X", "W", 124, 124, {"X": [("P", 11), ("S", -2)]})
    season.played(7, "N", "Y", 153, 95)
    season.played(8, "N", "Z", 153, 95)
    season.played(9, "W", "N", 95, 153)
    season.played(10, "V", "W", 124, 124)
    # P's line for a former club counts for Y's side, not for his average.
    season.played(11, "Y", "V", 124, 124, {"Y": [("P", 100)]})
    # A line with no minutes counts for nothing: not for Q's games, not for X's side.
    season.lines.append(line("Q", "X", "W", 6, 50.0, minutes=0.0))
    season.upcoming(31, 5, "X", "O")
    season.upcoming(32, 6, "N", "X")
    season.upcoming(33, 7, "X", "V")
    # Lines of a game not marked played count for nothing either.
    season.lines.append(line("P", "X", "O", 31, 100.0))
    return season


X_PLAYERS = [player(code, "Guard", "X") for code in ("P", "Q", "R", "S")]


def results(doc: dict, code: str) -> list[tuple]:
    return [(f["opponent"], f["level"], f["pct"], f["points"], f["reason"]) for f in entry(doc, code)["fixtures"]]


def test_pct_level_and_points_follow_the_opponents_points_allowed_against_the_league_average():
    doc = generous_and_stingy().build(X_PLAYERS)

    # pct ±14.5 rounds away from zero; points use the unrounded average and pct (Q: 20 × 0.145 = 2.9).
    assert results(doc, "P") == [("O", 1, 15, 1.5, None), ("N", 5, -15, -1.5, None),
                                 ("V", None, None, None, "no_opponent_data")]
    assert results(doc, "Q") == [("O", 1, 15, 2.9, None), ("N", 5, -15, -2.9, None),
                                 ("V", None, None, None, "no_opponent_data")]
    assert results(doc, "S") == [("O", 1, 15, -0.2, None), ("N", 5, -15, 0.2, None),
                                 ("V", None, None, None, "no_opponent_data")]


def test_average_counts_games_played_for_his_current_club_rounded_half_away_from_zero():
    doc = generous_and_stingy().build(X_PLAYERS)

    # P: 10, 10, 10, 11 for X (his 100 for Y and in an unplayed game left out) = 10.25.
    assert entry(doc, "P")["average"] == 10.3
    # Q: 20 in three games; the game he sat out is not one of them.
    assert entry(doc, "Q")["average"] == 20.0
    # S: -1, -1, -1, -2 = -1.25.
    assert entry(doc, "S")["average"] == -1.3


def test_a_player_with_fewer_than_three_games_for_his_club_has_no_average_or_points_but_a_level():
    doc = generous_and_stingy().build(X_PLAYERS)

    assert entry(doc, "R")["average"] is None
    assert results(doc, "R") == [("O", 1, 15, None, None), ("N", 5, -15, None, None),
                                 ("V", None, None, None, "no_opponent_data")]


def test_fantasy_points_carry_a_tenth_of_pir_in_a_win():
    season = Season()
    for code, opponent in enumerate(["B", "C", "D"], start=1):
        season.games.append(game(code, 1, "A", opponent, played=True))
        season.lines += [line("P", "A", opponent, code, 10.0, won=True),
                         line(f"FILL-{opponent}", opponent, "A", code, 10.0, home=False)]
    season.upcoming(4, 2, "D", "A")

    doc = season.build([player("P", "Guard", "A"), player("Q", "Guard", "D")])

    assert entry(doc, "P")["average"] == 11.0
    # A allowed 10 a game against a league side of (11 + 10) / 2 = 10.5: pct 62 × (10 / 10.5 − 1) = −2.95.
    assert results(doc, "Q") == [("A", 3, -3, None, None)]


# --- Levels -----------------------------------------------------------------------------------


@pytest.mark.parametrize("pct, expected", [
    (40.0, 1), (8.0, 1), (7.999, 2), (2.0, 2), (1.999, 3), (0.0, 3), (-3.499, 3),
    (-3.5, 4), (-8.999, 4), (-9.0, 5), (-40.0, 5),
])
def test_levels_follow_the_band_table_at_each_edge(pct, expected):
    assert player_difficulty.level(pct) == expected


def test_the_level_is_read_from_the_unrounded_pct():
    # league 100, allowed(O) 112.5: pct = 62 × 0.125 = 7.75, level 2, though it is written as 8.
    season = Season()
    season.played(1, "O", "A", 87.5, 112.5)
    season.played(2, "O", "B", 87.5, 112.5)
    season.played(3, "B", "O", 112.5, 87.5)
    season.upcoming(4, 2, "A", "O")

    doc = season.build([player("P", "Guard", "A")])

    assert results(doc, "P") == [("O", 2, 8, None, None)]


# --- When it cannot be decided ----------------------------------------------------------------


def test_with_no_game_played_every_fixture_has_no_opponent_data_and_no_average():
    season = Season()
    season.upcoming(1, 1, "MAD", "BAR")
    season.upcoming(2, 2, "BAR", "MAD")
    # Lines of a game not yet marked played count for nothing.
    season.lines += [line("P", "MAD", "BAR", 1, 30.0) for _ in range(3)]

    doc = season.build([player("P", "Guard", "MAD"), player("Q", "Guard", "BAR")])

    for code in ("P", "Q"):
        assert entry(doc, code)["average"] is None
        assert [f["reason"] for f in entry(doc, code)["fixtures"]] == ["no_opponent_data"] * 2
        assert all((f["level"], f["pct"], f["points"]) == (None, None, None) for f in entry(doc, code)["fixtures"])


# --- The command ------------------------------------------------------------------------------

SCHEMA = json.loads((test_site_data.SCHEMAS / "player-difficulty.schema.json").read_text(encoding="utf-8"))
MIROTIC = "000796"  # in the identity file, on no roster of the sample season


def lines_for_the_played_games(out: Path) -> list[gamelog.Line]:
    """One line per side of every played sample game, by a rostered player, and three for Mirotic."""
    games = test_site_data.read(out, "games")["games"]
    players = test_site_data.read(out, "players")["players"]
    first = {}
    for p in players:
        first.setdefault(p["club"], p)
    lines = []
    for g in (g for g in games if g["played"]):
        for club, opponent, home in ((g["home"], g["away"], True), (g["away"], g["home"], False)):
            who = first.get(club)
            if who is None:  # a club with no rostered player in the sample
                continue
            lines.append(dataclasses.replace(
                test_site_data.line(who["code"], who["code"], club, g["game_code"], g["round"]),
                opponent=opponent, home=home, won=(g["home_score"] > g["away_score"]) == home,
                pir=float(40 + g["game_code"] % 13 * (5 if home else -2)),
            ))
    vir = [l for l in lines if l.team_code == "VIR"][:3]
    lines += [dataclasses.replace(l, player_code=MIROTIC, player_name="MIROTIC, NIKOLA", pir=7.0) for l in vir]
    return lines


def test_the_command_writes_player_difficulty_that_passes_its_schema_and_changes_no_tracked_file(league, tmp_path):
    assert test_site_data.run(tmp_path / "first") == 0
    league.lines = lines_for_the_played_games(tmp_path / "first")
    before = test_site_data.snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert test_site_data.snapshot(test_site_data.REPO) == before
    doc = test_site_data.read(tmp_path / "out", "player-difficulty")
    players = test_site_data.read(tmp_path / "out", "players")["players"]
    clubs = test_site_data.read(tmp_path / "out", "difficulty")["clubs"]
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert [p["code"] for p in doc["players"]] == sorted(p["code"] for p in players)
    club_of = {p["code"]: p["club"] for p in players}
    # A player who has left his club (Dubai's Justin Anderson in the feed) has no fixtures to come.
    left = {p["code"] for p in players if p["left_club_on"]}
    assert left
    seen: dict[tuple[str, int], tuple] = {}
    for p in doc["players"]:
        expected = [] if p["code"] in left else [
            (f["game_code"], f["round"], f["opponent"], f["home"]) for f in clubs.get(club_of[p["code"]], [])[:5]
        ]
        assert [(f["game_code"], f["round"], f["opponent"], f["home"]) for f in p["fixtures"]] == expected
        for f in p["fixtures"]:
            assert f["level"] is None or (type(f["level"]) is int and 1 <= f["level"] <= 5)
            key = (club_of[p["code"]], f["game_code"])
            assert seen.setdefault(key, (f["level"], f["pct"])) == (f["level"], f["pct"])
    assert {f["level"] for p in doc["players"] for f in p["fixtures"]} - {None}, "some fixture should be decided"
    # On no roster: the club of his latest line, its fixtures, and his games for it.
    assert club_of[MIROTIC] == "VIR"
    own = [l.game_points for l in league.lines if l.player_code == MIROTIC]
    assert len(own) == 3 and entry(doc, MIROTIC)["average"] == round(sum(own) / 3, 1)
    assert [f["game_code"] for f in entry(doc, MIROTIC)["fixtures"]] == [f["game_code"] for f in clubs["VIR"][:5]]
    assert any(f["points"] is not None for f in entry(doc, MIROTIC)["fixtures"])


def test_player_difficulty_that_breaks_its_schema_is_refused_and_nothing_is_written(league, monkeypatch, tmp_path, capsys):
    real = player_difficulty.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        doc["weight"] = "K"
        return doc

    monkeypatch.setattr(player_difficulty, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "player-difficulty.json $.weight" in said


def test_the_committed_sample_has_every_sample_player_with_his_clubs_first_five_fixtures():
    sample = test_site_data.REPO / "web" / "sample-data"
    read = lambda name: json.loads((sample / f"{name}.json").read_text(encoding="utf-8"))
    doc = read("player-difficulty")
    players = read("players")["players"]
    clubs = read("difficulty")["clubs"]

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert [p["code"] for p in doc["players"]] == sorted(p["code"] for p in players)
    club_of = {p["code"]: p["club"] for p in players}
    left = {p["code"] for p in players if p["left_club_on"]}
    for p in doc["players"]:
        expected = [] if p["code"] in left else [f["game_code"] for f in clubs.get(club_of[p["code"]], [])[:5]]
        assert [f["game_code"] for f in p["fixtures"]] == expected
    levels = {f["level"] for p in doc["players"] for f in p["fixtures"]}
    assert levels >= {1, 2, 3, 4, 5}, "a played season should give every level"
