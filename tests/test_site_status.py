"""``status.json``: the dashboard's status bar and fixtures strip.

The rules are tested on games in the shape ``games.json`` writes and on real
``gamelog.Line`` objects; one test runs the whole command on the captured feed.
"""

from __future__ import annotations

import json

import jsonschema
import pytest

import test_site_data
from elfantasy import gamelog, site_status
from test_site_data import league, no_network  # noqa: F401  (fixtures)


def game(code: int, rnd: int, date: str | None = "2026-12-03T19:00:00Z", *, played: bool = False) -> dict:
    return {
        "id": f"E2026-{code}",
        "season": "E2026",
        "game_code": code,
        "round": rnd,
        "phase": "RS",
        "date": date,
        "home": "MAD",
        "away": "BAR",
        "played": played,
        "home_score": 80 if played else None,
        "away_score": 75 if played else None,
    }


def line(code: str, rnd: int, pir: float, *, minutes: float = 20.0, game_code: int | None = None) -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=code, team_code="MAD", game_code=game_code or rnd,
        round_number=rnd, opponent="BAR", home=True, won=True, started=False, minutes=minutes,
        pir=pir, points=0.0, rebounds=0.0, assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0,
        fouls_drawn=0.0, fouls_committed=0.0,
    )


def build(games: list[dict], lines: list[gamelog.Line] = (), names: dict[str, str] | None = None) -> dict:
    names = names if names is not None else {l.player_code: l.player_code for l in lines}
    return site_status.build(games, list(lines), names)


# --- Latest round and next round -------------------------------------------------------


def test_before_the_first_game_there_is_no_latest_round_and_the_first_round_is_next():
    status = build([game(1, 1), game(2, 1), game(3, 2)])

    assert status["latest_round"] is None
    assert status["next_round"] == 1


def test_between_rounds_the_latest_is_the_last_played_and_the_next_is_the_first_unplayed():
    status = build([game(1, 1, played=True), game(2, 1, played=True), game(3, 2), game(4, 2)])

    assert status["latest_round"] == 1
    assert status["next_round"] == 2


def test_while_a_round_is_in_progress_it_is_the_latest_and_the_one_after_it_is_next():
    status = build([game(1, 1, played=True), game(2, 2, played=True), game(3, 2), game(4, 3)])

    assert status["latest_round"] == 2
    assert status["next_round"] == 3


def test_a_game_postponed_out_of_an_earlier_round_changes_neither_answer():
    games = [game(1, 1, played=True), game(2, 1), game(3, 2, played=True), game(4, 3), game(5, 3)]

    status = build(games)

    assert status["latest_round"] == 2
    assert status["next_round"] == 3


def test_after_the_last_round_has_started_there_is_no_next_round():
    status = build([game(1, 1, played=True), game(2, 2, played=True), game(3, 2)])

    assert status["latest_round"] == 2
    assert status["next_round"] is None


def test_with_no_games_at_all_there_is_neither_round():
    status = build([])

    assert status["latest_round"] is None and status["next_round"] is None


# --- The round in progress -------------------------------------------------------------


def with_stats(*games: dict) -> list[gamelog.Line]:
    """One box-score line for each of ``games``, so each counts as a game with its stats in."""
    return [line("P", g["round"], 10.0, game_code=g["game_code"]) for g in games]


THU, FRI = "2026-12-10T18:00:00Z", "2026-12-11T19:30:00Z"
NEXT_TUE = "2026-12-15T18:00:00Z"

BETWEEN_ROUNDS = {
    "current_round": None,
    "current_round_games": [],
    "current_round_played": None,
    "current_round_total": None,
    "current_round_postponed": [],
    "next_tipoff": None,
}


def in_progress(status: dict) -> dict:
    return {key: status[key] for key in BETWEEN_ROUNDS}


def test_before_the_round_nothing_is_in_progress():
    done = [game(1, 15, "2026-12-03T18:00:00Z", played=True), game(2, 15, "2026-12-04T18:00:00Z", played=True)]
    games = done + [game(3, 16, THU), game(4, 16, FRI)]

    assert in_progress(build(games, with_stats(*done))) == BETWEEN_ROUNDS


def test_with_one_game_played_the_round_is_in_progress_and_counts_to_the_next_unplayed_tip_off():
    first = game(1, 16, THU, played=True)
    games = [first, game(2, 16, THU), game(3, 16, FRI), game(4, 16, FRI), game(5, 17, NEXT_TUE)]

    assert in_progress(build(games, with_stats(first))) == {
        "current_round": 16,
        "current_round_games": ["E2026-1", "E2026-2", "E2026-3", "E2026-4"],
        "current_round_played": 1,
        "current_round_total": 4,
        "current_round_postponed": [],
        # Game 2 tipped off with game 1 and has no result yet: still the next game ("Game on").
        "next_tipoff": THU,
    }


def test_with_all_but_one_played_it_counts_to_the_last_game():
    done = [game(1, 16, THU, played=True), game(2, 16, THU, played=True), game(3, 16, FRI, played=True)]
    games = done + [game(4, 16, "2026-12-11T20:30:00Z"), game(5, 17, NEXT_TUE)]

    status = in_progress(build(games, with_stats(*done)))

    assert (status["current_round"], status["current_round_played"], status["current_round_total"]) == (16, 3, 4)
    assert status["next_tipoff"] == "2026-12-11T20:30:00Z"


def test_once_every_game_has_its_stats_the_round_is_finished():
    done = [game(1, 16, THU, played=True), game(2, 16, FRI, played=True)]

    assert in_progress(build(done + [game(3, 17, NEXT_TUE)], with_stats(*done))) == BETWEEN_ROUNDS


def test_a_game_counts_as_played_only_once_its_stats_are_in():
    first, second = game(1, 16, THU, played=True), game(2, 16, FRI, played=True)

    status = in_progress(build([first, second, game(3, 17, NEXT_TUE)], with_stats(first)))

    assert (status["current_round"], status["current_round_played"]) == (16, 1)
    assert status["next_tipoff"] == FRI


def test_a_round_split_over_thursday_and_friday_counts_to_friday_not_to_the_next_round():
    thursday = [game(1, 16, THU, played=True), game(2, 16, "2026-12-10T20:00:00Z", played=True)]
    games = thursday + [game(3, 16, "2026-12-11T20:30:00Z"), game(4, 16, FRI), game(5, 17, NEXT_TUE)]

    status = in_progress(build(games, with_stats(*thursday)))

    assert status["current_round"] == 16
    assert status["current_round_games"] == ["E2026-1", "E2026-2", "E2026-4", "E2026-3"]
    assert status["next_tipoff"] == FRI


def test_in_a_double_round_week_the_second_round_is_in_progress_once_it_has_a_game_in():
    tuesday = [game(1, 16, "2026-12-08T18:00:00Z", played=True), game(2, 16, "2026-12-08T20:00:00Z", played=True)]
    thursday = [game(3, 17, THU), game(4, 17, FRI)]

    between = in_progress(build(tuesday + thursday, with_stats(*tuesday)))
    started = in_progress(build(tuesday + [{**thursday[0], "played": True}, thursday[1]],
                                with_stats(*tuesday, thursday[0])))

    assert between == BETWEEN_ROUNDS
    assert (started["current_round"], started["current_round_played"], started["current_round_total"]) == (17, 1, 2)
    assert started["next_tipoff"] == FRI


def test_a_round_a_later_round_has_overtaken_is_not_in_progress_and_its_game_is_not_next():
    late = game(2, 16, "2026-12-09T18:00:00Z")
    done = [game(1, 16, "2026-12-08T18:00:00Z", played=True), game(3, 17, THU, played=True)]

    status = in_progress(build(done + [late, game(4, 17, FRI)], with_stats(*done)))

    assert status["current_round"] == 17
    assert status["next_tipoff"] == FRI


@pytest.mark.parametrize("postponed_date", [None, "2026-12-15T18:00:00Z"], ids=["no tip-off", "more than 4 days later"])
def test_a_postponed_game_is_counted_in_the_round_but_neither_holds_it_open_nor_is_next(postponed_date):
    first, second = game(1, 16, THU, played=True), game(2, 16, FRI)
    postponed = game(3, 16, postponed_date)

    open_round = in_progress(build([first, second, postponed, game(4, 17, "2026-12-16T18:00:00Z")], with_stats(first)))
    finished = in_progress(build([first, {**second, "played": True}, postponed], with_stats(first, second)))

    assert open_round["current_round_total"] == 3
    assert open_round["current_round_postponed"] == ["E2026-3"]
    assert open_round["next_tipoff"] == FRI
    assert finished == BETWEEN_ROUNDS


def test_a_game_four_days_after_the_first_tip_off_is_still_in_the_round():
    first = game(1, 16, "2026-12-08T18:00:00Z", played=True)

    status = in_progress(build([first, game(2, 16, "2026-12-12T18:00:00Z")], with_stats(first)))

    assert status["current_round_postponed"] == []
    assert status["next_tipoff"] == "2026-12-12T18:00:00Z"


# --- Avg PIR and the leaders -----------------------------------------------------------


def played_rounds(n: int) -> list[dict]:
    """``n`` rounds with a played game each, then one unplayed round."""
    return [game(r, r, played=True) for r in range(1, n + 1)] + [game(n + 1, n + 1)]


def games_of(code: str, pirs: list[float], **kwargs) -> list[gamelog.Line]:
    return [line(code, rnd, pir, **kwargs) for rnd, pir in enumerate(pirs, 1)]


def test_avg_pir_is_the_average_over_all_player_games_not_the_average_of_player_averages():
    lines = games_of("A", [10, 10, 10]) + games_of("B", [30])

    status = build(played_rounds(5), lines)

    assert status["avg_pir"] == 15.0


def test_a_line_where_the_player_did_not_take_the_floor_is_not_a_player_game():
    lines = games_of("A", [10] * 5) + games_of("B", [0] * 5, minutes=0.0) + games_of("C", [20] * 4)
    lines += [line("C", 5, 0.0, minutes=0.0)]

    status = build(played_rounds(5), lines)

    assert status["avg_pir"] == round(130 / 9, 1)
    assert [entry["code"] for entry in status["leaders"]] == ["A"]


def test_avg_pir_and_the_leader_average_are_rounded_to_one_decimal():
    status = build(played_rounds(5), games_of("A", [10, 10, 10, 11, 11]))

    assert status["avg_pir"] == 10.4
    assert status["leaders"] == [{"code": "A", "avg_pir": 10.4, "games": 5}]


def test_with_no_player_games_there_is_no_avg_pir_and_no_leader():
    status = build([game(1, 1), game(2, 1)])

    assert status["avg_pir"] is None
    assert status["leaders"] == []
    assert status["min_games"] == 0


def test_a_leader_needs_five_player_games():
    lines = games_of("A", [20] * 4) + games_of("B", [10] * 5)

    status = build(played_rounds(8), lines)

    assert status["min_games"] == 5
    assert [entry["code"] for entry in status["leaders"]] == ["B"]


def test_early_in_the_season_a_leader_needs_one_game_per_round_played():
    lines = games_of("A", [20] * 2) + games_of("B", [10] * 3)

    status = build(played_rounds(3), lines)

    assert status["min_games"] == 3
    assert [entry["code"] for entry in status["leaders"]] == ["B"]


def test_when_nobody_qualifies_the_leaders_are_empty_but_avg_pir_is_shown():
    status = build(played_rounds(6), games_of("A", [20] * 4))

    assert status["leaders"] == []
    assert status["avg_pir"] == 20.0


def test_leaders_are_ordered_by_exact_average_then_games_then_name():
    lines = (
        games_of("LOW", [5] * 5)
        + games_of("TOP", [30] * 5)
        # 12.04 is above 12.0, though both show 12.0.
        + games_of("HIGHER", [12, 12, 12, 12, 12.2])
        + games_of("MORE", [12] * 6)
        + games_of("FEWER", [12] * 5)
        # Level on everything: display name A to Z, ignoring case and accents.
        + games_of("BOB", [8] * 5) + games_of("ANNA", [8] * 5)
        + games_of("EMMA", [7] * 5) + games_of("EMILE", [7] * 5)
    )
    names = {code: code.title() for code in {l.player_code for l in lines}}
    names.update({"BOB": "Bob", "ANNA": "anna", "EMMA": "Emma", "EMILE": "Émile"})

    status = build(played_rounds(6), lines, names)

    assert [entry["code"] for entry in status["leaders"]] == [
        "TOP", "HIGHER", "MORE", "FEWER", "ANNA", "BOB", "EMILE", "EMMA", "LOW",
    ]
    assert status["leaders"][2] == {"code": "MORE", "avg_pir": 12.0, "games": 6}


def test_twelve_places_are_listed_and_everyone_level_with_the_twelfth():
    lines = [l for n in range(14) for l in games_of(f"P{n:02d}", [float(n)] * 5)]

    status = build(played_rounds(5), lines)

    assert [entry["code"] for entry in status["leaders"]] == [f"P{n:02d}" for n in range(13, 1, -1)]

    lines += games_of("Q02", [2.0] * 5)
    status = build(played_rounds(5), lines)
    assert [entry["code"] for entry in status["leaders"]][-2:] == ["P02", "Q02"]


# --- The games of each round and the first tip-off -------------------------------------


def test_each_rounds_games_are_listed_by_tip_off_then_game_code_with_no_tip_off_last():
    games = [
        game(1, 1, "2026-12-03T19:00:00Z", played=True),
        game(4, 1, None),
        game(3, 1, "2026-12-03T17:00:00Z"),
        game(2, 1, "2026-12-03T19:00:00Z", played=True),
        game(7, 2, "2026-12-11T18:00:00Z"),
        game(5, 2, None),
        game(6, 2, "2026-12-10T18:30:00Z"),
        game(8, 3, "2026-12-01T18:30:00Z"),
    ]

    status = build(games)

    assert status["latest_round_games"] == ["E2026-3", "E2026-1", "E2026-2", "E2026-4"]
    assert status["next_round_games"] == ["E2026-6", "E2026-7", "E2026-5"]
    assert status["next_round_first_tipoff"] == "2026-12-10T18:30:00Z"


def test_the_first_tip_off_is_null_when_no_game_of_the_next_round_has_one():
    status = build([game(1, 1, played=True), game(2, 2, None), game(3, 2, None)])

    assert status["next_round_games"] == ["E2026-2", "E2026-3"]
    assert status["next_round_first_tipoff"] is None


def test_with_neither_round_both_game_lists_are_empty_and_there_is_no_first_tip_off():
    before = build([game(1, 1), game(2, 1)])
    after = build([game(1, 1, played=True)])

    assert before["latest_round_games"] == [] and before["next_round_games"] == ["E2026-1", "E2026-2"]
    assert after["next_round_games"] == [] and after["next_round_first_tipoff"] is None
    assert after["latest_round_games"] == ["E2026-1"]


def test_the_fields_are_written_in_the_order_of_the_contract():
    assert list(build([])) == [
        "latest_round", "next_round", "latest_round_games", "next_round_games",
        "next_round_first_tipoff", "current_round", "current_round_games", "current_round_played",
        "current_round_total", "current_round_postponed", "next_tipoff", "avg_pir", "min_games", "leaders",
    ]


# --- The written file ------------------------------------------------------------------


def test_the_command_writes_status_json_that_passes_its_schema_and_refers_to_known_codes(
    league, tmp_path
):
    played = [g for g in league.feed["games"]["data"] if g["played"]][:5]
    leader, other = [r["person"] for r in league.feed["people"]["data"] if r.get("typeName") == "Player"][:2]
    league.lines = [
        test_site_data.line(leader["code"], leader["name"], "MAD", g["gameCode"], g["round"]) for g in played
    ] + [test_site_data.line(other["code"], other["name"], "MAD", played[0]["gameCode"], played[0]["round"])]

    assert test_site_data.run(tmp_path) == 0

    status = test_site_data.read(tmp_path, "status")
    schema = json.loads((test_site_data.SCHEMAS / "status.schema.json").read_text(encoding="utf-8"))
    jsonschema.Draft202012Validator(schema).validate(status)
    games = {g["id"]: g for g in test_site_data.read(tmp_path, "games")["games"]}
    players = {p["code"] for p in test_site_data.read(tmp_path, "players")["players"]}
    assert status["latest_round"] == max(g["round"] for g in games.values() if g["played"])
    assert all(games[i]["round"] == status["latest_round"] for i in status["latest_round_games"])
    assert all(games[i]["round"] == status["next_round"] for i in status["next_round_games"])
    assert status["min_games"] == 5
    assert status["leaders"] == [{"code": leader["code"], "avg_pir": 5.0, "games": 5}]
    assert leader["code"] in players
    assert status["avg_pir"] == 5.0
    # The round in progress follows the games_with_stats the same file carries: five games of it are in.
    assert in_progress(status) == site_status.in_progress(list(games.values()), set(status["games_with_stats"]))
    assert len(status["games_with_stats"]) == 5


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda s: s.update(extra=1), "$"),
        (lambda s: s.pop("min_games"), "$"),
        (lambda s: s["leaders"].append({"code": "001", "avg_pir": 1.0}), "$.leaders[0]"),
        (lambda s: s.update(next_round_first_tipoff="2026-12-03 19:45"), "$.next_round_first_tipoff"),
    ],
)
def test_the_status_schema_is_strict(edit, where):
    games = [game(1, 1, played=True), game(2, 2)]
    status = {**build(games), **site_status.refresh_fields("2026-12-04T06:00:00Z", None, games, [], []), "prices_as_of": None}
    edit(status)
    schema = json.loads((test_site_data.SCHEMAS / "status.schema.json").read_text(encoding="utf-8"))

    errors = list(jsonschema.Draft202012Validator(schema).iter_errors(status))

    assert [e.json_path for e in errors] == [where]


def test_the_committed_sample_status_matches_the_sample_games_and_players():
    sample = test_site_data.REPO / "web" / "sample-data"
    status = json.loads((sample / "status.json").read_text(encoding="utf-8"))
    games = json.loads((sample / "games.json").read_text(encoding="utf-8"))["games"]
    players = {p["code"] for p in json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]}
    schema = json.loads((test_site_data.SCHEMAS / "status.schema.json").read_text(encoding="utf-8"))

    jsonschema.Draft202012Validator(schema).validate(status)
    expected = site_status.build(games, [], {})
    for field in ("latest_round", "next_round", "latest_round_games", "next_round_games", "next_round_first_tipoff",
                  *BETWEEN_ROUNDS):
        assert status[field] == expected[field], field
    assert {entry["code"] for entry in status["leaders"]} <= players
