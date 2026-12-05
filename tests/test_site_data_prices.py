"""``elfantasy site-data`` writes ``member/prices.json``.

The command runs on the captured season feed as in ``test_site_data``, with the injury sources of
``test_site_data_injuries`` (Daniel Theis ruled out). The fit reads the committed identity file and,
where a test says so, a price history and box-score lines made to follow a known rule. Nothing
reaches the network.
"""

from __future__ import annotations

import dataclasses
import json
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import overrides, price_model, prices
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_injuries import sources  # noqa: F401  (fixture)

SCHEMA = json.loads((test_site_data.SCHEMAS / "member" / "prices.schema.json").read_text(encoding="utf-8"))
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"
REAL_POSITIONS = overrides.FANTASY
THEIS = "004132"
SLOPE, K = 0.04, 1.09
#: Players per side of a played sample game that get a box-score line in the fitted league.
PER_SIDE = 10


def run(out: Path, capsys) -> tuple[dict, str]:
    assert test_site_data.run(out) == 0
    printed = capsys.readouterr()
    return json.loads((out / "member" / "prices.json").read_text(encoding="utf-8")), printed.out + printed.err


def read(out: Path, name: str) -> dict:
    return json.loads((out / name).read_text(encoding="utf-8"))


def positions_for_round(monkeypatch, tmp_path: Path, rnd: int, edit=lambda doc: None) -> dict:
    """Point the command at a copy of ``fantasy-positions.json`` whose prices go into round ``rnd``."""
    doc = json.loads(REAL_POSITIONS.read_text(encoding="utf-8"))
    doc["round"] = rnd
    edit(doc)
    path = tmp_path / "fantasy-positions.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    monkeypatch.setattr(overrides, "FANTASY", path)
    return doc


def fitted_league(league, monkeypatch, tmp_path: Path) -> None:
    """Box-score lines for ten priced players per side of every played sample game, and a price
    history (rounds 1 to 16) that moves each of them by the rule with slope 0.04 and k 1.09."""
    first = tmp_path / "first"
    assert test_site_data.run(first) == 0
    games = read(first, "games.json")["games"]
    players = read(first, "players.json")["players"]
    priced = {p["fantasy_id"] for p in read(first, "member/prices.json")["players"]}
    by_club: dict[str, list[dict]] = {}
    for p in players:
        if p["fantasy_id"] in priced:
            by_club.setdefault(p["club"], []).append(p)
    lines = []
    for g in (g for g in games if g["played"]):
        for club, opponent, home in ((g["home"], g["away"], True), (g["away"], g["home"], False)):
            for n, who in enumerate(by_club.get(club, [])[:PER_SIDE]):
                lines.append(dataclasses.replace(
                    test_site_data.line(who["code"], who["code"], club, g["game_code"], g["round"]),
                    opponent=opponent, home=home, won=(g["home_score"] > g["away_score"]) == home,
                    pir=float((g["game_code"] * 7 + n * 11) % 33 - 4), minutes=18.0,
                ))
    league.lines = lines
    # The sample season has too few played games for 300 moves; the threshold is tested in test_price_model.
    monkeypatch.setattr(price_model, "MIN_MOVES", 200)
    scored = {(l.player_code, l.round_number): l.game_points for l in lines}
    history: dict[str, dict[str, float]] = {str(r): {} for r in range(1, 17)}
    for p in (p for club in by_club.values() for p in club[:PER_SIDE]):
        price = 10.0
        for rnd in range(1, 17):
            history[str(rnd)][str(p["fantasy_id"])] = price
            points = scored.get((p["code"], rnd))
            step = price_model.missed(price) if points is None else price_model.change(points, price, SLOPE, K)
            price = round(price + step, 1)
    path = tmp_path / "price-history.json"
    path.write_text(json.dumps(history), encoding="utf-8")
    monkeypatch.setattr(prices, "HISTORY", path)


def test_with_too_few_moves_the_file_has_no_numbers_and_one_warning(league, sources, tmp_path, capsys):
    out = tmp_path / "out"
    doc, printed = run(out, capsys)

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc["model"] == {"available": False, "reason": "too_few_moves"}
    assert printed.count("price model is not available (too_few_moves)") == 1
    assert all(p["expected_change"] is None and p["expected_change_raw"] is None for p in doc["players"])
    assert all(p["break_even"] is None and p["break_even_any"] is False for p in doc["players"])


def test_the_players_are_the_pinned_priced_rows_with_their_all_players_credits(league, sources, tmp_path, capsys):
    out = tmp_path / "out"
    doc, _ = run(out, capsys)
    positions = json.loads(REAL_POSITIONS.read_text(encoding="utf-8"))
    identity_doc = json.loads((test_site_data.REPO / "data" / "player-identity.json").read_text(encoding="utf-8"))
    rows = {int(r["id"]): r for key in ("players", "unmatched") for r in positions[key]
            if r.get("position") != "Head Coach" and r.get("id") is not None and r.get("price") is not None}
    expected = sorted(e["code"] for e in identity_doc["players"] if e["fantasy_id"] in rows)

    assert [p["code"] for p in doc["players"]] == expected
    assert all(p["credits"] == float(rows[p["fantasy_id"]]["price"]) for p in doc["players"])
    assert (doc["prices_as_of"], doc["prices_round"]) == (positions["fetched"], positions["round"])
    assert doc["season"] == "E2026"
    assert doc["after_round"] == read(out, "member/projections.json")["rounds"][0]


def test_a_fitted_model_gives_the_rules_numbers(league, sources, monkeypatch, tmp_path, capsys):
    fitted_league(league, monkeypatch, tmp_path)
    rnd = read_round(tmp_path, capsys)
    positions_for_round(monkeypatch, tmp_path, rnd)
    out = tmp_path / "out"

    doc, printed = run(out, capsys)

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    model = doc["model"]
    assert (model["available"], model["reason"], model["slope"], model["k"], model["exact_share"]) == (
        True, None, SLOPE, K, 1.0)
    assert model["played_moves"] >= 200 and 1 <= model["first_round"] <= model["last_round"] <= 15
    assert doc["prices_current"] is True
    assert "price model" not in printed and "price list" not in printed
    credits = {p["code"]: p["credits"] for p in read(out, "all-players.json")["players"]}
    shared = [p for p in doc["players"] if p["code"] in credits]
    assert len(shared) > 30 and all(p["credits"] == credits[p["code"]] for p in shared)
    projections = {p["code"]: p for p in read(out, "member/projections.json")["players"]}
    games = read(out, "games.json")["games"]
    clubs = {p["code"]: p["club"] for p in read(out, "players.json")["players"]}
    playing = {side for g in games if g["round"] == rnd and not g["played"] for side in (g["home"], g["away"])}
    projected = 0
    for p in doc["players"]:
        if clubs.get(p["code"]) not in playing:
            assert (p["expected_change"], p["break_even"], p["break_even_any"]) == (None, None, False)
        elif p["out"]:
            assert p["expected_change"] == p["expected_change_raw"] == (0.0 if p["credits"] == 4.0 else -0.1)
            assert (p["break_even"], p["break_even_any"]) == (None, False)
        else:
            assert p["break_even_any"] is (p["credits"] == 4.0)
            assert p["break_even"] == price_model.break_even(p["credits"], SLOPE, K)
            if p["projected_points"] is not None:
                projected += 1
                assert p["projected_points"] == projections[p["code"]]["rounds"][0]["points"]
                assert p["expected_change"] == price_model.change(p["projected_points"], p["credits"], SLOPE, K)
                assert abs(p["expected_change_raw"]
                           - SLOPE * (p["projected_points"] - K * p["credits"])) < 0.00006
    assert projected > 20
    theis = next(p for p in doc["players"] if p["code"] == THEIS)
    assert theis["out"] is True and theis["expected_change"] in (-0.1, 0.0)


def read_round(tmp_path: Path, capsys) -> int:
    """Round N of the sample season, from a plain run."""
    out = tmp_path / "probe"
    run(out, capsys)
    return read(out, "member/projections.json")["rounds"][0]


def test_a_price_list_for_another_round_leaves_the_numbers_out_with_one_warning(
        league, sources, monkeypatch, tmp_path, capsys):
    fitted_league(league, monkeypatch, tmp_path)
    rnd = read_round(tmp_path, capsys)
    positions_for_round(monkeypatch, tmp_path, rnd - 1)

    doc, printed = run(tmp_path / "out", capsys)

    assert doc["prices_current"] is False and doc["prices_round"] == rnd - 1
    assert doc["model"]["available"] is True
    assert printed.count(f"the price list is for round {rnd - 1} but the next round is {rnd}") == 1
    assert all((p["expected_change"], p["expected_change_raw"], p["break_even"], p["break_even_any"])
               == (None, None, None, False) for p in doc["players"])


def test_the_export_changes_no_file_in_the_repository(league, sources, tmp_path, capsys):
    before = snapshot(test_site_data.REPO)

    run(tmp_path / "out", capsys)

    assert snapshot(test_site_data.REPO) == before


def _player(**changes) -> dict:
    return {"code": "000001", "fantasy_id": 11, "credits": 9.5, "out": False, "projected_points": 12.3,
            "expected_change": 0.1, "expected_change_raw": 0.0549, "break_even": 9.2,
            "break_even_any": False} | changes


def _doc(**changes) -> dict:
    return {"season": "E2026", "after_round": 16, "prices_as_of": "2026-12-04", "prices_round": 16,
            "prices_current": True,
            "model": {"available": True, "reason": None, "slope": 0.04, "k": 1.09, "played_moves": 2847,
                      "exact_share": 0.976, "first_round": 1, "last_round": 14},
            "players": [_player()]} | changes


@pytest.mark.parametrize("doc", [
    _doc(),
    _doc(model={"available": False, "reason": "poor_fit"}, players=[_player(
        expected_change=None, expected_change_raw=None, break_even=None)]),
    _doc(players=[_player(credits=4.0, break_even=None, break_even_any=True)]),
    _doc(after_round=None, prices_current=False, prices_as_of=None, prices_round=None, players=[]),
])
def test_a_well_formed_file_passes_the_schema(doc):
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)


@pytest.mark.parametrize("edit", [
    lambda d: d.update(extra=1),
    lambda d: d.pop("prices_current"),
    lambda d: d["model"].update(extra=1),
    lambda d: d["model"].update(reason="poor_fit"),
    lambda d: d["model"].pop("slope"),
    lambda d: d.update(model={"available": False, "reason": "unknown"}),
    lambda d: d.update(model={"available": False, "reason": "poor_fit", "slope": 0.04}),
    lambda d: d["players"][0].update(extra=1),
    lambda d: d["players"][0].pop("break_even_any"),
    lambda d: d["players"][0].update(out=None),
    lambda d: d["players"][0].update(credits=None),
])
def test_the_prices_schema_is_strict(edit):
    doc = _doc()
    edit(doc)

    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)


def test_the_committed_sample_passes_the_schema():
    doc = json.loads((SAMPLE / "member" / "prices.json").read_text(encoding="utf-8"))
    players = {p["code"] for p in json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    codes = [p["code"] for p in doc["players"]]
    assert codes == sorted(codes) and set(codes) <= players and len(codes) > 200
    assert doc["model"]["available"] is True
