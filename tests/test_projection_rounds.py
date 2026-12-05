"""Projected fantasy points for the next three rounds (``member/projections.json``).

A small made-up league of four clubs: rounds 1 to 3 played, rounds 4 to 6 to come. The rounds,
the injury table and the extra minutes are proven on ``projection_rounds.build``, fed by the same
producers the export uses (``difficulty``, ``player_difficulty``, ``all_players``). Round N's number
is checked against the existing next-game projection, ``analyze.project_game``.
"""

from __future__ import annotations

import dataclasses
from datetime import datetime, timezone

import pytest

from elfantasy import all_players, analyze, difficulty, fantasy, gamelog, player_difficulty, projection_rounds, site_data
from elfantasy.analyze import LeagueState
from elfantasy.models import Game, Injury, InjuryStatus, Player, Team

UTC = timezone.utc
NOW = datetime(2026, 12, 3, tzinfo=UTC)
CLUBS = ("BAR", "MAD", "OLY", "VIR")
ELO = {"BAR": 1500.0, "MAD": 1450.0, "OLY": 1550.0, "VIR": 1600.0}


def when(month: int, day: int, hour: int = 19) -> datetime:
    return datetime(2026, month, day, hour, tzinfo=UTC)


def game(code: int, rnd: int, home: str, away: str, moment: datetime, played: bool = False) -> Game:
    return Game(game_code=code, season="E2026", round_number=rnd, phase="RS", date=moment,
                home_code=home, away_code=away, played=played,
                home_score=80 if played else 0, away_score=70 if played else 0)


PLAYED = [
    game(1, 1, "VIR", "BAR", when(11, 5), True), game(2, 1, "MAD", "OLY", when(11, 5), True),
    game(3, 2, "BAR", "VIR", when(11, 12), True), game(4, 2, "OLY", "MAD", when(11, 12), True),
    game(5, 3, "VIR", "MAD", when(11, 19), True), game(6, 3, "BAR", "OLY", when(11, 19), True),
]
UPCOMING = [
    game(7, 4, "VIR", "OLY", when(12, 4)), game(8, 4, "MAD", "BAR", when(12, 4)),
    game(9, 5, "OLY", "VIR", when(12, 11)), game(10, 5, "BAR", "MAD", when(12, 11)),
    game(11, 6, "VIR", "BAR", when(12, 18)), game(12, 6, "OLY", "MAD", when(12, 18)),
]
#: (code, club, position, minutes, PIR) of every rostered player, the same line in each played game.
ROSTER = [
    ("A", "VIR", "Guard", 25.0, 15.0), ("B", "VIR", "Guard", 12.0, 5.0), ("F", "VIR", "Forward", 20.0, 8.0),
    ("C", "BAR", "Center", 20.0, 10.0), ("D", "MAD", "Forward", 20.0, 10.0), ("E", "OLY", "Guard", 20.0, -15.0),
]


def lines(games: list[Game], roster=ROSTER) -> list[gamelog.Line]:
    out = []
    for g in games:
        if not g.played:
            continue
        for code, club, _, minutes, pir in roster:
            if club in (g.home_code, g.away_code):
                home = club == g.home_code
                out.append(gamelog.Line(
                    player_code=code, player_name=code, team_code=club, game_code=g.game_code,
                    round_number=g.round_number, opponent=g.away_code if home else g.home_code, home=home,
                    won=home, started=True, minutes=minutes, pir=pir, points=max(pir, 0.0), rebounds=0.0,
                    assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0, fouls_committed=0.0,
                ))
    return out


def league(games: list[Game] | None = None, injuries: dict[str, Injury] | None = None, roster=ROSTER) -> LeagueState:
    games = PLAYED + UPCOMING if games is None else games
    players = [Player(code=code, name=code, team_code=club, position=pos) for code, club, pos, _, _ in roster]
    injuries = injuries or {}
    return LeagueState(
        season="E2026", teams=[Team(code=c, name=c, alias=c, country="") for c in CLUBS], players=players,
        games=games, stats={}, stats_season="E2025", injuries=list(injuries.values()), preseason=[], elo=dict(ELO),
        form={}, defence={}, with_preseason=False, gamelog=lines(games, roster), _injury_index=injuries,
    )


def people(state: LeagueState) -> list[dict]:
    return [{"code": p.code, "slug": p.code.lower(), "name": p.code, "surname": p.code, "club": p.team_code,
             "position": p.position, "fantasy_id": None} for p in state.players]


def export(state: LeagueState, entries: list[dict] = (), now: datetime = NOW) -> dict:
    games = sorted((site_data._game(g) for g in state.games), key=lambda g: (g["date"] or "", g["game_code"]))
    rows = people(state)
    difficulty_doc = difficulty.build(games, state.gamelog, rows, state.elo, list(CLUBS))
    return projection_rounds.build(
        state, now=now, injury_entries=list(entries), difficulty_doc=difficulty_doc,
        player_difficulty_doc=player_difficulty.build(games, state.gamelog, rows, difficulty_doc),
        played=all_players.played_games(state.gamelog, rows, games), codes={p.code for p in state.players},
    )


def player(doc: dict, code: str) -> dict:
    return next(p for p in doc["players"] if p["code"] == code)


def by_round(doc: dict, code: str) -> dict[int, dict]:
    return {r["round"]: r for r in player(doc, code)["rounds"]}


def next_game(state: LeagueState, code: str, game_code: int, injury=..., extra: float = 0.0):
    """The existing projection of ``code`` for game ``game_code``: (fantasy points, minutes)."""
    target = next(g for g in state.games if g.game_code == game_code)
    who = next(p for p in state.players if p.code == code)
    win = analyze.ratings.win_probability(state.elo, target.home_code, target.away_code, for_team=who.team_code)
    projection = fantasy.build_projection(
        who, None, state.injury_for(who) if injury is ... else injury, target, win_probability=win,
        defence=state.defence, current=None, club_games=state.club_games(who.team_code),
        season=state.season_form(who), extra_minutes=extra,
    )
    return projection_rounds.fantasy_points(projection.projected_pir, win), projection.projected_minutes


def project_game(state: LeagueState, game_code: int, code: str):
    """Round N as the private report projects it: (fantasy points, minutes)."""
    target = next(g for g in state.games if g.game_code == game_code)
    p = next(p for p in analyze.project_game(state, target, with_preseason=False) if p.player.code == code)
    return projection_rounds.fantasy_points(p.projected_pir, p.win_probability), p.projected_minutes


# ---- the number ----


@pytest.mark.parametrize("pir, win, points", [
    (10.0, 0.5, 10.5),       # 10 x (1 + 0.1 x 0.5)
    (20.0, 0.75, 21.5),
    (-4.0, 0.5, -3.8),       # the bonus is on the size: -4 + 0.1 x 0.5 x 4
    (0.0, 0.9, 0.0),
    (12.34, 0.31, 12.7),     # 12.3725 to one decimal
    (7.0, 0.0, 7.0),
])
def test_fantasy_points_are_the_pir_plus_a_tenth_of_its_size_weighted_by_the_win_chance(pir, win, points):
    assert projection_rounds.fantasy_points(pir, win) == points


def test_a_projection_that_rounds_to_zero_is_written_as_zero_not_minus_zero():
    assert str(projection_rounds.fantasy_points(-0.04, 0.5)) == "0.0"


def test_round_n_is_the_existing_next_game_projection_with_the_win_bonus():
    state = league()
    doc = export(state)

    for code, game_code in (("A", 7), ("C", 8), ("D", 8), ("E", 7)):
        entry = by_round(doc, code)[4]
        assert (entry["points"], entry["minutes"]) == project_game(state, game_code, code)
        assert entry["reason"] is None
    assert by_round(doc, "E")[4]["points"] < 0


def test_later_rounds_feed_the_same_model_that_rounds_game():
    state = league()
    doc = export(state)

    assert by_round(doc, "A")[5] | {"difficulty": None} == {
        "round": 5, "opponent": "OLY", "home": False, "difficulty": None,
        "points": next_game(state, "A", 9)[0], "minutes": next_game(state, "A", 9)[1], "reason": None,
    }
    assert by_round(doc, "A")[6]["points"] == next_game(state, "A", 11)[0]
    assert by_round(doc, "A")[6]["points"] != by_round(doc, "A")[5]["points"]


# ---- which rounds ----


def test_the_file_covers_the_round_of_the_next_unplayed_game_and_the_two_after_it():
    doc = export(league())

    assert doc["season"] == "E2026"
    assert doc["rounds"] == [4, 5, 6]
    assert [p["code"] for p in doc["players"]] == ["A", "B", "C", "D", "E", "F"]
    assert [r["round"] for r in player(doc, "A")["rounds"]] == [4, 5, 6]


def test_near_the_end_of_the_schedule_only_the_rounds_left_are_covered():
    doc = export(league(PLAYED + UPCOMING[:4]))

    assert doc["rounds"] == [4, 5]
    assert [r["round"] for r in player(doc, "A")["rounds"]] == [4, 5]


def test_with_nothing_left_to_play_no_round_is_covered():
    doc = export(league(PLAYED))

    assert doc["rounds"] == []
    assert player(doc, "A") | {"last5_points": None, "last5_minutes": None} == {
        "code": "A", "status": "available", "last5_points": None, "last5_minutes": None,
        "total": None, "rounds_with_number": 0, "rounds": []}


def test_a_club_with_no_game_in_a_round_has_no_number_for_it():
    games = PLAYED + [g for g in UPCOMING if g.game_code != 12]   # OLY and MAD idle in round 6
    doc = export(league(games))

    assert by_round(doc, "E")[6] == {"round": 6, "opponent": None, "home": None, "difficulty": None,
                                     "points": None, "minutes": None, "reason": "no_game"}


def test_a_game_of_round_n_already_played_has_no_number():
    # VIR-OLY of round 4 was played on 2 December; MAD-BAR of round 4 is still to come.
    played_early = dataclasses.replace(UPCOMING[0], date=when(12, 2), played=True, home_score=80, away_score=70)
    doc = export(league(PLAYED + [played_early] + UPCOMING[1:]))

    assert doc["rounds"] == [4, 5, 6]
    assert by_round(doc, "A")[4] == {"round": 4, "opponent": "OLY", "home": True, "difficulty": None,
                                     "points": None, "minutes": None, "reason": "played"}
    assert by_round(doc, "C")[4]["points"] is not None


def test_two_games_in_one_round_project_the_earlier_one_by_date():
    extra = game(13, 5, "VIR", "MAD", when(12, 10))   # before OLY-VIR on 11 December
    state = league(PLAYED + UPCOMING + [extra])
    doc = export(state)

    entry = by_round(doc, "A")[5]
    assert (entry["opponent"], entry["home"]) == ("MAD", True)
    assert entry["points"] == next_game(state, "A", 13)[0]


def test_difficulty_is_his_level_for_that_fixture_in_player_difficulty():
    state = league()
    doc = export(state)
    games = [site_data._game(g) for g in state.games]
    rows = people(state)
    levels = {f["game_code"]: f["level"] for f in player_difficulty.build(
        games, state.gamelog, rows, difficulty.build(games, state.gamelog, rows, state.elo, list(CLUBS)),
    )["players"][0]["fixtures"]}

    assert [r["difficulty"] for r in player(doc, "A")["rounds"]] == [levels.get(7), levels.get(9), levels.get(11)]


def test_last5_totals_and_counts():
    state = league()
    doc = export(state)
    a = player(doc, "A")

    assert a["last5_minutes"] == 25.0
    # A won his two home games (+10%) and lost the away one.
    assert a["last5_points"] == pytest.approx((16.5 + 15.0 + 16.5) / 3)
    assert a["rounds_with_number"] == 3
    assert a["total"] == round(sum(r["points"] for r in a["rounds"]), 1)


def test_a_player_who_has_not_played_has_no_last5():
    roster = ROSTER + [("G", "VIR", "Center", 0.0, 0.0)]
    doc = export(league(roster=roster))

    g = player(doc, "G")
    assert (g["last5_points"], g["last5_minutes"]) == (None, None)


# ---- injuries, round by round ----


def hurt(status: InjuryStatus, label: str = "", code: str = "A", club: str = "VIR") -> dict[str, Injury]:
    """The loaded league state's injury for ``code``."""
    return {code: Injury(player_name=code, team_code=club, status=status, round_label=label)}


def listed(status: str = "out", round: int | None = None, date: str | None = None, season_over: bool = False,
           code: str = "A", back: bool = True) -> dict:
    """His entry in the merged injury list, with a return unless ``back`` is false."""
    return {"player_code": code, "club": "VIR", "status": status,
            "expected_return": {"round": round, "date": date, "season_over": season_over} if back else None}


def reasons(doc: dict, code: str = "A") -> list[tuple[int, str | None]]:
    return [(r["round"], r["reason"]) for r in player(doc, code)["rounds"]]


def numbered(doc: dict, code: str = "A") -> list[int]:
    return [r["round"] for r in player(doc, code)["rounds"] if r["points"] is not None]


@pytest.mark.parametrize("status", [InjuryStatus.DOUBTFUL, InjuryStatus.EXPECTED])
def test_doubtful_or_expected_cuts_round_n_only(status):
    state = league(injuries=hurt(status))
    doc = export(state)
    a = by_round(doc, "A")

    assert player(doc, "A")["status"] == status.value
    assert (a[4]["points"], a[4]["minutes"]) == project_game(state, 7, "A")
    assert (a[5]["points"], a[5]["minutes"]) == next_game(state, "A", 9, injury=None)
    assert (a[6]["points"], a[6]["minutes"]) == next_game(state, "A", 11, injury=None)
    assert a[4]["minutes"] < a[5]["minutes"]


def test_a_player_no_source_lists_is_available():
    doc = export(league(injuries=hurt(InjuryStatus.UNKNOWN)))

    assert player(doc, "A")["status"] == "available"
    assert numbered(doc) == [4, 5, 6]


def test_out_for_the_season_has_no_number_in_any_round():
    doc = export(league(injuries=hurt(InjuryStatus.OUT, "Round 4")), [listed(season_over=True, date="2026-12-05")])

    assert player(doc, "A")["status"] == "out"
    assert reasons(doc) == [(4, "out"), (5, "out"), (6, "out")]
    assert player(doc, "A") | {"last5_points": None, "last5_minutes": None} == {
        "code": "A", "status": "out", "last5_points": None, "last5_minutes": None, "total": None,
        "rounds_with_number": 0, "rounds": player(doc, "A")["rounds"]}


@pytest.mark.parametrize("back, out_rounds, number_rounds", [
    ("2026-12-11", [4], [5, 6]),     # the day of OLY-VIR: he plays it
    ("2026-12-12", [4, 5], [6]),
    ("2026-12-19", [4, 5, 6], []),
    ("2026-12-01", [4], [5, 6]),     # round N stays out while the loaded state says Out
])
def test_out_with_a_return_date_has_a_number_from_the_first_game_on_or_after_it(back, out_rounds, number_rounds):
    state = league(injuries=hurt(InjuryStatus.OUT, "Indefinitely"))
    doc = export(state, [listed(date=back, round=6)])

    assert [r for r, why in reasons(doc) if why == "out"] == out_rounds
    assert numbered(doc) == number_rounds
    for rnd, game_code in ((5, 9), (6, 11)):
        if rnd in number_rounds:
            assert (by_round(doc, "A")[rnd]["points"], by_round(doc, "A")[rnd]["minutes"]) == next_game(
                state, "A", game_code, injury=None)


def test_a_game_day_is_its_tip_off_date_in_central_european_time():
    late = dataclasses.replace(UPCOMING[2], date=datetime(2026, 12, 11, 23, 30, tzinfo=UTC))   # 12 Dec in CET
    state = league(PLAYED + UPCOMING[:2] + [late] + UPCOMING[3:], injuries=hurt(InjuryStatus.OUT))

    assert numbered(export(state, [listed(date="2026-12-12")])) == [5, 6]
    assert numbered(export(state, [listed(date="2026-12-13")])) == [6]


def test_a_dated_return_against_a_game_with_no_date_is_unknown():
    undated = dataclasses.replace(UPCOMING[2], date=None)
    state = league(PLAYED + UPCOMING[:2] + [undated] + UPCOMING[3:], injuries=hurt(InjuryStatus.OUT))

    assert reasons(export(state, [listed(date="2026-12-12")])) == [(4, "out"), (5, "unknown"), (6, None)]


@pytest.mark.parametrize("back_round, out_rounds", [(5, [4]), (6, [4, 5]), (9, [4, 5, 6])])
def test_out_with_a_return_round_has_a_number_from_that_round_on(back_round, out_rounds):
    doc = export(league(injuries=hurt(InjuryStatus.OUT)), [listed(round=back_round)])

    assert [r for r, why in reasons(doc) if why == "out"] == out_rounds
    assert numbered(doc) == [r for r in (4, 5, 6) if r not in out_rounds]


@pytest.mark.parametrize("label", ["Indefinitely", "LONG-TERM", "Out for several weeks", "Rest of the season",
                                   "indefinite, round 4"])
def test_out_with_no_return_and_an_open_ended_label_has_no_number(label):
    doc = export(league(injuries=hurt(InjuryStatus.OUT, label)))

    assert reasons(doc) == [(4, "out"), (5, "out"), (6, "out")]


@pytest.mark.parametrize("label, expected", [
    ("Round 4", [(4, "out"), (5, "unknown"), (6, "unknown")]),
    ("Round 4-5", [(4, "out"), (5, "out"), (6, "unknown")]),
    ("round 3, round 5", [(4, "out"), (5, "out"), (6, "unknown")]),
    ("Rounds 4-6", [(4, "out"), (5, "out"), (6, "out")]),
])
def test_out_with_no_return_and_a_label_naming_rounds_is_out_up_to_its_last_round(label, expected):
    assert reasons(export(league(injuries=hurt(InjuryStatus.OUT, label)))) == expected


@pytest.mark.parametrize("label", ["", "Ankle", "Round", "next 2 games", "Week 3"])
def test_out_with_no_return_and_no_readable_label_is_out_for_round_n_and_unknown_after(label):
    assert reasons(export(league(injuries=hurt(InjuryStatus.OUT, label)))) == [
        (4, "out"), (5, "unknown"), (6, "unknown")]


@pytest.mark.parametrize("entry", [
    listed(status="doubtful", round=5),         # a return from an entry that does not say Out
    listed(back=False),                         # Out with no return
    listed(round=None, date=None),              # a return with nothing set
    listed(code="B", round=5),                  # someone else's entry
])
def test_without_a_usable_return_the_label_decides(entry):
    doc = export(league(injuries=hurt(InjuryStatus.OUT, "Round 4-5")), [entry])

    assert reasons(doc) == [(4, "out"), (5, "out"), (6, "unknown")]


def test_the_merged_list_saying_out_does_not_make_him_out():
    doc = export(league(), [listed(season_over=True)])

    assert player(doc, "A")["status"] == "available"
    assert numbered(doc) == [4, 5, 6]


def test_no_game_and_played_come_before_the_injury_rules():
    games = PLAYED + [g for g in UPCOMING if g.game_code != 9]   # VIR idle in round 5
    doc = export(league(games, injuries=hurt(InjuryStatus.OUT)), [listed(season_over=True)])

    assert reasons(doc) == [(4, "out"), (5, "no_game"), (6, "out")]


# ---- extra minutes when a regular is out ----


@pytest.mark.parametrize("label, entries, extra_rounds", [
    ("", [listed(season_over=True)], [4, 5, 6]),     # out in every round
    ("Round 4", [], [4]),                            # unknown after round N: no extra minutes
    ("", [listed(round=6)], [4, 5]),                 # back for round 6
    ("Round 4-5", [], [4, 5]),
])
def test_position_mates_of_an_out_regular_get_extra_minutes_only_in_rounds_he_is_out_for(label, entries, extra_rounds):
    state = league(injuries=hurt(InjuryStatus.OUT, label))
    doc = export(state, entries)
    b = by_round(doc, "B")

    for rnd, game_code in ((4, 7), (5, 9), (6, 11)):
        extra = 2.0 if rnd in extra_rounds else 0.0
        assert (b[rnd]["points"], b[rnd]["minutes"]) == next_game(state, "B", game_code, extra=extra), rnd
    assert (b[4]["points"], b[4]["minutes"]) == project_game(state, 7, "B")
    # Another position gets nothing.
    assert by_round(doc, "F")[5]["minutes"] == next_game(state, "F", 9)[1]


def test_a_player_back_from_injury_can_take_a_newly_out_regulars_minutes():
    injuries = hurt(InjuryStatus.OUT, "Round 4", code="B") | hurt(InjuryStatus.OUT, code="A")
    state = league(injuries=injuries)
    doc = export(state, [listed(code="A", season_over=True), listed(code="B", round=5)])

    assert by_round(doc, "B")[5]["minutes"] == next_game(state, "B", 9, injury=None, extra=2.0)[1]
