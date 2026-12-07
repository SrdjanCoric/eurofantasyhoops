import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from elfantasy import gamelog
from elfantasy.gamelog import Line
from elfantasy.models import Game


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


# --- One real game read from both feeds: E2026 game 1, Crvena Zvezda 77, Zalgiris 83 ---

SAMPLES = Path(__file__).parent / "samples"
SAMPLE_GAME = Game(1, "E2026", 1, "RS", datetime(2026, 10, 1, tzinfo=timezone.utc),
                   "RED", "ZAL", True, 77, 83)


def _sample(name):
    return json.loads((SAMPLES / name).read_text(encoding="utf-8"))


def _main_sample():
    return _sample("E2026-game-1-stats.json")


def _live_sample():
    return _sample("E2026-game-1-live-boxscore.json")


def _by_code(lines):
    return {line.player_code: line for line in lines}


#: Per player: 2-point made and attempted, 3-point made and attempted, offensive and
#: defensive rebounds, plus-minus, as the sample game's box score has them.
SAMPLE_EXTRAS = {
    "014163": (1, 4, 3, 7, 1, 1, 2), "011305": (0, 1, 1, 3, 0, 3, -13),
    "004007": (0, 0, 0, 1, 1, 0, 7), "014029": (2, 6, 0, 0, 4, 0, 3),
    "010568": (5, 6, 1, 2, 1, 1, 3), "006482": (0, 2, 3, 5, 0, 4, -3),
    "014094": (0, 0, 0, 0, 0, 0, 0), "012201": (4, 5, 0, 4, 3, 0, 3),
    "011157": (1, 5, 0, 2, 0, 0, -19), "013363": (3, 8, 0, 1, 1, 4, -5),
    "011982": (1, 4, 2, 3, 2, 5, 1), "010391": (0, 3, 0, 1, 1, 2, -9),
    "008186": (2, 4, 0, 0, 0, 2, -1), "012720": (0, 0, 2, 3, 0, 2, 4),
    "002676": (0, 0, 0, 0, 4, 2, 6), "011987": (2, 5, 2, 6, 0, 0, 3),
    "007513": (0, 0, 0, 0, 0, 0, 2), "002328": (1, 4, 0, 1, 0, 0, 9),
    "007032": (0, 1, 1, 2, 0, 4, 4), "011927": (0, 0, 2, 3, 2, 1, 0),
    "008192": (4, 8, 0, 2, 3, 9, 4), "002329": (0, 1, 0, 1, 0, 1, -7),
    "000898": (6, 9, 0, 0, 1, 7, 7), "007982": (5, 11, 1, 2, 0, 2, -1),
}


def _extras(line):
    return (line.two_points_made, line.two_points_attempted, line.three_points_made,
            line.three_points_attempted, line.offensive_rebounds, line.defensive_rebounds,
            line.plus_minus)


def test_main_feed_lines_carry_the_seven_extra_numbers():
    lines = _by_code(gamelog._lines(SAMPLE_GAME, _main_sample()))
    assert {code: _extras(line) for code, line in lines.items()} == SAMPLE_EXTRAS


def test_live_feed_lines_carry_the_same_seven_numbers_as_the_main_feed():
    official = _by_code(gamelog._lines(SAMPLE_GAME, _main_sample()))
    live = _by_code(gamelog._live_lines(SAMPLE_GAME, _live_sample()))
    assert {code: _extras(line) for code, line in live.items()} == SAMPLE_EXTRAS
    assert {code: _extras(line) for code, line in official.items()} == {
        code: _extras(line) for code, line in live.items()}


_MAIN_EXTRA_KEYS = ("fieldGoalsMade2", "fieldGoalsAttempted2", "fieldGoalsMade3",
                    "fieldGoalsAttempted3", "offensiveRebounds", "defensiveRebounds")
_LIVE_EXTRA_KEYS = ("FieldGoalsMade2", "FieldGoalsAttempted2", "FieldGoalsMade3",
                    "FieldGoalsAttempted3", "OffensiveRebounds", "DefensiveRebounds")


def _read_one_main(change):
    """Butler's main-feed line after ``change`` edits his ``stats`` object."""
    payload = _main_sample()
    entry = next(e for e in payload["local"]["players"]
                 if e["player"]["person"]["code"] == "014163")
    change(entry["stats"])
    return _by_code(gamelog._lines(SAMPLE_GAME, payload))["014163"]


def _read_one_live(change):
    """Butler's live-feed line after ``change`` edits his row."""
    payload = _live_sample()
    entry = next(e for e in payload["Stats"][0]["PlayersStats"]
                 if e["Player_ID"].strip() == "P014163")
    change(entry)
    return _by_code(gamelog._live_lines(SAMPLE_GAME, payload))["014163"]


@pytest.mark.parametrize("read, counts, plus_minus", [
    (_read_one_main, _MAIN_EXTRA_KEYS, "plusMinus"),
    (_read_one_live, _LIVE_EXTRA_KEYS, "Plusminus"),
])
def test_missing_values_follow_the_rules_in_both_feeds(read, counts, plus_minus):
    def drop(keys):
        def change(row):
            for key in keys:
                row.pop(key, None)
        return change

    def put(values):
        return lambda row: row.update(values)

    absent = read(drop(counts + (plus_minus,)))
    assert _extras(absent) == (0, 0, 0, 0, 0, 0, None)

    empty = read(put({key: None for key in counts} | {plus_minus: None}))
    assert _extras(empty) == (0, 0, 0, 0, 0, 0, None)

    blank = read(put({plus_minus: ""}))
    assert blank.plus_minus is None

    assert read(put({plus_minus: 0})).plus_minus == 0
    assert read(put({plus_minus: -12})).plus_minus == -12


def test_a_squad_player_who_did_not_play_has_zero_counts_and_the_feeds_plus_minus():
    def benched_main(stats):
        for key in list(stats):
            if key != "plusMinus":
                stats.pop(key)
        stats["plusMinus"] = 0

    line = _read_one_main(benched_main)
    assert not line.played
    assert _extras(line) == (0, 0, 0, 0, 0, 0, 0)

    def benched_live(row):
        for key in _LIVE_EXTRA_KEYS + ("Minutes",):
            row.pop(key)
        row["Plusminus"] = None

    line = _read_one_live(benched_live)
    assert not line.played
    assert _extras(line) == (0, 0, 0, 0, 0, 0, None)


#: Every value a sample-game line had before the seven numbers were added, from the main
#: feed: code, name, club, started, seconds played, PIR, points, rebounds, assists,
#: steals, turnovers, blocks, fouls drawn, fouls committed, free throws made and
#: attempted, fantasy points.
SAMPLE_BEFORE = [
    ("000898", "VALANCIUNAS, JONAS", "ZAL", True, 1297, 24, 13, 8, 2, 0, 1, 3, 3, 1, 1, 1, 26.4),
    ("002328", "GRIGONIS, MARIUS", "ZAL", False, 741, 0, 2, 0, 2, 0, 1, 1, 1, 1, 0, 0, 0.0),
    ("002329", "ULANOVAS, EDGARAS", "ZAL", False, 980, 7, 6, 1, 0, 0, 1, 0, 6, 1, 6, 8, 7.7),
    ("002676", "BUTKEVICIUS, ARNAS", "ZAL", True, 1463, 6, 0, 6, 1, 2, 0, 0, 1, 4, 0, 0, 6.6),
    ("004007", "DOBRIC, OGNJEN", "RED", False, 285, -1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, -1.0),
    ("006482", "KRAMER, DAVID", "RED", False, 1179, 10, 11, 4, 1, 1, 0, 0, 1, 4, 2, 2, 10.0),
    ("007032", "LO, MAODO", "ZAL", False, 706, 4, 3, 4, 3, 0, 3, 0, 1, 1, 0, 0, 4.4),
    ("007513", "GIEDRAITIS, DOVYDAS", "ZAL", False, 125, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0.0),
    ("007982", "WILLIAMS-GOSS, NIGEL", "ZAL", True, 1520, 14, 14, 2, 6, 2, 3, 0, 2, 1, 1, 1, 15.4),
    ("008186", "BLAZEVIC, MAREK", "ZAL", False, 779, 0, 5, 2, 0, 0, 3, 0, 2, 3, 1, 2, 0.0),
    ("008192", "TUBELIS, AZUOLAS", "ZAL", True, 1636, 23, 10, 12, 4, 1, 1, 1, 4, 0, 2, 4, 25.3),
    ("010391", "WEILER-BABB, NICK", "RED", False, 1276, -4, 0, 3, 3, 1, 4, 0, 1, 2, 0, 0, -4.0),
    ("010568", "JONES, CHRIS", "RED", True, 1124, 25, 15, 2, 8, 2, 0, 0, 1, 1, 2, 2, 25.0),
    ("011157", "MOTLEY, JOHNATHAN", "RED", True, 848, -13, 2, 0, 2, 0, 6, 0, 0, 5, 0, 0, -13.0),
    ("011305", "CARTER, TYSON", "RED", True, 969, 3, 3, 3, 0, 1, 1, 0, 2, 1, 0, 0, 3.0),
    ("011927", "SLEVA, DUSTIN", "ZAL", False, 840, 6, 7, 3, 0, 1, 0, 0, 2, 3, 1, 4, 6.6),
    ("011982", "OJELEYE, SEMI", "RED", True, 1475, 9, 9, 7, 1, 0, 1, 0, 4, 4, 1, 3, 9.0),
    ("011987", "EDWARDS, CARSEN", "ZAL", True, 934, 4, 13, 0, 0, 2, 1, 0, 1, 3, 3, 3, 4.4),
    ("012201", "MONEKE, CHIMA", "RED", False, 1547, 10, 9, 3, 1, 0, 0, 1, 4, 2, 1, 2, 10.0),
    ("012720", "BROWN, STERLING", "ZAL", False, 979, 11, 10, 2, 0, 0, 0, 1, 2, 3, 4, 4, 12.1),
    ("013363", "NWORA, JORDAN", "RED", True, 1322, 8, 10, 5, 1, 0, 1, 0, 4, 1, 4, 6, 8.0),
    ("014029", "IZUNDU, EBUKA", "RED", False, 922, 9, 7, 4, 0, 2, 0, 1, 3, 3, 3, 4, 9.0),
    ("014094", "MILJENOVIC, STEFAN", "RED", False, 20, -1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, -1.0),
    ("014163", "BUTLER, JARED", "RED", False, 1033, 11, 11, 2, 4, 0, 1, 1, 2, 1, 0, 0, 11.0),
]

#: Where the live feed's own numbers for the same game differ from the main feed's:
#: one more foul committed, so one less PIR.
LIVE_BEFORE_DIFFERS = {"011927": (5, 4, 5.5), "013363": (7, 2, 7.0)}


def _before(line):
    return (line.player_code, line.player_name, line.team_code, line.started,
            round(line.minutes * 60), line.pir, line.points, line.rebounds, line.assists,
            line.steals, line.turnovers, line.blocks, line.fouls_drawn, line.fouls_committed,
            line.free_throws_made, line.free_throws_attempted, pytest.approx(line.game_points))


def _expected_live_before():
    rows = []
    for row in SAMPLE_BEFORE:
        if row[0] in LIVE_BEFORE_DIFFERS:
            pir, fouls, points = LIVE_BEFORE_DIFFERS[row[0]]
            row = row[:5] + (pir,) + row[6:13] + (fouls,) + row[14:16] + (points,)
        rows.append(row)
    return rows


@pytest.mark.parametrize("read, sample, expected", [
    (gamelog._lines, _main_sample, SAMPLE_BEFORE),
    (gamelog._live_lines, _live_sample, _expected_live_before()),
])
def test_every_earlier_value_of_a_sample_line_is_unchanged(read, sample, expected):
    lines = sorted(read(SAMPLE_GAME, sample()), key=lambda line: line.player_code)
    assert [_before(line) for line in lines] == expected
    for line in lines:
        assert line.game_code == 1 and line.round_number == 1
        assert line.home == (line.team_code == "RED")
        assert line.opponent == ("ZAL" if line.home else "RED")
        assert line.won == (line.team_code == "ZAL")
        assert line.played


def test_the_games_own_score_of_a_line_wins_over_the_rule():
    # Game 1 in the official box score: Nwora 7 PIR in a loss, which the rule makes 7.0;
    # the fantasy game scored the line 8 (it left his technical foul out).
    lines = gamelog._live_lines(SAMPLE_GAME, _live_sample())
    scored = _by_code(gamelog.with_game_scores(lines, {("013363", 1): 8, ("013363", 2): 3}))
    assert scored["013363"].pir == 7 and scored["013363"].game_points == 8.0
    # A line the game has no score for keeps the rule.
    assert scored["000898"].game_points == pytest.approx(26.4)


def test_a_club_round_the_game_has_not_scored_yet_keeps_the_rule():
    # The game lists 0 for every player of a club until it scores the club's game.
    zal = [_line("a", "ZAL", "RED", 1, 12), _line("b", "ZAL", "RED", 1, 5)]
    red = [_line("c", "RED", "ZAL", 1, 9), _line("d", "RED", "ZAL", 1, 4)]
    scores = {("a", 1): 0.0, ("b", 1): 0.0, ("c", 1): 10.0, ("d", 1): 0.0}

    scored = _by_code(gamelog.with_game_scores(zal + red, scores))

    assert [scored[c].fantasy_points for c in "abcd"] == [None, None, 10.0, 0.0]


def test_the_games_own_score_is_not_set_on_a_line_not_played():
    benched = _line("a", "X", "Y", 1, 0, minutes=0)
    assert gamelog.with_game_scores([benched], {("a", 1): 5})[0].fantasy_points is None


# --- The official box score wins on counted numbers ---------------------------------------


def _serve(monkeypatch, main, live):
    """``get_json`` answering the stats service with ``main`` and the official box score with
    ``live``; either may be a list, served in turn. Returns the (url, ttl) asked."""
    asked = []
    queues = {"stats": main if isinstance(main, list) else [main],
              "live": live if isinstance(live, list) else [live]}

    def fake(url, params=None, *, ttl=None, **_):
        asked.append((url, ttl))
        queue = queues["live" if "Boxscore" in url else "stats"]
        return queue.pop(0) if len(queue) > 1 else queue[0]

    monkeypatch.setattr(gamelog, "get_json", fake)
    return asked


def test_counted_numbers_follow_the_official_box_score_where_the_stats_service_differs(monkeypatch):
    # Game 1: the stats service gives Nwora 1 foul and 8 PIR; the official box score counts
    # his technical foul too, 2 fouls and 7 PIR. Sleva likewise, 3 and 6 against 4 and 5.
    _serve(monkeypatch, _main_sample(), _live_sample())
    lines, _ = gamelog.fetch_season("E2026", [SAMPLE_GAME])
    by_code = _by_code(lines)
    assert (by_code["013363"].fouls_committed, by_code["013363"].pir) == (2, 7)
    assert (by_code["011927"].fouls_committed, by_code["011927"].pir) == (4, 5)
    # Here the two feeds agree on time on court, plus-minus and starters.
    main = _by_code(gamelog._lines(SAMPLE_GAME, _main_sample()))
    for code, line in by_code.items():
        assert (line.minutes, line.plus_minus, line.started) == (
            main[code].minutes, main[code].plus_minus, main[code].started)
    assert len(lines) == len(main)


GAME_10 = Game(10, "E2026", 1, "RS", datetime(2026, 9, 25, 18, 45, tzinfo=timezone.utc), "PAR", "MIL", True, 92, 76)
GAME_125 = Game(125, "E2026", 13, "RS", datetime(2026, 11, 19, 20, tzinfo=timezone.utc), "PAM", "VIR", True, 92, 87)


def test_plus_minus_and_minutes_follow_the_official_box_score(monkeypatch):
    # Game 10: the stats service gives Willis +4 and Tanaskovic +9; the official box score +6 and +7.
    _serve(monkeypatch, _sample("E2026-game-10-stats.json"), _sample("E2026-game-10-live-boxscore.json"))
    ten = _by_code(gamelog.fetch_season("E2026", [GAME_10])[0])
    assert (ten["009664"].plus_minus, ten["005637"].plus_minus) == (6, 7)
    # Game 125: the stats service gives Shorts 24:17 and Bello 16:53; the official box score 25:16 and 15:53.
    _serve(monkeypatch, _sample("E2026-game-125-stats.json"), _sample("E2026-game-125-live-boxscore.json"))
    late = _by_code(gamelog.fetch_season("E2026", [GAME_125])[0])
    assert round(late["012608"].minutes * 60) == 25 * 60 + 16
    assert round(late["014802"].minutes * 60) == 15 * 60 + 53


def test_team_totals_are_the_official_box_scores_with_team_rebounds_and_bench_fouls(monkeypatch):
    # Crvena Zvezda in game 1: the players hold 34 rebounds and 26 fouls; the official total
    # adds 5 team rebounds and a bench foul: 39 rebounds (15 offensive, 24 defensive), 27 fouls.
    _serve(monkeypatch, _main_sample(), _live_sample())
    _, totals = gamelog.fetch_season("E2026", [SAMPLE_GAME])
    home, away = totals
    assert (home.team_code, home.game_code, away.team_code) == ("RED", 1, "ZAL")
    assert (home.points, home.rebounds, home.offensive_rebounds, home.defensive_rebounds) == (77, 39, 15, 24)
    assert (home.fouls_committed, home.turnovers, home.pir) == (27, 14, 70)
    assert away.points == 83


def test_a_copy_kept_from_while_the_game_was_on_is_asked_again(monkeypatch):
    in_play = _live_sample() | {"Live": True}
    asked = _serve(monkeypatch, _main_sample(), [in_play, _live_sample()])
    lines, totals = gamelog.fetch_season("E2026", [SAMPLE_GAME], ttl=3600)
    live_url = gamelog._live_url("E2026", 1)
    assert [ttl for url, ttl in asked if url == live_url] == [gamelog.SETTLED_TTL, 0]
    assert _by_code(lines)["013363"].pir == 7 and totals[0].fouls_committed == 27


def test_without_a_finished_official_box_score_the_stats_service_is_kept_with_its_totals(monkeypatch):
    in_play = _live_sample() | {"Live": True}
    _serve(monkeypatch, _main_sample(), in_play)
    lines, totals = gamelog.fetch_season("E2026", [SAMPLE_GAME])
    assert _by_code(lines)["013363"].pir == 8
    # The stats service's totals hold the team rebounds but not the bench foul.
    assert (totals[0].rebounds, totals[0].fouls_committed, totals[0].pir) == (39, 26, 71)


def test_a_strict_read_fails_when_the_official_box_score_cannot_be_read(monkeypatch):
    # The stats service answered but the official box score did not (rate limited): a normal read
    # keeps the stats service's numbers; a strict one refuses rather than pass on thinner data.
    def fake(url, params=None, *, ttl=None, **_):
        if "Boxscore" in url:
            raise RuntimeError(f"GET {url} failed after 3 attempts")
        return _main_sample()

    monkeypatch.setattr(gamelog, "get_json", fake)
    lines, _ = gamelog.fetch_season("E2026", [SAMPLE_GAME])
    assert _by_code(lines)["013363"].pir == 8
    with pytest.raises(RuntimeError, match="Boxscore"):
        gamelog.fetch_season("E2026", [SAMPLE_GAME], strict=True)


def test_a_strict_read_still_accepts_an_official_box_score_that_is_not_final_yet(monkeypatch):
    _serve(monkeypatch, _main_sample(), _live_sample() | {"Live": True})
    lines, _ = gamelog.fetch_season("E2026", [SAMPLE_GAME], strict=True)
    assert _by_code(lines)["013363"].pir == 8


def test_an_official_box_score_whose_totals_are_not_the_final_score_is_not_used(monkeypatch):
    early = json.loads(json.dumps(_live_sample()))
    early["Stats"][0]["totr"]["Points"] = 45
    _serve(monkeypatch, _main_sample(), early)
    lines, _ = gamelog.fetch_season("E2026", [SAMPLE_GAME])
    assert _by_code(lines)["013363"].pir == 8
