from elfantasy import gamelog
from elfantasy.gamelog import Line


def _line(code, team, opponent, game, pir, minutes=20.0, won=False):
    return Line(code, code, team, game, 1, opponent, True, won, False, minutes, pir,
                0, 0, 0, 0, 0, 0, 0, 0)


def test_game_points_add_a_tenth_of_the_size_in_a_win():
    assert _line("a", "X", "Y", 1, 30, won=True).game_points == 33.0
    assert _line("a", "X", "Y", 1, -3, won=True).game_points == -2.7
    assert _line("a", "X", "Y", 1, 30).game_points == 30.0


def test_averages_count_only_games_played():
    lines = [_line("a", "X", "Y", 1, 10), _line("a", "X", "Z", 2, 0, minutes=0)]
    stats = gamelog.averages(lines, "E2026")["a"]
    assert stats.games_played == 1 and stats.pir == 10


def test_allowed_sums_each_position_per_game_and_ranks():
    lines = [
        _line("g1", "X", "Y", 1, 10), _line("g2", "X", "Y", 1, 20),
        _line("c1", "X", "Y", 1, 5), _line("g3", "Y", "X", 1, 4),
    ]
    positions = {"g1": "Guard", "g2": "Guard", "g3": "Guard", "c1": "Center"}
    out = gamelog.allowed(lines, positions)
    assert out["Y"]["Guard"].pir == 30 and out["Y"]["Guard"].rank == 1
    assert out["Y"]["All"].pir == 35
    assert out["X"]["Guard"].pir == 4 and out["X"]["Guard"].rank == 2


def test_averages_give_points_per_game_played():
    lines = [
        _line("a", "X", "Y", 1, 30, won=True),   # 33 with the win bonus
        _line("a", "X", "Y", 2, 21),
        _line("a", "X", "Y", 3, 6),
        _line("a", "X", "Y", 4, 40, minutes=0),  # did not play: ignored
    ]
    a = gamelog.points_per_game(lines)["a"]
    assert (a.games, a.points) == (3, 20.0)


def test_live_box_score_reads_home_side_first():
    from datetime import datetime, timezone

    from elfantasy.models import Game

    game = Game(game_code=58, season="E2026", round_number=6, phase="RS",
                date=datetime(2026, 10, 16, tzinfo=timezone.utc), home_code="BAR",
                away_code="OLY", played=True, home_score=100, away_score=105)
    player = lambda code, name, minutes, pir: {
        "Player_ID": f"P{code}   ", "Player": name, "Minutes": minutes, "Valuation": pir,
        "IsStarter": 1, "Points": 4,
    }
    payload = {"Stats": [
        {"PlayersStats": [player("009862", "PUNTER, KEVIN", "24:17", -1)]},
        {"PlayersStats": [player("001234", "VEZENKOV, SASHA", "30:42", 38), player("", "TEAM", "", 0)]},
    ]}
    lines = gamelog._live_lines(game, payload)
    assert [(l.player_code, l.team_code, l.won, l.pir) for l in lines] == [
        ("009862", "BAR", False, -1.0),
        ("001234", "OLY", True, 38.0),
    ]
    assert round(lines[0].minutes, 2) == 24.28


def test_both_box_score_feeds_carry_free_throws():
    from datetime import datetime, timezone

    from elfantasy.models import Game

    game = Game(game_code=58, season="E2026", round_number=6, phase="RS",
                date=datetime(2026, 10, 16, tzinfo=timezone.utc), home_code="BAR",
                away_code="OLY", played=True, home_score=100, away_score=105)
    stats = {"player": {"person": {"code": "009862", "name": "PUNTER, KEVIN"}},
             "stats": {"timePlayed": 1200, "valuation": 9, "foulsReceived": 5,
                       "freeThrowsMade": 6, "freeThrowsAttempted": 7}}
    official = gamelog._lines(game, {"local": {"players": [stats]}, "road": {"players": []}})
    live = gamelog._live_lines(game, {"Stats": [
        {"PlayersStats": [{"Player_ID": "P009862", "Player": "PUNTER, KEVIN", "Minutes": "20:00",
                           "Valuation": 9, "FoulsReceived": 5, "FreeThrowsMade": 6,
                           "FreeThrowsAttempted": 7}]},
        {"PlayersStats": []},
    ]})
    for line in (official[0], live[0]):
        assert (line.fouls_drawn, line.free_throws_made, line.free_throws_attempted) == (5, 6, 7)


def test_settled_box_scores_come_from_the_cache_even_when_it_is_bypassed(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from elfantasy.models import Game

    now = datetime(2026, 11, 18, 12, tzinfo=timezone.utc)
    game = lambda code, age: Game(code, "E2026", 1, "RS", now - age, "BAR", "OLY", True, 80, 70)
    payload = {"playersStats": []}
    asked = {}

    def fake(url, params=None, *, ttl=None, **_):
        asked.setdefault(url, []).append(ttl)
        return payload

    monkeypatch.setattr(gamelog, "get_json", fake)
    monkeypatch.setattr(gamelog, "_lines", lambda g, p: ["line"])
    gamelog.fetch("E2026", [game(1, timedelta(days=10)), game(2, timedelta(hours=12))], ttl=0, now=now)
    old, new = (asked[gamelog._url("E2026", c)] for c in (1, 2))
    assert old == [gamelog.SETTLED_TTL]   # a week-old game is final
    assert new == [0]                     # last night's game is fetched afresh


def test_a_settled_game_cached_before_its_stats_existed_is_fetched_again(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from elfantasy.models import Game

    now = datetime(2026, 11, 18, 12, tzinfo=timezone.utc)
    old = Game(1, "E2026", 1, "RS", now - timedelta(days=10), "BAR", "OLY", True, 80, 70)
    asked = []

    def fake(url, params=None, *, ttl=None, **_):
        asked.append((url, ttl))
        return {"fresh": ttl == 0}

    monkeypatch.setattr(gamelog, "get_json", fake)
    monkeypatch.setattr(gamelog, "_lines", lambda g, p: ["line"] if p.get("fresh") else [])
    assert gamelog.fetch("E2026", [old], ttl=None, now=now) == ["line"]
    assert asked[0][1] == gamelog.SETTLED_TTL and asked[1] == (gamelog._url("E2026", 1), 0)
