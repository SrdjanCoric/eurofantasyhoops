"""``difficulty.json``: how hard each club's unplayed games are, by team and by position.

The rules are first tested on the builder with real ``gamelog.Line`` objects, Elo ratings as a plain
mapping, and rows shaped as ``games.json`` and ``players.json`` hold them. The command is then run
on the captured season feed through the package's own readers, as in ``test_site_data``. Nothing
reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
import math

import jsonschema
import pytest

import test_site_data
from elfantasy import club_pages, config, difficulty, gamelog, ratings, site_status
from test_site_data import league, no_network  # noqa: F401  (fixtures)

HOME = config.ELO_HOME_ADVANTAGE
START = config.ELO_START
FIXTURE_FIELDS = ["game_code", "round", "date", "opponent", "home", "team", "positions"]


# --- Rows as the site-data files hold them ---------------------------------------------------


def game(code: int, rnd: int, home: str, away: str, date: str | None = "2026-12-10T18:00:00Z", *,
         played: bool = False) -> dict:
    """A row as ``games.json`` holds it."""
    return {"id": f"E2026-{code}", "season": "E2026", "game_code": code, "round": rnd, "phase": "RS",
            "date": date, "home": home, "away": away, "played": played,
            "home_score": 80 if played else None, "away_score": 70 if played else None}


def player(code: str, position: str | None, club: str = "MAD") -> dict:
    """A row as ``players.json`` holds it."""
    return {"code": code, "slug": code.lower(), "fantasy_id": None, "name": code, "surname": code,
            "club": club, "position": position, "shirt_number": None, "left_club_on": None,
            "photo_file": None}


def line(code: str, *, club: str, opponent: str, home: bool, minutes: float = 20.0, pir: float = 10.0,
         won: bool = False, game_code: int = 1) -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=code, team_code=club, game_code=game_code, round_number=1,
        opponent=opponent, home=home, won=won, started=False, minutes=minutes, pir=pir, points=0.0,
        rebounds=0.0, assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0,
        fouls_committed=0.0,
    )


def build(games, *, clubs=("BAR", "MAD"), elo=None, lines=(), players=()) -> dict:
    return difficulty.build(list(games), list(lines), list(players), dict(elo or {}), list(clubs))


def fixture(doc: dict, club: str, game_code: int) -> dict:
    return next(f for f in doc["clubs"][club] if f["game_code"] == game_code)


# --- The file ---------------------------------------------------------------------------------


def test_every_club_is_a_key_a_to_z_with_its_unplayed_games_only():
    games = [
        game(1, 1, "MAD", "BAR", played=True),
        game(2, 2, "BAR", "MAD"),
        game(3, 2, "PAN", "OLY"),
    ]
    doc = build(games, clubs=["PAN", "MAD", "OLY", "BAR", "ZAL"])

    assert list(doc) == ["clubs"]
    assert list(doc["clubs"]) == ["BAR", "MAD", "OLY", "PAN", "ZAL"]
    assert [f["game_code"] for f in doc["clubs"]["MAD"]] == [2]
    assert [f["game_code"] for f in doc["clubs"]["OLY"]] == [3]
    assert doc["clubs"]["ZAL"] == []


def test_a_fixture_carries_every_field_in_the_stated_order_from_this_clubs_side():
    doc = build([game(7, 3, "BAR", "MAD", "2026-12-11T19:45:00Z")])

    mad, bar = doc["clubs"]["MAD"][0], doc["clubs"]["BAR"][0]
    assert list(mad) == FIXTURE_FIELDS
    assert list(mad["team"]) == ["level", "win_chance", "expected_margin"]
    assert list(mad["positions"]) == ["G", "F", "C"]
    assert all(list(v) == ["level", "conceded"] for v in mad["positions"].values())
    assert (mad["game_code"], mad["round"], mad["date"], mad["opponent"], mad["home"]) == (
        7, 3, "2026-12-11T19:45:00Z", "BAR", False)
    assert (bar["opponent"], bar["home"]) == ("MAD", True)


def test_fixtures_are_ordered_by_round_then_tip_off_with_no_time_last_then_game_code():
    games = [
        game(10, 3, "MAD", "BAR", "2026-12-01T18:00:00Z"),
        game(11, 2, "MAD", "OLY", None),
        game(12, 2, "PAN", "MAD", "2026-11-20T20:00:00Z"),
        game(13, 2, "MAD", "ZAL", "2026-11-20T18:00:00Z"),
        game(9, 2, "MAD", "PAR", None),
        game(14, 2, "MAD", "ASV", "2026-11-20T18:00:00Z"),
    ]
    doc = build(games, clubs=["ASV", "BAR", "MAD", "OLY", "PAN", "PAR", "ZAL"])

    assert [f["game_code"] for f in doc["clubs"]["MAD"]] == [13, 14, 12, 9, 11, 10]


# --- Win chance and expected margin ------------------------------------------------------------


@pytest.mark.parametrize("elo", [{"MAD": 1650.0, "BAR": 1480.0}, {"MAD": 1400.0, "BAR": 1700.0}, {"MAD": 1590.0}])
def test_win_chance_is_the_packages_elo_probability_from_each_side_without_preseason_form(elo):
    doc = build([game(1, 1, "MAD", "BAR")], elo=elo)

    home, away = fixture(doc, "MAD", 1)["team"], fixture(doc, "BAR", 1)["team"]
    assert home["win_chance"] == ratings.win_probability(elo, "MAD", "BAR", for_team="MAD")
    assert away["win_chance"] == pytest.approx(ratings.win_probability(elo, "MAD", "BAR", for_team="BAR"), abs=1e-15)
    assert home["win_chance"] + away["win_chance"] == pytest.approx(1.0, abs=1e-15)


@pytest.mark.parametrize("elo", [{"MAD": 1650.0, "BAR": 1480.0}, {"MAD": 1400.0, "BAR": 1700.0}, {}])
def test_expected_margin_is_the_rating_gap_over_29_and_the_two_sides_mirror(elo):
    doc = build([game(1, 1, "MAD", "BAR")], elo=elo)

    home, away = fixture(doc, "MAD", 1)["team"], fixture(doc, "BAR", 1)["team"]
    chance = home["win_chance"]
    assert home["expected_margin"] == pytest.approx(400 * math.log10(chance / (1 - chance)) / 29, abs=1e-9)
    gap = elo.get("MAD", START) + HOME - elo.get("BAR", START)
    assert home["expected_margin"] == pytest.approx(gap / 29, abs=1e-9)
    assert away["expected_margin"] == -home["expected_margin"]


def test_the_mock_up_pairs_of_win_chance_and_margin_come_out_of_the_formula():
    # 91% with +13.6, 74% with +6.4, 65% with +3.7, as the mock-up pages show them.
    for gap, shown_chance, shown_margin in [(395.0, 91, 13.6), (186.0, 74, 6.4), (107.0, 65, 3.7)]:
        doc = build([game(1, 1, "MAD", "BAR")], elo={"MAD": START + gap - HOME, "BAR": START})
        team = fixture(doc, "MAD", 1)["team"]
        assert (round(team["win_chance"] * 100), round(team["expected_margin"], 1)) == (shown_chance, shown_margin)


# --- Team difficulty ---------------------------------------------------------------------------

#: Five clubs 100 apart: the reference set is 1300, 1400, 1400, 1500, 1500, 1600, 1600, 1700, 1700, 1800.
FIVE = {"AAA": 1300.0, "BBB": 1400.0, "CCC": 1500.0, "DDD": 1600.0, "EEE": 1700.0}


def team_level(doc: dict, club: str, game_code: int) -> int:
    return fixture(doc, club, game_code)["team"]["level"]


def test_team_level_is_the_opponents_rating_with_the_venue_cut_into_league_fifths():
    games = [game(1, 1, "CCC", "AAA"), game(2, 1, "EEE", "DDD"), game(3, 2, "BBB", "EEE")]
    doc = build(games, clubs=list(FIVE), elo=FIVE)

    # CCC hosts AAA: 1300, nothing lower, the easiest fifth.
    assert team_level(doc, "CCC", 1) == 1
    # AAA visits CCC: 1500 + 100 = 1600, five of ten lower, 5 × 0.5 = 2.5.
    assert team_level(doc, "AAA", 1) == 3
    # DDD visits EEE: 1800, nine of ten lower, 5 × 0.9 = 4.5.
    assert team_level(doc, "DDD", 2) == 5
    # EEE hosts DDD: 1600, the same value as AAA's trip; equal values are not counted as lower.
    assert team_level(doc, "EEE", 2) == 3
    # BBB hosts EEE: 1700, seven of ten lower, 5 × 0.7 = 3.5.
    assert team_level(doc, "BBB", 3) == 4
    # EEE visits BBB: 1500, three of ten lower, 5 × 0.3 = 1.5.
    assert team_level(doc, "EEE", 3) == 2


def test_equal_hardness_values_share_the_easier_level():
    # 1400 is in the set twice (BBB's rating and AAA's with home advantage): only 1300 is lower,
    # 5 × 0.1 = 0.5, so both the trip to AAA and a visit from BBB are level 1.
    doc = build([game(1, 1, "AAA", "CCC"), game(2, 1, "DDD", "BBB")], clubs=list(FIVE), elo=FIVE)

    assert team_level(doc, "CCC", 1) == 1
    assert team_level(doc, "DDD", 2) == 1


def test_a_club_with_no_rating_counts_at_the_packages_starting_rating_in_both_places():
    # AAA 1300 and BBB unrated (START 1500): the set is 1300, 1400, 1500, 1600.
    doc = build([game(1, 1, "AAA", "BBB")], clubs=["AAA", "BBB"], elo={"AAA": 1300.0})

    assert team_level(doc, "AAA", 1) == 3  # 1500, two of four lower, 5 × 0.5 = 2.5
    assert team_level(doc, "BBB", 1) == 2  # 1400, one of four lower, 5 × 0.25 = 1.25


def test_the_team_reference_set_is_every_club_of_the_season_not_the_schedule():
    # Adding a strong club with no games left changes the set and so the level.
    games = [game(1, 1, "AAA", "BBB")]
    elo = {"AAA": 1300.0, "BBB": 1500.0}
    alone = build(games, clubs=["AAA", "BBB"], elo=elo)
    with_idle = build(games, clubs=["AAA", "BBB", "ZZZ"], elo={**elo, "ZZZ": 2000.0})

    assert team_level(alone, "AAA", 1) == 3  # 1500 in 1300, 1400, 1500, 1600
    assert team_level(with_idle, "AAA", 1) == 2  # 1500 in the same plus 2000, 2100: 5 × 2/6


# --- Per-position difficulty -------------------------------------------------------------------

PLAYERS = [player("G1", "Guard"), player("G2", "Guard"), player("F1", "Forward"), player("C1", "Center"),
           player("N1", None)]


def positions(doc: dict, club: str, game_code: int) -> dict:
    return fixture(doc, club, game_code)["positions"]


def test_conceded_is_the_average_fantasy_points_of_regular_lines_against_the_opponent_by_position():
    lines = [
        line("G1", club="MAD", opponent="BAR", home=True, minutes=10.0, pir=10.0),  # exactly 10 minutes counts
        line("G2", club="OLY", opponent="BAR", home=False, pir=20.0, won=True),  # 20 + a tenth in a win
        line("G1", club="MAD", opponent="BAR", home=True, minutes=9.9, pir=100.0),  # under 10 minutes
        line("N1", club="MAD", opponent="BAR", home=True, pir=100.0),  # no position
        line("X9", club="MAD", opponent="BAR", home=True, pir=100.0),  # not in players.json
        line("F1", club="MAD", opponent="BAR", home=True, pir=7.0),
        line("G1", club="MAD", opponent="OLY", home=True, pir=100.0),  # against another club
    ]
    doc = build([game(1, 1, "MAD", "BAR")], clubs=["BAR", "MAD", "OLY"], lines=lines, players=PLAYERS)

    mad = positions(doc, "MAD", 1)
    assert mad["G"]["conceded"] == pytest.approx(16.0)
    assert mad["F"]["conceded"] == pytest.approx(7.0)
    assert mad["C"] == {"level": None, "conceded": None}


def test_ease_adds_half_the_home_away_gap_at_home_and_takes_it_away_on_the_road_then_fifths_level_it():
    # Guards: home lines 10, 14, 6 (average 10), away lines 10, 6 (average 8): home boost 1.
    # Conceded: BAR 10 (10 home, 10 away), MAD 10 (14 home, 6 away), OLY 6.
    lines = [
        line("G1", club="OLY", opponent="BAR", home=True, pir=10.0),
        line("G1", club="OLY", opponent="BAR", home=False, pir=10.0),
        line("G2", club="BAR", opponent="MAD", home=True, pir=14.0),
        line("G2", club="BAR", opponent="MAD", home=False, pir=6.0),
        line("G1", club="MAD", opponent="OLY", home=True, pir=6.0),
    ]
    games = [game(1, 1, "MAD", "BAR"), game(2, 2, "OLY", "MAD")]
    doc = build(games, clubs=["BAR", "MAD", "OLY"], lines=lines, players=PLAYERS)

    # Ease: MAD at home to BAR 11, BAR at MAD 9, OLY at home to MAD 11, MAD at OLY 5.
    # The set is 5, 9, 11, 11; more points conceded is easier, so 11 is level 3 (two of four lower).
    assert positions(doc, "MAD", 1)["G"]["level"] == 3
    assert positions(doc, "BAR", 1)["G"]["level"] == 4
    assert positions(doc, "OLY", 2)["G"]["level"] == 3
    assert positions(doc, "MAD", 2)["G"]["level"] == 5
    # Conceded is the opponent's alone, without the venue.
    assert positions(doc, "MAD", 1)["G"]["conceded"] == pytest.approx(10.0)
    assert positions(doc, "MAD", 2)["G"]["conceded"] == pytest.approx(6.0)


def test_the_reference_set_is_every_clubs_next_five_and_a_later_fixture_is_levelled_against_it():
    # Only home lines, so the home boost is 0. MAD hosts BAR twice, PAN three times, then OLY.
    lines = [
        line("G1", club="MAD", opponent="BAR", home=True, pir=10.0),
        line("G1", club="MAD", opponent="PAN", home=True, pir=20.0),
        line("G1", club="MAD", opponent="OLY", home=True, pir=30.0),
    ]
    games = [game(r, r, "MAD", opp) for r, opp in enumerate(["BAR", "BAR", "PAN", "PAN", "PAN", "OLY"], start=1)]
    doc = build(games, clubs=["BAR", "MAD", "OLY", "PAN"], lines=lines, players=PLAYERS)

    # The set is MAD's first five: 10, 10, 20, 20, 20. With the sixth (30) in it, 20 would be level 4.
    assert [f["positions"]["G"]["level"] for f in doc["clubs"]["MAD"]] == [5, 5, 3, 3, 3, 1]
    assert [f["positions"]["G"]["conceded"] for f in doc["clubs"]["MAD"]] == pytest.approx([10, 10, 20, 20, 20, 30])
    # No guard has played against MAD: the visitors cannot be decided.
    assert all(f["positions"]["G"] == {"level": None, "conceded": None} for c in ("BAR", "OLY", "PAN")
               for f in doc["clubs"][c])


def test_a_position_with_no_away_line_anywhere_has_no_home_boost():
    # Guards played only at home: the boost is 0, not half of the home average.
    lines = [
        line("G1", club="OLY", opponent="BAR", home=True, pir=10.0),
        line("G2", club="OLY", opponent="MAD", home=True, pir=10.0),
    ]
    doc = build([game(1, 1, "BAR", "MAD")], clubs=["BAR", "MAD", "OLY"], lines=lines, players=PLAYERS)

    # Both eases are 10: nothing lower, both level 5.
    assert positions(doc, "BAR", 1)["G"]["level"] == 5
    assert positions(doc, "MAD", 1)["G"]["level"] == 5


def test_a_position_with_no_home_line_anywhere_has_no_home_boost():
    lines = [
        line("G1", club="OLY", opponent="BAR", home=False, pir=10.0),
        line("G2", club="OLY", opponent="MAD", home=False, pir=10.0),
    ]
    doc = build([game(1, 1, "BAR", "MAD")], clubs=["BAR", "MAD", "OLY"], lines=lines, players=PLAYERS)

    assert positions(doc, "BAR", 1)["G"]["level"] == 5
    assert positions(doc, "MAD", 1)["G"]["level"] == 5


def test_with_no_game_played_every_position_is_undecided_but_team_difficulty_works():
    doc = build([game(1, 1, "MAD", "BAR"), game(2, 2, "BAR", "MAD")], elo={"MAD": 1600.0}, players=PLAYERS)

    for club in ("BAR", "MAD"):
        for f in doc["clubs"][club]:
            assert f["positions"] == {p: {"level": None, "conceded": None} for p in ("G", "F", "C")}
            assert f["team"]["level"] in range(1, 6)


def test_a_decided_fixture_with_an_empty_reference_set_has_no_level():
    # Only MAD's sixth game (against OLY) can be decided, and it is outside every club's next five.
    lines = [line("G1", club="PAN", opponent="OLY", home=True, pir=30.0)]
    games = [game(r, r, "MAD", "BAR") for r in range(1, 6)] + [game(6, 6, "MAD", "OLY")]
    doc = build(games, clubs=["BAR", "MAD", "OLY", "PAN"], lines=lines, players=PLAYERS)

    assert positions(doc, "MAD", 6)["G"] == {"level": None, "conceded": pytest.approx(30.0)}


# --- The command ------------------------------------------------------------------------------

SCHEMA = json.loads((test_site_data.SCHEMAS / "difficulty.schema.json").read_text(encoding="utf-8"))


def unplayed_by_club(games: list[dict], clubs: list[str]) -> dict[str, list[int]]:
    """Each club's unplayed game codes in the stated order, from rows as games.json holds them."""
    order = lambda g: (g["round"], g["date"] is None, g["date"] or "", g["game_code"])
    return {
        club: [g["game_code"] for g in sorted(games, key=order) if not g["played"] and club in (g["home"], g["away"])]
        for club in clubs
    }


def assert_levels_are_whole_numbers(doc: dict) -> None:
    for listed in doc["clubs"].values():
        for f in listed:
            assert type(f["team"]["level"]) is int and 1 <= f["team"]["level"] <= 5
            for value in f["positions"].values():
                assert value["level"] is None or (type(value["level"]) is int and 1 <= value["level"] <= 5)


def test_the_command_writes_difficulty_for_every_club_and_its_unplayed_games_and_it_passes_its_schema(league, tmp_path):
    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "difficulty")
    clubs = [c["code"] for c in test_site_data.read(tmp_path, "clubs")["clubs"]]
    games = test_site_data.read(tmp_path, "games")["games"]
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert list(doc["clubs"]) == sorted(clubs)
    assert {c: [f["game_code"] for f in listed] for c, listed in doc["clubs"].items()} == unplayed_by_club(games, clubs)
    assert any(doc["clubs"].values()), "the sample season should have games left to play"
    assert_levels_are_whole_numbers(doc)
    for club, listed in doc["clubs"].items():
        for f in listed:
            other = fixture(doc, f["opponent"], f["game_code"])["team"]
            assert f["team"]["win_chance"] + other["win_chance"] == pytest.approx(1.0)
            assert f["team"]["expected_margin"] == -other["expected_margin"]


def test_the_command_reads_positions_from_players_json_and_lines_from_the_box_scores(league, tmp_path):
    assert test_site_data.run(tmp_path / "first") == 0
    players = test_site_data.read(tmp_path / "first", "players")["players"]
    doc = test_site_data.read(tmp_path / "first", "difficulty")
    club, upcoming = next((c, listed[0]) for c, listed in doc["clubs"].items() if listed)
    opponent = upcoming["opponent"]
    guard = next(p for p in players if p["position"] == "Guard" and p["club"] not in (club, opponent))
    centre = next(p for p in players if p["position"] == "Center" and p["club"] not in (club, opponent))
    regular = test_site_data.line(guard["code"], guard["name"], guard["club"], 1, 1)  # 12 minutes, 5 PIR in a win
    short = dataclasses.replace(test_site_data.line(centre["code"], centre["name"], centre["club"], 1, 1), minutes=9.0)
    league.lines = [dataclasses.replace(l, opponent=opponent) for l in (regular, short)]

    assert test_site_data.run(tmp_path / "second") == 0

    doc = test_site_data.read(tmp_path / "second", "difficulty")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    against = fixture(doc, club, upcoming["game_code"])["positions"]
    assert against["G"]["conceded"] == pytest.approx(5.5)
    assert against["C"] == {"level": None, "conceded": None}
    assert_levels_are_whole_numbers(doc)


def test_difficulty_that_breaks_its_schema_is_refused_and_nothing_is_written(league, monkeypatch, tmp_path, capsys):
    real = difficulty.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        # Broken so the files built from this one still build: matches.json reads every team
        # value, so the level is broken rather than the shape, outside the preview round and
        # each club's next six games, which round-preview.json and club-pages.json read.
        preview = site_status.next_round(args[0])
        for listed in doc["clubs"].values():
            for f in listed[club_pages.UPCOMING:]:
                if f["round"] != preview:
                    f["team"]["level"] = 0
        return doc

    monkeypatch.setattr(difficulty, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "difficulty.json $.clubs." in said and "].team.level: 0 is less than the minimum of 1" in said


def test_the_committed_sample_has_every_sample_club_and_its_unplayed_games_with_whole_levels():
    sample = test_site_data.REPO / "web" / "sample-data"
    read = lambda name: json.loads((sample / f"{name}.json").read_text(encoding="utf-8"))
    doc = read("difficulty")
    clubs = [c["code"] for c in read("clubs")["clubs"]]

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert list(doc["clubs"]) == sorted(clubs)
    assert {c: [f["game_code"] for f in listed] for c, listed in doc["clubs"].items()} == unplayed_by_club(
        read("games")["games"], clubs)
    assert_levels_are_whole_numbers(doc)
    levels = {v["level"] for listed in doc["clubs"].values() for f in listed for v in f["positions"].values()}
    assert levels >= {1, 2, 3, 4, 5}, "a played season should give every per-position level"
