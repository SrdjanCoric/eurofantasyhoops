"""``match-clubs.json``: the Fantasy rows of each club, as the match page's Fantasy tab lists them.

The rules are tested on the builder with roster players, played lines and injury entries made from
the package's own types and the shape ``injuries.json`` holds; the command's rows are then checked
against its own ``all-players.json`` and ``club-pages.json`` on the captured feed. Nothing reaches
the network.
"""

from __future__ import annotations

import dataclasses

import pytest

import test_site_data
from elfantasy import match_clubs
from elfantasy.models import Player
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI, with_prices
from test_site_match_comparison import CLUBS, GAMES, written
from test_site_player_fantasy_points import abass, season  # noqa: F401  (fixture)

ROW = ["player", "price", "last5", "season", "status"]


def roster(code: str, club: str = "AAA", *, active: bool = True) -> Player:
    return Player(code=code, name=code, team_code=club, position="Guard", active=active)


def entry(code: str, status: str) -> dict:
    return {"player_code": code, "status": status}


def games_of(*pirs: float) -> list:
    """His played lines, oldest first, one per PIR, all losses (so fantasy points = PIR)."""
    return [
        dataclasses.replace(test_site_data.line("X", "X", "AAA", i, i), pir=float(p), won=False)
        for i, p in enumerate(pirs, start=1)
    ]


def rows(club: str = "AAA", *, people, played=None, prices=None, entries=(), names=None) -> list[dict]:
    names = names or {p.code: p.code for p in people}
    players = [{"code": c, "name": n, "position": "Guard", "club": "AAA"} for c, n in names.items()]
    doc = match_clubs.build(CLUBS, GAMES, [], players, roster=people, played=played or {}, prices=prices or {},
                            injuries_doc={"entries": list(entries)})
    return doc["clubs"][club]["players"]


def test_the_rows_are_active_roster_players_who_have_played_or_have_a_price():
    people = [
        roster("PLAYED"), roster("PRICED"), roster("NEITHER"), roster("GONE", active=False),
        roster("OTHER", club="BBB"),
    ]
    names = {p.code: p.code for p in people} | {"BOXONLY": "BOXONLY"}
    played = {"PLAYED": games_of(10), "GONE": games_of(10), "BOXONLY": games_of(10), "OTHER": games_of(10)}

    found = rows(people=people, played=played, prices={"PRICED": 9.5, "NEITHER": None}, names=names)

    assert [r["player"] for r in found] == ["PLAYED", "PRICED"]
    assert all(list(r) == ROW for r in found)


def test_a_player_not_in_players_json_is_left_out():
    people = [roster("KNOWN"), roster("UNKNOWN")]

    found = rows(people=people, played={"KNOWN": games_of(5), "UNKNOWN": games_of(5)}, names={"KNOWN": "Known"})

    assert [r["player"] for r in found] == ["KNOWN"]


def test_a_row_holds_price_fantasy_points_over_the_last_five_and_the_season_and_the_injury_status():
    people = [roster("A"), roster("B")]
    played = {"A": games_of(1, 2, 3, 4, 5, 6, 7)}

    found = {r["player"]: r for r in rows(people=people, played=played, prices={"A": 12.3, "B": 6.0},
                                          entries=[entry("B", "out"), entry("OTHER", "doubtful")])}

    assert found["A"] == {"player": "A", "price": 12.3, "last5": pytest.approx(5.0), "season": pytest.approx(4.0),
                          "status": None}
    assert found["B"] == {"player": "B", "price": 6.0, "last5": None, "season": None, "status": "out"}


def test_rows_are_ordered_by_last_five_then_season_then_name_with_no_games_last():
    people = [roster(c) for c in ("P1", "P2", "P3", "P4", "P5", "P6")]
    played = {
        "P1": games_of(10, 10),          # last5 10, season 10
        "P2": games_of(0, 20),           # last5 10, season 10, name "Ábel" before "Bo"
        "P3": games_of(30, 0, 0, 0, 0, 20),  # last5 4, season 50/6
        "P4": games_of(50, 0, 0, 0, 0, 20),  # last5 4, season 70/6
        "P5": games_of(12),
    }
    names = {"P1": "Bo", "P2": "Ábel", "P3": "Cy", "P4": "Dee", "P5": "Eve", "P6": "Al"}

    found = rows(people=people, played=played, prices={"P6": 5.0}, names=names)

    assert [r["player"] for r in found] == ["P5", "P2", "P1", "P4", "P3", "P6"]


# --- The command ------------------------------------------------------------------------


def test_the_commands_rows_agree_with_all_players_and_the_club_pages_roster(season, monkeypatch, tmp_path):
    season.lines = [abass(r, pir=float(3 * r)) for r in range(1, 8)]
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 12.5, LONATI: 7.0})

    clubs = written(tmp_path / "out")["clubs"]
    table = {r["code"]: r for r in test_site_data.read(tmp_path / "out", "all-players")["players"]}
    pages = test_site_data.read(tmp_path / "out", "club-pages")["clubs"]

    for code, club in clubs.items():
        roster_codes = {r["player_code"] for r in pages[code]["roster"]}
        assert {r["player"] for r in club["players"]} <= roster_codes
    vir = {r["player"]: r for r in clubs["VIR"]["players"]}
    assert vir[ABASS]["price"] == 12.5
    assert vir[ABASS]["last5"] == pytest.approx(table[ABASS]["last5"])
    assert vir[ABASS]["season"] == pytest.approx(table[ABASS]["fantasy_points"])
    lonati = next(c for c in clubs.values() if LONATI in {r["player"] for r in c["players"]})
    assert next(r for r in lonati["players"] if r["player"] == LONATI)["last5"] is None
