import json
from datetime import datetime, timezone

from elfantasy import projection_log
from elfantasy.models import Game, Player, Projection

NOW = datetime(2026, 10, 15, 12, tzinfo=timezone.utc)


def _projection(code, game, pir=10.0):
    player = Player(code=code, name=code.upper(), team_code=game.home_code, position="Guard")
    return Projection(
        player=player, stats=None, injury=None, game=game, opponent_code=game.away_code,
        is_home=True, projected_minutes=20.0, projected_pir=pir, win_probability=0.5,
    )


def _game(code, hour, played=False):
    return Game(
        game_code=code, season="E2026", round_number=6, phase="RS",
        date=datetime(2026, 10, 15, hour, tzinfo=timezone.utc),
        home_code="AAA", away_code="BBB", played=played,
    )


def test_games_still_to_come_are_saved_with_the_win_bonus(tmp_path):
    later = _game(51, 18)

    [path] = projection_log.record([_projection("p1", later)], directory=tmp_path, now=NOW)

    entry = json.loads(path.read_text())["players"]["p1"]
    assert path.name == "E2026-R06.json"
    assert entry["pir"] == 10.0
    assert entry["points"] == 10.5
    assert entry["game"] == 51


def test_a_game_that_has_tipped_off_keeps_its_last_projection(tmp_path):
    early, late = _game(51, 18), _game(52, 20)
    projection_log.record(
        [_projection("p1", early, pir=10.0), _projection("p2", late, pir=8.0)],
        directory=tmp_path, now=NOW,
    )

    after_tip = datetime(2026, 10, 15, 19, tzinfo=timezone.utc)
    [path] = projection_log.record(
        [_projection("p1", early, pir=99.0), _projection("p2", late, pir=12.0)],
        directory=tmp_path, now=after_tip,
    )

    players = json.loads(path.read_text())["players"]
    assert players["p1"]["pir"] == 10.0
    assert players["p2"]["pir"] == 12.0


def test_nothing_is_written_once_every_game_has_been_played(tmp_path):
    assert projection_log.record([_projection("p1", _game(51, 8, played=True))], directory=tmp_path, now=NOW) == []
    assert list(tmp_path.iterdir()) == []
