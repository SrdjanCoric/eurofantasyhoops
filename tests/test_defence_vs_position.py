"""``defence-vs-position.json``: fantasy points each club gives up per game to guards, forwards and centers.

The rules are first tested on the builder with real ``gamelog.Line`` objects and rows shaped as
``games.json`` and ``players.json`` hold them. The command is then run on the captured season feed
through the package's own readers, as in ``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import json

import jsonschema
import pytest

import test_site_data
from elfantasy import defence_vs_position
from test_difficulty import game, line, player
from test_site_data import league, no_network  # noqa: F401  (fixtures)

POSITIONS = ("guards", "forwards", "centers")
PIR_FIELDS = ("scored", "allowed", *POSITIONS)


def build(games, *, clubs=("BAR", "MAD"), lines=(), players=()) -> dict:
    return defence_vs_position.build(list(games), list(lines), list(players), list(clubs))


def entry(doc: dict, club: str) -> dict:
    return next(c for c in doc["clubs"] if c["club"] == club)


def values(doc: dict, club: str) -> tuple:
    found = entry(doc, club)
    return tuple(found[p]["value"] for p in POSITIONS)


def ranks(doc: dict, position: str) -> dict[str, int | None]:
    return {c["club"]: c[position]["rank"] for c in doc["clubs"]}


# --- The file ---------------------------------------------------------------------------------


def test_every_club_is_listed_a_to_z_with_its_fields_in_the_stated_order():
    doc = build([game(1, 1, "MAD", "BAR", played=True)], clubs=["PAN", "MAD", "BAR"])

    assert list(doc) == ["clubs"]
    assert [c["club"] for c in doc["clubs"]] == ["BAR", "MAD", "PAN"]
    for c in doc["clubs"]:
        assert list(c) == ["club", "games", "guards", "forwards", "centers", "all", "pir", "last5", "last3"]
        assert all(list(c[p]) == ["value", "rank"] for p in POSITIONS)
        for window in ("last5", "last3"):
            assert list(c[window]) == ["games", "scored", "allowed", "guards", "forwards", "centers"]
            assert all(list(c[window][k]) == ["value", "rank"] for k in PIR_FIELDS)


def test_games_count_the_clubs_played_games_only():
    games = [
        game(1, 1, "MAD", "BAR", played=True),
        game(2, 2, "BAR", "MAD", played=True),
        game(3, 3, "MAD", "PAN", played=True),
        game(4, 4, "MAD", "BAR"),
    ]
    doc = build(games, clubs=["BAR", "MAD", "PAN"])

    assert [(c["club"], c["games"]) for c in doc["clubs"]] == [("BAR", 2), ("MAD", 3), ("PAN", 1)]


# --- Values -----------------------------------------------------------------------------------


def test_a_value_is_every_opposing_players_fantasy_points_at_that_position_over_games_played():
    games = [game(1, 1, "MAD", "BAR", played=True), game(2, 2, "BAR", "MAD", played=True)]
    players = [player("G1", "Guard", "BAR"), player("G2", "Guard", "BAR"), player("F1", "Forward", "BAR"),
               player("C1", "Center", "BAR"), player("MG", "Guard", "MAD")]
    lines = [
        # Against MAD: two BAR guards in game 1, one in game 2; a win adds a tenth of PIR.
        line("G1", club="BAR", opponent="MAD", home=False, pir=10.0, won=True, game_code=1),
        line("G2", club="BAR", opponent="MAD", home=False, pir=-4.0, won=True, game_code=1),
        line("G1", club="BAR", opponent="MAD", home=True, pir=8.0, game_code=2),
        # Any minutes count, even none.
        line("F1", club="BAR", opponent="MAD", home=True, pir=3.0, minutes=0.0, game_code=2),
        line("C1", club="BAR", opponent="MAD", home=True, pir=12.0, minutes=2.0, game_code=2),
        # Against BAR.
        line("MG", club="MAD", opponent="BAR", home=True, pir=20.0, game_code=1),
    ]
    doc = build(games, lines=lines, players=players)

    guards = (11.0 + -4.0 + 0.4 + 8.0) / 2
    assert values(doc, "MAD") == (pytest.approx(guards), 1.5, 6.0)
    assert entry(doc, "MAD")["all"] == pytest.approx(guards + 1.5 + 6.0)
    assert values(doc, "BAR") == (10.0, 0, 0)
    assert entry(doc, "BAR")["all"] == 10.0


def test_a_player_with_no_known_position_is_left_out():
    games = [game(1, 1, "MAD", "BAR", played=True)]
    players = [player("G1", "Guard", "BAR"), player("NP", None, "BAR")]
    lines = [
        line("G1", club="BAR", opponent="MAD", home=False, pir=10.0),
        line("NP", club="BAR", opponent="MAD", home=False, pir=30.0),
        line("UNLISTED", club="BAR", opponent="MAD", home=False, pir=50.0),
    ]
    doc = build(games, lines=lines, players=players)

    assert values(doc, "MAD") == (10.0, 0, 0)
    assert entry(doc, "MAD")["all"] == 10.0


def test_a_position_no_opposing_player_has_played_is_zero_and_ranked():
    doc = build([game(1, 1, "MAD", "BAR", played=True)])

    for club in ("BAR", "MAD"):
        assert values(doc, club) == (0, 0, 0)
        assert entry(doc, club)["all"] == 0
    # Both give up 0: level, so both are first.
    assert ranks(doc, "guards") == {"BAR": 1, "MAD": 1}


def test_a_club_that_has_played_no_game_has_every_value_rank_and_all_null():
    games = [game(1, 1, "MAD", "BAR", played=True), game(2, 2, "PAN", "MAD")]
    doc = build(games, clubs=["BAR", "MAD", "PAN"])

    pan = entry(doc, "PAN")
    assert pan["games"] == 0
    assert all(pan[p] == {"value": None, "rank": None} for p in POSITIONS)
    assert pan["all"] is None
    assert ranks(doc, "centers") == {"BAR": 1, "MAD": 1, "PAN": None}


# --- Ranks ------------------------------------------------------------------------------------


def test_rank_one_gives_up_the_most_and_clubs_exactly_level_share_a_rank():
    clubs = ["ASV", "BAR", "MAD", "OLY", "PAN"]
    games = [
        game(1, 1, "ASV", "BAR", played=True),
        game(2, 1, "MAD", "OLY", played=True),
        game(3, 1, "PAN", "ZAL", played=True),
    ]
    players = [player("A", "Guard", "ASV"), player("B", "Guard", "BAR"), player("M", "Guard", "MAD"),
               player("O", "Guard", "OLY"), player("Z", "Guard", "ZAL")]
    lines = [
        line("B", club="BAR", opponent="ASV", home=False, pir=10.0, game_code=1),  # ASV gives up 10
        line("A", club="ASV", opponent="BAR", home=True, pir=10.0, game_code=1),  # BAR gives up 10
        line("O", club="OLY", opponent="MAD", home=False, pir=10.0001, game_code=2),  # MAD a touch more
        line("M", club="MAD", opponent="OLY", home=True, pir=25.0, game_code=2),  # OLY the most
        # PAN gives up nothing at guard: 0, last.
    ]
    doc = build(games, clubs=clubs, lines=lines, players=players)

    assert ranks(doc, "guards") == {"ASV": 3, "BAR": 3, "MAD": 2, "OLY": 1, "PAN": 5}
    # Nobody gives up anything at forward: all five are level.
    assert ranks(doc, "forwards") == {"ASV": 1, "BAR": 1, "MAD": 1, "OLY": 1, "PAN": 1}


def test_clubs_with_the_same_pir_total_over_the_same_games_share_a_rank():
    # Barcelona's and Bayern's players both scored 1362 PIR in 15 games: 90.8 each.
    clubs = ["BAR", "MUN", "OLY"]
    games = [game(n, n, home, "OLY" if home != "OLY" else "BAR", played=True)
             for n, home in enumerate(["BAR"] * 15 + ["MUN"] * 15, start=1)]
    players = [player("B", "Guard", "BAR"), player("U", "Guard", "MUN"), player("O", "Guard", "OLY")]
    lines = (
        [line("B", club="BAR", opponent="OLY", home=True, pir=pir, game_code=n)
         for n, pir in enumerate([90.0] * 14 + [102.0], start=1)]
        + [line("U", club="MUN", opponent="OLY", home=True, pir=pir, game_code=n)
           for n, pir in enumerate([91.0] * 14 + [88.0], start=16)]
    )
    doc = build(games, clubs=clubs, lines=lines, players=players)

    scored = {c["club"]: c["pir"]["scored"] for c in doc["clubs"]}
    assert scored["BAR"]["value"] == scored["MUN"]["value"] == 90.8
    assert scored["BAR"]["rank"] == scored["MUN"]["rank"] == 1


def test_twenty_clubs_that_have_all_played_each_rank_by_how_many_clubs_give_up_more():
    clubs = [f"C{i:02d}" for i in range(20)]
    games = [game(i, 1, clubs[i], clubs[i + 1], played=True) for i in range(0, 20, 2)]
    players = [player(f"{p}{c}", position, c) for c in clubs for p, position in (("g", "Guard"), ("f", "Forward"), ("c", "Center"))]
    lines = [
        line(f"{p}{g['away' if side == 'home' else 'home']}", club=g["away" if side == "home" else "home"],
             opponent=g[side], home=side == "away", pir=float((n * 7 + k * 3) % 23), game_code=g["game_code"])
        for n, g in enumerate(games)
        for side in ("home", "away")
        for k, p in enumerate("gfc")
    ]
    doc = build(games, clubs=clubs, lines=lines, players=players)

    for position in POSITIONS:
        values = {c["club"]: c[position]["value"] for c in doc["clubs"]}
        assert ranks(doc, position) == {
            club: 1 + sum(1 for other in values.values() if other > value) for club, value in values.items()}


# --- The last 5 games -------------------------------------------------------------------------


def last5(doc: dict, club: str) -> dict:
    return entry(doc, club)["last5"]


def test_last5_holds_the_season_blocks_numbers_when_a_club_has_played_five_games_or_fewer():
    games = [game(1, 1, "MAD", "BAR", played=True), game(2, 2, "BAR", "MAD", played=True), game(3, 3, "MAD", "BAR")]
    players = [player("G1", "Guard", "BAR"), player("C1", "Center", "MAD")]
    lines = [
        line("G1", club="BAR", opponent="MAD", home=False, pir=10.0, game_code=1),
        line("G1", club="BAR", opponent="MAD", home=True, pir=6.0, game_code=2),
        line("C1", club="MAD", opponent="BAR", home=True, pir=4.0, game_code=1),
        line("XX", club="MAD", opponent="BAR", home=False, pir=3.0, game_code=2),
    ]
    doc = build(games, lines=lines, players=players)

    for club in ("BAR", "MAD"):
        assert last5(doc, club) == {"games": 2, **entry(doc, club)["pir"]}
        assert entry(doc, club)["last3"] == last5(doc, club)
    assert last5(doc, "MAD")["guards"] == {"value": 8.0, "rank": 1}
    assert last5(doc, "BAR")["allowed"] == {"value": 3.5, "rank": 2}


def test_last5_counts_only_a_clubs_five_latest_played_games_by_tip_off():
    # MAD plays seven games; codes run against tip-off so the order must come from the date.
    dates = ["2026-10-0%dT18:00:00Z" % d for d in (7, 6, 5, 4, 3, 2, 1)]
    games = [game(code, code, "MAD", "BAR", date, played=True) for code, date in zip(range(1, 8), dates)]
    games.append(game(8, 8, "MAD", "BAR", "2026-10-09T18:00:00Z"))  # not played: ignored
    players = [player("G1", "Guard", "BAR"), player("F1", "Forward", "MAD")]
    lines = [line("G1", club="BAR", opponent="MAD", home=False, pir=float(code), game_code=code) for code in range(1, 8)]
    lines += [line("F1", club="MAD", opponent="BAR", home=True, pir=2.0 * code, game_code=code) for code in range(1, 8)]
    doc = build(games, lines=lines, players=players)

    # The latest five by tip-off are games 1 to 5.
    mad = last5(doc, "MAD")
    assert mad["games"] == 5
    assert mad["guards"]["value"] == pytest.approx((1 + 2 + 3 + 4 + 5) / 5)
    assert mad["allowed"]["value"] == pytest.approx(3.0)
    assert mad["scored"]["value"] == pytest.approx(6.0)
    assert last5(doc, "BAR")["forwards"]["value"] == pytest.approx(6.0)
    assert entry(doc, "MAD")["pir"]["guards"]["value"] == pytest.approx(4.0)


def test_last3_counts_only_a_clubs_three_latest_played_games_by_tip_off():
    # Same seven games as above: the latest three by tip-off are games 1 to 3.
    dates = ["2026-10-0%dT18:00:00Z" % d for d in (7, 6, 5, 4, 3, 2, 1)]
    games = [game(code, code, "MAD", "BAR", date, played=True) for code, date in zip(range(1, 8), dates)]
    players = [player("G1", "Guard", "BAR"), player("F1", "Forward", "MAD")]
    lines = [line("G1", club="BAR", opponent="MAD", home=False, pir=float(code), game_code=code) for code in range(1, 8)]
    lines += [line("F1", club="MAD", opponent="BAR", home=True, pir=2.0 * code, game_code=code) for code in range(1, 8)]
    doc = build(games, lines=lines, players=players)

    mad = entry(doc, "MAD")["last3"]
    assert mad["games"] == 3
    assert mad["guards"]["value"] == pytest.approx((1 + 2 + 3) / 3)
    assert mad["allowed"]["value"] == pytest.approx(2.0)
    assert mad["scored"]["value"] == pytest.approx(4.0)
    assert mad["guards"]["rank"] == 1 and mad["scored"]["rank"] == 1
    assert entry(doc, "BAR")["last3"]["forwards"] == {"value": pytest.approx(4.0), "rank": 1}
    assert last5(doc, "MAD")["games"] == 5


def test_last5_takes_a_played_game_with_no_tip_off_date_as_the_oldest():
    games = [game(code, code, "MAD", "BAR", "2026-10-%02dT18:00:00Z" % code, played=True) for code in range(1, 6)]
    games.append(game(6, 6, "MAD", "BAR", None, played=True))
    lines = [line("G1", club="BAR", opponent="MAD", home=False, pir=float(code), game_code=code) for code in range(1, 7)]
    doc = build(games, lines=lines, players=[player("G1", "Guard", "BAR")])

    assert last5(doc, "MAD")["guards"]["value"] == pytest.approx(3.0)


def test_last5_ranks_highest_first_among_clubs_with_games_and_a_club_with_none_is_null():
    games = [
        game(1, 1, "ASV", "BAR", played=True),
        game(2, 2, "ASV", "BAR", played=True),
        game(3, 1, "MAD", "OLY", played=True),
        game(4, 9, "PAN", "MAD"),
    ]
    players = [player("A", "Guard", "ASV"), player("B", "Guard", "BAR"), player("M", "Guard", "MAD"), player("O", "Guard", "OLY")]
    lines = [
        line("B", club="BAR", opponent="ASV", home=False, pir=10.0, game_code=1),
        line("B", club="BAR", opponent="ASV", home=False, pir=20.0, game_code=2),  # ASV: 15
        line("A", club="ASV", opponent="BAR", home=True, pir=15.0, game_code=1),
        line("A", club="ASV", opponent="BAR", home=True, pir=15.0, game_code=2),  # BAR: 15, level with ASV
        line("O", club="OLY", opponent="MAD", home=False, pir=30.0, game_code=3),  # MAD: 30
        line("M", club="MAD", opponent="OLY", home=True, pir=1.0, game_code=3),  # OLY: 1
    ]
    doc = build(games, clubs=["ASV", "BAR", "MAD", "OLY", "PAN"], lines=lines, players=players)

    assert {c["club"]: c["last5"]["guards"]["rank"] for c in doc["clubs"]} == {"ASV": 2, "BAR": 2, "MAD": 1, "OLY": 4, "PAN": None}
    pan = last5(doc, "PAN")
    assert pan == {"games": 0, **{k: {"value": None, "rank": None} for k in PIR_FIELDS}}
    assert {c["club"]: c["last3"]["guards"]["rank"] for c in doc["clubs"]} == {"ASV": 2, "BAR": 2, "MAD": 1, "OLY": 4, "PAN": None}
    assert entry(doc, "PAN")["last3"] == pan


# --- The command ------------------------------------------------------------------------------


def schema() -> dict:
    return json.loads((test_site_data.SCHEMAS / "defence-vs-position.schema.json").read_text(encoding="utf-8"))


def test_the_command_writes_defence_vs_position_that_passes_its_schema_and_changes_no_tracked_file(league, tmp_path):
    assert test_site_data.run(tmp_path / "first") == 0
    games = test_site_data.read(tmp_path / "first", "games")["games"]
    players = test_site_data.read(tmp_path / "first", "players")["players"]
    by_club: dict[str, list[dict]] = {}
    for p in players:
        if p["position"]:
            by_club.setdefault(p["club"], []).append(p)
    league.lines = [
        line(who["code"], club=attacker, opponent=defender, home=attacker == g["home"],
             pir=float(5 + g["game_code"] % 11 + i), won=False, game_code=g["game_code"])
        for g in games if g["played"]
        for attacker, defender in ((g["home"], g["away"]), (g["away"], g["home"]))
        for i, who in enumerate(by_club.get(attacker, []))
    ]
    before = test_site_data.snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert test_site_data.snapshot(test_site_data.REPO) == before
    doc = test_site_data.read(tmp_path / "out", "defence-vs-position")
    clubs = test_site_data.read(tmp_path / "out", "clubs")["clubs"]
    jsonschema.Draft202012Validator(schema()).validate(doc)
    assert [c["club"] for c in doc["clubs"]] == sorted(c["code"] for c in clubs)
    assert doc == defence_vs_position.build(games, league.lines, players, [c["code"] for c in clubs])
    assert any(c["guards"]["value"] for c in doc["clubs"]), "some club should give up points"


def test_defence_vs_position_that_breaks_its_schema_is_refused_and_nothing_is_written(league, monkeypatch, tmp_path, capsys):
    real = defence_vs_position.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        doc["clubs"][0]["games"] = "many"
        return doc

    monkeypatch.setattr(defence_vs_position, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "defence-vs-position.json $.clubs[0].games" in said


def test_the_committed_sample_ranks_every_sample_club_with_level_clubs_sharing_a_rank():
    sample = test_site_data.REPO / "web" / "sample-data"
    read = lambda name: json.loads((sample / f"{name}.json").read_text(encoding="utf-8"))
    doc = read("defence-vs-position")
    clubs = read("clubs")["clubs"]

    jsonschema.Draft202012Validator(schema()).validate(doc)
    assert [c["club"] for c in doc["clubs"]] == sorted(c["code"] for c in clubs)
    assert len(clubs) == 20 and all(c["games"] > 0 for c in doc["clubs"])
    def shared(cells: dict[str, dict]) -> bool:
        exact = {club: round(cell["value"], 9) for club, cell in cells.items()}
        return all(cell["rank"] == 1 + sum(1 for v in exact.values() if v > exact[club]) for club, cell in cells.items())

    for position in POSITIONS:
        assert shared({c["club"]: c[position] for c in doc["clubs"]})
    assert all(1 <= c["last5"]["games"] <= min(5, c["games"]) for c in doc["clubs"])
    assert all(1 <= c["last3"]["games"] <= min(3, c["games"]) for c in doc["clubs"])
    for key in PIR_FIELDS:
        assert shared({c["club"]: c["pir"][key] for c in doc["clubs"]})
        assert shared({c["club"]: c["last5"][key] for c in doc["clubs"]})
        assert shared({c["club"]: c["last3"][key] for c in doc["clubs"]})
