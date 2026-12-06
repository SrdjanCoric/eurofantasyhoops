"""``elfantasy site-data`` writes ``member/onoff/<page slug>.json`` for every player page.

The command runs on the captured season feed as in ``test_site_data``. The end-to-end tests add six
copies of the captured game 1 (Crvena Zvezda against Zalgiris) to the schedule, read its box score
(``samples/E2026-game-1-stats.json``) and rebuild its play-by-play (``samples/playbyplay-E2026-0001.json``)
with the reader's own check, and put its Zalgiris players on the Zalgiris roster. The rule tests call
the builder with small rebuilt games made by hand. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json
from datetime import datetime
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import absences, gamelog, onoff, onoff_files, playbyplay
from elfantasy.models import Game
from elfantasy.playbyplay import Event, LeftOut, Play, Stint, UsedGame
from test_site_data import league, no_network  # noqa: F401  (fixtures)

SCHEMA = json.loads((test_site_data.SCHEMAS / "member" / "onoff.schema.json").read_text(encoding="utf-8"))
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"
PLAY_BY_PLAY = (test_site_data.SAMPLES / "playbyplay-E2026-0001.json").read_text(encoding="utf-8")
BOX = json.loads((test_site_data.SAMPLES / "E2026-game-1-stats.json").read_text(encoding="utf-8"))
VALANCIUNAS = "000898"
#: In the identity file, but on no sample roster and in no sample box score.
MIROTIC = "000796"
CODES = (901, 902, 903, 904, 905, 906)
#: Keys only the on/off files carry.
ONOFF_KEYS = ("minutes_together", "minutes_without", "pir_change", "games_missed", "games_excluded")


def players(out: Path) -> list[dict]:
    return json.loads((out / "players.json").read_text(encoding="utf-8"))["players"]


def onoff_file(out: Path, code: str) -> dict:
    slug = next(p["slug"] for p in players(out) if p["code"] == code)
    return json.loads((out / "member" / "onoff" / f"{slug}.json").read_text(encoding="utf-8"))


def _club(feed: dict, code: str) -> dict:
    return next(
        side["club"] for row in feed["games"]["data"] for side in (row["local"], row["road"])
        if side["club"]["code"] == code
    )


def sample_season(league, codes=CODES) -> tuple[list[Game], list[gamelog.Line]]:
    """Games ``codes`` as played copies of the captured game 1, Zvezda at home to Zalgiris, in the
    schedule; their box-score lines served; their play-by-play rebuilt and served; and every
    Zalgiris player of the box score on the Zalgiris roster."""
    rows = league.feed["games"]["data"]
    template = next(row for row in rows if row["gameCode"] == 80)
    red, zal = _club(league.feed, "RED"), _club(league.feed, "ZAL")
    games = []
    for code in codes:
        row = copy.deepcopy(template)
        row.update(id=f"copy-{code}", identifier=f"E2026_{code}", gameCode=code, played=True)
        row["local"]["club"], row["road"]["club"] = copy.deepcopy(red), copy.deepcopy(zal)
        row["local"]["score"] = row["local"]["standingsScore"] = 77
        row["road"]["score"] = row["road"]["standingsScore"] = 83
        rows.append(row)
        games.append(Game(game_code=code, season="E2026", round_number=row["round"], phase="RS", date=None,
                          home_code="RED", away_code="ZAL", played=True, home_score=77, away_score=83))
    lines = [line for game in games for line in gamelog._lines(game, BOX)]
    events = playbyplay.parse(PLAY_BY_PLAY)
    league.playbyplay = [playbyplay.check(game, events, lines) for game in games]
    people = league.feed["people"]["data"]
    template_person = people[0]
    for line in lines:
        if line.team_code == "ZAL" and line.game_code == codes[0]:
            person = copy.deepcopy(template_person)
            person["person"]["code"], person["person"]["name"] = line.player_code, line.player_name
            person["club"] = copy.deepcopy(zal)
            people.append(person)
    league.lines = lines
    return games, lines


# --- One file per player page ---------------------------------------------------------


def test_every_player_page_gets_an_onoff_file_that_passes_the_schema(league, tmp_path):
    sample_season(league)

    assert test_site_data.run(tmp_path) == 0

    folder = tmp_path / "member" / "onoff"
    assert sorted(p.name for p in folder.iterdir()) == sorted(f"{p['slug']}.json" for p in players(tmp_path))
    for path in folder.iterdir():
        jsonschema.Draft202012Validator(SCHEMA).validate(json.loads(path.read_text(encoding="utf-8")))


def test_a_file_holds_the_rows_of_the_real_play_by_play_rounded_in_the_reader_order(league, tmp_path):
    games, lines = sample_season(league)

    assert test_site_data.run(tmp_path) == 0
    doc = onoff_file(tmp_path, VALANCIUNAS)

    names = {p["code"]: p["name"] for p in players(tmp_path)
             if p["club"] == "ZAL" and p["code"] != VALANCIUNAS}
    expected = onoff.on_off(VALANCIUNAS, "ZAL", names, league.playbyplay, lines)
    assert all(isinstance(g, UsedGame) for g in league.playbyplay)
    assert (doc["player_code"], doc["season"]) == (VALANCIUNAS, "E2026")
    assert (doc["games_used"], doc["games_excluded"]) == (6, 0)
    assert len(doc["rows"]) == len(expected.teammates) == 3
    for row, mate in zip(doc["rows"], expected.teammates):
        assert row == {
            "player_code": mate.player_code,
            "minutes_together": round(mate.minutes_together),
            "together": {k: round(getattr(mate.together, k), 1) for k in ("points", "rebounds", "assists", "pir")},
            "minutes_without": round(mate.minutes_without),
            "without": {k: round(getattr(mate.without, k), 1) for k in ("points", "rebounds", "assists", "pir")},
            "pir_change": round(mate.pir_change, 1),
        }
    assert isinstance(doc["rows"][0]["minutes_together"], int)


def test_teammates_are_every_other_player_on_his_clubs_current_roster_with_games_missed(league, tmp_path, monkeypatch):
    games, lines = sample_season(league)
    zalgiris = sorted({l.player_code for l in lines if l.team_code == "ZAL"} - {VALANCIUNAS})
    # One of them sat out game 903 with no line at all, another has a line of zero minutes in game 904.
    gone, benched = zalgiris[0], zalgiris[1]
    league.lines = [
        dataclasses.replace(l, minutes=0.0) if (l.player_code, l.game_code) == (benched, 904) else l
        for l in lines if (l.player_code, l.game_code) != (gone, 903)
    ]
    # The injury data: the first missed his round through injury; the other's absence is a coach's
    # decision, which is not an injury or an illness.
    round_number = games[0].round_number
    monkeypatch.setattr(absences, "load", lambda path=None: {
        (gone, round_number): "Sprained left ankle", (benched, round_number): "Coach's decision",
    })

    assert test_site_data.run(tmp_path) == 0
    doc = onoff_file(tmp_path, VALANCIUNAS)

    missed = {t["player_code"]: t["games_missed"] for t in doc["teammates"]}
    assert sorted(missed) == zalgiris  # a Zvezda player of the same games is not his teammate
    # Game 80 against Virtus is played in the schedule but has no lines here: no one of them had
    # yet played a game for the club, so it is not counted.
    assert missed[gone] == 1 and missed[benched] == 0
    assert all(missed[code] == 0 for code in zalgiris if code not in (gone, benched))


@pytest.mark.parametrize("registered, counted", [
    # On the club's list before its games: every game of the recorded round counts (the copies of
    # game 1 and game 80, all of one round).
    ("2026-08-12T00:00:00", len(CODES) + 1),
    # Registered after them, with no box-score line: he was not on the roster for any of them.
    ("2027-03-01T00:00:00", 0),
])
def test_a_rostered_teammate_with_no_line_counts_from_the_day_his_registration_starts(league, tmp_path,
                                                                                      monkeypatch, registered,
                                                                                      counted):
    games, _ = sample_season(league)
    zal = _club(league.feed, "ZAL")
    person = copy.deepcopy(league.feed["people"]["data"][0])
    person["person"]["code"], person["person"]["name"] = MIROTIC, "MIROTIC, NIKOLA"
    person["club"], person["startDate"] = zal, registered
    league.feed["people"]["data"].append(person)
    monkeypatch.setattr(absences, "load", lambda path=None: {(MIROTIC, games[0].round_number): "Knee injury"})

    assert test_site_data.run(tmp_path) == 0
    doc = onoff_file(tmp_path, VALANCIUNAS)

    missed = {t["player_code"]: t["games_missed"] for t in doc["teammates"]}
    assert missed[MIROTIC] == counted


def test_left_out_games_are_counted(league, tmp_path):
    sample_season(league)
    league.playbyplay[5] = LeftOut(906, "no-play-by-play")

    assert test_site_data.run(tmp_path) == 0
    doc = onoff_file(tmp_path, VALANCIUNAS)

    assert (doc["games_used"], doc["games_excluded"]) == (5, 1)


def test_nothing_of_the_onoff_files_appears_outside_member(league, tmp_path):
    sample_season(league)

    assert test_site_data.run(tmp_path) == 0

    assert onoff_file(tmp_path, VALANCIUNAS)["rows"]
    for path in tmp_path.rglob("*.json"):
        if path.relative_to(tmp_path).parts[0] == "member":
            continue
        text = path.read_text(encoding="utf-8")
        assert not any(f'"{key}"' in text for key in ONOFF_KEYS), path


def test_the_command_reads_the_play_by_play_of_the_season_and_says_how_many_files_it_wrote(league, tmp_path, capsys):
    sample_season(league)

    assert test_site_data.run(tmp_path, "--no-cache") == 0

    [(season, games, lines, ttl)] = league.playbyplay_reads
    assert season == "E2026" and ttl == 0
    assert {g.game_code for g in games} >= set(CODES)
    assert lines == league.lines
    said = " ".join(capsys.readouterr().out.split())
    count = len(players(tmp_path))
    assert f"{count} player files, {count} shot files, {count} on/off files and" in said


# --- The rules, on games made by hand -------------------------------------------------

A, B, C = "A", "B", "C"
PLAYERS = [
    {"code": A, "slug": "a", "club": "RED", "name": "Al Able"},
    {"code": B, "slug": "b", "club": "RED", "name": "Bo Baker"},
    {"code": C, "slug": "c", "club": "RED", "name": "Cy Cole"},
    {"code": "Z", "slug": "z", "club": "ZAL", "name": "Zed Zane"},
]


def _game(code: int, home: str = "RED", away: str = "ZAL", played: bool = True, day: str | None = None) -> Game:
    when = datetime.fromisoformat(f"{day}T19:00:00+00:00") if day else None
    return Game(game_code=code, season="E2026", round_number=code, phase="RS", date=when,
                home_code=home, away_code=away, played=played)


def _line(code: str, game: int, minutes: float = 30.0, team: str = "RED") -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=code, team_code=team, game_code=game, round_number=game,
        opponent="ZAL", home=True, won=True, started=False, minutes=minutes, pir=0, points=0,
        rebounds=0, assists=0, steals=0, turnovers=0, blocks=0, fouls_drawn=0, fouls_committed=0,
    )


def _steals(n: int, court: set[str]) -> tuple[Play, ...]:
    return tuple(Play(Event(1, 100, "RED", A, "ST"), frozenset(court)) for _ in range(n))


def test_pir_change_is_rounded_from_the_unrounded_difference():
    # 41 minutes each side: 1 PIR together is 0.976 per 40, 3 without is 2.927; the change is -1.951.
    game = UsedGame(1, (Stint(2460, frozenset({A, B})), Stint(2460, frozenset({A}))),
                    _steals(1, {A, B}) + _steals(3, {A}))
    files = onoff_files.build(PLAYERS, "E2026", {A, B, C}, [_game(1)], [game], [_line(A, 1), _line(B, 1)], excused={}, now={}, joined={})

    [row] = files["member/onoff/a.json"]["rows"]
    assert (row["together"]["pir"], row["without"]["pir"]) == (1.0, 2.9)
    assert row["pir_change"] == -2.0
    assert (row["minutes_together"], row["minutes_without"]) == (41, 41)


def test_a_change_that_rounds_to_zero_is_written_as_plain_zero():
    game = UsedGame(1, (Stint(2400, frozenset({A, B})), Stint(2400, frozenset({A}))),
                    _steals(1, {A, B}) + _steals(1, {A}))
    files = onoff_files.build(PLAYERS, "E2026", {A, B, C}, [_game(1)], [game], [_line(A, 1), _line(B, 1)], excused={}, now={}, joined={})

    [row] = files["member/onoff/a.json"]["rows"]
    assert row["pir_change"] == 0.0
    assert json.dumps(row["pir_change"]) == "0.0"


def test_games_missed_counts_the_clubs_games_he_missed_for_an_injury_or_an_illness():
    games = [_game(1), _game(2, home="ZAL", away="RED"), _game(3), _game(4, played=False), _game(5, "ZAL", "BAR"),
             _game(6)]
    lines = [_line(A, 1), _line(A, 2), _line(A, 3), _line(A, 6),
             _line(B, 1), _line(B, 2, minutes=0.0),
             _line(C, 3, minutes=0.0), _line(C, 5, team="ZAL")]  # a game of other clubs does not count
    excused = {
        (B, 2): "DNP in Round 2 (illness)",
        (B, 3): "Sprained ankle",
        (B, 6): "Personal reasons",                 # not an injury or an illness
        (C, 1): "Knee injury",                      # before his first game for the club: not on its roster
        (C, 3): "DNP in Round 3 (back)",
        (C, 4): "Knee injury",                      # the game is not played yet
        (C, 6): "Ruled out for Round 6 (coach's decision) after DNP in Round 3 (back)",  # round 6's own reason
    }
    files = onoff_files.build(PLAYERS, "E2026", {A, B, C}, games, [], lines, excused=excused, now={}, joined={})

    doc = files["member/onoff/a.json"]
    assert doc["teammates"] == [{"player_code": B, "games_missed": 2}, {"player_code": C, "games_missed": 1}]
    assert doc["rows"] == [] and doc["games_used"] == 0


def test_a_teammate_who_missed_games_only_for_a_coachs_decision_has_missed_none():
    lines = [_line(A, 1), _line(A, 2), _line(B, 1, minutes=0.0)]
    excused = {(B, 1): "DNP in Round 1 (coach's decision)", (B, 2): "Not included in 12-man roster"}

    files = onoff_files.build(PLAYERS, "E2026", {A, B}, [_game(1), _game(2)], [], lines, excused=excused, now={}, joined={})

    assert files["member/onoff/a.json"]["teammates"] == [{"player_code": B, "games_missed": 0}]


#: Barcelona's game days of rounds 10 to 15.
BAR_DAYS = {10: "2026-11-05", 11: "2026-11-13", 12: "2026-11-17", 13: "2026-11-20", 14: "2026-11-24", 15: "2026-12-03"}


def _season(missed: set[int], first: int = 9) -> tuple[list[Game], list[gamelog.Line]]:
    """Rounds ``first`` to 15 on Barcelona's days; A plays them all, B those not in ``missed``."""
    games = [_game(r, day=BAR_DAYS.get(r, f"2026-10-{r + 20:02d}")) for r in range(first, 16)]
    lines = [_line(A, r) for r in range(first, 16)] + [_line(B, r) for r in range(first, 16) if r not in missed]
    return games, lines


def _counted(games, lines, excused, now=()) -> int:
    files = onoff_files.build(PLAYERS, "E2026", {A, B}, games, [], lines, excused=excused, now={B: list(now)},
                              joined={})
    [mate] = files["member/onoff/a.json"]["teammates"]
    return mate["games_missed"]


def test_a_recorded_note_explains_its_round_when_it_gives_that_round_no_reason_of_its_own():
    # Nikola Mirotic's recorded reasons for rounds 9 to 12, as data/absences.json holds them.
    games, lines = _season({9, 10, 11, 12}, first=8)
    excused = {
        (B, 9): "Muscle injury (10.29)",
        (B, 10): "DNP in Round 9-10, but might be in contention to play in Round 11 ( muscle injury )",
        (B, 11): "DNP in Round 9-11 ( muscle injury )",
        (B, 12): "Ruled out for Round 12 after DNP in Rounds 9-11 ( muscle injury )",
    }
    assert _counted(games, lines, excused) == 4
    # A reason the note gives for the round itself is the one that counts.
    excused[(B, 12)] = "Ruled out for Round 12 (coach's decision) after DNP in Rounds 9-11 ( muscle injury )"
    assert _counted(games, lines, excused) == 3
    # A note that says he has played since gives the earlier rounds' reason to no later round
    # (Stefano Tonut's round 5).
    excused[(B, 12)] = "Played in the domestic league (11.15) after a DNP in Rounds 9-11 ( muscle injury )"
    assert _counted(games, lines, excused) == 3
    # A note dated after the game counts when it names that round (Johnathan Motley's round 7:
    # "DNP in Round 7 (Groin injury). Played in the domestic league (10.24)"; Umoja Gibson's round 9:
    # "DNP in Round 9 after hard hit to his knee in Round 8. DNP in the domestic league (11.01)").
    excused[(B, 12)] = "DNP in Round 12 (groin injury). Played in the domestic league (11.22)"
    assert _counted(games, lines, excused) == 4
    excused[(B, 12)] = "DNP in Round 12 after hard hit to his knee in Round 11. DNP in the domestic league (11.22)"
    assert _counted(games, lines, excused) == 4


@pytest.mark.parametrize(
    "missed, excused, now, counted",
    [
        # Josh Nebo: no recorded reason; out since round 14 (24 Nov).
        ({14, 15}, {}, "Suffered a partial avulsion of the patellar tendon in his left knee (out 3 to 4 months, 11.22)",
         2),
        # Kevin Punter: reasons recorded for rounds 11 to 13 only; out since round 11.
        ({11, 12, 13, 14, 15}, {(B, r): "Suffered an ankle sprain in domestic league game (11.08)"
                                for r in (11, 12, 13)}, "Suffered an ankle sprain in domestic league game (11.08)", 5),
        # Davide Casarin: out since round 10; the games before 9 Nov are not this injury's.
        ({10, 11, 12, 13, 14, 15}, {(B, 12): "Out for eight weeks and at least until Round 21 (bone bruise, 11.09)"},
         "Out for eight weeks and at least until Round 21 (bone bruise, 11.09)", 5),
        # Braxton Key: no date now; his absence from round 12 on starts with a recorded finger injury.
        ({12, 13, 14, 15}, {(B, 12): "Ruled out for Round 12 after suffering a dislocated finger and a tear in "
                                     "domestic league (11.15)"}, "Estimated return is Round 19-21", 4),
        # No date, no round and nothing recorded: nothing says when this injury began.
        ({13, 14, 15}, {}, "Knee injury", 0),
    ],
)
def test_a_player_listed_injured_now_has_his_current_absence_counted_from_its_known_start(missed, excused, now,
                                                                                          counted):
    games, lines = _season(missed)

    assert _counted(games, lines, excused, [now]) == counted


def test_a_dated_injury_ends_at_his_next_game_with_minutes():
    games, lines = _season({11, 12, 14, 15})

    # Hurt on 1 Nov, he played round 13: rounds 11 and 12 are the injury's; nothing explains 14 and 15.
    assert _counted(games, lines, {}, ["Knee injury (11.01)"]) == 2


def test_a_recorded_reason_dated_after_the_game_does_not_explain_it():
    # Bayern's Beauchamp: data/absences.json gives his round-9 game of 29 Oct the round-15 comment.
    games = [_game(1, day="2026-10-02"), _game(9, day="2026-10-29"), _game(15, day="2026-12-03")]
    lines = [_line(A, 1), _line(A, 9), _line(A, 15), _line(B, 1)]
    note = "DNP in Round 15 (thumb injury), underwent surgery 12.03"
    excused = {(B, 9): note, (B, 15): note}

    files = onoff_files.build(PLAYERS, "E2026", {A, B}, games, [], lines, excused=excused, now={}, joined={})

    assert files["member/onoff/a.json"]["teammates"] == [{"player_code": B, "games_missed": 1}]


def test_only_players_on_the_current_roster_are_teammates():
    files = onoff_files.build(PLAYERS, "E2026", {A, C}, [_game(1)], [], [_line(A, 1)], excused={}, now={}, joined={})

    assert [t["player_code"] for t in files["member/onoff/a.json"]["teammates"]] == [C]
    assert [t["player_code"] for t in files["member/onoff/z.json"]["teammates"]] == []


# --- The committed sample data --------------------------------------------------------


def test_the_sample_data_holds_a_valid_onoff_file_for_every_sample_player():
    folder = SAMPLE / "member" / "onoff"
    sample_players = json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))["players"]
    codes = {p["code"] for p in sample_players}

    assert sorted(p.name for p in folder.iterdir()) == sorted(f"{p['slug']}.json" for p in sample_players)
    rows = 0
    for player in sample_players:
        doc = json.loads((folder / f"{player['slug']}.json").read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert doc["player_code"] == player["code"]
        assert {t["player_code"] for t in doc["teammates"]} <= codes
        assert {r["player_code"] for r in doc["rows"]} <= {t["player_code"] for t in doc["teammates"]}
        rows += len(doc["rows"])
    assert rows > 1000


def test_no_sample_file_outside_member_holds_an_onoff_key():
    for path in SAMPLE.rglob("*.json"):
        if path.relative_to(SAMPLE).parts[0] == "member":
            continue
        text = path.read_text(encoding="utf-8")
        assert not any(f'"{key}"' in text for key in ONOFF_KEYS), path


@pytest.fixture(autouse=True)
def _reads(league, monkeypatch):
    """Record every play-by-play read the command makes."""
    league.playbyplay_reads = []
    served = playbyplay.fetch

    def fetch(season, games, lines, **kwargs):
        league.playbyplay_reads.append((season, list(games), list(lines), kwargs.get("ttl")))
        return served(season, games, lines, **kwargs)

    monkeypatch.setattr(playbyplay, "fetch", fetch)
