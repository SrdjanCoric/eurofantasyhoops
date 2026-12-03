from datetime import datetime, timezone

from elfantasy.analyze import LeagueState
from elfantasy.export import _results
from elfantasy.gamelog import Line
from elfantasy.models import Game, Player, Team


def _line(code, team, opponent, pir, minutes=20.0, won=False, home=True):
    return Line(code, code, team, 7, 1, opponent, home, won, False, minutes, pir,
                0, 0, 0, 0, 0, 0, 0, 0)


def _state(lines):
    game = Game(
        game_code=7, season="E2026", round_number=1, phase="RS",
        date=datetime(2026, 9, 24, 18, tzinfo=timezone.utc),
        home_code="AAA", away_code="BBB", played=True, home_score=90, away_score=80,
    )
    return LeagueState(
        season="E2026",
        teams=[Team("AAA", "Alpha", "A", ""), Team("BBB", "Beta", "B", "")],
        players=[
            Player(code="g1", name="ONE, GUARD", team_code="AAA", position="Guard"),
            Player(code="g2", name="TWO, GUARD", team_code="AAA", position="Guard"),
            Player(code="g3", name="THREE, GUARD", team_code="BBB", position="Guard"),
            Player(code="c1", name="ONE, CENTER", team_code="BBB", position="Center"),
            Player(code="dnp", name="SAT, OUT", team_code="AAA", position="Guard"),
        ],
        games=[game], stats={}, stats_season="E2025", injuries=[], preseason=[],
        elo={}, form={}, defence={}, gamelog=lines,
    )


def test_a_finished_game_lists_each_position_by_actual_score():
    state = _state([
        _line("g1", "AAA", "BBB", 10, won=True),
        _line("g2", "AAA", "BBB", 20, won=True),
        _line("dnp", "AAA", "BBB", 0, minutes=0, won=True),
        _line("g3", "BBB", "AAA", 15, home=False),
        _line("c1", "BBB", "AAA", 8, home=False),
    ])
    [result] = _results(state)
    assert result["home"] == {"code": "AAA", "name": "Alpha", "score": 90}
    guards = next(p for p in result["positions"] if p["position"] == "Guard")
    # Best first, the win bonus included, and nobody who did not play.
    assert [p["points"] for p in guards["home"]] == [22.0, 11.0]
    assert [p["points"] for p in guards["away"]] == [15.0]
    centers = next(p for p in result["positions"] if p["position"] == "Center")
    assert centers["home"] == [] and centers["away"][0]["points"] == 8.0


def test_a_player_the_roster_no_longer_lists_is_left_out():
    state = _state([_line("gone", "AAA", "BBB", 30)])
    [result] = _results(state)
    assert all(not s["home"] and not s["away"] for s in result["positions"])


def test_matchups_list_who_is_out_apart_from_the_lineup():
    from elfantasy.export import _missing
    from elfantasy.matchups import PlayerForm

    def form(name, pir, games, available, note=""):
        return PlayerForm(name=name, club="AAA", position="Guard", games=games, minutes=20.0,
                          pir=pir, status="available" if available else "out",
                          available=available, note=note)

    side = [form("PLAYS, A", 15, 5, True), form("STAR, B", 18, 3, False, "Hamstring"),
            form("FRINGE, C", 0, 0, False)]
    out = _missing(side)
    assert [p["pir"] for p in out] == [18, None]
    assert out[0]["note"] == "Hamstring"


def test_known_defenders_and_costs_are_marked_in_the_lineup(tmp_path):
    import json

    from elfantasy.export import _lineup
    from elfantasy.matchups import PlayerForm
    from elfantasy.overrides import defenders

    path = tmp_path / "defence.json"
    path.write_text(json.dumps({
        "weak": [{"player": "Ann Slow", "club": "AAA", "note": "Slow feet"}],
        "strong": [{"player": "Bo Quick", "club": "AAA", "note": "Best Defender"}],
    }))
    known = defenders(path)

    def form(name):
        return PlayerForm(name=name, club="AAA", position="Guard", games=3, minutes=20.0,
                          pir=10.0, status="available", available=True)

    lineup = _lineup([form("SLOW, ANN"), form("QUICK, BO"), form("PLAIN, CY")], 3, known,
                     {"SLOW, ANN": 12.5})
    assert [p["defence"] for p in lineup] == [
        {"kind": "weak", "note": "Slow feet"}, {"kind": "strong", "note": "Best Defender"}, None,
    ]
    assert [p["price"] for p in lineup] == [12.5, None, None]
