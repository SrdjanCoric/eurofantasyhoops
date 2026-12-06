"""The league table: who is ahead, by the EuroLeague's own rule for clubs level on wins.

``samples/E2026-games-season.json`` is the season's whole games feed as the league served it on
4 December 2026, with the referee fields removed. It is read through the package's own reader.
The order rules are tested on small hand-made leagues of ``Game`` objects.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from elfantasy import api, standings
from elfantasy.models import Game

SAMPLES = Path(__file__).parent / "samples"
SEASON_FEED = json.loads((SAMPLES / "E2026-games-season.json").read_text(encoding="utf-8"))


def season_games(monkeypatch) -> list[Game]:
    """The sample season read by ``api.get_games`` as if the feed had served it."""
    monkeypatch.setattr(api, "get_json", lambda url, params=None, **kw: SEASON_FEED if not (params or {}).get("offset") else {"data": [], "total": 0})
    return api.get_games("E2026")


# --- The standings score -------------------------------------------------------------


def test_each_played_game_keeps_both_sides_standings_score_as_well_as_the_final_score(monkeypatch):
    games = {g.game_code: g for g in season_games(monkeypatch)}
    rows = {r["gameCode"]: r for r in SEASON_FEED["data"]}

    for code, game in games.items():
        row = rows[code]
        assert (game.home_score, game.away_score) == (row["local"]["score"], row["road"]["score"])
        assert (game.home_standings_score, game.away_standings_score) == (
            row["local"]["standingsScore"], row["road"]["standingsScore"],
        )
    overtime = [g for g in games.values() if g.played and g.home_score != g.home_standings_score]
    assert overtime, "the sample holds overtime games"
    for game in overtime:
        # Overtime is played only from a tie, so without its points the two sides are level.
        assert game.home_standings_score == game.away_standings_score
        assert game.home_score > game.home_standings_score and game.away_score > game.away_standings_score


# --- Hand-made leagues -----------------------------------------------------------------

T0 = datetime(2026, 10, 1, 18, 0, tzinfo=timezone.utc)


class League:
    """Games added one at a time, a day apart, each in its own round unless one is given."""

    def __init__(self) -> None:
        self.games: list[Game] = []
        self.fillers = 0

    def play(self, home: str, away: str, hs: int, aws: int, *, final: tuple[int, int] | None = None,
             phase: str = "RS", played: bool = True, rnd: int | None = None) -> None:
        """``hs``-``aws`` is the standings score; ``final`` the final score when overtime differs."""
        n = len(self.games) + 1
        fh, fa = final or (hs, aws)
        self.games.append(Game(
            game_code=n, season="E2026", round_number=rnd or n, phase=phase,
            date=T0 + timedelta(days=n), home_code=home, away_code=away, played=played,
            home_score=fh if played else 0, away_score=fa if played else 0,
            home_standings_score=hs if played else 0, away_standings_score=aws if played else 0,
        ))

    def _filler(self) -> str:
        self.fillers += 1
        return f"F{self.fillers:02d}"

    def win(self, club: str, by: int = 10, points: int = 80) -> None:
        """``club`` beats a club of its own at home, scoring ``points``."""
        self.play(club, self._filler(), points, points - by)

    def lose(self, club: str, by: int = 10, points: int = 80) -> None:
        self.play(club, self._filler(), points, points + by)

    def clubs(self) -> list[str]:
        return sorted({c for g in self.games for c in (g.home_code, g.away_code)})


def table(lg: League, names: dict[str, str] | None = None, *, extra: tuple[str, ...] = ()) -> dict:
    codes = sorted({*lg.clubs(), *extra, *(names or {})})
    return standings.build(lg.games, {c: (names or {}).get(c, c) for c in codes})


def order(lg: League, *clubs: str, names: dict[str, str] | None = None) -> list[str]:
    """The overall table order of ``clubs`` (the filler clubs left out)."""
    rows = table(lg, names)["tables"]["all"]
    return [r["club"] for r in rows if r["club"] in clubs]


def met_twice(lg: League, a: str, b: str, a_home: tuple[int, int], b_home: tuple[int, int]) -> None:
    """``a`` hosts ``b`` and ``b`` hosts ``a``; each pair of numbers is the home side's score first."""
    lg.play(a, b, *a_home)
    lg.play(b, a, *b_home)


# --- Order of the overall table --------------------------------------------------------


def test_more_wins_go_first_and_among_equal_wins_fewer_games_go_first():
    lg = League()
    lg.win("A"), lg.win("A")
    lg.win("B", by=1)
    lg.win("C", by=50), lg.lose("C", by=1)

    assert order(lg, "A", "B", "C") == ["A", "B", "C"]


def test_clubs_that_have_not_met_twice_go_by_point_difference_not_by_their_game():
    lg = League()
    lg.play("A", "B", 80, 79)
    lg.lose("A", by=10)
    lg.win("B", by=30)

    assert order(lg, "A", "B") == ["B", "A"]


def test_then_by_points_scored_then_by_sum_of_quotients_then_by_short_name():
    names = {"A": "Zeta", "B": "Alpha"}
    lg = League()
    lg.win("A", by=10, points=100)
    lg.win("B", by=10, points=80)
    assert order(lg, "A", "B", names=names) == ["A", "B"]

    lg = League()
    lg.play("A", lg._filler(), 100, 90), lg.play("A", lg._filler(), 60, 50)
    lg.play("B", lg._filler(), 80, 70), lg.play("B", lg._filler(), 80, 70)
    assert order(lg, "A", "B", names=names) == ["A", "B"]

    lg = League()
    lg.win("A"), lg.win("B")
    assert order(lg, "A", "B", names=names) == ["B", "A"]


def test_sums_of_quotients_equal_to_five_decimals_are_level():
    # A: 2.1401961, B: 2.1402006 — both 2.14020, so the short name decides.
    lg = League()
    lg.play("A", lg._filler(), 64, 60), lg.play("A", lg._filler(), 73, 68)
    lg.play("B", lg._filler(), 65, 61), lg.play("B", lg._filler(), 72, 67)

    assert order(lg, "A", "B") == ["A", "B"]
    assert order(lg, "A", "B", names={"A": "Zeta", "B": "Alpha"}) == ["B", "A"]


def test_two_clubs_that_met_twice_go_by_wins_between_them_first():
    lg = League()
    met_twice(lg, "A", "B", (80, 79), (78, 79))
    lg.lose("A", by=50), lg.lose("A", by=50)
    lg.win("B", by=50), lg.win("B", by=50)

    assert order(lg, "A", "B") == ["A", "B"]


def test_two_clubs_level_on_wins_between_them_go_by_point_difference_between_them():
    lg = League()
    met_twice(lg, "A", "B", (90, 80), (85, 80))
    lg.win("A", by=1)
    lg.win("B", by=30)

    assert order(lg, "A", "B") == ["A", "B"]


def test_two_clubs_level_between_them_go_by_overall_difference_then_points_scored():
    lg = League()
    met_twice(lg, "A", "B", (90, 80), (90, 80))
    lg.win("A", by=5)
    lg.win("B", by=20)
    assert order(lg, "A", "B") == ["B", "A"]

    lg = League()
    met_twice(lg, "A", "B", (90, 80), (90, 80))
    lg.win("A", by=5, points=100)
    lg.win("B", by=5, points=80)
    assert order(lg, "A", "B", names={"A": "Zeta", "B": "Alpha"}) == ["A", "B"]


def _level(lg: League, records: dict[str, tuple[int, int]], target: tuple[int, int], by: dict[str, int]) -> None:
    """Fillers that bring each club from ``records`` to the ``target`` wins and losses."""
    for club, (w, l) in records.items():
        for _ in range(target[0] - w):
            lg.win(club, by=by.get(club, 10))
        for _ in range(target[1] - l):
            lg.lose(club, by=10)


def test_three_clubs_that_all_met_twice_go_by_wins_among_them():
    lg = League()
    met_twice(lg, "A", "B", (80, 70), (70, 80))  # A 2-0
    met_twice(lg, "A", "C", (80, 70), (80, 70))  # 1-1
    met_twice(lg, "B", "C", (80, 70), (80, 70))  # 1-1
    # Among them: A 3-1, C 2-2, B 1-3. B has much the best overall difference.
    _level(lg, {"A": (3, 1), "B": (1, 3), "C": (2, 2)}, (4, 3), by={"B": 60})

    assert order(lg, "A", "B", "C") == ["A", "C", "B"]


def test_wins_among_the_clubs_still_level_are_counted_again_then_their_point_difference():
    lg = League()
    met_twice(lg, "A", "B", (81, 80), (80, 81))
    met_twice(lg, "A", "C", (100, 70), (70, 100))
    met_twice(lg, "A", "D", (100, 70), (70, 100))
    met_twice(lg, "B", "C", (80, 70), (90, 70))   # B -10 net, C +10
    met_twice(lg, "B", "D", (85, 80), (75, 70))   # level
    met_twice(lg, "C", "D", (80, 79), (90, 80))   # C -9, D +9
    # Among all four A is 6-0 and the rest 2-4; among B, C, D each is 2-2, so their difference
    # among the three decides: D +9, C +1, B -10 (counting A's games, B would be first).
    _level(lg, {"A": (6, 0), "B": (2, 4), "C": (2, 4), "D": (2, 4)}, (6, 4), by={"B": 40})

    assert order(lg, "A", "B", "C", "D") == ["A", "D", "C", "B"]


def test_two_clubs_left_level_inside_a_group_of_three_start_again_with_the_two_club_rule():
    lg = League()
    met_twice(lg, "P", "Q", (90, 80), (80, 90))   # P beats Q by 10 twice
    met_twice(lg, "R", "P", (86, 80), (80, 86))   # R beats P by 6 twice
    met_twice(lg, "Q", "R", (88, 80), (80, 88))   # Q beats R by 8 twice
    # Each 2-2 among them; difference among them P +8, Q -4, R -4. Q beat R twice.
    _level(lg, {"P": (2, 2), "Q": (2, 2), "R": (2, 2)}, (3, 2), by={"R": 50})

    assert order(lg, "P", "Q", "R", names={"Q": "Zeta"}) == ["P", "Q", "R"]


def test_three_clubs_level_among_themselves_go_by_overall_difference():
    lg = League()
    met_twice(lg, "A", "B", (90, 80), (90, 80))
    met_twice(lg, "A", "C", (90, 80), (90, 80))
    met_twice(lg, "B", "C", (90, 80), (90, 80))
    _level(lg, {"A": (2, 2), "B": (2, 2), "C": (2, 2)}, (3, 2), by={"A": 5, "B": 15, "C": 10})

    assert order(lg, "A", "B", "C") == ["B", "C", "A"]


def test_three_clubs_where_one_pair_has_met_once_go_by_overall_difference():
    lg = League()
    met_twice(lg, "A", "B", (80, 70), (70, 80))  # A 2-0 against B
    met_twice(lg, "A", "C", (80, 70), (70, 80))  # A 2-0 against C
    lg.play("B", "C", 80, 70)                    # B and C met once
    _level(lg, {"A": (4, 0), "B": (1, 2), "C": (0, 3)}, (4, 3), by={"C": 60, "B": 40})

    assert order(lg, "A", "B", "C") == ["C", "B", "A"]


def test_clubs_with_no_games_or_level_on_everything_go_by_short_name_ignoring_capitals():
    lg = League()
    assert [r["club"] for r in table(lg, {"X": "gamma", "Y": "alpha", "Z": "Beta"})["tables"]["all"]] == ["Y", "Z", "X"]

    lg = League()
    lg.win("A"), lg.win("B")
    assert order(lg, "A", "B", names={"A": "zeta", "B": "Alpha"}) == ["B", "A"]


def test_overtime_points_are_left_out_of_the_order_but_count_in_the_per_game_columns():
    lg = League()
    lg.play("A", lg._filler(), 85, 85, final=(95, 90))
    lg.win("C", by=2)

    # Level on wins, C goes first on the standings score (A's +0 without overtime against C's +2).
    assert order(lg, "A", "C") == ["C", "A"]
    rows = {r["club"]: r for r in table(lg)["tables"]["all"]}
    assert (rows["A"]["wins"], rows["A"]["losses"]) == (1, 0)
    # The per-game columns count every point, as the match and club pages do.
    assert (rows["A"]["points_for_avg"], rows["A"]["points_against_avg"], rows["A"]["diff_avg"]) == (95.0, 90.0, 5.0)


def test_only_played_regular_season_games_count():
    lg = League()
    lg.win("A", by=1)
    lg.play("B", "A", 90, 80, phase="PO")
    lg.play("B", "A", 90, 80, played=False)
    lg.win("B", by=20)

    rows = {r["club"]: r for r in table(lg)["tables"]["all"]}
    assert (rows["A"]["wins"], rows["A"]["losses"]) == (1, 0)
    assert (rows["B"]["wins"], rows["B"]["losses"]) == (1, 0)
    assert order(lg, "A", "B") == ["B", "A"]


# --- The numbers in each row ------------------------------------------------------------


def _six_games() -> League:
    lg = League()
    lg.play("A", "B", 90, 80)    # A W (home)
    lg.play("C", "A", 75, 70)    # A L (away)
    lg.play("A", "C", 85, 80)    # A W (home)
    lg.play("B", "A", 60, 100)   # A W (away)
    lg.play("A", "B", 70, 80)    # A L (home)
    lg.play("A", "C", 88, 80)    # A W (home)
    return lg


def rows(doc: dict, which: str) -> dict[str, dict]:
    return {r["club"]: r for r in doc["tables"][which]}


def test_an_overall_row_has_record_share_form_venue_records_per_game_points_and_streak():
    doc = table(_six_games(), extra=("D",))
    a = rows(doc, "all")["A"]

    assert list(a) == [
        "club", "position", "wins", "losses", "pct", "form", "home_record", "away_record",
        "points_for_avg", "points_against_avg", "diff_avg", "streak",
    ]
    assert a == {
        "club": "A", "position": 1, "wins": 4, "losses": 2, "pct": 0.667,
        "form": ["L", "W", "W", "L", "W"],
        "home_record": {"wins": 3, "losses": 1}, "away_record": {"wins": 1, "losses": 1},
        "points_for_avg": 83.8, "points_against_avg": 75.8, "diff_avg": 8.0,
        "streak": {"result": "W", "length": 1},
    }
    assert rows(doc, "all")["B"]["streak"] == {"result": "W", "length": 1}
    assert rows(doc, "all")["C"]["streak"] == {"result": "L", "length": 2}
    assert rows(doc, "all")["C"]["diff_avg"] == -2.7


def test_a_club_with_no_games_has_zeros_and_nulls_and_no_form():
    doc = table(_six_games(), extra=("D",))

    assert rows(doc, "all")["D"] == {
        "club": "D", "position": 4, "wins": 0, "losses": 0, "pct": None, "form": [],
        "home_record": {"wins": 0, "losses": 0}, "away_record": {"wins": 0, "losses": 0},
        "points_for_avg": None, "points_against_avg": None, "diff_avg": None, "streak": None,
    }
    for which in ("home", "away"):
        # .000 with no difference puts it ahead of the club that lost its only games there.
        assert rows(doc, which)["D"] == {"club": "D", "position": 3, "wins": 0, "losses": 0, "pct": None, "form": []}


def test_home_and_away_rows_count_only_those_games():
    doc = table(_six_games())

    assert rows(doc, "home")["A"] == {
        "club": "A", "position": 2, "wins": 3, "losses": 1, "pct": 0.75, "form": ["W", "W", "L", "W"],
    }
    assert rows(doc, "away")["A"] == {
        "club": "A", "position": 1, "wins": 1, "losses": 1, "pct": 0.5, "form": ["L", "W"],
    }
    # A and B are both 1-1 away: level, they share first place.
    assert [(r["club"], r["position"]) for r in doc["tables"]["away"]] == [("A", 1), ("B", 1), ("C", 3)]


def venue_order(lg: League, which: str, *clubs: str, names: dict[str, str] | None = None) -> list[str]:
    return [r["club"] for r in table(lg, names, extra=clubs)["tables"][which] if r["club"] in clubs]


def venue_places(lg: League, which: str, *clubs: str, names: dict[str, str] | None = None) -> list[tuple[int, str]]:
    return [(r["position"], r["club"]) for r in table(lg, names, extra=clubs)["tables"][which] if r["club"] in clubs]


def test_home_and_away_tables_go_by_win_share_and_level_clubs_share_a_place_by_short_name():
    # Efes and Valencia were both 5-3 at home after round 15: the league publishes no home-only
    # places, so a better point difference or more wins is no reason to put one above the other.
    lg = League()
    lg.win("X", by=5), lg.win("X", by=5)          # 2-0, +10
    lg.win("Y", by=20), lg.win("Y", by=20)        # 2-0, +40
    lg.win("Z", by=30)                            # 1-0, +30
    lg.win("P", by=5), lg.win("P", by=5), lg.lose("P", by=1)   # .667
    lg.win("Q", by=10), lg.lose("Q", by=50)                    # .500
    lg.lose("W", by=5)                            # 0-1, -5; N has no home game (.000, 0)
    assert venue_places(lg, "home", "X", "Y", "Z", "P", "Q", "W", "N") == [
        (1, "X"), (1, "Y"), (1, "Z"), (4, "P"), (5, "Q"), (6, "N"), (6, "W"),
    ]

    lg = League()
    lg.win("P", by=5), lg.win("P", by=5)          # 2-0, +10
    lg.win("Q", by=10), lg.lose("Q", by=1)        # .500
    lg.win("R", by=1), lg.lose("R", by=30)        # .500
    assert venue_places(lg, "home", "P", "Q", "R", names={"Q": "zeta", "R": "Alpha"}) == [(1, "P"), (2, "R"), (2, "Q")]

    lg = League()
    lg.play(lg._filler(), "A", 70, 80), lg.play(lg._filler(), "A", 70, 71)   # away 2-0, +11
    lg.play(lg._filler(), "B", 70, 90), lg.play(lg._filler(), "B", 80, 70)   # away 1-1
    assert venue_places(lg, "away", "A", "B") == [(1, "A"), (2, "B")]


def test_the_round_label_is_the_highest_round_with_a_played_regular_season_game():
    lg = League()
    assert table(lg, extra=("A",))["after_round"] is None

    lg.play("A", "B", 80, 70, rnd=3)
    lg.play("A", "B", 80, 70, rnd=5, played=False)
    lg.play("A", "B", 80, 70, rnd=9, phase="PO")
    lg.play("B", "A", 80, 70, rnd=2)
    assert table(lg)["after_round"] == 3
    assert list(table(lg)) == ["after_round", "tables"]
    assert list(table(lg)["tables"]) == ["all", "home", "away"]


def test_a_form_never_holds_more_than_five_games_and_ends_with_the_latest():
    lg = League()
    for by in (5, 5, 5, -5, 5, 5, -5):
        (lg.win if by > 0 else lg.lose)("A", by=abs(by))

    a = rows(table(lg), "all")["A"]
    assert a["form"] == ["W", "L", "W", "W", "L"]
    assert a["streak"] == {"result": "L", "length": 1}
