"""``injury-page.json``: what the injury page shows for each player on the merged injury list.

The rules are tested on the builder with entries shaped as ``injuries.json`` holds them, rows
shaped as ``players.json`` and ``games.json`` hold them, real ``gamelog.Line`` objects and a
``player-difficulty.json`` document from the real builder. The command is then run on the
captured season feed and the real injury report page, as in ``test_site_data_injuries``.
Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import injury_page
from test_all_players_export import line, player
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_injuries import sources  # noqa: F401  (fixture)

SCHEMA = json.loads((test_site_data.SCHEMAS / "injury-page.schema.json").read_text(encoding="utf-8"))
FIELDS = ["player_code", "list", "position", "credits", "pir", "return", "return_to", "misses", "misses_to",
          "next_game"]


def game(code: int, rnd: int, date: str | None, *, home: str = "MAD", away: str = "BAR",
         played: bool = False, phase: str = "RS") -> dict:
    """A row as ``games.json`` holds it."""
    return {"id": f"E2026-{code}", "season": "E2026", "game_code": code, "round": rnd, "phase": phase,
            "date": date, "home": home, "away": away, "played": played,
            "home_score": 80 if played else None, "away_score": 70 if played else None}


#: MAD has played round 14; its next round is 16 (round 15 has no date yet, so it comes last).
SEASON = [
    game(1, 14, "2026-11-27T19:00:00Z", played=True),
    game(2, 15, None),
    game(3, 16, "2026-12-11T19:45:00Z", away="OLY"),
    game(4, 17, "2026-12-17T23:30:00Z", home="PAN", away="MAD"),
    game(5, 18, "2026-12-26T19:00:00Z", away="ZAL"),
    game(6, 19, "2027-01-02T19:00:00Z", away="PAR", phase="PO"),
]


def entry(code: str, status: str = "out", *, kind: str = "report", reason: str = "injury",
          injury_type: str | None = None, back: dict | None = None, club: str = "MAD") -> dict:
    """An entry as ``injuries.json`` holds it."""
    return {
        "player_code": code, "club": club, "status": status, "note": "A note.", "rounds": [16],
        "open_ended": False, "reason": reason, "injury_type": injury_type, "expected_return": back,
        "source": {"name": "BasketNews", "url": "https://example.org/", "kind": kind},
        "updated": "2026-12-04T10:00:00Z",
    }


def back(round: int | None = None, date: str | None = None, season_over: bool = False, *,
         round_to: int | None = None, date_to: str | None = None, at_least: bool = False) -> dict:
    return {"round": round, "round_to": round_to, "date": date, "date_to": date_to, "at_least": at_least,
            "season_over": season_over}


def fixtures(*by_player: tuple[str, list[dict]]) -> dict:
    """A ``player-difficulty.json`` document with the given fixtures per player code."""
    return {"weight": 0.62, "players": [{"code": c, "average": None, "fixtures": f} for c, f in by_player]}


def fixture(game_code: int, opponent: str, home: bool, level: int | None) -> dict:
    return {"game_code": game_code, "round": 16, "opponent": opponent, "home": home, "level": level,
            "pct": None, "points": None, "reason": None if level else "no_opponent_data"}


def build(entries, players=None, *, games=None, lines=(), prices=None, difficulty=None, said=None) -> dict:
    players = players if players is not None else [player(e["player_code"]) for e in entries]
    return injury_page.build(
        {"entries": entries}, players, SEASON if games is None else games, list(lines), prices or {},
        difficulty or fixtures(), say=(said.append if said is not None else lambda _: None),
    )


def row(doc: dict, code: str) -> dict:
    return next(r for r in doc["rows"] if r["player_code"] == code)


# --- The rows ---------------------------------------------------------------------------------


def test_each_listed_player_gets_one_row_in_the_lists_order_with_every_field_in_order():
    doc = build([entry("B"), entry("A"), entry("C")])

    assert list(doc) == ["rows"]
    assert [r["player_code"] for r in doc["rows"]] == ["B", "A", "C"]
    assert all(list(r) == FIELDS for r in doc["rows"])


@pytest.mark.parametrize("edit, listed", [
    ({"kind": "report", "reason": "none"}, "main"),
    ({"kind": "fantasy_game", "reason": "illness"}, "main"),
    ({"kind": "squad_rule", "reason": "none", "injury_type": "Ankle"}, "main"),
    ({"kind": "fantasy_game", "reason": "none", "back": back(round=18)}, "main"),
    ({"kind": "fantasy_game", "reason": "none"}, "collapsed"),
    ({"kind": "squad_rule", "reason": "none"}, "collapsed"),
])
def test_the_list_follows_the_source_kind_reason_injury_type_and_expected_return(edit, listed):
    assert build([entry("A", **edit)])["rows"][0]["list"] == listed


@pytest.mark.parametrize("position, letter", [("Guard", "G"), ("Forward", "F"), ("Center", "C"), (None, None)])
def test_the_position_is_the_first_letter_of_players_json_position(position, letter):
    assert build([entry("A")], [player("A", position=position)])["rows"][0]["position"] == letter


def test_credits_are_the_current_fantasy_price_and_null_without_one():
    doc = build([entry("A"), entry("B")], prices={"A": 9.75, "B": None})

    assert (row(doc, "A")["credits"], row(doc, "B")["credits"]) == (9.75, None)
    assert build([entry("C")])["rows"][0]["credits"] is None


def test_pir_is_the_unrounded_average_over_games_he_played_this_season_and_null_with_none():
    lines = [line("A", 1, pir=10.0), line("A", 2, pir=11.0), line("A", 3, pir=12.5),
             line("A", 4, pir=30.0, minutes=0.0), line("B", 1, minutes=0.0)]

    doc = build([entry("A"), entry("B")], lines=lines)

    assert row(doc, "A")["pir"] == pytest.approx(33.5 / 3)
    assert row(doc, "B")["pir"] is None


def test_the_next_game_is_the_first_fixture_of_his_player_difficulty_entry():
    difficulty = fixtures(
        ("A", [fixture(3, "OLY", True, 4), fixture(4, "PAN", False, 2)]),
        ("B", [fixture(3, "OLY", True, None)]),
        ("C", []),
    )

    doc = build([entry("A"), entry("B"), entry("C"), entry("D")], difficulty=difficulty)

    assert row(doc, "A")["next_game"] == {"game_code": 3, "opponent": "OLY", "home": True, "level": 4}
    assert row(doc, "B")["next_game"] == {"game_code": 3, "opponent": "OLY", "home": True, "level": None}
    assert row(doc, "C")["next_game"] is None
    assert row(doc, "D")["next_game"] is None


# --- Return and Misses ------------------------------------------------------------------------


@pytest.mark.parametrize("expected, shown", [
    (back(season_over=True), "season_over"),
    (back(round=18, season_over=True), "season_over"),
    (back(round=18), 18),
    (back(round=18, date="2026-12-12"), 18),
    # MAD's first game on or after 12 Dec is round 17 (17 Dec), not round 16 (11 Dec).
    (back(date="2026-12-12"), 17),
    # Game days are in Central European time: 17 Dec 23:30 UTC is 18 Dec there.
    (back(date="2026-12-18"), 17),
    # Round 15 has no date, so the first game on or after 11 Dec is round 16.
    (back(date="2026-12-11"), 16),
    (back(date="2027-01-02"), 19),
    # A date after the club's last game is not the end of his season: no source said that.
    (back(date="2027-01-03"), "after_last_game"),
    (None, None),
])
def test_return_follows_its_decision_table(expected, shown):
    row = build([entry("A", back=expected)])["rows"][0]
    assert (row["return"], row["return_to"]) == (shown, None)


@pytest.mark.parametrize("expected, shown", [
    # A range the source gives stays a range.
    (back(round=17, round_to=19), (17, 19)),
    (back(date="2026-12-12", date_to="2026-12-26"), (17, 18)),
    (back(date="2026-12-12", date_to="2026-12-14"), (17, None)),        # both ends in the same round
    (back(date="2026-12-26", date_to="2027-03-01"), (18, "after_last_game")),
    (back(date="2027-01-03", date_to="2027-03-01"), ("after_last_game", None)),
    # Only an earliest return: open at the far end.
    (back(round=17, at_least=True), (17, "open")),
    (back(date="2026-12-12", at_least=True), (17, "open")),
    # Only a latest return ("up to three months"): no earliest.
    (back(date_to="2026-12-26"), (None, 18)),
])
def test_a_range_or_an_earliest_return_gives_both_ends(expected, shown):
    row = build([entry("A", back=expected)])["rows"][0]
    assert (row["return"], row["return_to"]) == shown


@pytest.mark.parametrize("status, expected, misses", [
    # The club's next round is 16.
    ("out", back(round=18), 2),
    ("out", back(round=17), 1),
    ("out", back(round=16), 1),
    ("out", back(round=12), 1),
    ("out", back(date="2026-12-26"), 2),
    # MAD's unplayed regular-season rounds are 15 (no date yet), 16, 17 and 18; 19 is a play-off.
    ("out", back(season_over=True), 4),
    ("out", back(date="2027-01-03"), 4),
    ("out", None, "unknown"),
    ("doubtful", back(round=18), None),
    ("gtd", back(season_over=True), None),
    ("not_in_squad", None, None),
    ("expected", back(round=17), None),
    ("unknown", None, None),
])
def test_misses_follows_its_decision_table(status, expected, misses):
    row = build([entry("A", status, back=expected)])["rows"][0]
    assert (row["misses"], row["misses_to"]) == (misses, None)


@pytest.mark.parametrize("status, expected, misses", [
    # The club's next round is 16; its unplayed regular-season rounds are 15 to 18.
    ("out", back(round=17, round_to=18), (1, 2)),
    ("out", back(round=18, at_least=True), (2, "open")),
    ("out", back(date="2026-12-26", date_to="2027-03-01"), (2, 4)),
    ("out", back(date_to="2026-12-26"), ("unknown", 2)),
    ("doubtful", back(round=17, round_to=18), (None, None)),
])
def test_misses_of_a_range_gives_the_fewest_and_the_most(status, expected, misses):
    row = build([entry("A", status, back=expected)])["rows"][0]
    assert (row["misses"], row["misses_to"]) == misses


def test_misses_counts_from_each_clubs_own_next_round():
    games = SEASON + [game(10, 17, "2026-12-01T19:00:00Z", home="BAR", away="OLY")]

    doc = build([entry("A", back=back(round=19)), entry("B", club="BAR", back=back(round=19))],
                [player("A"), player("B", club="BAR")], games=games)

    assert (row(doc, "A")["misses"], row(doc, "B")["misses"]) == (3, 2)


#: MAD plays round 18 before round 17, as a club does when a game is moved.
MOVED = [
    game(1, 15, "2026-12-04T19:00:00Z", played=True),
    game(2, 16, "2026-12-11T19:45:00Z"),
    game(3, 18, "2026-12-15T19:45:00Z", away="OLY"),
    game(4, 17, "2026-12-20T19:45:00Z", away="ZAL"),
    game(5, 19, "2026-12-26T19:45:00Z", away="PAN"),
]


@pytest.mark.parametrize("expected, shown", [
    # Back for round 17, played on 20 Dec: he misses rounds 16 and 18, the games before it.
    (back(round=17), (17, None, 2, None)),
    (back(round=18), (18, None, 1, None)),
    # The first game from 16 Dec is round 17 (20 Dec); round 18 (15 Dec) comes before it.
    (back(date="2026-12-16"), (17, None, 2, None)),
    (back(date="2026-12-12", date_to="2026-12-21"), (18, 19, 1, 3)),
])
def test_misses_counts_the_clubs_games_before_his_return_in_date_order(expected, shown):
    found = build([entry("A", back=expected)], games=MOVED)["rows"][0]
    assert (found["return"], found["return_to"], found["misses"], found["misses_to"]) == shown


# --- Players the identity file does not know --------------------------------------------------


def test_a_listed_player_not_in_the_identity_file_is_left_out_and_reported():
    said: list[str] = []

    doc = build([entry("A"), entry("GHOST", club="BAR")], [player("A")], said=said)

    assert [r["player_code"] for r in doc["rows"]] == ["A"]
    assert said == ["injury-page.json: player GHOST (BAR) is on the injury list but not in the identity file; left off the page"]


# --- The schema -------------------------------------------------------------------------------


def test_the_built_file_passes_its_schema_with_every_kind_of_value():
    entries = [
        entry("A", back=back(round=18)), entry("B", back=back(season_over=True)), entry("C"),
        entry("D", "doubtful", kind="squad_rule", reason="none"), entry("E", back=back(round=17, round_to=18)),
        entry("F", back=back(round=17, at_least=True)), entry("G", back=back(date="2027-03-01")),
    ]
    doc = build(entries, prices={"A": 9.5}, lines=[line("A", 1)],
                difficulty=fixtures(("A", [fixture(3, "OLY", True, 4)]), ("B", [fixture(3, "OLY", True, None)])))

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert {r["misses"] for r in doc["rows"]} == {1, 2, 4, "unknown", None}
    assert {r["misses_to"] for r in doc["rows"]} == {2, "open", None}
    assert {r["return_to"] for r in doc["rows"]} == {18, "open", None}


@pytest.mark.parametrize("edit", [
    lambda r: r.update(extra=1),
    lambda r: r.pop("pir"),
    lambda r: r.update(list="other"),
    lambda r: r.update(position="Guard"),
    lambda r: r.update(misses=-1),
    lambda r: r.update(misses="?"),
    lambda r: r.update({"return": "R18"}),
    lambda r: r.update({"return": "open"}),
    lambda r: r.update(return_to="season_over"),
    lambda r: r.update(misses_to="unknown"),
    lambda r: r.pop("misses_to"),
    lambda r: r.update(next_game={"game_code": 3, "opponent": "OLY", "home": True}),
])
def test_the_schema_is_strict(edit):
    doc = build([entry("A", back=back(round=18))], difficulty=fixtures(("A", [fixture(3, "OLY", True, 4)])))
    edit(doc["rows"][0])

    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)


# --- The command ------------------------------------------------------------------------------


def test_the_command_writes_one_row_per_injury_entry_that_passes_the_schema_and_changes_no_tracked_file(
    league, sources, tmp_path, capsys  # noqa: F811
):
    before = snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert snapshot(test_site_data.REPO) == before
    doc = test_site_data.read(tmp_path / "out", "injury-page")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    entries = test_site_data.read(tmp_path / "out", "injuries")["entries"]
    assert entries, "the real report should list players"
    assert [r["player_code"] for r in doc["rows"]] == [e["player_code"] for e in entries]
    kinds = {e["player_code"]: e["source"]["kind"] for e in entries}
    assert {r["list"] for r in doc["rows"] if kinds[r["player_code"]] == "report"} == {"main"}
    difficulty = {p["code"]: p["fixtures"] for p in test_site_data.read(tmp_path / "out", "player-difficulty")["players"]}
    for r in doc["rows"]:
        first = difficulty[r["player_code"]][0] if difficulty[r["player_code"]] else None
        assert r["next_game"] == (first and {k: first[k] for k in ("game_code", "opponent", "home", "level")})


def test_the_committed_sample_has_one_row_per_sample_injury_entry():
    sample = test_site_data.REPO / "web" / "sample-data"
    committed = json.loads((sample / "injury-page.json").read_text(encoding="utf-8"))
    entries = json.loads((sample / "injuries.json").read_text(encoding="utf-8"))["entries"]

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    assert [r["player_code"] for r in committed["rows"]] == [e["player_code"] for e in entries]
    assert {r["list"] for r in committed["rows"]} == {"main", "collapsed"}


def test_an_injury_page_that_breaks_its_schema_is_refused_and_nothing_is_written(league, monkeypatch, tmp_path, capsys):  # noqa: F811
    real = injury_page.build

    def broken(*args, **kwargs):
        doc = copy.deepcopy(real(*args, **kwargs))
        doc["rows"] = "none"
        return doc

    monkeypatch.setattr(injury_page, "build", broken)

    assert "injury-page.json $.rows" in test_site_data.refused(tmp_path / "out", capsys)


def test_a_club_with_no_game_left_misses_no_rounds_instead_of_stopping_the_export():
    games = [game(1, 14, "2026-11-27T19:00:00Z", played=True)]

    doc = build([entry("A", back=back(round=19))], games=games)

    assert row(doc, "A")["misses"] == 0


def test_misses_uses_the_next_round_rule_of_the_injury_list():
    from elfantasy import injury_list

    games = [
        game(1, 20, "2026-12-11T19:00:00+01:00"),
        game(2, 21, "2026-12-11T18:30:00Z"),
    ]
    as_games = [injury_list.Game(
        game_code=g["game_code"], season=g["season"], round_number=g["round"], phase=g["phase"],
        date=injury_list.datetime.fromisoformat(g["date"]), home_code=g["home"], away_code=g["away"],
    ) for g in games]
    expected = injury_list.next_rounds(as_games)["MAD"]

    doc = build([entry("A", back=back(round=30))], games=games)

    assert row(doc, "A")["misses"] == 30 - expected
