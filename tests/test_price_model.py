"""The fantasy game's price rule, its fit and the expected next change (``elfantasy.price_model``)."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from elfantasy import price_model, projection_rounds
from elfantasy.gamelog import Line
from elfantasy.models import Game

SLOPE, K = 0.04, 1.09


def line(code: str, rnd: int, *, pir: float = 10.0, won: bool = False, minutes: float = 20.0, club: str = "BAR",
         game_code: int | None = None) -> Line:
    return Line(
        player_code=code, player_name=code, team_code=club, game_code=game_code or rnd * 10, round_number=rnd,
        opponent="MAD", home=True, won=won, started=False, minutes=minutes, pir=pir, points=0.0, rebounds=0.0,
        assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0, fouls_committed=0.0,
    )


# --- the rule ---------------------------------------------------------------------------------


@pytest.mark.parametrize("points, price, expected", [
    (20.0, 10.0, 0.4),     # 0.04 x (20 - 10.9) = 0.364
    (5.0, 10.0, -0.2),     # 0.04 x (5 - 10.9) = -0.236
    (10.9, 10.0, 0.0),
    (-3.0, 4.0, 0.0),      # at the floor he cannot fall
    (0.0, 4.2, -0.2),      # 0.04 x (0 - 4.578) = -0.183
    (-10.0, 4.2, -0.2),    # -0.568 is cut short at 4.0
    (-10.0, 4.1, -0.1),
])
def test_the_rule_for_a_player_who_played(points, price, expected):
    assert price_model.change(points, price, SLOPE, K) == expected


def test_a_half_rounds_away_from_zero():
    # 0.05 x (10 - 1.0 x 9) = 0.05 and 0.05 x (8 - 9) = -0.05: both exact halves of a tenth.
    assert price_model.change(10.0, 9.0, 0.05, 1.0) == 0.1
    assert price_model.change(8.0, 9.0, 0.05, 1.0) == -0.1
    # Just short of a half stays at zero.
    assert price_model.change(9.9, 9.0, 0.05, 1.0) == 0.0


def test_a_player_who_did_not_play_loses_a_tenth_down_to_the_floor():
    assert price_model.missed(10.0) == -0.1
    assert price_model.missed(4.1) == -0.1
    assert price_model.missed(4.0) == 0.0


@pytest.mark.parametrize("price, expected", [
    (10.0, 9.7),   # 0.04 x (9.7 - 10.9) = -0.048 rounds to 0.0; 9.6 gives -0.052, which rounds to -0.1
    (20.0, 20.6),
    (4.1, 3.3),
])
def test_the_break_even_is_the_lowest_score_that_keeps_the_price(price, expected):
    found = price_model.break_even(price, SLOPE, K)

    assert found == expected
    assert price_model.change(found, price, SLOPE, K) >= 0.0
    assert price_model.change(round(found - 0.1, 1), price, SLOPE, K) < 0.0


def test_at_the_floor_the_break_even_is_any_score():
    assert price_model.break_even(4.0, SLOPE, K) is None


# --- moves and the fit ------------------------------------------------------------------------


IDENTITY = {"players": [
    {"code": "P1", "fantasy_id": 1, "slug": "p1", "name": "ONE"},
    {"code": "P2", "fantasy_id": 2, "slug": "p2", "name": "TWO"},
    {"code": "P3", "fantasy_id": None, "slug": "p3", "name": "THREE"},
], "fantasy_only": []}


def test_moves_join_price_history_identity_and_box_scores():
    history = {
        "1": {"1": 10.0, "2": 8.0, "9": 6.0},
        "2": {"1": 10.4, "2": 7.9, "9": 6.0},
        "3": {"1": 10.3},
        "5": {"1": 10.0, "2": 8.0},
    }
    lines = [
        line("P1", 1, pir=20.0, won=True, club="PAN"),
        line("P1", 2, pir=3.0, minutes=0.0),
        line("P2", 2, pir=8.0),
        line("P3", 1, pir=12.0),
    ]

    moves = price_model.moves(history, IDENTITY, lines)

    # Rounds 3 and 5 are not consecutive; id 9 is pinned to nobody; P3 has no fantasy id.
    assert moves == [
        price_model.Move(code="P1", fantasy_id=1, round=1, price=10.0, change=0.4, points=22.0, club="PAN"),
        price_model.Move(code="P1", fantasy_id=1, round=2, price=10.4, change=-0.1, points=None, club=None),
        price_model.Move(code="P2", fantasy_id=2, round=1, price=8.0, change=-0.1, points=None, club=None),
    ]


def _history_by_rule(slope: float, k: float, scores: list[list[float]], price: float = 10.0,
                     bumped: set[tuple[int, int]] = frozenset()) -> dict:
    """Price history where every player's price follows the rule on his scores, round by round.

    A (fantasy id, round) in ``bumped`` moves half a credit more than the rule says.
    """
    history: dict[str, dict[str, float]] = {}
    for fid, own in enumerate(scores, start=1):
        current = price
        for rnd, points in enumerate(own, start=1):
            history.setdefault(str(rnd), {})[str(fid)] = current
            bump = 0.5 if (fid, rnd) in bumped else 0.0
            current = round(current + price_model.change(points, current, slope, k) + bump, 1)
        history.setdefault(str(len(own) + 1), {})[str(fid)] = current
    return history


def _played(scores: list[list[float]]) -> tuple[dict, list[Line]]:
    identity_doc = {"players": [
        {"code": f"P{fid}", "fantasy_id": fid, "slug": f"p{fid}", "name": f"P{fid}"}
        for fid in range(1, len(scores) + 1)
    ], "fantasy_only": []}
    lines = [line(f"P{fid}", rnd, pir=points) for fid, own in enumerate(scores, start=1)
             for rnd, points in enumerate(own, start=1)]
    return identity_doc, lines


def _scores(players: int, rounds: int) -> list[list[float]]:
    return [[float((fid * 7 + rnd * 13) % 31 - 3) for rnd in range(rounds)] for fid in range(players)]


def test_the_fit_recovers_the_slope_and_k_the_prices_were_made_with():
    scores = _scores(40, 10)
    identity_doc, lines = _played(scores)
    history = _history_by_rule(0.0425, 1.12, scores)

    model = price_model.fit(price_model.moves(history, identity_doc, lines))

    assert (model.available, model.reason) == (True, None)
    assert (model.slope, model.k) == (0.0425, 1.12)
    assert (model.played_moves, model.exact_share) == (400, 1.0)
    assert (model.first_round, model.last_round) == (1, 10)


def _move(points: float, price: float, change: float, rnd: int = 1) -> price_model.Move:
    return price_model.Move(code="P", fantasy_id=1, round=rnd, price=price, change=change, points=points, club="BAR")


def test_with_equal_matches_and_error_the_lower_slope_then_the_lower_k_wins():
    # Many pairs round 0.0x(10 - k x 10) to 0.0 and so match every move with no error.
    model = price_model.fit([_move(10.0, 10.0, 0.0)] * 300)

    assert (model.slope, model.k) == (0.03, 0.9)


def test_a_tie_on_exact_matches_goes_to_the_lower_mean_absolute_error():
    # Pairs that match the first group miss the second (a change no pair gives) by different
    # amounts; the smallest miss wins even though it is not the lowest slope.
    moves = [_move(30.0, 10.0, 0.8)] * 300 + [_move(40.0, 10.0, 5.0)] * 30
    ranked = sorted(
        ((-(300 * (price_model.change(30.0, 10.0, s, k) == 0.8)),
          round(30 * abs(price_model.change(40.0, 10.0, s, k) - 5.0), 1), s, k)
         for s in price_model.SLOPES for k in price_model.KS))
    best, lowest_exact_slope = ranked[0], min(r[2] for r in ranked if r[0] == ranked[0][0])

    model = price_model.fit(moves)

    assert (model.slope, model.k) == (best[2], best[3])
    assert model.slope > lowest_exact_slope


def test_under_300_played_moves_the_model_is_not_available():
    scores = _scores(29, 10)  # 290 played moves
    identity_doc, lines = _played(scores)

    model = price_model.fit(price_model.moves(_history_by_rule(0.04, 1.09, scores), identity_doc, lines))

    assert (model.available, model.reason, model.slope) == (False, "too_few_moves", None)


def test_did_not_play_moves_do_not_count_towards_the_300():
    scores = _scores(30, 10)
    identity_doc, lines = _played(scores)
    lines = [l for l in lines if l.player_code != "P1"] + [line("P1", r, minutes=0.0) for r in range(1, 11)]

    model = price_model.fit(price_model.moves(_history_by_rule(0.04, 1.09, scores), identity_doc, lines))

    assert model.reason == "too_few_moves"


def test_under_an_exact_share_of_090_the_model_is_not_available():
    scores = _scores(40, 10)
    identity_doc, lines = _played(scores)
    # 60 of the 400 moves go half a credit past the rule: an exact share of 0.85 at best.
    history = _history_by_rule(0.04, 1.09, scores, bumped={(f, r) for f in range(2, 41, 2) for r in (2, 5, 8)})

    model = price_model.fit(price_model.moves(history, identity_doc, lines))

    assert (model.available, model.reason) == (False, "poor_fit")


# --- the expected next change -------------------------------------------------------------------


AVAILABLE = price_model.Model(available=True, reason=None, slope=SLOPE, k=K, played_moves=400, exact_share=0.97,
                              first_round=1, last_round=15)
NOW = datetime(2026, 12, 5, tzinfo=timezone.utc)


def game(code: int, rnd: int, home: str, away: str, played: bool = False) -> Game:
    return Game(season="E2026", game_code=code, round_number=rnd, phase="RS", date=datetime(2026, 12, 10, 19, tzinfo=timezone.utc),
                home_code=home, away_code=away, played=played, home_score=80 if played else 0,
                away_score=70 if played else 0)


GAMES = [game(1, 16, "BAR", "MAD"), game(2, 16, "PAN", "OLY", played=True), game(3, 15, "ASV", "PAR", played=True)]
ROSTER = {"P1": "BAR", "P2": "MAD", "P3": "PAN", "P4": "ASV", "P5": "BAR", "P6": "MAD"}


def projections(**players: tuple[str, float | None]) -> dict:
    return {"season": "E2026", "rounds": [16, 17, 18], "players": [
        {"code": code, "status": status, "rounds": [{"round": 16, "points": points}]}
        for code, (status, points) in players.items()
    ]}


def expected(code: str, credits: float, projected: dict, *, model=AVAILABLE, current: bool = True) -> dict:
    entry = next((p for p in projected["players"] if p["code"] == code), None)
    return price_model.expected(credits, entry, model=model, prices_current=current,
                                game=projection_rounds._club_game(GAMES, ROSTER.get(code), 16))


def test_a_projected_player_gets_the_rule_on_his_projection_and_a_break_even():
    doc = projections(P1=("available", 20.0))

    assert expected("P1", 10.0, doc) == {
        "out": False, "projected_points": 20.0, "expected_change": 0.4, "expected_change_raw": 0.364,
        "break_even": 9.7, "break_even_any": False,
    }


def test_the_raw_change_keeps_four_decimals():
    doc = projections(P1=("available", 13.7))

    found = expected("P1", 12.8, doc)

    assert found["expected_change_raw"] == -0.0101  # 0.04 x (13.7 - 13.952) = -0.01008
    assert found["expected_change"] == 0.0


def test_a_player_listed_out_loses_a_tenth_unless_at_the_floor():
    doc = projections(P1=("out", None), P5=("out", None))

    assert expected("P1", 10.0, doc) == {
        "out": True, "projected_points": None, "expected_change": -0.1, "expected_change_raw": -0.1,
        "break_even": None, "break_even_any": False,
    }
    assert expected("P5", 4.0, doc)["expected_change"] == 0.0
    assert expected("P5", 4.0, doc)["expected_change_raw"] == 0.0


def test_a_player_without_a_projection_has_a_break_even_only():
    assert expected("P6", 8.0, projections()) == {
        "out": False, "projected_points": None, "expected_change": None, "expected_change_raw": None,
        "break_even": price_model.break_even(8.0, SLOPE, K), "break_even_any": False,
    }


def test_at_the_floor_the_break_even_is_any():
    found = expected("P1", 4.0, projections(P1=("available", 2.0)))

    assert (found["break_even"], found["break_even_any"], found["expected_change"]) == (None, True, 0.0)


@pytest.mark.parametrize("code", ["P3", "P4", "P9"])
def test_no_game_in_round_n_or_a_game_already_played_gives_no_numbers(code):
    # P3's club played its round-16 game already; P4's club has none; P9 is on no roster.
    doc = projections(P3=("available", 15.0), P4=("out", None))

    found = expected(code, 4.0, doc)

    assert (found["expected_change"], found["expected_change_raw"]) == (None, None)
    assert (found["break_even"], found["break_even_any"]) == (None, False)


def test_without_a_model_or_a_current_price_list_there_are_no_numbers():
    doc = projections(P1=("available", 20.0), P5=("out", None))
    missing = price_model.Model(available=False, reason="poor_fit")

    for found in (expected("P1", 10.0, doc, model=missing), expected("P1", 10.0, doc, current=False),
                  expected("P5", 4.0, doc, model=missing), expected("P5", 4.0, doc, current=False)):
        assert (found["expected_change"], found["expected_change_raw"]) == (None, None)
        assert (found["break_even"], found["break_even_any"]) == (None, False)
    assert expected("P5", 4.0, doc, current=False)["out"] is True
    assert expected("P1", 10.0, doc, current=False)["projected_points"] == 20.0
