"""How a player does with and without each teammate, and the ``onoff`` command.

The counting and command tests read the unedited samples of E2026 game 1
(``samples/playbyplay-E2026-0001.json`` and ``samples/E2026-game-1-stats.json``); the on/off rule
tests build small rebuilt games by hand. No test reaches the network.
"""

import dataclasses
import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from elfantasy import cli, config, gamelog, http, onoff, playbyplay, site_data
from elfantasy.analyze import LeagueState
from elfantasy.models import Game, Player
from elfantasy.playbyplay import Counts, Event, LeftOut, Play, Stint, UsedGame

SAMPLES = Path(__file__).parent / "samples"
SAMPLE = (SAMPLES / "playbyplay-E2026-0001.json").read_text(encoding="utf-8")
BOX = json.loads((SAMPLES / "E2026-game-1-stats.json").read_text(encoding="utf-8"))
URL = "https://live.euroleague.net/api/PlayByPlay?gamecode={code}&seasoncode=E2026"
CODES = (1, 2, 3, 4, 5, 6)
SETTLED = datetime(2026, 10, 1, 18, tzinfo=timezone.utc)


def _game(code=1, date=SETTLED, played=True):
    return Game(game_code=code, season="E2026", round_number=code, phase="RS", date=date,
                home_code="RED", away_code="ZAL", played=played, home_score=77, away_score=83)


# Counting a player's numbers from events -------------------------------------------------------


@pytest.mark.parametrize("code, expected", [
    ("2FGM", Counts(points=2, pir=2)), ("3FGM", Counts(points=3, pir=3)), ("FTM", Counts(points=1, pir=1)),
    ("D", Counts(rebounds=1, pir=1)), ("O", Counts(rebounds=1, pir=1)),
    ("AS", Counts(assists=1, pir=1)),
    ("ST", Counts(pir=1)), ("FV", Counts(pir=1)), ("RV", Counts(pir=1)),
    ("2FGA", Counts(pir=-1)), ("3FGA", Counts(pir=-1)), ("FTA", Counts(pir=-1)),
    ("TO", Counts(pir=-1)), ("AG", Counts(pir=-1)),
    ("CM", Counts(pir=-1)), ("OF", Counts(pir=-1)), ("CMT1", Counts(pir=-1)),
    ("CMU_DI", Counts(pir=-1)), ("CMU_FL", Counts(pir=-1)),
    ("IN", Counts()), ("OUT", Counts()), ("TOUT", Counts()), ("JB", Counts()), ("XYZ", Counts()),
])
def test_each_event_code_counts_as_the_table_says(code, expected):
    assert playbyplay.counts(Event(1, 300, "ZAL", "000898", code)) == expected


def test_an_event_with_no_player_counts_nothing():
    assert playbyplay.counts(Event(1, 300, "ZAL", "", "2FGM")) == Counts()
    assert playbyplay.tally([Event(1, 300, "ZAL", "", "2FGM")]) == {}


def test_counts_from_the_sample_events_agree_with_its_box_score():
    counted = playbyplay.tally(playbyplay.parse(SAMPLE))
    lines = gamelog._lines(_game(), BOX)
    played = [line for line in lines if line.minutes > 0]
    assert set(counted) == {line.player_code for line in played}
    for line in played:
        mine = counted[line.player_code]
        assert (mine.points, mine.rebounds, mine.assists) == (line.points, line.rebounds, line.assists)
        assert abs(mine.pir - line.pir) <= 1, line.player_name
    assert sum(c.points for c in counted.values()) == 77 + 83


# On/off rows -----------------------------------------------------------------------------------

A, B, C, D, X = "A", "B", "C", "D", "X"  # A is the player; X plays for the other club


def _line(code, game, minutes=30.0, team="RED"):
    return gamelog.Line(
        player_code=code, player_name=code, team_code=team, game_code=game, round_number=game,
        opponent="ZAL", home=True, won=True, started=False, minutes=minutes, pir=0, points=0,
        rebounds=0, assists=0, steals=0, turnovers=0, blocks=0, fouls_drawn=0, fouls_committed=0,
    )


def _plays(*rows):
    """``(event code, players on court)`` rows, all A's events."""
    return tuple(Play(Event(1, 100, "RED", A, code), frozenset(court)) for code, court in rows)


def _two_games():
    """Game 1: 40 minutes A, B and C together, 10 minutes A and C, 10 minutes B alone.
    Game 2: B misses it; A and C play 30 minutes."""
    one = UsedGame(1, (
        Stint(2400, frozenset({A, B, C, X})), Stint(600, frozenset({A, C, X})), Stint(600, frozenset({B, X})),
    ), _plays(
        ("2FGM", {A, B, C}), ("3FGM", {A, B, C}), ("AS", {A, B, C}), ("D", {A, B, C}),
        ("TO", {A, C}), ("FTM", {A, C}),
    ) + (Play(Event(1, 50, "RED", B, "3FGM"), frozenset({A, B})),))
    two = UsedGame(2, (Stint(1800, frozenset({A, C, X})),), _plays(("O", {A, C}), ("2FGA", {A, C})))
    lines = [_line(A, 1), _line(B, 1), _line(C, 1), _line(A, 2), _line(C, 2)]
    return [one, two], lines


NAMES = {B: "Bob Brown", C: "Carl Cole", D: "Dan Dean"}


def test_together_and_without_split_minutes_and_events_and_a_missed_game_counts_as_without():
    games, lines = _two_games()
    result = onoff.on_off(A, "RED", NAMES, games, lines)

    assert result.player_code == A
    assert result.games_used == 2
    assert result.games_excluded == []
    [row] = result.teammates  # C was never off the court with A on; D never played
    assert row.player_code == B
    assert row.minutes_together == 40
    assert row.minutes_without == 10 + 30
    assert row.together == onoff.Per40(points=5, rebounds=1, assists=1, pir=7)
    assert row.without == onoff.Per40(points=1, rebounds=1, assists=0, pir=0)
    assert row.pir_change == 7


def test_minutes_together_plus_without_is_the_players_own_minutes_in_the_used_games():
    games, lines = _two_games()
    own = sum(s.seconds for g in games for s in g.stints if A in s.on_court) / 60
    for row in onoff.on_off(A, "RED", NAMES, games, lines).teammates:
        assert row.minutes_together + row.minutes_without == own


def test_per_40_values_are_kept_unrounded():
    games, lines = _two_games()
    # Stretch game 2 by 20 seconds: without is now 40 1/3 minutes.
    games[1] = dataclasses.replace(games[1], stints=(Stint(1820, frozenset({A, C})),))
    [row] = onoff.on_off(A, "RED", NAMES, games, lines).teammates
    assert row.minutes_without == pytest.approx(40 + 1 / 3)
    assert row.without.points == pytest.approx(1 * 40 / (40 + 1 / 3))
    assert row.pir_change == pytest.approx(7 - 0)


def test_a_teammate_needs_40_minutes_on_both_sides():
    games, lines = _two_games()
    games[1] = dataclasses.replace(games[1], stints=(Stint(1799, frozenset({A, C})),))
    assert onoff.on_off(A, "RED", NAMES, games, lines).teammates == []


def test_rows_are_ordered_by_minutes_together_then_name():
    stints = (
        Stint(3000, frozenset({A, B, C})),
        Stint(2400, frozenset({A, D})),
        Stint(2400, frozenset({A})),
    )
    games = [UsedGame(1, stints, ())]
    lines = [_line(A, 1)]
    names = {B: "Zed Zane", C: "Émile Abel", D: "Bob Brown"}
    rows = onoff.on_off(A, "RED", names, games, lines).teammates
    assert [r.player_code for r in rows] == [C, B, D]  # 50, 50 (É sorts as E), 40 minutes together


def test_only_games_he_played_for_his_current_club_count_and_left_out_ones_are_listed():
    games, lines = _two_games()
    earlier = UsedGame(7, (Stint(2400, frozenset({A, B})),), _plays(("3FGM", {A, B})))
    lines += [_line(A, 7, team="ZAL"), _line(B, 7)]
    benched = UsedGame(8, (Stint(2400, frozenset({B, C})),), ())
    lines += [_line(A, 8, minutes=0), _line(B, 8)]
    games += [earlier, benched, LeftOut(9, "not-five"), LeftOut(10, "no-starters"), LeftOut(11, "stats-mismatch")]
    lines += [_line(A, 9), _line(A, 10, minutes=0), _line(A, 11, team="ZAL")]

    result = onoff.on_off(A, "RED", NAMES, games, lines)
    assert result.games_used == 2
    assert result.games_excluded == [LeftOut(9, "not-five")]
    [row] = result.teammates
    assert (row.minutes_together, row.minutes_without) == (40, 40)


def test_a_player_who_left_the_club_gets_no_row():
    games, lines = _two_games()
    assert onoff.on_off(A, "RED", {C: "Carl Cole"}, games, lines).teammates == []


# The command -----------------------------------------------------------------------------------


class _Response:
    def __init__(self, text):
        self.text = text

    def raise_for_status(self):
        pass


class _Session:
    def __init__(self, answers):
        self.answers = {url: list(bodies) for url, bodies in answers.items()}

    def get(self, url, params=None, timeout=None):
        body = self.answers[url].pop(0)
        if isinstance(body, Exception):
            raise body
        return _Response(body)


@pytest.fixture
def league(monkeypatch, tmp_path):
    """Six copies of game 1 as games 1-6 of the season, and the command's league state."""
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(config, "MAX_RETRIES", 1)
    monkeypatch.setattr(cli.console, "width", 200)
    games = [_game(code) for code in CODES]
    lines = [line for game in games for line in gamelog._lines(game, BOX)]
    players = {line.player_code: Player(line.player_code, line.player_name, line.team_code, "Guard")
               for line in lines}
    state = LeagueState(
        season="E2026", teams=[], players=list(players.values()), games=games, stats={},
        stats_season="E2025", injuries=[], preseason=[], elo={}, form={}, defence={}, gamelog=lines,
    )
    seen = {}

    def load(args, **options):
        seen.update(options, season=args.season)
        return state

    monkeypatch.setattr(cli, "_state", load)

    def serve(answers):
        monkeypatch.setattr(http, "_session", _Session(answers))

    serve({URL.format(code=code): [SAMPLE] for code in CODES})
    return state, seen, serve


def test_the_command_prints_the_rows_and_the_games_used(league, capsys):
    state, seen, _ = league
    assert cli.main(["onoff", "Jonas Valanciunas"]) == 0
    out = capsys.readouterr().out

    assert seen["read_only"] is True
    games = playbyplay.fetch("E2026", state.games, state.gamelog)
    names = {p.code: site_data.display_name(p.name) for p in state.players if p.team_code == "ZAL"}
    result = onoff.on_off("000898", "ZAL", names, games, state.gamelog)
    assert result.teammates
    for row in result.teammates:
        name = names[row.player_code]
        line = next(l for l in out.splitlines() if name in l)
        assert f"{row.minutes_together:.0f}" in line
        assert f"{row.together.pir:.1f}" in line
        assert f"{row.without.points:.1f}" in line
        assert f"{row.pir_change:+.1f}" in line
    assert len(result.teammates) == 3
    assert "6 games used, 0 left out." in out


def test_the_command_names_the_games_left_out(league, capsys):
    _, _, serve = league
    serve({URL.format(code=code): [SAMPLE] if code < 6 else ["", ""] for code in CODES})
    assert cli.main(["onoff", "Jonas Valanciunas"]) == 0
    assert "5 games used, 1 left out: game 6 (no-play-by-play)." in capsys.readouterr().out


def test_the_command_honours_the_season_flag(league, capsys):
    _, seen, serve = league
    earlier = URL.replace("E2026", "E2025")
    serve({earlier.format(code=code): [SAMPLE] for code in CODES})
    assert cli.main(["--season", "E2025", "onoff", "Jonas Valanciunas"]) == 0
    assert seen["season"] == "E2025"
    assert "6 games used, 0 left out." in capsys.readouterr().out


def test_an_unknown_player_ends_with_a_clear_message_and_a_non_zero_exit(league, capsys):
    assert cli.main(["onoff", "Nobody Atall Whatsoever"]) == 1
    assert "No player matching 'Nobody Atall Whatsoever'." in capsys.readouterr().out


def test_a_player_with_no_row_says_so(league, capsys):
    state, _, serve = league
    serve({URL.format(code=code): [SAMPLE] if code == 1 else ["", ""] for code in CODES})
    assert cli.main(["onoff", "Jonas Valanciunas"]) == 0
    out = capsys.readouterr().out
    assert "No teammate with at least 40 minutes on both sides yet." in out
    assert "1 game used, 5 left out: game 2 (no-play-by-play), game 3 (no-play-by-play)," in out
