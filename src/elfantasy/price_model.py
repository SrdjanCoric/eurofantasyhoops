"""``member/prices.json``: how the fantasy game moves prices after a round, and the next move.

**The rule**, for one player and one round: when he played (minutes above 0), his price changes by
slope x (fantasy points - k x price), rounded to the nearest 0.1 with a half away from zero; when he
did not and his club played, it falls by 0.1. Either way it never goes below 4.0.

**The fit.** Slope and k are fitted on every ``site-data`` run from ``data/price-history.json`` and
this season's box scores: every pair on the grid :data:`SLOPES` x :data:`KS` is scored by how many
played moves it gives exactly, ties going to the lower mean absolute error, then the lower slope,
then the lower k. Nothing fitted is stored.

Every number is worked in integers (prices and points in tenths, slope in ten-thousandths, k in
hundredths), so a change that lands on exactly half a tenth rounds the same way every time.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Iterable

from . import fantasy_join, projection_rounds
from .gamelog import Line
from .models import Game

FILE = "member/prices.json"
#: Slope from 0.0300 to 0.0500 in steps of 0.0025, and k from 0.90 to 1.30 in steps of 0.01.
SLOPES = tuple(round(0.03 + 0.0025 * i, 4) for i in range(9))
KS = tuple(round(0.90 + 0.01 * i, 2) for i in range(41))
#: The model is used only with this many played moves and this exact share or more.
MIN_MOVES = 300
MIN_SHARE = 0.90
#: The lowest price, in tenths of a credit, and a did-not-play change.
_FLOOR = 40
_MISSED = -1
#: slope x k x price in these units over this is a change in tenths.
_SCALE = 1_000_000


def _tenths(value: float) -> int:
    return round(value * 10)


def _units(slope: float, k: float) -> tuple[int, int]:
    return round(slope * 10_000), round(k * 100)


def _floored(change: int, price: int) -> int:
    return max(change, min(0, _FLOOR - price)) if change < 0 else change


def _numerator(points: int, price: int, s: int, k: int) -> int:
    """slope x (points - k x price), in millionths of a tenth of a credit."""
    return s * (100 * points - k * price)


def _rule(points: int, price: int, s: int, k: int) -> int:
    n = _numerator(points, price, s, k)
    whole = (2 * abs(n) + _SCALE) // (2 * _SCALE)
    return _floored(whole if n >= 0 else -whole, price)


def change(points: float, price: float, slope: float, k: float) -> float:
    """The rule's change in credits for a player who played: ``points`` fantasy points at ``price``."""
    return _rule(_tenths(points), _tenths(price), *_units(slope, k)) / 10


def missed(price: float) -> float:
    """The change for a player who did not play while his club did: -0.1, or less at the floor."""
    return _floored(_MISSED, _tenths(price)) / 10 + 0.0


def _raw(points: float, price: float, slope: float, k: float) -> float:
    """slope x (points - k x price) in credits, unrounded but for four decimals."""
    return round(_numerator(_tenths(points), _tenths(price), *_units(slope, k)) / (10 * _SCALE), 4) + 0.0


def break_even(price: float, slope: float, k: float) -> float | None:
    """The lowest score, in steps of 0.1, that keeps the price; ``None`` at 4.0, where any score does."""
    p = _tenths(price)
    if p <= _FLOOR:
        return None
    s, kk = _units(slope, k)
    # The rule gives 0.0 or more once the numerator is above minus half a tenth.
    return ((s * kk * p - _SCALE // 2) // (100 * s) + 1) / 10


@dataclass(frozen=True)
class Move:
    """One player across consecutive price-history rounds ``round`` and ``round`` + 1."""

    code: str
    fantasy_id: int
    round: int
    price: float
    change: float
    #: His fantasy points in league round ``round`` and the club he played them for; ``None``
    #: when he has no line there with minutes above 0.
    points: float | None
    club: str | None


def moves(history: dict[str, dict[str, float]], identity_doc: dict, lines: Iterable[Line]) -> list[Move]:
    """Every move of a fantasy id the identity file pins to a league player, by code then round."""
    pinned = {e["fantasy_id"]: e["code"] for e in identity_doc["players"] if e["fantasy_id"] is not None}
    played: dict[tuple[str, int], Line] = {}
    for line in sorted(lines, key=lambda l: l.game_code):
        if line.minutes > 0:
            played.setdefault((line.player_code, line.round_number), line)
    rounds = {int(number): prices for number, prices in history.items()}
    out = []
    for rnd in sorted(rounds):
        after = rounds.get(rnd + 1)
        if after is None:
            continue
        for key, price in rounds[rnd].items():
            code = pinned.get(int(key))
            if code is None or key not in after:
                continue
            line = played.get((code, rnd))
            out.append(Move(
                code=code, fantasy_id=int(key), round=rnd, price=price,
                change=round(after[key] - price, 1) + 0.0,
                points=round(line.game_points, 1) if line else None, club=line.team_code if line else None,
            ))
    return sorted(out, key=lambda m: (m.code, m.round))


@dataclass(frozen=True)
class Model:
    """The fitted rule, or why there is none."""

    available: bool
    reason: str | None = None
    slope: float | None = None
    k: float | None = None
    played_moves: int | None = None
    exact_share: float | None = None
    first_round: int | None = None
    last_round: int | None = None


def fit(all_moves: Iterable[Move]) -> Model:
    """The best slope and k on the played moves, used only with enough moves and a close enough fit."""
    used = [m for m in all_moves if m.points is not None]
    if len(used) < MIN_MOVES:
        return Model(available=False, reason="too_few_moves")
    cases = [(_tenths(m.points), _tenths(m.price), _tenths(m.change)) for m in used]
    best: tuple[int, int, float, float] | None = None
    for slope in SLOPES:
        for k in KS:
            s, kk = _units(slope, k)
            exact = error = 0
            for points, price, real in cases:
                miss = abs(_rule(points, price, s, kk) - real)
                exact += miss == 0
                error += miss
            # Strictly better only: an equal pair found later has a higher slope or k.
            if best is None or (exact, -error) > (best[0], -best[1]):
                best = (exact, error, slope, k)
    exact, _, slope, k = best
    share = exact / len(used)
    if share < MIN_SHARE:
        return Model(available=False, reason="poor_fit")
    return Model(
        available=True, slope=slope, k=k, played_moves=len(used), exact_share=round(share, 3),
        first_round=min(m.round for m in used), last_round=max(m.round for m in used),
    )


def expected(credits: float, projection: dict | None, *, model: Model, prices_current: bool,
             game: Game | None) -> dict:
    """One player's expected change after round N and his break-even.

    ``projection`` is his entry of ``member/projections.json`` (``None`` when he is on no roster),
    ``game`` his club's game of round N.
    """
    first = projection["rounds"][0] if projection and projection["rounds"] else None
    out = bool(projection) and projection["status"] == "out"
    numbers = {"expected_change": None, "expected_change_raw": None, "break_even": None, "break_even_any": False}
    shown = {"out": out, "projected_points": first["points"] if first else None}
    if not (model.available and prices_current) or game is None or game.played:
        return shown | numbers
    if out:
        return shown | numbers | {"expected_change": missed(credits), "expected_change_raw": missed(credits)}
    level = break_even(credits, model.slope, model.k)
    numbers |= {"break_even": level, "break_even_any": level is None}
    if shown["projected_points"] is not None:
        points = shown["projected_points"]
        numbers |= {"expected_change": change(points, credits, model.slope, model.k),
                    "expected_change_raw": _raw(points, credits, model.slope, model.k)}
    return shown | numbers


def _model_block(model: Model) -> dict:
    if not model.available:
        return {"available": False, "reason": model.reason}
    return {"available": True, "reason": None, "slope": model.slope, "k": model.k, "played_moves": model.played_moves,
            "exact_share": model.exact_share, "first_round": model.first_round, "last_round": model.last_round}


def build(
    *,
    season: str,
    history: dict[str, dict[str, float]],
    identity_doc: dict,
    lines: Iterable[Line],
    positions: dict,
    projections_doc: dict,
    games: list[Game],
    clubs: dict[str, str],
    say: Callable[[str], None] = lambda line: None,
) -> dict:
    """The file: the fit, and every priced player whose fantasy id the identity file pins, by code.

    ``positions`` is ``data/fantasy-positions.json``, ``projections_doc`` the content of
    ``member/projections.json`` and ``clubs`` each ``players.json`` code's club.
    """
    model = fit(moves(history, identity_doc, lines))
    rnd = projections_doc["rounds"][0] if projections_doc["rounds"] else None
    prices_round = positions.get("round")
    current = prices_round is not None and prices_round == rnd
    if not model.available:
        say(f"{FILE}: the price model is not available ({model.reason}), so no expected change or "
            "break-even is given")
    if not current:
        say(f"{FILE}: the price list is for round {prices_round} but the next round is {rnd}, so no "
            "expected change or break-even is given")
    rows = fantasy_join._rows(positions)
    projected = {p["code"]: p for p in projections_doc["players"]}
    players = []
    for entry in identity_doc["players"]:
        row = rows.get(entry["fantasy_id"]) if entry["fantasy_id"] is not None else None
        credits = fantasy_join._number(row, "price")
        if credits is None:
            continue
        code = entry["code"]
        players.append({
            "code": code, "fantasy_id": entry["fantasy_id"], "credits": credits,
            **expected(credits, projected.get(code), model=model, prices_current=current,
                       game=projection_rounds._club_game(games, clubs.get(code), rnd)),
        })
    return {
        "season": season,
        "after_round": rnd,
        "prices_as_of": positions.get("fetched"),
        "prices_round": prices_round,
        "prices_current": current,
        "model": _model_block(model),
        "players": sorted(players, key=lambda p: p["code"]),
    }
