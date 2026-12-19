"""``defence-vs-position.json``'s ``pir`` block: PIR each club scores and allows per game, with ranks.

Tested on the builder with real ``gamelog.Line`` objects and rows shaped as ``games.json`` and
``players.json`` hold them, then through the command on the captured season feed, as in
``test_defence_vs_position``. Nothing reaches the network.
"""

from __future__ import annotations

import pytest

import test_site_data
from elfantasy import defence_vs_position
from test_defence_vs_position import schema
from test_difficulty import game, line, player
from test_site_data import league, no_network  # noqa: F401  (fixtures)

import jsonschema

KEYS = ("scored", "allowed", "guards", "forwards", "centers")


def build(games, *, clubs=("BAR", "MAD"), lines=(), players=()) -> dict:
    return defence_vs_position.build(list(games), list(lines), list(players), list(clubs))


def pir(doc: dict, club: str) -> dict:
    return next(c for c in doc["clubs"] if c["club"] == club)["pir"]


def values(doc: dict, club: str) -> dict:
    return {k: v["value"] for k, v in pir(doc, club).items()}


def ranks(doc: dict, key: str) -> dict[str, int | None]:
    return {c["club"]: c["pir"][key]["rank"] for c in doc["clubs"]}


def test_every_club_carries_a_pir_block_after_its_fantasy_point_fields():
    doc = build([game(1, 1, "MAD", "BAR", played=True)])

    for c in doc["clubs"]:
        assert list(c) == ["club", "games", "guards", "forwards", "centers", "all", "pir", "last5", "last3"]
        assert list(c["pir"]) == list(KEYS)
        assert all(list(c["pir"][k]) == ["value", "rank"] for k in KEYS)


def test_pir_is_plain_pir_per_game_scored_by_the_club_and_allowed_to_its_opponents_by_position():
    games = [
        game(1, 1, "MAD", "BAR", played=True),
        game(2, 2, "BAR", "MAD", played=True),
        # Not played: its lines must not count.
        game(3, 3, "MAD", "BAR"),
    ]
    players = [player("G1", "Guard", "BAR"), player("F1", "Forward", "BAR"), player("C1", "Center", "BAR"),
               player("NP", None, "BAR"), player("MG", "Guard", "MAD"), player("MC", "Center", "MAD")]
    lines = [
        # BAR against MAD. A win adds nothing: these are PIR, not fantasy points.
        line("G1", club="BAR", opponent="MAD", home=False, pir=10.0, won=True, game_code=1),
        line("F1", club="BAR", opponent="MAD", home=False, pir=-2.0, won=True, game_code=1),
        line("C1", club="BAR", opponent="MAD", home=True, pir=12.0, minutes=0.0, game_code=2),
        # A player with no position counts in the totals only.
        line("NP", club="BAR", opponent="MAD", home=True, pir=4.0, game_code=2),
        line("G1", club="BAR", opponent="MAD", home=False, pir=99.0, game_code=3),
        # MAD against BAR.
        line("MG", club="MAD", opponent="BAR", home=True, pir=20.0, game_code=1),
        line("MC", club="MAD", opponent="BAR", home=False, pir=6.0, game_code=2),
    ]
    doc = build(games, lines=lines, players=players)

    assert values(doc, "BAR") == {"scored": 12.0, "allowed": 13.0, "guards": 10.0, "forwards": 0, "centers": 3.0}
    assert values(doc, "MAD") == {"scored": 13.0, "allowed": 12.0, "guards": 5.0, "forwards": -1.0, "centers": 6.0}


def test_rank_one_is_the_highest_value_and_clubs_exactly_level_share_a_rank():
    clubs = ["ASV", "BAR", "MAD", "OLY"]
    games = [game(1, 1, "ASV", "BAR", played=True), game(2, 1, "MAD", "OLY", played=True)]
    players = [player(c, "Guard", c) for c in clubs]
    lines = [
        line("ASV", club="ASV", opponent="BAR", home=True, pir=10.0, game_code=1),
        line("BAR", club="BAR", opponent="ASV", home=False, pir=10.0, game_code=1),
        line("MAD", club="MAD", opponent="OLY", home=True, pir=30.0, game_code=2),
        line("OLY", club="OLY", opponent="MAD", home=False, pir=-5.0, game_code=2),
    ]
    doc = build(games, clubs=clubs, lines=lines, players=players)

    # ASV and BAR both scored and allowed 10: they share 2nd, and the next club is 4th.
    assert ranks(doc, "scored") == {"MAD": 1, "ASV": 2, "BAR": 2, "OLY": 4}
    assert ranks(doc, "allowed") == {"OLY": 1, "ASV": 2, "BAR": 2, "MAD": 4}
    assert ranks(doc, "guards") == ranks(doc, "allowed")
    # No centre played: every club gives up 0 to centres, all level.
    assert ranks(doc, "centers") == {"ASV": 1, "BAR": 1, "MAD": 1, "OLY": 1}


def test_a_club_with_no_played_game_has_every_pir_value_and_rank_null():
    games = [game(1, 1, "MAD", "BAR", played=True), game(2, 2, "PAN", "MAD")]
    doc = build(games, clubs=["BAR", "MAD", "PAN"])

    assert pir(doc, "PAN") == {k: {"value": None, "rank": None} for k in KEYS}
    # No line in the played game: BAR and MAD are level at 0 and share 1st.
    assert ranks(doc, "scored") == {"BAR": 1, "MAD": 1, "PAN": None}


def test_the_command_writes_the_pir_block_that_passes_the_schema(league, tmp_path):
    assert test_site_data.run(tmp_path / "first") == 0
    games = test_site_data.read(tmp_path / "first", "games")["games"]
    players = test_site_data.read(tmp_path / "first", "players")["players"]
    by_club: dict[str, list[dict]] = {}
    for p in players:
        by_club.setdefault(p["club"], []).append(p)
    league.lines = [
        line(who["code"], club=attacker, opponent=defender, home=attacker == g["home"],
             pir=float(3 + g["game_code"] % 7 + i), game_code=g["game_code"])
        for g in games if g["played"]
        for attacker, defender in ((g["home"], g["away"]), (g["away"], g["home"]))
        for i, who in enumerate(by_club.get(attacker, []))
    ]

    assert test_site_data.run(tmp_path / "out") == 0

    doc = test_site_data.read(tmp_path / "out", "defence-vs-position")
    jsonschema.Draft202012Validator(schema()).validate(doc)
    played = [c for c in doc["clubs"] if c["games"]]
    assert played, "the captured feed should hold played games"
    assert all(c["pir"][k]["rank"] is not None for c in played for k in c["pir"])
    assert any(c["pir"]["scored"]["value"] > 0 for c in played)
    assert sum(c["pir"]["scored"]["value"] * c["games"] for c in played) == pytest.approx(
        sum(c["pir"]["allowed"]["value"] * c["games"] for c in played))


def test_a_pir_block_that_breaks_the_schema_is_refused(league, monkeypatch, tmp_path, capsys):
    real = defence_vs_position.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        doc["clubs"][0]["pir"]["scored"]["rank"] = 0
        return doc

    monkeypatch.setattr(defence_vs_position, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "defence-vs-position.json $.clubs[0].pir.scored.rank" in said
