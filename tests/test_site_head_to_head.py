"""``head-to-head.json``: the match page's "Head to head" tab, one entry per pair of clubs.

The command runs on the captured season feed (``samples/E2026-games-season.json``) through the
package's own readers, as in ``test_site_player_career``. The earlier seasons are built from the
loader's own types (``earlier_seasons.EarlierSeason``). Nothing reaches the network.

In the captured season Virtus (VIR) lost at home to Partizan (PAR) 83-89 in round 15 (game 149);
their round-33 game (326) is not played yet.
"""

from __future__ import annotations

import dataclasses
import itertools
import json
from datetime import datetime, timezone

import jsonschema
import pytest

import test_earlier_seasons
import test_site_data
from elfantasy import earlier_seasons
from elfantasy.models import Game
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI
from test_site_player_career import with_earlier
from test_site_player_fantasy_points import game_line, season  # noqa: F401  (fixture)
from test_site_player_profile import MIROTIC

SCHEMA = json.loads((test_site_data.SCHEMAS / "head-to-head.schema.json").read_text(encoding="utf-8"))
TOP = ["first_season", "first_season_label", "last_season", "last_season_label", "pairs"]
PAIR = ["games", "clubs", "meetings"]
SIDE = ["club", "wins", "average_points", "average_margin", "players"]
MEETING = ["id", "season", "season_label", "game_code", "date", "round", "phase", "stage", "home", "away",
           "home_score", "away_score"]
ROW = ["player", "games", "pir", "fantasy_points"]

BAIOCCHI = "013028"
#: On Dubai's list of the season, no longer active.
KAMENJAS = "008325"


def meeting(season: str, code: int, rnd: int, home: str, away: str, home_score: int, away_score: int, *,
            phase: str = "RS", date: str | None = None, played: bool = True) -> Game:
    return Game(
        game_code=code, season=season, round_number=rnd, phase=phase,
        date=datetime.fromisoformat(date).replace(tzinfo=timezone.utc) if date else None,
        home_code=home, away_code=away, played=played, home_score=home_score, away_score=away_score,
    )


def old(season: str, code: str, name: str, club: str, opponent: str, game_code: int, *, won: bool = True,
        **numbers: float) -> earlier_seasons.SeasonLine:
    """His line in an earlier season's game against ``opponent``; 20 minutes unless said."""
    line = test_site_data.line(code, name, club, game_code, 1)
    line = dataclasses.replace(line, **({"opponent": opponent, "won": won, "minutes": 20.0} | numbers))
    return earlier_seasons.SeasonLine(**test_earlier_seasons.fields_of(line), season=season)


def loaded(season: str, games: list[Game], lines: list = ()) -> earlier_seasons.EarlierSeason:
    return earlier_seasons.EarlierSeason(
        season=season, games=games, clubs=[], lines=list(lines), missing=[],
    )


def written(season, monkeypatch, tmp_path, *earlier, lines=()) -> dict:  # noqa: F811
    with_earlier(monkeypatch, *earlier)
    season.lines = list(lines)
    out = tmp_path / "out"
    assert test_site_data.run(out) == 0
    doc = test_site_data.read(out, "head-to-head")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


#: Virtus and Partizan in the earlier seasons, and one Virtus game against someone else.
EARLIER = (
    loaded("E2023", [
        meeting("E2023", 10, 5, "VIR", "PAR", 80, 70, date="2023-11-02T19:00:00"),
        meeting("E2023", 11, 6, "VIR", "MAD", 99, 60, date="2023-11-09T19:00:00"),
    ]),
    loaded("E2024", [
        meeting("E2024", 300, 35, "VIR", "PAR", 77, 79, phase="PO", date="2025-04-22T18:00:00"),
        meeting("E2024", 200, 20, "PAR", "VIR", 90, 85, date="2025-01-20T19:30:00"),
    ]),
)


def test_every_pair_of_this_seasons_clubs_has_one_entry_keyed_by_both_codes_in_order(season, monkeypatch, tmp_path):
    doc = written(season, monkeypatch, tmp_path, *EARLIER)

    assert list(doc) == TOP
    assert (doc["first_season"], doc["first_season_label"]) == ("E2023", "2023-24")
    assert (doc["last_season"], doc["last_season_label"]) == ("E2026", "2026-27")
    clubs = sorted(c["code"] for c in test_site_data.read(tmp_path / "out", "clubs")["clubs"])
    assert list(doc["pairs"]) == [f"{a}-{b}" for a, b in itertools.combinations(clubs, 2)]
    for key, pair in doc["pairs"].items():
        assert list(pair) == PAIR
        assert [side["club"] for side in pair["clubs"]] == key.split("-")
        # Every meeting has a winner, so the two sides' wins add up to the meetings.
        assert sum(side["wins"] for side in pair["clubs"]) == pair["games"] == len(pair["meetings"])


def test_the_record_counts_every_played_meeting_of_the_loaded_seasons_wherever_it_was_played(
    season, monkeypatch, tmp_path
):
    pair = written(season, monkeypatch, tmp_path, *EARLIER)["pairs"]["PAR-VIR"]

    # 2023-24 at Virtus 80-70, 2024-25 at Partizan 90-85 and the playoff game at Virtus 77-79, and
    # this season's 83-89 at Virtus; the unplayed round-33 game and Virtus v Real Madrid do not count.
    assert pair["games"] == 4
    partizan, virtus = pair["clubs"]
    for side in (partizan, virtus):
        assert list(side) == SIDE
    assert (partizan["wins"], virtus["wins"]) == (3, 1)
    assert partizan["average_points"] == pytest.approx((70 + 90 + 79 + 89) / 4)
    assert virtus["average_points"] == pytest.approx((80 + 85 + 77 + 83) / 4)
    assert partizan["average_margin"] == pytest.approx(((70 - 80) + (90 - 85) + (79 - 77) + (89 - 83)) / 4)
    assert virtus["average_margin"] == pytest.approx(-partizan["average_margin"])


def test_the_meetings_are_listed_newest_first_with_their_season_date_stage_and_score(season, monkeypatch, tmp_path):
    meetings = written(season, monkeypatch, tmp_path, *EARLIER)["pairs"]["PAR-VIR"]["meetings"]

    for m in meetings:
        assert list(m) == MEETING
    assert [(m["id"], m["season_label"], m["stage"]) for m in meetings] == [
        ("E2026-149", "2026-27", "R15"),
        ("E2024-300", "2024-25", "Playoffs"),
        ("E2024-200", "2024-25", "R20"),
        ("E2023-10", "2023-24", "R5"),
    ]
    assert meetings[0] == {
        "id": "E2026-149", "season": "E2026", "season_label": "2026-27", "game_code": 149,
        "date": "2026-12-03T20:00:00Z", "round": 15, "phase": "RS", "stage": "R15",
        "home": "VIR", "away": "PAR", "home_score": 83, "away_score": 89,
    }
    assert meetings[2] == {
        "id": "E2024-200", "season": "E2024", "season_label": "2024-25", "game_code": 200,
        "date": "2025-01-20T19:30:00Z", "round": 20, "phase": "RS", "stage": "R20",
        "home": "PAR", "away": "VIR", "home_score": 90, "away_score": 85,
    }


@pytest.mark.parametrize(
    "phase, stage", [("RS", "R7"), ("PI", "Play-in"), ("PO", "Playoffs"), ("FF", "Final Four"), ("TS", "TS")],
)
def test_a_meeting_outside_the_regular_season_is_named_by_its_phase(season, monkeypatch, tmp_path, phase, stage):
    earlier = loaded("E2025", [meeting("E2025", 5, 7, "ASV", "DUB", 70, 71, phase=phase, date="2026-01-02T18:00:00")])

    meetings = written(season, monkeypatch, tmp_path, earlier)["pairs"]["ASV-DUB"]["meetings"]

    assert [(m["phase"], m["stage"]) for m in meetings] == [(phase, stage)]


def test_a_pair_that_never_met_has_no_meetings_no_averages_and_no_player_rows(season, monkeypatch, tmp_path):
    pair = written(season, monkeypatch, tmp_path, *EARLIER)["pairs"]["ASV-VIR"]

    assert pair == {
        "games": 0,
        "clubs": [
            {"club": club, "wins": 0, "average_points": None, "average_margin": None, "players": []}
            for club in ("ASV", "VIR")
        ],
        "meetings": [],
    }


def rows(pair: dict, club: str) -> list[dict]:
    return next(side["players"] for side in pair["clubs"] if side["club"] == club)


def test_a_rostered_player_counts_every_game_he_played_against_the_other_club_for_any_club(
    season, monkeypatch, tmp_path
):
    earlier = (
        loaded("E2024", [], [
            # With Monaco then: it still counts. A game with no minutes and a game against Real Madrid do not.
            old("E2024", ABASS, "ABASS, AWUDU", "MCO", "PAR", 70, won=True, pir=10.0),
            old("E2024", ABASS, "ABASS, AWUDU", "MCO", "PAR", 71, minutes=0.0, pir=40.0),
            old("E2024", ABASS, "ABASS, AWUDU", "MCO", "MAD", 72, pir=40.0),
        ]),
        loaded("E2025", [], [old("E2025", ABASS, "ABASS, AWUDU", "VIR", "PAR", 90, won=False, pir=-20.0)]),
    )
    # This season's game 149, which Virtus lost.
    current = [game_line(ABASS, "ABASS, AWUDU", "VIR", 15, pir=6.0)]

    pair = written(season, monkeypatch, tmp_path, *earlier, lines=current)["pairs"]["PAR-VIR"]

    [abass] = rows(pair, "VIR")
    assert list(abass) == ROW
    assert (abass["player"], abass["games"]) == (ABASS, 3)
    assert abass["pir"] == pytest.approx((10 - 20 + 6) / 3)
    # A win adds a tenth of the PIR's size: 11 for the Monaco win, nothing in the two defeats.
    assert abass["fantasy_points"] == pytest.approx((11 - 20 + 6) / 3)
    assert rows(pair, "PAR") == []


def test_rows_are_by_games_then_pir_then_name_and_only_for_players_on_the_clubs_roster(season, monkeypatch, tmp_path):
    earlier = loaded("E2025", [], [
        old("E2025", ABASS, "ABASS, AWUDU", "VIR", "PAR", 1, pir=12.0),
        old("E2025", ABASS, "ABASS, AWUDU", "VIR", "PAR", 2, pir=12.0),
        old("E2025", BAIOCCHI, "BAIOCCHI, MATTEO", "VIR", "PAR", 1, pir=4.0),
        old("E2025", BAIOCCHI, "BAIOCCHI, MATTEO", "VIR", "PAR", 2, pir=20.0),
        old("E2025", LONATI, "LONATI, ACHILLE", "VIR", "PAR", 1, pir=30.0),
        old("E2025", LONATI, "LONATI, ACHILLE", "VIR", "PAR", 2, pir=8.0, minutes=0.0),
        # No longer on Dubai's list: on no roster.
        old("E2025", KAMENJAS, "KAMENJAS, KENAN", "DUB", "PAR", 3, pir=9.0),
    ])
    # In the box scores but on no roster, though his latest line is for Virtus.
    current = [game_line(MIROTIC, "MIROTIC, NIKOLA", "VIR", 15, pir=25.0)]

    pairs = written(season, monkeypatch, tmp_path, earlier, lines=current)["pairs"]

    # Abass and Baiocchi tie on games and PIR; Abass comes first by name.
    assert [(r["player"], r["games"]) for r in rows(pairs["PAR-VIR"], "VIR")] == [(ABASS, 2), (BAIOCCHI, 2), (LONATI, 1)]
    assert rows(pairs["DUB-PAR"], "DUB") == []
