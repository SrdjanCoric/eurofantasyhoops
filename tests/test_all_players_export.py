"""``all-players.json``: one row per player who has played this season, with his season numbers.

The rules are first tested on the builder with real ``gamelog.Line`` objects, fantasy values as the
fantasy join gives them, and rows shaped as ``players.json``, ``games.json`` and ``injuries.json``
hold them. The command is then run on the captured season feed through the package's own readers,
as in ``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json
import statistics

import jsonschema
import pytest

import test_site_data
from elfantasy import all_players, gamelog
from elfantasy.fantasy_join import FantasyValues
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_injuries import sources  # noqa: F401  (fixture)
from test_site_data_value_board import ABASS, BALDWIN, LONATI, with_prices
from test_standings import SEASON_FEED

#: The fantasy analysis view's fields; each may be null.
ANALYSIS = ["minutes_last3", "starts_last3", "last3_change", "ceiling", "price_difference", "hit_rate_1x", "hit_rate_1_5x"]

SCHEMA = json.loads((test_site_data.SCHEMAS / "all-players.schema.json").read_text(encoding="utf-8"))

FIELDS = [
    "code", "position", "club", "fantasy_id", "credits", "ownership_pct", "games", "starts", "fantasy_points",
    "last3", "last5", "points_per_credit", "last5_per_credit", "fantasy_points_per_30", "minutes", "pir", "points", "rebounds", "off_rebounds",
    "def_rebounds", "assists", "steals", "blocks", "turnovers", "fouls", "fouls_drawn",
    "points_per_shot", "two_made", "two_attempted", "two_pct", "three_made", "three_attempted",
    "three_pct", "ft_made", "ft_attempted", "ft_pct", "true_shooting_pct", "effective_fg_pct",
    "next_tipoff", "status", "consistency", "small_sample", "role", "usage_pct", "minutes_last3",
    "starts_last3", "last3_change", "ceiling", "price_difference", "hit_rate_1x", "hit_rate_1_5x",
    "min_pir", "max_pir", "pir_spread", "above_average_pct",
]

#: The stat fields a recent-games block holds besides games and starts, as the season row names them.
WINDOW_STATS = [
    "fantasy_points", "points_per_credit", "fantasy_points_per_30", "minutes", "pir", "points", "rebounds",
    "off_rebounds", "def_rebounds", "assists", "steals", "blocks", "turnovers", "fouls", "fouls_drawn",
    "points_per_shot", "two_made", "two_attempted", "two_pct", "three_made", "three_attempted", "three_pct",
    "ft_made", "ft_attempted", "ft_pct", "true_shooting_pct", "effective_fg_pct",
]

#: The PIR consistency fields, the player page's Consistency card numbers.
CONSISTENCY = ["min_pir", "max_pir", "pir_spread", "above_average_pct"]


# --- The builder ----------------------------------------------------------------------------


def line(code: str, game: int, *, club: str = "MAD", minutes: float = 20.0, pir: float = 10.0,
         won: bool = False, **numbers: float) -> gamelog.Line:
    base = gamelog.Line(
        player_code=code, player_name=code, team_code=club, game_code=game, round_number=game,
        opponent="BAR", home=True, won=won, started=False, minutes=minutes, pir=pir, points=0.0,
        rebounds=0.0, assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0,
        fouls_committed=0.0,
    )
    return dataclasses.replace(base, **numbers)


def player(code: str, *, name: str | None = None, club: str = "MAD", position: str | None = "Guard",
           fantasy_id: int | None = 1) -> dict:
    """A row as ``players.json`` holds it."""
    return {"code": code, "slug": code.lower(), "fantasy_id": fantasy_id, "name": name or code,
            "surname": name or code, "club": club, "position": position, "shirt_number": None,
            "photo_file": None}


def game(code: int, date: str | None, *, home: str = "MAD", away: str = "BAR", played: bool = True) -> dict:
    """A row as ``games.json`` holds it."""
    return {"id": f"E2026-{code}", "season": "E2026", "game_code": code, "round": code, "phase": "RS",
            "date": date, "home": home, "away": away, "played": played,
            "home_score": 80 if played else None, "away_score": 70 if played else None}


def played_games(*codes: int) -> list[dict]:
    """Played games ``codes``, a day apart, in code order."""
    return [game(c, f"2026-10-{c:02d}T18:00:00Z") for c in codes]


def injury(code: str, status: str) -> dict:
    return {"player_code": code, "club": "MAD", "status": status}


#: The box-score numbers usage reads from a club's official totals.
ATTACK_FIELDS = ("two_points_attempted", "three_points_attempted", "free_throws_attempted", "turnovers")


def totals_of(lines, team_turnovers: dict | None = None) -> list[gamelog.TeamTotal]:
    """Each club's official totals of each game: its players' numbers added up, plus the turnovers
    ``team_turnovers`` credits to the team by ``(game, club)``."""
    sums: dict = {}
    for l in lines:
        key = (l.game_code, l.team_code)
        sums.setdefault(key, dict.fromkeys(ATTACK_FIELDS, 0.0))
        for name in ATTACK_FIELDS:
            sums[key][name] += getattr(l, name)
    for key, extra in (team_turnovers or {}).items():
        sums[key]["turnovers"] += extra
    return [test_site_data.total(club, game, **numbers) for (game, club), numbers in sums.items()]


def build(lines, players, games=None, fantasy=None, injuries=None, team_totals=None) -> dict:
    games = games if games is not None else played_games(*sorted({l.game_code for l in lines}))
    fantasy = fantasy if fantasy is not None else {}
    team_totals = totals_of(lines) if team_totals is None else team_totals
    return all_players.build(list(lines), players, games, fantasy, {"entries": injuries or []}, team_totals)


def row(doc: dict, code: str) -> dict:
    return next(r for r in doc["players"] if r["code"] == code)


def test_a_row_carries_every_field_in_the_stated_order():
    doc = build([line("A", 1)], [player("A")])

    assert list(doc) == ["players"]
    assert list(doc["players"][0]) == FIELDS


def test_only_players_with_a_game_played_get_a_row_and_each_gets_one():
    lines = [
        line("A", 1), line("A", 2),
        line("B", 1, minutes=0.0),  # in the squad, did not play
        line("C", 1),  # no row in players.json: no identity entry
    ]
    doc = build(lines, [player("A"), player("B"), player("D")])

    assert [r["code"] for r in doc["players"]] == ["A"]


def test_per_game_averages_are_totals_over_games_played_and_unrounded():
    numbers = dict(points=10.0, rebounds=5.0, offensive_rebounds=2.0, defensive_rebounds=3.0, assists=4.0,
                   steals=1.0, blocks=2.0, turnovers=3.0, fouls_committed=4.0, fouls_drawn=5.0,
                   two_points_made=3.0, two_points_attempted=6.0, three_points_made=1.0,
                   three_points_attempted=4.0, free_throws_made=1.0, free_throws_attempted=2.0)
    lines = [
        line("A", 1, minutes=20.0, pir=12.0, **numbers),
        line("A", 2, minutes=21.0, pir=13.0, **{k: v + 1 for k, v in numbers.items()}),
        line("A", 3, minutes=0.0, pir=-1.0, points=9.0),  # did not play: not counted
        line("A", 4, minutes=24.0, pir=14.0, **{k: v + 2 for k, v in numbers.items()}),
    ]
    r = row(build(lines, [player("A")]), "A")

    assert r["games"] == 3
    assert r["minutes"] == pytest.approx(65 / 3)
    assert r["pir"] == pytest.approx(13.0)
    assert (r["points"], r["rebounds"], r["off_rebounds"], r["def_rebounds"]) == (11.0, 6.0, 3.0, 4.0)
    assert (r["assists"], r["steals"], r["blocks"], r["turnovers"]) == (5.0, 2.0, 3.0, 4.0)
    assert (r["fouls"], r["fouls_drawn"]) == (5.0, 6.0)
    assert (r["two_made"], r["two_attempted"], r["three_made"], r["three_attempted"]) == (4.0, 7.0, 2.0, 5.0)
    assert (r["ft_made"], r["ft_attempted"]) == (2.0, 3.0)


def test_shooting_figures_come_from_season_totals():
    lines = [
        line("A", 1, points=13.0, two_points_made=3.0, two_points_attempted=7.0, three_points_made=2.0,
             three_points_attempted=3.0, free_throws_made=1.0, free_throws_attempted=2.0),
        line("A", 2, points=8.0, two_points_made=1.0, two_points_attempted=1.0, three_points_made=1.0,
             three_points_attempted=4.0, free_throws_made=3.0, free_throws_attempted=4.0),
    ]
    r = row(build(lines, [player("A")]), "A")

    # Totals: 2PM 4/8, 3PM 3/7, FT 4/6, points 21.
    assert r["points_per_shot"] == pytest.approx((2 * 4 + 3 * 3) / 15)
    assert r["two_pct"] == pytest.approx(50.0)
    assert r["three_pct"] == pytest.approx(100 * 3 / 7)
    assert r["ft_pct"] == pytest.approx(100 * 4 / 6)
    assert r["true_shooting_pct"] == pytest.approx(100 * 21 / (2 * (15 + 0.44 * 6)))
    assert r["effective_fg_pct"] == pytest.approx(100 * (4 + 1.5 * 3) / 15)


def test_with_no_shot_of_a_kind_tried_its_figures_are_null_not_zero():
    # Abdu Kone: 4 seconds on court, no shot at all.
    r = row(build([line("A", 1, points=0.0)], [player("A")]), "A")

    assert (r["points_per_shot"], r["two_pct"], r["three_pct"], r["ft_pct"]) == (None, None, None, None)
    assert (r["true_shooting_pct"], r["effective_fg_pct"]) == (None, None)


def test_a_kind_of_shot_never_tried_has_no_percentage_while_the_others_do():
    # Aliou Diarra: twos and free throws, never a three.
    lines = [line("A", 1, two_points_made=5.0, two_points_attempted=8.0, free_throws_made=1.0,
                  free_throws_attempted=2.0, points=11.0)]
    r = row(build(lines, [player("A")]), "A")

    assert r["three_pct"] is None
    assert r["two_pct"] == pytest.approx(62.5) and r["ft_pct"] == pytest.approx(50.0)
    assert r["effective_fg_pct"] == pytest.approx(62.5) and r["points_per_shot"] == pytest.approx(1.25)


def test_fantasy_points_add_a_tenth_of_pir_in_a_win():
    lines = [line("A", 1, pir=10.0, won=True), line("A", 2, pir=-10.0, won=True), line("A", 3, pir=6.0)]
    r = row(build(lines, [player("A")]), "A")

    assert r["fantasy_points"] == pytest.approx((11.0 - 9.0 + 6.0) / 3)


def test_last_3_and_last_5_are_his_latest_games_by_tip_off_then_game_code():
    # Game 7 was postponed and played last; games 8 and 9 tipped off at the same moment.
    games = [
        game(7, "2026-11-20T18:00:00Z"), game(1, "2026-10-01T18:00:00Z"), game(2, "2026-10-08T18:00:00Z"),
        game(3, "2026-10-15T18:00:00Z"), game(4, "2026-10-22T18:00:00Z"), game(5, "2026-10-29T18:00:00Z"),
        game(9, "2026-11-05T18:00:00Z"), game(8, "2026-11-05T18:00:00Z"),
    ]
    pir = {1: 1.0, 2: 2.0, 3: 3.0, 4: 4.0, 5: 5.0, 8: 8.0, 9: 9.0, 7: 70.0}
    lines = [line("A", code, pir=value) for code, value in pir.items()]
    r = row(build(lines, [player("A")], games), "A")

    assert r["last3"] == pytest.approx((8.0 + 9.0 + 70.0) / 3)
    assert r["last5"] == pytest.approx((4.0 + 5.0 + 8.0 + 9.0 + 70.0) / 5)


def test_with_fewer_games_last_3_and_last_5_are_the_mean_of_the_games_he_has():
    r = row(build([line("A", 1, pir=12.0)], [player("A")]), "A")

    assert (r["games"], r["fantasy_points"], r["last3"], r["last5"]) == (1, 12.0, 12.0, 12.0)


def test_starts_count_the_games_he_started_this_season():
    lines = [line("A", c, started=c in (1, 3, 4)) for c in range(1, 6)]

    assert row(build(lines, [player("A")]), "A")["starts"] == 3


def test_the_recent_blocks_are_the_season_rules_over_his_last_5_and_last_3_games():
    # Games 1 to 4 are quiet; 5 to 9 have a bit of everything; the last three tipped off in code order.
    lines = [line("A", c, minutes=10.0, pir=2.0) for c in range(1, 5)] + [
        line("A", c, minutes=30.0, pir=float(c), won=c == 9, started=c >= 8, points=float(c), rebounds=4.0,
             offensive_rebounds=1.0, defensive_rebounds=3.0, assists=2.0, steals=1.0, blocks=0.0,
             turnovers=1.0, fouls_committed=2.0, fouls_drawn=3.0, two_points_made=2.0, two_points_attempted=4.0,
             three_points_made=1.0, three_points_attempted=3.0, free_throws_made=1.0, free_throws_attempted=2.0)
        for c in range(5, 10)
    ]
    r = row(build(lines, [player("A")], fantasy={"A": FantasyValues(fantasy_id=1, price=10.0, owned=1.0)}), "A")

    w5, w3 = r["window5"], r["window3"]
    assert list(w5) == ["games", "starts", *WINDOW_STATS] and list(w3) == list(w5)
    assert (w5["games"], w5["starts"], w3["games"], w3["starts"]) == (5, 2, 3, 2)
    # PIR 5 to 9, with a tenth of game 9's PIR added for the win.
    assert w5["fantasy_points"] == pytest.approx(round((5 + 6 + 7 + 8 + 9.9) / 5, 1))
    assert w3["fantasy_points"] == pytest.approx(round((7 + 8 + 9.9) / 3, 1))
    assert w5["points_per_credit"] == pytest.approx(round(35.9 / 5 / 10.0, 2))
    assert (w5["minutes"], w5["rebounds"], w5["fouls_drawn"], w5["pir"]) == (30, 4, 3, 7)
    assert w5["two_pct"] == 50 and w5["three_pct"] == pytest.approx(33.3) and w5["ft_pct"] == 50
    assert w5["points_per_shot"] == pytest.approx(1.0)
    assert w5["effective_fg_pct"] == pytest.approx(round(100 * 3.5 / 7, 1))
    # Nine games, past the small sample: per 30 minutes is shown, over these games' minutes.
    assert w3["fantasy_points_per_30"] == pytest.approx(round(24.9 / 90 * 30, 1))


def test_block_numbers_are_rounded_half_away_from_zero_as_the_site_writes_them():
    # 12.25 and -0.25 are exact halves; 1.005 is just under one in floats, as toFixed reads it.
    assert all_players._shown(12.25, 1) == 12.3
    assert all_players._shown(-0.25, 1) == -0.3
    assert all_players._shown(1.005, 2) == 1.0
    assert all_players._shown(-0.04, 1) == 0 and str(all_players._shown(-0.04, 1)) == "0"
    assert isinstance(all_players._shown(4.0, 1), int) and all_players._shown(None, 1) is None


def test_a_block_is_left_out_while_it_would_equal_the_season():
    three = build([line("A", c) for c in (1, 2, 3)], [player("A")])
    four = build([line("A", c) for c in (1, 2, 3, 4)], [player("A")])
    six = build([line("A", c) for c in range(1, 7)], [player("A")])

    assert "window5" not in row(three, "A") and "window3" not in row(three, "A")
    assert "window5" not in row(four, "A") and row(four, "A")["window3"]["games"] == 3
    assert row(six, "A")["window5"]["games"] == 5


def test_a_block_keeps_nulls_where_the_season_rules_give_none():
    # Six games, a small sample: no per 30 minutes; no credits: no ratio; no shot tried: no percentage.
    r = row(build([line("A", c) for c in range(1, 7)], [player("A")]), "A")

    for name in ("fantasy_points_per_30", "points_per_credit", "two_pct", "three_pct", "ft_pct", "points_per_shot",
                 "true_shooting_pct", "effective_fg_pct"):
        assert r["window5"][name] is None and r["window3"][name] is None


def test_credits_ownership_and_points_per_credit_come_from_the_fantasy_values():
    lines = [line("A", 1, pir=12.0), line("A", 2, pir=13.0)]
    fantasy = {"A": FantasyValues(fantasy_id=77, price=10.0, owned=12.5)}
    r = row(build(lines, [player("A", fantasy_id=77)], fantasy=fantasy), "A")

    assert (r["fantasy_id"], r["credits"], r["ownership_pct"]) == (77, 10.0, 12.5)
    assert r["points_per_credit"] == pytest.approx(1.25)


@pytest.mark.parametrize(
    "fantasy_id, values",
    [
        (None, FantasyValues()),  # no fantasy id
        (77, FantasyValues(fantasy_id=77)),  # a fantasy id with no price row
    ],
)
def test_with_no_fantasy_id_or_no_price_row_credits_ownership_and_ratio_are_null(fantasy_id, values):
    doc = build([line("A", 1)], [player("A", fantasy_id=fantasy_id)], fantasy={"A": values})
    r = row(doc, "A")

    assert r["fantasy_id"] == fantasy_id
    assert (r["credits"], r["ownership_pct"], r["points_per_credit"]) == (None, None, None)
    assert r["games"] == 1


def test_a_price_of_zero_gives_no_ratio():
    r = row(build([line("A", 1)], [player("A")], fantasy={"A": FantasyValues(fantasy_id=1, price=0.0, owned=0.0)}), "A")

    assert (r["credits"], r["ownership_pct"], r["points_per_credit"]) == (0.0, 0.0, None)


# --- Value on recent form --------------------------------------------------------------------


def test_last_5_per_credit_is_his_last_5_average_over_current_credits():
    # Six games: the first (PIR 100) falls out of his last five, which average 10.
    lines = [line("A", 1, pir=100.0)] + [line("A", g, pir=float(g * 2)) for g in range(2, 7)]
    r = row(build(lines, [player("A")], fantasy={"A": FantasyValues(fantasy_id=1, price=8.0)}), "A")

    assert r["last5"] == pytest.approx(8.0)
    assert r["last5_per_credit"] == pytest.approx(1.0)


def test_with_fewer_than_5_games_last_5_per_credit_uses_the_games_he_has():
    lines = [line("A", 1, pir=12.0), line("A", 2, pir=6.0)]
    r = row(build(lines, [player("A")], fantasy={"A": FantasyValues(fantasy_id=1, price=4.5)}), "A")

    assert r["last5_per_credit"] == pytest.approx(2.0)


@pytest.mark.parametrize("values", [FantasyValues(), FantasyValues(fantasy_id=1), FantasyValues(fantasy_id=1, price=0.0)])
def test_with_no_credits_or_credits_0_last_5_per_credit_is_null(values):
    r = row(build([line("A", g) for g in range(1, 10)], [player("A")], fantasy={"A": values}), "A")

    assert r["last5_per_credit"] is None
    assert r["fantasy_points_per_30"] == pytest.approx(15.0)


def test_fantasy_points_per_30_is_season_fantasy_points_over_season_minutes_times_30():
    # Eight games: a win at PIR 20 in 40 minutes (22 fantasy points), seven losses at PIR 10 in 20.
    lines = [line("A", 1, pir=20.0, won=True, minutes=40.0)] + [line("A", g, pir=10.0, minutes=20.0) for g in range(2, 9)]
    # A game he was not on court for counts for neither.
    lines.append(line("A", 9, pir=30.0, minutes=0.0))
    r = row(build(lines, [player("A")]), "A")

    # (22 + 7 * 10) / (40 + 7 * 20) * 30 = 92 / 180 * 30
    assert r["fantasy_points_per_30"] == pytest.approx(92 / 180 * 30)
    assert r["last5_per_credit"] is None


def test_below_8_games_fantasy_points_per_30_is_null():
    r = row(build([line("A", g) for g in range(1, 8)], [player("A")], fantasy={"A": FantasyValues(fantasy_id=1, price=5.0)}), "A")

    assert r["games"] == 7
    assert r["fantasy_points_per_30"] is None
    assert r["last5_per_credit"] == pytest.approx(2.0)


@pytest.mark.parametrize("position, letter", [("Guard", "G"), ("Forward", "F"), ("Center", "C"), (None, None)])
def test_the_position_is_the_first_letter_of_players_json_position(position, letter):
    assert row(build([line("A", 1)], [player("A", position=position)]), "A")["position"] == letter


def test_a_player_who_changed_club_has_one_row_with_all_his_games_and_his_current_club():
    lines = [line("A", 1, club="BAR", pir=4.0), line("A", 2, club="BAR", pir=6.0), line("A", 3, club="MAD", pir=20.0)]
    doc = build(lines, [player("A", club="MAD")])

    assert len(doc["players"]) == 1
    assert (row(doc, "A")["club"], row(doc, "A")["games"]) == ("MAD", 3)
    assert row(doc, "A")["fantasy_points"] == pytest.approx(10.0)


def test_rows_are_by_fantasy_points_high_to_low_then_name_ignoring_capitals_and_accents():
    lines = [line("A", 1, pir=10.0), line("B", 1, pir=12.0), line("C", 1, pir=10.0), line("D", 1, pir=10.0)]
    players = [player("A", name="Zoran"), player("B", name="Bob"), player("C", name="émile"), player("D", name="Dario")]

    assert [r["code"] for r in build(lines, players)["players"]] == ["B", "D", "C", "A"]


def test_the_next_tip_off_is_his_clubs_earliest_unplayed_game_with_a_known_time():
    games = played_games(1) + [
        game(30, "2026-12-12T19:00:00Z", home="BAR", away="MAD", played=False),
        game(20, "2026-12-04T19:45:00Z", home="MAD", away="PAN", played=False),
        game(40, None, home="MAD", away="OLY", played=False),
        game(10, "2026-12-01T19:45:00Z", home="PAN", away="OLY", played=False),
    ]
    lines = [line("A", 1, club="MAD"), line("B", 1, club="MAD")]
    players = [player("A", club="MAD"), player("B", club="BAR"), player("C", club="OLY")]
    doc = build(lines, players, games)

    assert row(doc, "A")["next_tipoff"] == "2026-12-04T19:45:00Z"
    assert row(doc, "B")["next_tipoff"] == "2026-12-12T19:00:00Z"


@pytest.mark.parametrize(
    "unplayed",
    [
        [],  # no game left
        [game(40, None, home="MAD", away="OLY", played=False)],  # its only game left has no time
    ],
)
def test_with_no_unplayed_game_with_a_known_time_the_next_tip_off_is_null(unplayed):
    doc = build([line("A", 1)], [player("A")], played_games(1) + unplayed)

    assert row(doc, "A")["next_tipoff"] is None


@pytest.mark.parametrize(
    "status, shown",
    [("out", "out"), ("doubtful", "doubtful"), ("gtd", None), ("expected", None), ("not_in_squad", None), ("unknown", None)],
)
def test_the_status_is_out_or_doubtful_from_the_injury_list_and_null_otherwise(status, shown):
    lines = [line("A", 1), line("B", 1)]
    doc = build(lines, [player("A"), player("B")], injuries=[injury("A", status)])

    assert row(doc, "A")["status"] == shown
    assert row(doc, "B")["status"] is None


def test_min_max_spread_and_above_average_come_from_his_pir_in_games_played():
    pirs = [10.0, -2.0, 36.0, 14.0, 20.0, 8.0]
    lines = [line("A", g + 1, pir=p) for g, p in enumerate(pirs)] + [line("A", 7, minutes=0.0, pir=-30.0)]

    r = row(build(lines, [player("A")]), "A")

    assert (r["min_pir"], r["max_pir"]) == (-2.0, 36.0)
    assert r["pir_spread"] == pytest.approx(statistics.pstdev(pirs))
    # The season average PIR is 14.33: 36 and 20 are strictly above it.
    assert r["above_average_pct"] == pytest.approx(100 * 2 / 6)


def test_with_fewer_than_5_games_spread_and_above_average_are_null_but_min_and_max_are_given():
    r = row(build([line("A", g + 1, pir=p) for g, p in enumerate([7.0, 3.0, 12.0, 5.0])], [player("A")]), "A")

    assert [r[k] for k in CONSISTENCY] == [3.0, 12.0, None, None]


def test_the_built_file_passes_its_schema_with_nulls_where_data_is_missing():
    lines = [line("A", 1), line("B", 1)]
    players = [player("A", position=None, fantasy_id=None), player("B")]
    fantasy = {"A": FantasyValues(), "B": FantasyValues(fantasy_id=1, price=8.5, owned=3.2)}
    games = played_games(1) + [game(2, "2026-12-04T19:45:00Z", played=False)]

    doc = build(lines, players, games, fantasy, [injury("B", "doubtful")])

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)


# --- The schema -----------------------------------------------------------------------------


def _full_doc() -> dict:
    r = {name: 1.5 for name in FIELDS}
    r.update(code="011187", position="G", club="MAD", fantasy_id=3917, games=4,
             next_tipoff="2026-12-04T19:45:00Z", status="out", consistency="safe", small_sample=True,
             role="creator", usage_pct=21.5, starts_last3=2, starts=3)
    block = {name: 1.5 for name in WINDOW_STATS}
    r.update(window5={**block, "games": 5, "starts": 3}, window3={**block, "games": 3, "starts": 2})
    return {"players": [r]}


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda d: d.update(extra=1), "$"),
        (lambda d: d.pop("players"), "$"),
        (lambda d: d["players"][0].update(extra=1), "$.players[0]"),
        (lambda d: d["players"][0].pop("status"), "$.players[0]"),
        (lambda d: d["players"][0].update(code=""), "$.players[0].code"),
        (lambda d: d["players"][0].update(position="Guard"), "$.players[0].position"),
        (lambda d: d["players"][0].update(club=None), "$.players[0].club"),
        (lambda d: d["players"][0].update(fantasy_id="3917"), "$.players[0].fantasy_id"),
        (lambda d: d["players"][0].update(credits=-1), "$.players[0].credits"),
        (lambda d: d["players"][0].update(ownership_pct=101), "$.players[0].ownership_pct"),
        (lambda d: d["players"][0].update(games=0), "$.players[0].games"),
        (lambda d: d["players"][0].update(games=2.5), "$.players[0].games"),
        (lambda d: d["players"][0].update(fantasy_points="12.5"), "$.players[0].fantasy_points"),
        (lambda d: d["players"][0].update(two_pct="50"), "$.players[0].two_pct"),
        (lambda d: d["players"][0].pop("last5_per_credit"), "$.players[0]"),
        (lambda d: d["players"][0].update(last5_per_credit="1.5"), "$.players[0].last5_per_credit"),
        (lambda d: d["players"][0].pop("fantasy_points_per_30"), "$.players[0]"),
        (lambda d: d["players"][0].update(fantasy_points_per_30="1.5"), "$.players[0].fantasy_points_per_30"),
        (lambda d: d["players"][0].update(next_tipoff="2026-12-04 19:45"), "$.players[0].next_tipoff"),
        (lambda d: d["players"][0].update(status="gtd"), "$.players[0].status"),
        (lambda d: d["players"][0].pop("consistency"), "$.players[0]"),
        (lambda d: d["players"][0].update(consistency=None), "$.players[0].consistency"),
        (lambda d: d["players"][0].update(consistency="SAFE"), "$.players[0].consistency"),
        (lambda d: d["players"][0].update(small_sample=None), "$.players[0].small_sample"),
        (lambda d: d["players"][0].update(small_sample=1), "$.players[0].small_sample"),
        (lambda d: d["players"][0].pop("role"), "$.players[0]"),
        (lambda d: d["players"][0].update(role="Creator"), "$.players[0].role"),
        (lambda d: d["players"][0].update(role=""), "$.players[0].role"),
        (lambda d: d["players"][0].pop("usage_pct"), "$.players[0]"),
        (lambda d: d["players"][0].update(usage_pct="21.5"), "$.players[0].usage_pct"),
        (lambda d: d["players"][0].update(usage_pct=-1), "$.players[0].usage_pct"),
        *[(lambda d, f=f: d["players"][0].pop(f), "$.players[0]") for f in ANALYSIS],
        *[(lambda d, f=f: d["players"][0].update({f: "1.5"}), f"$.players[0].{f}") for f in ANALYSIS],
        (lambda d: d["players"][0].update(minutes_last3=-1), "$.players[0].minutes_last3"),
        (lambda d: d["players"][0].update(starts_last3=4), "$.players[0].starts_last3"),
        (lambda d: d["players"][0].update(starts_last3=-1), "$.players[0].starts_last3"),
        (lambda d: d["players"][0].update(starts_last3=1.5), "$.players[0].starts_last3"),
        (lambda d: d["players"][0].update(hit_rate_1x=101), "$.players[0].hit_rate_1x"),
        (lambda d: d["players"][0].update(hit_rate_1x=-1), "$.players[0].hit_rate_1x"),
        (lambda d: d["players"][0].update(hit_rate_1_5x=101), "$.players[0].hit_rate_1_5x"),
        (lambda d: d["players"][0].update(hit_rate_1_5x=-1), "$.players[0].hit_rate_1_5x"),
        *[(lambda d, f=f: d["players"][0].pop(f), "$.players[0]") for f in CONSISTENCY],
        *[(lambda d, f=f: d["players"][0].update({f: "1.5"}), f"$.players[0].{f}") for f in CONSISTENCY],
        (lambda d: d["players"][0].update(min_pir=None), "$.players[0].min_pir"),
        (lambda d: d["players"][0].update(max_pir=None), "$.players[0].max_pir"),
        (lambda d: d["players"][0].update(pir_spread=-1), "$.players[0].pir_spread"),
        (lambda d: d["players"][0].update(above_average_pct=101), "$.players[0].above_average_pct"),
        (lambda d: d["players"][0].update(above_average_pct=-1), "$.players[0].above_average_pct"),
        (lambda d: d["players"][0].pop("starts"), "$.players[0]"),
        (lambda d: d["players"][0].update(starts=-1), "$.players[0].starts"),
        (lambda d: d["players"][0].update(starts=1.5), "$.players[0].starts"),
        (lambda d: d["players"][0].update(window5=None), "$.players[0].window5"),
        (lambda d: d["players"][0]["window5"].update(extra=1), "$.players[0].window5"),
        (lambda d: d["players"][0]["window3"].pop("games"), "$.players[0].window3"),
        (lambda d: d["players"][0]["window3"].pop("starts"), "$.players[0].window3"),
        (lambda d: d["players"][0]["window3"].pop("pir"), "$.players[0].window3"),
        (lambda d: d["players"][0]["window5"].update(games=0), "$.players[0].window5.games"),
        (lambda d: d["players"][0]["window5"].update(starts=-1), "$.players[0].window5.starts"),
        (lambda d: d["players"][0]["window5"].update(two_pct="50"), "$.players[0].window5.two_pct"),
    ],
)
def test_the_all_players_schema_is_strict(edit, where):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert errors and {e.json_path for e in errors} == {where}


def test_the_schema_allows_null_where_data_can_be_missing():
    doc = _full_doc()
    doc["players"][0].update(position=None, fantasy_id=None, credits=None, ownership_pct=None,
                             points_per_credit=None, last5_per_credit=None, fantasy_points_per_30=None,
                             next_tipoff=None, status=None, role=None,
                             usage_pct=None, pir_spread=None, above_average_pct=None, **{f: None for f in ANALYSIS})
    doc["players"][0]["window5"].update({f: None for f in WINDOW_STATS})

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)


def test_the_schema_allows_a_row_without_its_recent_games_blocks():
    doc = _full_doc()
    del doc["players"][0]["window5"], doc["players"][0]["window3"]

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)


# --- The command ----------------------------------------------------------------------------


def played(code: str, name: str, club: str, rnd: int, **numbers: float) -> gamelog.Line:
    return dataclasses.replace(test_site_data.line(code, name, club, 1000 + rnd, rnd), **numbers)


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_writes_all_players_that_passes_the_schema_and_changes_no_tracked_file(
    season, monkeypatch, tmp_path
):
    season.lines = (
        [played(ABASS, "ABASS, AWUDU", "VIR", r, pir=8.0) for r in range(1, 4)]
        + [played(LONATI, "LONATI, ACHILLE", "VIR", 1, pir=20.0)]
        + [played(BALDWIN, "BALDWIN, KAMAR", "TEL", 1, minutes=0.0)]
    )
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 4.0})
    before = snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert snapshot(test_site_data.REPO) == before
    doc = test_site_data.read(tmp_path / "out", "all-players")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert [r["code"] for r in doc["players"]] == [LONATI, ABASS]
    players = {p["code"]: p for p in test_site_data.read(tmp_path / "out", "players")["players"]}
    abass = row(doc, ABASS)
    assert (abass["club"], abass["fantasy_id"]) == (players[ABASS]["club"], players[ABASS]["fantasy_id"])
    assert (abass["credits"], abass["fantasy_points"], abass["points_per_credit"]) == (4.0, pytest.approx(8.8), pytest.approx(2.2))
    # Priced through the identity file, but with no fantasy row: listed with no price.
    assert (row(doc, LONATI)["credits"], row(doc, LONATI)["points_per_credit"]) == (None, None)


def test_the_next_tip_off_is_read_from_the_exported_games(season, tmp_path):
    season.lines = [played(ABASS, "ABASS, AWUDU", "VIR", 1)]

    assert test_site_data.run(tmp_path / "out") == 0

    games = test_site_data.read(tmp_path / "out", "games")["games"]
    club = row(test_site_data.read(tmp_path / "out", "all-players"), ABASS)["club"]
    upcoming = sorted(g["date"] for g in games if not g["played"] and g["date"] and club in (g["home"], g["away"]))
    assert upcoming, "the sample season should leave the club a game to play"
    assert row(test_site_data.read(tmp_path / "out", "all-players"), ABASS)["next_tipoff"] == upcoming[0]


def test_the_status_matches_the_exported_injury_list(league, sources, tmp_path, capsys):  # noqa: F811
    assert test_site_data.run(tmp_path / "first") == 0
    entries = test_site_data.read(tmp_path / "first", "injuries")["entries"]
    clubs = {p["code"]: p["club"] for p in test_site_data.read(tmp_path / "first", "players")["players"]}
    listed = {e["player_code"]: e["status"] for e in entries}
    assert {"out", "doubtful"} & set(listed.values()), "the report should list someone out or doubtful"
    league.lines = [played(code, code, clubs[code], 1) for code in listed]

    assert test_site_data.run(tmp_path / "out") == 0

    doc = test_site_data.read(tmp_path / "out", "all-players")
    assert {r["code"]: r["status"] for r in doc["players"]} == {
        code: (status if status in ("out", "doubtful") else None) for code, status in listed.items()
    }


def test_all_players_that_breaks_its_schema_is_refused_and_nothing_is_written(season, monkeypatch, tmp_path, capsys):
    real = all_players.build

    def broken(*args, **kwargs):
        doc = real(*args, **kwargs)
        # Still a list of rows, so the per-player files built from it can be built too.
        doc["players"] = [{"code": "none"}]
        return doc

    monkeypatch.setattr(all_players, "build", broken)

    said = test_site_data.refused(tmp_path / "out", capsys)

    assert "all-players.json $.players" in said


def test_the_committed_sample_names_sample_players_and_clubs_in_the_default_order():
    sample = test_site_data.REPO / "web" / "sample-data"
    committed = json.loads((sample / "all-players.json").read_text(encoding="utf-8"))
    players = {p["code"]: p for p in json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]}

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    rows = committed["players"]
    assert len(rows) > 200
    assert all(r["code"] in players and r["club"] == players[r["code"]]["club"] for r in rows)
    assert [r["fantasy_points"] for r in rows] == sorted((r["fantasy_points"] for r in rows), reverse=True)


def test_the_committed_sample_tags_every_row_and_gives_no_role_below_4_games():
    sample = test_site_data.REPO / "web" / "sample-data"
    rows = json.loads((sample / "all-players.json").read_text(encoding="utf-8"))["players"]
    names = {p["code"]: p["name"] for p in json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]}

    assert all(r["consistency"] in ("safe", "bal", "boom") for r in rows)
    assert all(r["role"] is None for r in rows if r["games"] < 4)
    assert {r["role"] for r in rows} == {"creator", "scorer", "shooter", "inside", "helper", None}
    perrin = next(r for r in rows if names[r["code"]] == "Zacharie Perrin")
    assert perrin["games"] < 4
    assert (perrin["consistency"], perrin["small_sample"], perrin["role"]) == ("bal", True, None)
