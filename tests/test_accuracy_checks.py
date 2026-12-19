"""The accuracy checks ``elfantasy site-data`` runs on every export (``elfantasy.accuracy``).

The export is built by the package's own producers from the captured, cut-down season feed of
``test_site_data``, with box-score lines made up for every final game so that they agree with the
game's score, the PIR formula and the official team totals: a consistent export on which every
check passes. Each test then changes one value, in the export or in a source, and runs the checks.
The last test runs the command on the real season in the local cache, when there is one.
"""

from __future__ import annotations

import copy
import dataclasses
import json
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import jsonschema
import pytest
import requests

import test_injury_list as til
import test_site_data
from elfantasy import accuracy, analyze, box_scores, cli, config, fantasy_join, gamelog, http, identity, injury_list, site_data, value_board
from test_site_data import league, no_network  # noqa: F401  (fixtures)

#: The real checks: the shared fake-league fixture switches them off for the tests of other files.
CHECKS = accuracy.RUN_ORDER
NOW = datetime.now(timezone.utc).replace(microsecond=0)
#: The counted numbers of an official team total.
COUNTED = [f.name for f in dataclasses.fields(gamelog.TeamTotal) if f.name not in ("team_code", "game_code", "round_number")]
WARNINGS_SCHEMA = json.loads((test_site_data.SCHEMAS / "accuracy-warnings.schema.json").read_text(encoding="utf-8"))


def _pir(points: int, i: int) -> dict:
    """A box-score line's counted numbers for ``points`` points, varied by ``i``, with its PIR."""
    numbers = dict(
        points=float(points), two_points_made=float(points // 2), two_points_attempted=float(points // 2 + 1),
        three_points_made=0.0, three_points_attempted=float(i % 2), free_throws_made=float(points % 2),
        free_throws_attempted=float(points % 2 + 1), rebounds=float(i + 1), offensive_rebounds=float(i % 2),
        defensive_rebounds=float(i + 1 - i % 2), assists=float(i % 3), steals=float(i % 2), turnovers=1.0,
        blocks=float(i % 2), fouls_drawn=2.0, fouls_committed=float(1 + i % 3), blocks_against=float((i + 1) % 2),
    )
    numbers["pir"] = (
        numbers["points"] + numbers["rebounds"] + numbers["assists"] + numbers["steals"] + numbers["blocks"]
        + numbers["fouls_drawn"] - 1 - numbers["three_points_attempted"] - 1 - numbers["turnovers"]
        - numbers["blocks_against"] - numbers["fouls_committed"]
    )
    return numbers


def consistent(served: test_site_data.League) -> None:
    """Fill the fake league with lines for every final game that agree with its score, the PIR
    formula and the team totals; round 1's lines get the fantasy game's own score."""
    state = analyze.load(season=served.season, with_injuries=False, with_preseason=False, read_only=True)
    roster = defaultdict(list)
    for p in state.players:
        if p.active and p.code and not p.code.startswith("FG-"):
            roster[p.team_code].append(p)
    lines, totals = [], []
    for g in state.games:
        if not (g.played and g.scores_known):
            continue
        for club, opponent, home, score, against in ((g.home_code, g.away_code, True, g.home_score, g.away_score),
                                                     (g.away_code, g.home_code, False, g.away_score, g.home_score)):
            players = sorted(roster[club], key=lambda p: p.code)[:6]
            if not players:
                continue
            shares = [score // len(players)] * len(players)
            shares[0] += score - sum(shares)
            side = []
            for i, (p, points) in enumerate(zip(players, shares)):
                side.append(gamelog.Line(
                    player_code=p.code, player_name=p.name, team_code=club, game_code=g.game_code,
                    round_number=g.round_number, opponent=opponent, home=home, won=score > against,
                    started=i < 5, minutes=20.0 + i, plus_minus=float(score - against), **_pir(points, i),
                ))
            lines += side
            totals.append(test_site_data.total(club, g.game_code, g.round_number,
                                               **{f: sum(getattr(l, f) for l in side) for f in COUNTED}))
    served.lines, served.totals = lines, totals
    first = min(l.round_number for l in lines)
    served.line_points = {(l.player_code, l.round_number): l.game_points + 1.0 for l in lines if l.round_number == first}


_BUILT: list = []


def built(served: test_site_data.League) -> tuple[dict, accuracy.Sources]:
    """The consistent export's files and its sources, as ``elfantasy site-data`` builds them; a fresh
    copy for each test."""
    if not _BUILT:
        consistent(served)
        state = analyze.load(season=served.season, with_injuries=False, with_preseason=False, read_only=True)
        files = site_data.build(state, identity.load_identity(), site_data.load_club_table(), now=NOW,
                                injuries=test_site_data.NO_INJURY_SOURCES, earlier=[])
        site_data.check(files)
        _BUILT.append((files, accuracy.sources(state, NOW.date())))
    return copy.deepcopy(_BUILT[0])


@pytest.fixture
def export(league, monkeypatch):  # noqa: F811
    monkeypatch.setattr(accuracy, "RUN_ORDER", CHECKS)
    # The cut-down season is so small that one wrong value is more than 2% of some checks' lines.
    monkeypatch.setattr(accuracy, "SYSTEMIC_SHARE", 1.0)
    return built(league)


def warned(warnings: list[dict], check: str) -> list[dict]:
    return [w for w in warnings if w["check"] == check]


def a_box(files: dict, played: int = 2) -> tuple[str, dict]:
    """A box-score file whose home side has at least ``played`` players."""
    return next((name, doc) for name, doc in sorted(files.items())
                if name.startswith(box_scores.FOLDER) and len(doc["home"]["players"] or []) >= played)


def player_file(files: dict, code: str) -> dict:
    slug = next(p["slug"] for p in files["players.json"]["players"] if p["code"] == code)
    return files[f"players/{slug}.json"]


def game_of(files: dict, gid: str) -> dict:
    return next(g for g in files["games.json"]["games"] if g["id"] == gid)


def with_line(src: accuracy.Sources, game_code: int, code: str, **changes) -> accuracy.Sources:
    lines = [dataclasses.replace(l, **changes) if (l.game_code, l.player_code) == (game_code, code) else l
             for l in src.lines]
    return dataclasses.replace(src, lines=lines)


# --- On correct data -------------------------------------------------------------------------


def test_every_check_covers_lines_and_passes_on_a_consistent_export(export):
    files, src = export

    outcomes = [check(accuracy._Export(files, src)) for check in CHECKS]

    assert {o.check for o in outcomes} == set(accuracy.CHECKS)
    for outcome in outcomes:
        assert outcome.failures == [], outcome.check
        # The fake league reads no injury source; the injury tests below give the list entries.
        assert outcome.covered > 0 or outcome.check == accuracy.INJURY, outcome.check
    assert accuracy.run(files, src) == []


# --- One wrong value per check, and what is done about it ------------------------------------


def test_a_box_score_row_that_differs_from_the_official_line_is_replaced_by_the_official_box_score(export):
    files, src = export
    name, doc = a_box(files)
    official = copy.deepcopy(doc)
    row = doc["home"]["players"][0]
    row["rebounds"] += 1
    doc["home"]["team"]["fouls"] += 2

    warnings = accuracy.run(files, src)

    found = warned(warnings, accuracy.ONE_SOURCE)
    assert {"check": accuracy.ONE_SOURCE, "item": f"{doc['game']} {doc['home']['club']} {row['player']}",
            "shown": {"rebounds": row["rebounds"]}, "expected": {"rebounds": row["rebounds"] - 1}} in found
    assert {"check": accuracy.ONE_SOURCE, "item": f"{doc['game']} {doc['home']['club']} team",
            "shown": {"fouls": official["home"]["team"]["fouls"] + 2},
            "expected": {"fouls": official["home"]["team"]["fouls"]}} in found
    assert files[name] == official


def test_a_player_game_row_that_differs_from_the_official_line_takes_the_official_numbers(export):
    files, src = export
    _, doc = a_box(files)
    code = doc["home"]["players"][0]["player"]
    row = player_file(files, code)["games"][0]
    right = row["points"]
    row["points"] = right + 3

    warnings = warned(accuracy.run(files, src), accuracy.ONE_SOURCE)

    assert [(w["shown"], w["expected"]) for w in warnings] == [({"points": right + 3}, {"points": right})]
    assert row["points"] == right


def test_a_game_whose_official_box_score_does_not_add_up_is_shown_as_the_official_box_score_with_a_warning(export):
    files, src = export
    name, doc = a_box(files)
    game = game_of(files, doc["game"])
    club = doc["home"]["club"]
    # The league's own box score gives the club a team total one point off its players' sum.
    totals = [dataclasses.replace(t, points=t.points + 1) if (t.game_code, t.team_code) == (game["game_code"], club)
              else t for t in src.totals]
    src = dataclasses.replace(src, totals=totals)
    doc["home"]["team"]["points"] += 1

    warnings = accuracy.run(files, src)

    assert warned(warnings, accuracy.ADDS_UP) == [{
        "check": accuracy.ADDS_UP, "item": f"{doc['game']} {club}",
        "shown": {"players": game["home_score"], "team": game["home_score"] + 1},
        "expected": {"score": game["home_score"]},
    }]
    assert files[name]["home"]["team"]["points"] == game["home_score"] + 1
    assert files[name]["home"]["players"] == doc["home"]["players"]


def test_a_pir_that_breaks_the_formula_is_hidden_in_the_box_score_and_on_the_player_page(export):
    files, src = export
    name, doc = a_box(files)
    game = game_of(files, doc["game"])
    row = doc["home"]["players"][1]
    code, right = row["player"], row["pir"]
    # The source line itself carries the wrong PIR, so every place agrees with it but the formula.
    src = with_line(src, game["game_code"], code, pir=right + 4.0)
    row["pir"] = right + 4
    page = player_file(files, code)
    opponent = doc["away"]["club"]
    for r in page["games"]:
        if (r["round"], r["opponent"]) == (game["round"], opponent):
            r["pir"] = right + 4.0
    for r in page["trend"]:
        if r["round"] == game["round"] and not r["missed"]:
            r["pir"] = right + 4.0

    warnings = accuracy.run(files, src)

    assert warned(warnings, accuracy.PIR) == [{
        "check": accuracy.PIR, "item": f"{doc['game']} {doc['home']['club']} {code}", "shown": right + 4, "expected": right,
    }]
    assert next(r for r in files[name]["home"]["players"] if r["player"] == code)["pir"] is None
    assert [r["pir"] for r in page["games"] if (r["round"], r["opponent"]) == (game["round"], opponent)] == [None]
    assert [r["pir"] for r in page["trend"] if r["round"] == game["round"] and not r["missed"]] == [None]


def test_a_computed_fantasy_figure_that_breaks_the_rule_is_hidden(export):
    files, src = export
    name, doc = next((n, d) for n, d in sorted(files.items()) if n.startswith(box_scores.FOLDER)
                     and d["home"]["players"] and d["home"]["players"][0]["fantasy_points_computed"])
    row = doc["home"]["players"][0]
    right = row["fantasy_points"]
    row["fantasy_points"] = right + 2

    warnings = accuracy.run(files, src)

    assert warned(warnings, accuracy.FANTASY) == [{
        "check": accuracy.FANTASY, "item": f"{doc['game']} {doc['home']['club']} {row['player']}",
        "shown": right + 2, "expected": right,
    }]
    assert row["fantasy_points"] is None
    game = game_of(files, doc["game"])
    chart = player_file(files, row["player"])["fantasy_points"]["chart"]
    assert all(c["fantasy_points"] is None for c in chart if c["round"] == game["round"] and not c["missed"])


def test_a_line_the_fantasy_game_scored_shows_its_score_and_one_it_has_not_is_marked_computed(export):
    files, src = export
    rows = [r for n, d in files.items() if n.startswith(box_scores.FOLDER) for s in ("home", "away")
            for r in d[s]["players"] or []]
    assert {r["fantasy_points_computed"] for r in rows} == {True, False}
    scored = next(r for r in rows if not r["fantasy_points_computed"])
    computed = next(r for r in rows if r["fantasy_points_computed"])
    paid = scored["fantasy_points"]
    scored["fantasy_points"] = paid - 1
    computed["fantasy_points_computed"] = False

    warnings = warned(accuracy.run(files, src), accuracy.GAME_SCORE)

    assert sorted((w["shown"], w["expected"]) for w in warnings) == [([False], [True]), ([paid - 1, False], [paid, False])]
    assert (scored["fantasy_points"], computed["fantasy_points_computed"]) == (paid, True)


def test_an_average_that_is_not_its_game_lines_mean_is_hidden(export):
    files, src = export
    row = files["all-players.json"]["players"][0]
    right = row["pir"]
    row["pir"] = right + 0.06
    split = player_file(files, row["code"])["splits"]["home"]
    split_right = split["points"]
    if split_right is not None:
        split["points"] = split_right + 1

    warnings = warned(accuracy.run(files, src), accuracy.AVERAGES)

    assert {"check": accuracy.AVERAGES, "item": f"all-players.json {row['code']} pir", "shown": right + 0.06,
            "expected": pytest.approx(right)} in warnings
    assert row["pir"] is None
    if split_right is not None:
        assert split["points"] is None


def test_an_average_within_the_shown_precision_passes(export):
    files, src = export
    files["all-players.json"]["players"][0]["pir"] += 0.04

    assert accuracy.run(files, src) == []


def test_a_recent_games_average_off_its_last_game_lines_is_hidden_and_one_within_its_rounding_passes(export):
    files, src = export
    row = next(r for r in files["all-players.json"]["players"] if "window3" in r)
    block = row["window3"]
    assert accuracy.run(files, src) == []
    right = block["rebounds"]
    block["minutes"] += 0.04
    block["rebounds"] = right + 0.1

    warnings = warned(accuracy.run(files, src), accuracy.AVERAGES)

    assert warnings == [{"check": accuracy.AVERAGES, "item": f"all-players.json {row['code']} window3.rebounds",
                         "shown": right + 0.1, "expected": pytest.approx(right, abs=0.05)}]
    assert block["rebounds"] is None and block["minutes"] is not None


def test_a_recent_games_points_per_credit_off_its_unrounded_average_is_hidden(export):
    files, src = export
    row = next(r for r in files["all-players.json"]["players"] if "window3" in r and r["credits"])
    block = row["window3"]
    right = block["points_per_credit"]
    block["points_per_credit"] = right + 0.01

    warnings = warned(accuracy.run(files, src), accuracy.PER_CREDIT)

    assert warnings == [{"check": accuracy.PER_CREDIT, "item": f"all-players.json {row['code']} window3.points_per_credit",
                         "shown": right + 0.01, "expected": pytest.approx(right, abs=0.005)}]
    assert block["points_per_credit"] is None


def test_a_points_per_credit_that_is_not_the_average_over_credits_is_hidden(export):
    files, src = export
    row = next(r for r in files["all-players.json"]["players"] if r["points_per_credit"] is not None)
    right = row["points_per_credit"]
    row["points_per_credit"] = right + 0.01

    warnings = warned(accuracy.run(files, src), accuracy.PER_CREDIT)

    assert warnings == [{"check": accuracy.PER_CREDIT, "item": f"all-players.json {row['code']} points_per_credit",
                         "shown": right + 0.01, "expected": pytest.approx(right)}]
    assert row["points_per_credit"] is None


def test_a_value_board_ratio_off_its_rule_republishes_the_list_from_the_recomputation(export):
    files, src = export
    board = files["value-board.json"]
    # The cut-down season is too short for the board's minimum; with a lower one the list is rebuilt.
    board["min_games"] = 1
    accuracy.run(files, src)
    assert board["rows"]
    right = copy.deepcopy(board["rows"])
    board["rows"][0]["ratio"] = right[0]["ratio"] + 0.5

    warnings = warned(accuracy.run(files, src), accuracy.PER_CREDIT)

    assert [(w["shown"], w["expected"]) for w in warnings] == [(right[0]["ratio"] + 0.5, right[0]["ratio"])]
    assert board["rows"] == right


def test_a_republished_value_board_list_carries_the_recomputed_rows_shown_first_and_players_qualifying(export):
    files, src = export
    board = files["value-board.json"]
    board["min_games"] = 1
    accuracy.run(files, src)
    right = {k: board[k] for k in ("rows_first", "rows_qualifying")}
    assert right["rows_qualifying"] >= len(board["rows"]) > 0
    board["rows"][0]["ratio"] += 0.5
    board.update(rows_first=99, rows_qualifying=999)

    accuracy.run(files, src)

    assert {k: board[k] for k in right} == right
    assert board["rows_first"] == value_board.first(board["rows"])


def test_a_defence_total_that_is_not_the_opponents_lines_is_hidden_and_its_rank_dropped(export):
    files, src = export
    row = files["defence-vs-position.json"]["clubs"][0]
    right, whole = row["guards"]["value"], row["all"]
    row["guards"]["value"] = right + 1

    warnings = accuracy.run(files, src)

    assert warned(warnings, accuracy.DEFENCE) == [{
        "check": accuracy.DEFENCE, "item": f"defence-vs-position.json {row['club']} guards", "shown": right + 1,
        "expected": pytest.approx(right)}]
    assert row["guards"] == {"value": None, "rank": None}
    # The other clubs' guards ranks move up silently: the hidden value is the one failure.
    assert warned(warnings, accuracy.TIES) == []
    assert row["all"] == whole


def test_a_last3_defence_total_that_is_not_the_opponents_last_three_games_is_hidden(export):
    files, src = export
    row = files["defence-vs-position.json"]["clubs"][0]
    right = row["last3"]["allowed"]["value"]
    row["last3"]["allowed"]["value"] = right + 1

    warnings = accuracy.run(files, src)

    assert warned(warnings, accuracy.DEFENCE) == [{
        "check": accuracy.DEFENCE, "item": f"defence-vs-position.json {row['club']} last3.allowed", "shown": right + 1,
        "expected": pytest.approx(right)}]
    assert row["last3"]["allowed"] == {"value": None, "rank": None}


def test_a_standings_line_that_is_not_the_counted_results_is_hidden(export):
    files, src = export
    row = files["standings.json"]["tables"]["all"][0]
    wins, losses = row["wins"], row["losses"]
    row["wins"] += 1

    warnings = warned(accuracy.run(files, src), accuracy.STANDINGS)

    assert warnings == [{"check": accuracy.STANDINGS, "item": f"standings.json all {row['club']}",
                         "shown": [wins + 1, losses], "expected": [wins, losses]}]
    assert (row["wins"], row["losses"]) == (None, None)


def test_a_failed_standings_line_hides_the_clubs_win_share_in_the_same_row(export):
    files, src = export
    row = files["standings.json"]["tables"]["all"][0]
    row["wins"] += 1

    accuracy.run(files, src)

    assert (row["wins"], row["losses"], row["pct"]) == (None, None, None)


def test_a_default_where_the_source_has_nothing_is_made_missing(export):
    files, src = export
    player = next(p for p in files["players.json"]["players"] if p["credits"] is None)
    player["credits"] = 0
    game = next(g for g in files["games.json"]["games"] if not g["played"])
    game["home_score"] = 0

    warnings = warned(accuracy.run(files, src), accuracy.FILLED)

    assert warnings == [
        {"check": accuracy.FILLED, "item": f"players.json {player['code']} credits", "shown": 0, "expected": None},
        {"check": accuracy.FILLED, "item": f"games.json {game['id']} home_score", "shown": 0, "expected": None},
    ]
    assert (player["credits"], game["home_score"]) == (None, None)


def test_a_leaders_list_with_a_wrong_rank_or_a_cut_through_a_tie_is_republished_from_the_recomputation(export):
    files, src = export
    stats = files["leaders.json"]["stats"]
    right = copy.deepcopy(stats["pts"])
    stats["pts"][1]["rank"] = 9
    dropped = stats["reb"].pop()

    warnings = warned(accuracy.run(files, src), accuracy.TIES)

    assert {"check": accuracy.TIES, "item": f"leaders.json stats.pts {right[1]['player_code']}", "shown": 9,
            "expected": right[1]["rank"]} in warnings
    assert {"check": accuracy.TIES, "item": f"leaders.json stats.reb {dropped['player_code']}", "shown": "absent",
            "expected": dropped["rank"]} in warnings
    assert stats["pts"] == right
    assert stats["reb"][-1] == dropped


def test_a_defence_rank_that_is_not_one_plus_the_clubs_ahead_is_set_from_the_values(export):
    files, src = export
    cell = files["defence-vs-position.json"]["clubs"][0]["pir"]["allowed"]
    right = cell["rank"]
    cell["rank"] = right + 1

    warnings = warned(accuracy.run(files, src), accuracy.TIES)

    assert [(w["shown"], w["expected"]) for w in warnings] == [(right + 1, right)]
    assert cell["rank"] == right


def test_a_last3_defence_rank_that_is_not_one_plus_the_clubs_ahead_is_set_from_the_values(export):
    files, src = export
    cell = files["defence-vs-position.json"]["clubs"][0]["last3"]["guards"]
    right = cell["rank"]
    cell["rank"] = right + 1

    warnings = warned(accuracy.run(files, src), accuracy.TIES)

    assert [(w["shown"], w["expected"]) for w in warnings] == [(right + 1, right)]
    assert cell["rank"] == right


def test_a_list_value_rounded_before_its_ratio_or_average_is_republished_from_exact_values(export):
    files, src = export
    stats = files["leaders.json"]["stats"]
    right = copy.deepcopy(stats["ast"])
    stats["ast"][0]["value"] = round(right[0]["value"] + 0.1, 1)

    warnings = warned(accuracy.run(files, src), accuracy.EXACT)

    assert warnings == [{"check": accuracy.EXACT, "item": f"leaders.json stats.ast {right[0]['player_code']} value",
                         "shown": round(right[0]["value"] + 0.1, 1), "expected": right[0]["value"]}]
    assert stats["ast"] == right


def test_a_list_entry_below_its_stated_minimum_is_left_out_and_a_list_with_no_minimum_is_named(export):
    files, src = export
    rising = files["rising-minutes.json"]
    counts = (rising["rising_first"], rising["rising_qualifying"])
    rising["rising"].insert(0, {"player_code": "XX", "minutes_last3": 30.0, "minutes_season": 10.0, "change": 20.0,
                                "games": rising["min_games"] - 1})
    rising["rising_first"] += 1
    rising["rising_qualifying"] += 1
    files["value-board.json"]["min_games"] = 0

    warnings = warned(accuracy.run(files, src), accuracy.MINIMUMS)

    assert {"check": accuracy.MINIMUMS, "item": "rising-minutes.json rising XX", "shown": rising["min_games"] - 1,
            "expected": rising["min_games"]} in warnings
    assert {"check": accuracy.MINIMUMS, "item": "value-board.json rows minimum", "shown": 0,
            "expected": "a stated minimum"} in warnings
    assert "XX" not in [e["player_code"] for e in rising["rising"]]
    assert (rising["rising_first"], rising["rising_qualifying"]) == counts


def test_the_round_lists_state_their_minute_minimum(export):
    files, _ = export

    assert files["round-pages.json"]["value_min_minutes"] == files["round-awards.json"]["value_min_minutes"] == 15


def test_a_best_value_award_under_the_stated_minutes_is_flagged_and_left_out(export):
    files, src = export
    award = next((a for r in files["round-awards.json"]["rounds"] for a in r["awards"]
                  if a["key"] == "best_value" and a["winners"]), None)
    assert award is not None
    files["round-awards.json"]["value_min_minutes"] = 10_000

    warnings = accuracy.run(files, src)

    assert any("round-awards.json" in w["item"] for w in warnings)
    assert award["winners"] == []


def test_a_player_whose_registration_ended_is_exported_as_having_left_his_club(export):
    files, src = export
    club, page = next((c, p) for c, p in sorted(files["club-pages.json"]["clubs"].items()) if p["roster"])
    code = page["roster"][0]["player_code"]
    ended = src.today - timedelta(days=3)
    roster = [dataclasses.replace(p, active=False, end_date=ended) if (p.code, p.team_code) == (code, club) else p
              for p in src.roster]

    warnings = warned(accuracy.run(files, dataclasses.replace(src, roster=roster)), accuracy.ROSTERS)

    assert {"check": accuracy.ROSTERS, "item": f"players.json {code} {club}", "shown": None,
            "expected": ended.isoformat()} in warnings
    assert next(p for p in files["players.json"]["players"] if p["code"] == code)["left_club_on"] == ended.isoformat()
    assert code not in [r["player_code"] for r in files["club-pages.json"]["clubs"][club]["roster"]]


def test_a_roster_row_that_counts_another_clubs_games_is_recounted_and_its_numbers_hidden(export):
    files, src = export
    club, page = next((c, p) for c, p in sorted(files["club-pages.json"]["clubs"].items())
                      if any(r["games"] for r in p["roster"]))
    row = next(r for r in page["roster"] if r["games"])
    right = row["games"]
    row["games"] = right + 1

    warnings = warned(accuracy.run(files, src), accuracy.ROSTERS)

    assert warnings == [{"check": accuracy.ROSTERS, "item": f"club-pages.json {club} {row['player_code']} games",
                         "shown": right + 1, "expected": right}]
    assert row["games"] == right and row["pir"] is None and row["fantasy_points"] is None


# --- Injury claims ---------------------------------------------------------------------------


def injury_entry(**fields) -> dict:
    entry = {
        "player_code": "P1", "club": "IST", "status": "out", "note": "Knee injury. Back in round 18.",
        "note_parts": injury_list.note_parts("out", [16], False, reason="injury", injury_type="Knee",
                                             expected_return=injury_list.Return(round=18)),
        "rounds": [16], "open_ended": False, "reason": "injury", "injury_type": "Knee",
        "expected_return": {"round": 18, "round_to": None, "date": None, "date_to": None, "at_least": False,
                            "season_over": False},
        "evidence": {"said": "Knee sprain, return in Round 18", "reason": "Knee sprain, return in Round 18",
                     "expected_return": "Knee sprain, return in Round 18"},
        "source": {"name": "BasketNews", "url": "https://basketnews.com/", "kind": "report"}, "updated": None,
    }
    entry.update(fields)
    return entry


def test_the_injury_export_carries_the_source_words_behind_each_reason_and_return():
    rows = [til.report_row(comment="Hamstring strain, expected to return in Round 18"),
            til.report_row(player="Patrick Baldwin Jr", club="RED", comment="Coach's decision"),
            til.report_row(player="David Karutasu", club="IST", comment="")]
    reading = injury_list.report_reading(rows, til.FETCHED, til.PEOPLE)

    found = til.entries(reading)

    hurt, coach, silent = found["P1"], found["P2"], found["P3"]
    assert (hurt["reason"], hurt["injury_type"], hurt["expected_return"]["round"]) == ("injury", "Hamstring", 18)
    assert hurt["evidence"]["said"] == "Hamstring strain, expected to return in Round 18"
    assert "Hamstring strain" in hurt["evidence"]["reason"]
    assert "Round 18" in hurt["evidence"]["expected_return"]
    assert coach["reason"] == "coach" and "Coach's decision" in coach["evidence"]["reason"]
    assert coach["evidence"]["expected_return"] is None
    assert silent["evidence"] == {"said": None, "reason": None, "expected_return": None}


def test_a_manual_entry_cites_its_note_and_a_return_with_no_note_has_no_words():
    noted = til.manual_entry(note="Ankle; club says two weeks", body_part="Ankle", return_date="2026-12-17")
    bare = til.manual_entry(player="Patrick Baldwin Jr", club="RED", body_part="Knee", return_date="2026-12-17")
    reading = injury_list.manual_reading({"injuries": [noted, bare]}, til.PEOPLE, til.TODAY)

    found = til.entries(reading)

    assert found["P1"]["evidence"] == {"said": "Ankle; club says two weeks", "reason": "Ankle",
                                       "expected_return": "Ankle; club says two weeks"}
    assert found["P2"]["expected_return"] is not None and found["P2"]["evidence"]["expected_return"] is None


def test_an_injury_value_with_no_source_words_is_dropped_and_the_note_gives_the_source_words(export):
    files, src = export
    code = files["players.json"]["players"][0]["code"]
    club = files["players.json"]["players"][0]["club"]
    cited = injury_entry(player_code=code, club=club)
    files["injuries.json"]["entries"] = [cited]
    files["injury-page.json"]["rows"] = [{"player_code": code, "list": "out", "position": None, "credits": None,
                                          "pir": None, "return": 18, "return_to": None, "misses": 2,
                                          "misses_to": None, "next_game": None}]

    assert accuracy.run(copy.deepcopy(files), src) == []

    cited["evidence"]["expected_return"] = None
    cited["evidence"]["reason"] = ""

    warnings = warned(accuracy.run(files, src), accuracy.INJURY)

    assert [(w["item"], w["expected"]) for w in warnings] == [
        (f"injuries.json {code} reason", "the source's words"),
        (f"injuries.json {code} expected_return", "the source's words"),
    ]
    entry = files["injuries.json"]["entries"][0]
    assert (entry["reason"], entry["injury_type"], entry["expected_return"]) == ("none", None, None)
    assert entry["note"] == "Knee sprain, return in Round 18"
    # The site writes the note from its parts: the source's own words, nothing else.
    assert entry["note_parts"] == injury_list.note_parts("out", [16], False, own_note="Knee sprain, return in Round 18")
    page = files["injury-page.json"]["rows"][0]
    assert (page["return"], page["return_to"], page["misses"], page["misses_to"]) == (None, None, "unknown", None)


def test_an_unknown_status_where_a_source_of_the_same_rank_gives_a_clear_one_is_set_to_that_status(export):
    files, src = export
    code, club = files["players.json"]["players"][0]["code"], files["players.json"]["players"][0]["club"]
    other, other_club = files["players.json"]["players"][1]["code"], files["players.json"]["players"][1]["club"]
    uncertain = til.claim(code, "unknown", club=club, rounds=(16,), updated=til.LATE)
    out = til.claim(code, "out", injury_list.BASKETBALLSPHERE, club=club, rounds=(16,), updated=til.EARLY)
    only_uncertain = til.claim(other, "unknown", club=other_club, rounds=(16,), updated=til.LATE)
    # The export shows both as unknown; the claims it was merged from say the first is out.
    files["injuries.json"]["entries"] = [
        injury_entry(player_code=code, club=club, status="unknown", note="On the injury report for round 16.",
                     reason="none", injury_type=None, expected_return=None,
                     evidence={"said": None, "reason": None, "expected_return": None}),
        injury_entry(player_code=other, club=other_club, status="unknown",
                     note="On the injury report for round 16.", reason="none", injury_type=None,
                     expected_return=None, evidence={"said": None, "reason": None, "expected_return": None}),
    ]
    files["injury-page.json"]["rows"] = []
    src = dataclasses.replace(src, injury_claims={code: [uncertain, out], other: [only_uncertain]})

    warnings = warned(accuracy.run(files, src), accuracy.INJURY)

    assert [(w["item"], w["shown"], w["expected"]) for w in warnings] == [
        (f"injuries.json {code} status", "unknown", "out"),
    ]
    entry, kept = files["injuries.json"]["entries"]
    assert (entry["status"], entry["source"]["name"]) == ("out", "Basketballsphere")
    assert kept["status"] == "unknown"


def with_news(files: dict) -> dict:
    """``news.json`` for ``files`` after a run in which the first two players were fit: both are now
    out, and one item of an earlier run says the second went from out to doubtful."""
    from elfantasy import news_feed
    first, second = files["players.json"]["players"][:2]
    files["injuries.json"]["entries"] = [
        injury_entry(player_code=p["code"], club=p["club"]) for p in (first, second)]
    before = news_feed.statuses(files["players.json"], {"entries": []})
    earlier = {"id": "20261101T070000Z-" + second["code"], "seen_at": "2026-11-01T07:00:00Z",
               "player_code": second["code"], "player_name": second["name"], "club": second["club"],
               "from": "out", "to": "doubtful", "kind": "now", "big": False, "round": 9, "reason": None,
               "injury_type": None, "note": None, "source": None}
    previous = {"generated_at": "2026-11-01T07:00:00Z", "statuses": before, "items": [earlier]}
    files[news_feed.FILE] = news_feed.build(previous, files["players.json"], files["injuries.json"],
                                            datetime(2026, 11, 20, 7, 0, tzinfo=timezone.utc), files["clubs.json"])
    return files[news_feed.FILE]


def test_every_new_item_says_the_status_the_run_gives_the_player(export):
    files, src = export
    news = with_news(files)

    outcome = accuracy.news_items(accuracy._Export(files, src))

    assert (outcome.check, outcome.covered, outcome.failures) == (accuracy.NEWS, 2, [])
    assert accuracy.run(files, src, checks=[accuracy.news_items]) == []
    assert len(news["items"]) == 3


def test_a_new_item_whose_status_is_not_the_players_status_this_run_is_dropped(export):
    files, src = export
    news = with_news(files)
    wrong = news["items"][0]
    wrong["to"] = "gtd"
    kept = news["items"][1:]

    warnings = accuracy.run(files, src, checks=[accuracy.news_items])

    assert warnings == [{"check": accuracy.NEWS, "item": f"news.json {wrong['id']} to", "shown": "gtd",
                         "expected": "out"}]
    assert news["items"] == kept
    jsonschema.Draft202012Validator(
        json.loads((test_site_data.SCHEMAS / "news.schema.json").read_text(encoding="utf-8"))).validate(news)


def test_without_a_news_feed_the_news_check_covers_nothing(export):
    files, src = export

    assert accuracy.news_items(accuracy._Export(files, src)).covered == 0


# --- The warnings, the 2% rule and the exceptions -------------------------------------------


def failing(share: int, covered: int = 100):
    def check(ex):
        outcome = accuracy.Outcome(accuracy.PIR, covered=covered)
        outcome.failures = [accuracy.Failure(accuracy.PIR, f"line {i}", i, i + 1, game=i) for i in range(share)]
        return outcome
    return check


def test_failures_up_to_2_percent_of_a_checks_lines_warn_and_more_stop_the_build(export, monkeypatch):
    files, src = export
    monkeypatch.setattr(accuracy, "SYSTEMIC_SHARE", 0.02)

    assert len(accuracy.run(files, src, checks=[failing(2)])) == 2
    with pytest.raises(site_data.Refusal) as refused:
        accuracy.run(files, src, checks=[failing(3)])
    assert "Accuracy check 'PIR' failed on 3 of 100 lines (more than 2%)" in str(refused.value)


def test_an_exception_lets_its_game_through_for_its_check_and_nothing_else(export):
    files, src = export
    listed = [accuracy.Exception_(game=0, check=accuracy.PIR, reason="the league's box score is wrong"),
              accuracy.Exception_(game=1, check=accuracy.FANTASY, reason="another check")]

    warnings = accuracy.run(files, src, listed, checks=[failing(2)])

    assert [w["item"] for w in warnings] == ["line 1"]


def test_an_excepted_game_is_shown_as_the_source_gives_it(export):
    files, src = export
    name, doc = a_box(files)
    game = game_of(files, doc["game"])
    row = doc["home"]["players"][1]
    src = with_line(src, game["game_code"], row["player"], pir=row["pir"] + 4.0)
    row["pir"] += 4
    except_it = [accuracy.Exception_(game["game_code"], accuracy.PIR, "the league's PIR is off by four")]

    warnings = accuracy.run(files, src, except_it, checks=[accuracy.pir])

    assert warnings == []
    assert files[name]["home"]["players"][1]["pir"] == row["pir"]


def test_the_committed_exceptions_file_is_a_valid_list_and_a_malformed_one_refuses(tmp_path):
    assert isinstance(accuracy.load_exceptions(), list)
    assert accuracy.load_exceptions(tmp_path / "missing.json") == []
    path = tmp_path / "accuracy-exceptions.json"
    path.write_text(json.dumps([{"game": 7, "check": "PIR", "reason": "the league counts a block twice"}]))
    assert accuracy.load_exceptions(path) == [accuracy.Exception_(7, "PIR", "the league counts a block twice")]
    for bad in ([{"game": 7, "check": "PIR"}], [{"check": "PIR", "reason": "a whole check"}],
                [{"game": 7, "check": "Everything", "reason": "x"}], {"game": 7}):
        path.write_text(json.dumps(bad))
        with pytest.raises(site_data.Refusal):
            accuracy.load_exceptions(path)


# --- The command -----------------------------------------------------------------------------


@pytest.fixture
def checked(league, monkeypatch):  # noqa: F811
    """The fake league with consistent lines and the real checks switched back on."""
    consistent(league)
    monkeypatch.setattr(accuracy, "RUN_ORDER", CHECKS)
    return league


def test_the_command_writes_an_empty_warnings_file_when_every_check_passes(checked, tmp_path):
    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "accuracy-warnings")
    jsonschema.Draft202012Validator(WARNINGS_SCHEMA).validate(doc)
    assert doc == {"warnings": []}


def test_the_command_hides_a_wrong_value_writes_its_warning_and_publishes_the_rest(checked, tmp_path, capsys):
    line = next(l for l in checked.lines if l.pir > 0)
    checked.lines = [dataclasses.replace(l, pir=l.pir + 3.0) if l is line else l for l in checked.lines]

    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "accuracy-warnings")
    jsonschema.Draft202012Validator(WARNINGS_SCHEMA).validate(doc)
    pir = [w for w in doc["warnings"] if w["check"] == accuracy.PIR]
    assert pir == [{"check": accuracy.PIR, "item": f"E2026-{line.game_code} {line.team_code} {line.player_code}",
                    "shown": round(line.pir + 3), "expected": round(line.pir)}]
    box = json.loads((tmp_path / "box-scores" / f"E2026-{line.game_code}.json").read_text(encoding="utf-8"))
    side = box["home"] if box["home"]["club"] == line.team_code else box["away"]
    assert next(r for r in side["players"] if r["player"] == line.player_code)["pir"] is None
    assert "Accuracy warning · PIR ·" in " ".join(capsys.readouterr().out.split())


def test_a_wrong_pir_leaves_no_wrong_number_in_any_file_made_from_the_line_and_warns_once(checked, tmp_path, capsys):
    assert test_site_data.run(tmp_path / "clean") == 0
    line = next(l for l in checked.lines if l.pir > 0)
    checked.lines = [dataclasses.replace(l, pir=l.pir + 30.0) if l is line else l for l in checked.lines]

    assert test_site_data.run(tmp_path / "wrong") == 0

    for name in ("round-awards", "round-cards", "round-pages", "club-pages", "head-to-head", "match-clubs", "difficulty",
                 "player-difficulty"):
        assert (tmp_path / "wrong" / f"{name}.json").read_text() == (tmp_path / "clean" / f"{name}.json").read_text(), name
    warnings = test_site_data.read(tmp_path / "wrong", "accuracy-warnings")["warnings"]
    assert [w["check"] for w in warnings if w["item"].endswith(line.player_code)] == [accuracy.PIR]


def test_the_command_stops_and_writes_nothing_when_more_than_2_percent_of_a_checks_lines_fail(checked, tmp_path, capsys):
    checked.lines = [dataclasses.replace(l, pir=l.pir + 1.0) if i % 10 == 0 else l for i, l in enumerate(checked.lines)]
    out = tmp_path / "out"

    assert test_site_data.run(out) == 1

    assert not out.exists()
    said = " ".join(capsys.readouterr().out.split())
    assert "Accuracy check 'PIR' failed on" in said and "Nothing written" in said


# --- The real season -------------------------------------------------------------------------

REAL_CACHE = config.CACHE_DIR


@pytest.mark.skipif(not REAL_CACHE.is_dir() or not any(REAL_CACHE.glob("*.json")),
                    reason="no local cache of the real season to export from")
def test_the_current_real_export_passes_every_check_and_warns_only_of_unpriced_players(monkeypatch, tmp_path):
    # Only the cache: a page the cache does not hold fails as an unreachable network would.
    def offline(*args, **kwargs):
        raise requests.ConnectionError("offline: the test reads the local cache only")

    monkeypatch.setattr(config, "CACHE_DIR", REAL_CACHE)
    monkeypatch.setattr(config, "MAX_RETRIES", 1)
    monkeypatch.setattr(requests.Session, "request", offline)
    monkeypatch.setattr(http.time, "sleep", lambda seconds: None)
    monkeypatch.setenv("EFH_IMAGES", "off")

    assert cli.main(["site-data", "--out", str(tmp_path)]) == 0

    # Left: league players with games whom the committed identity file holds with no fantasy id.
    unpriced = {e["code"] for e in identity.load_identity()["players"] if e["fantasy_id"] is None}
    warnings = test_site_data.read(tmp_path, "accuracy-warnings")["warnings"]
    assert [w for w in warnings
            if (w["check"], w["shown"]) != (fantasy_join.LINK_CHECK, fantasy_join.NO_FANTASY_ID)
            or w["item"].split(" · ")[0] not in unpriced] == []


def test_the_files_after_every_kind_of_repair_still_meet_their_schemas(export):
    files, src = export
    _, doc = a_box(files)
    game = game_of(files, doc["game"])
    row = doc["home"]["players"][0]
    # A wrong PIR and a wrong computed fantasy figure hide values that every average, split, ratio,
    # defence number and list made from them depends on.
    src = with_line(src, game["game_code"], row["player"], pir=row["pir"] + 4.0)
    row["pir"] += 4
    other = doc["home"]["players"][1]
    other["fantasy_points"] += 2
    files["all-players.json"]["players"][0]["minutes"] += 1
    files["standings.json"]["tables"]["home"][0]["losses"] += 1
    files["standings.json"]["tables"]["all"][0]["home_record"]["wins"] += 1
    files["defence-vs-position.json"]["clubs"][0]["last5"]["allowed"]["value"] += 1

    warnings = accuracy.run(files, src)

    assert {w["check"] for w in warnings} >= {accuracy.PIR, accuracy.AVERAGES, accuracy.STANDINGS, accuracy.DEFENCE}
    page = player_file(files, row["player"])
    assert page["profile"]["pir"] is None and page["averages"]["pir"] is None
    assert page["records"]["form"]["pir"]["season"] is None
    site_data.check(files)
