"""``players/<slug>.json``: the ``role_profile`` and ``stat_percentiles`` blocks.

The player page's percentile bars. The rules (who is ranked, the percentile, the grades, the chips)
are proven on the package's pure functions; the command is then run on the captured season feed
through the package's own readers, as in ``test_site_player_cards``; nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json

import jsonschema
import pytest

import test_site_data
import test_site_player_cards
from elfantasy import all_players
from elfantasy import player_percentiles as pp
from test_all_players_export import totals_of
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_value_board import ABASS, LONATI, with_prices
from test_site_player_fantasy_points import abass, game_line, row, season  # noqa: F401  (fixture)
from test_site_player_profile import SCHEMA, player_file, slugs

PROFILES = ["inside_scorer", "go_to_scorer", "creator", "shooter", "shot_blocker", "defensive_rebounder", "ball_thief"]
STATS = [
    "points", "threes_made", "free_throws_made", "three_pct",
    "rebounds", "off_rebounds", "def_rebounds",
    "assists", "assists_per_turnover",
    "steals", "blocks",
    "pir", "true_shooting_pct", "effective_fg_pct", "plus_minus",
]


def line(code: str = "P", game: int = 1, **numbers: float):
    """One box-score line; 20 minutes and nothing else unless given."""
    base = test_site_data.line(code, code, "VIR", game, game)
    zero = dict(minutes=20.0, pir=0.0, points=0.0, rebounds=0.0, assists=0.0, turnovers=0.0, fouls_drawn=0.0,
                fouls_committed=0.0)
    return dataclasses.replace(base, **(zero | numbers))


def games(n: int, code: str = "P", **numbers: float):
    return [line(code, g + 1, **numbers) for g in range(n)]


# ---- who is ranked ----


def test_a_player_is_ranked_from_5_games_played_and_10_minutes_a_game():
    assert pp.is_ranked(games(5, minutes=10.0))
    assert not pp.is_ranked(games(4, minutes=30.0))
    assert not pp.is_ranked(games(5, minutes=9.99))
    # The average is over games played: 9, 9, 10, 11, 11 make 10; 9, 9, 9, 11, 11 make 9.8.
    assert pp.is_ranked(games(2, minutes=9.0) + games(1, minutes=10.0) + games(2, minutes=11.0))
    assert not pp.is_ranked(games(3, minutes=9.0) + games(2, minutes=11.0))
    assert not pp.is_ranked([])


# ---- the percentile ----


@pytest.mark.parametrize(
    "value, others, expected",
    [
        # Beats 7 of 8: 87.5 rounds up to 88, never to the even number.
        (10.0, [1.0] * 7 + [20.0], 88),
        # 6 lower and 1 equal of 8: 100 × 6.5 / 8 = 81.25.
        (10.0, [1.0] * 6 + [10.0, 20.0], 81),
        # 86.5 rounds up to 87: 100 × (86 + 0.5) / 100 with one tie.
        (10.0, [1.0] * 86 + [10.0] + [20.0] * 13, 87),
        # Lowest and highest.
        (0.0, [1.0, 2.0, 3.0], 0),
        (9.0, [1.0, 2.0, 3.0], 100),
        # All equal: half of everyone.
        (5.0, [5.0, 5.0], 50),
        # Ties compare the unrounded numbers: 1.24 and 1.16 both show as 1.2 but differ.
        (1.24, [1.16], 100),
        # Nobody to compare with.
        (5.0, [], None),
    ],
)
def test_the_percentile_counts_lower_and_half_the_ties_and_rounds_half_up(value, others, expected):
    assert pp.percentile(value, others) == expected


@pytest.mark.parametrize(
    "pct, expected",
    [(100, "league_best"), (90, "league_best"), (89, "very_good"), (67, "very_good"), (66, "average"),
     (34, "average"), (33, "weak"), (0, "weak"), (None, None)],
)
def test_the_grade_follows_the_cuts(pct, expected):
    assert pp.grade(pct) == expected


# ---- the blocks, from pp.build ----


def person(code: str, position: str | None = "Forward") -> dict:
    return {"code": code, "name": code, "club": "VIR", "fantasy_id": None, "position": position}


def blocks(season_lines: dict[str, list], positions: dict[str, str | None] | None = None) -> dict[str, dict]:
    """``pp.build`` over these players, with the all-players rows the package computes from the same lines."""
    positions = positions or {}
    people = [person(code, positions.get(code, "Forward")) for code in season_lines]
    lines = [line for his in season_lines.values() for line in his]
    played = all_players.played_games(lines, people, [])
    return pp.build(people, played, all_players.build(lines, people, [], {}, {"entries": []}, totals_of(lines)))


def scores(out: dict, code: str) -> list:
    return [out[code]["role_profile"]["scores"][k] for k in PROFILES]


def test_each_profile_score_is_the_percentile_of_his_per_40_minute_rate_among_all_ranked_players():
    # Per game A and B make the same twos, but A in 10 minutes and B in 40: A's rate is 4× B's.
    out = blocks({
        "A": games(5, "A", minutes=10.0, two_points_made=2.0, two_points_attempted=2.0, assists=1.0, steals=1.0),
        "B": games(5, "B", minutes=40.0, two_points_made=2.0, two_points_attempted=4.0, assists=8.0, blocks=2.0),
        "C": games(5, "C", minutes=20.0, two_points_made=0.0, three_points_made=3.0, three_points_attempted=6.0,
                   free_throws_attempted=10.0, defensive_rebounds=5.0),
        "D": games(5, "D", minutes=20.0, two_points_made=1.0, two_points_attempted=1.0),
    }, positions={"A": "Guard", "B": "Center", "C": None})

    # Three others each: 0, 33, 67 or 100; equal rates share half.
    assert list(out["A"]["role_profile"]) == ["ranked", "scores", "chips"]
    assert out["A"]["role_profile"]["ranked"] is True
    # Rates per 40: twos A 8, B 2, C 0, D 2.  Shots A 8, B 4, C 2 × (6 + 0.44 × 10) = 20.8, D 2.
    # Assists A 4, B 8, C 0, D 0.  Threes C 6, others 0.  Blocks B 2.  Def. rebounds C 10.  Steals A 4.
    assert scores(out, "A") == [100, 67, 67, 33, 33, 33, 100]
    assert scores(out, "B") == [50, 33, 100, 33, 100, 33, 33]
    assert scores(out, "C") == [0, 100, 17, 100, 33, 100, 33]
    assert scores(out, "D") == [50, 0, 17, 33, 33, 33, 33]


def test_a_player_who_is_not_ranked_has_no_scores_no_chips_and_is_in_nobody_s_group():
    ranked = {
        "A": games(5, "A", two_points_made=1.0),
        "B": games(5, "B", two_points_made=2.0),
    }
    alone = blocks(ranked)
    out = blocks(ranked | {
        "E": games(4, "E", two_points_made=9.0),
        "F": games(6, "F", minutes=9.0, two_points_made=9.0),
    })
    for code in ("E", "F"):
        assert out[code]["role_profile"] == {"ranked": False, "scores": dict.fromkeys(PROFILES), "chips": []}
    assert scores(out, "A") == scores(alone, "A")
    assert scores(out, "B")[0] == 100


def test_the_only_ranked_player_has_no_percentile():
    out = blocks({"A": games(5, "A", two_points_made=1.0)})
    assert out["A"]["role_profile"] == {"ranked": True, "scores": dict.fromkeys(PROFILES), "chips": []}


@pytest.mark.parametrize(
    "offence, defence, expected",
    [
        # The mock-up: 87, 81, 25, 13 and 85, 82, 70; the 82 is left out.
        ([87, 81, 25, 13], [85, 82, 70], ["inside_scorer", "go_to_scorer", "shot_blocker"]),
        # Highest first, and equal scores keep the table's order.
        ([80, 95, 90, 95], [79, 80, 80], ["go_to_scorer", "shooter", "defensive_rebounder"]),
        ([79, 80, 10, 10], [10, 10, 79], ["go_to_scorer"]),
        ([10, 10, 10, 10], [10, 90, 10], ["defensive_rebounder"]),
        ([79, 79, 79, 79], [79, 79, 79], []),
        ([None] * 4, [None] * 3, []),
    ],
)
def test_the_chips_are_up_to_two_offence_profiles_then_the_best_defence_profile_from_80(offence, defence, expected):
    assert pp.chips(dict(zip(PROFILES, offence + defence))) == expected


def stat(out: dict, code: str, name: str) -> dict:
    return out[code]["stat_percentiles"][name]


def test_the_statistics_are_ranked_among_ranked_players_at_his_position_with_the_all_players_values():
    out = blocks({
        "G1": games(5, "G1", points=10.0),
        "G2": games(5, "G2", points=20.0),
        "F1": games(5, "F1", points=5.0),
        "F2": games(5, "F2", points=1.0),
        "F3": games(5, "F3", points=3.0),
        "N": games(5, "N", points=4.0),
    }, positions={"G1": "Guard", "G2": "Guard", "N": None})

    assert list(out["G1"]["stat_percentiles"]) == STATS
    assert list(stat(out, "G1", "points")) == ["value", "percentile", "grade"]
    # Guards against guards; forwards against forwards: the null-position player is in no position group.
    assert stat(out, "G1", "points") == {"value": 10.0, "percentile": 0, "grade": "weak"}
    assert stat(out, "G2", "points") == {"value": 20.0, "percentile": 100, "grade": "league_best"}
    assert [stat(out, c, "points")["percentile"] for c in ("F1", "F2", "F3")] == [100, 0, 50]
    assert stat(out, "F3", "points")["grade"] == "average"
    # Position not known: all ranked players. 4 beats 1 and 3 of the five others.
    assert stat(out, "N", "points")["percentile"] == 40


def test_each_value_is_the_one_on_his_all_players_row_or_its_own_season_formula():
    his = [
        line("A", g + 1, pir=10.0 + g, points=12.0, rebounds=6.0, offensive_rebounds=2.0, defensive_rebounds=4.0,
             assists=3.0, turnovers=1.0 if g < 2 else 0.0, steals=1.0, blocks=0.5,
             two_points_made=3.0, two_points_attempted=6.0, three_points_made=1.0, three_points_attempted=3.0,
             free_throws_made=3.0, free_throws_attempted=4.0, plus_minus=[4.0, None, -2.0, 0.0, None][g])
        for g in range(5)
    ]
    people = [person("A")]
    doc = all_players.build(his, people, [], {}, {"entries": []}, totals_of(his))
    out = pp.build(people, all_players.played_games(his, people, []), doc)
    the_row = doc["players"][0]
    values = {k: v["value"] for k, v in out["A"]["stat_percentiles"].items()}
    for name, key in pp.ROW_KEYS.items():
        assert values[name] == the_row[key], name
    assert values["assists_per_turnover"] == pytest.approx(15 / 2)
    assert values["plus_minus"] == pytest.approx((4 - 2 + 0) / 3)
    assert values["true_shooting_pct"] == pytest.approx(100 * 60 / (2 * (45 + 0.44 * 20)))


def test_a_statistic_with_its_own_minimum_ranks_only_the_players_who_meet_it():
    shoot = dict(three_points_attempted=2.0, two_points_attempted=2.0)  # 10 threes and 20 shots over 5 games
    out = blocks({
        "A": games(5, "A", three_points_made=1.0, turnovers=1.0, plus_minus=1.0, **shoot),
        "B": games(5, "B", three_points_made=0.5, turnovers=1.0, plus_minus=2.0, **shoot),
        # 9 three-point attempts, 17 shots, no turnover and no plus-minus: below every minimum.
        "C": games(4, "C", three_points_made=2.0, three_points_attempted=2.0, two_points_attempted=2.0)
        + [line("C", 5, three_points_made=1.0, three_points_attempted=1.0)],
        "D": [],
    })
    assert stat(out, "A", "three_pct")["percentile"] == 100
    for name in ("three_pct", "true_shooting_pct", "effective_fg_pct", "assists_per_turnover", "plus_minus"):
        assert stat(out, "C", name)["percentile"] is None, name
        assert stat(out, "C", name)["grade"] is None, name
    # C still shows his three-point % (9 of 9), but no percentile.
    assert stat(out, "C", "three_pct")["value"] == 100.0
    assert stat(out, "C", "assists_per_turnover")["value"] is None
    assert stat(out, "C", "plus_minus")["value"] is None
    # A and B are compared with each other only.
    assert stat(out, "B", "plus_minus")["percentile"] == 100
    assert stat(out, "B", "three_pct")["percentile"] == 0
    # Per-game statistics have no own minimum: C is ranked on points.
    assert stat(out, "C", "points")["percentile"] is not None


def test_a_player_who_is_not_ranked_shows_his_values_but_no_percentile_and_one_with_no_game_shows_nothing():
    out = blocks({
        "A": games(5, "A", points=10.0),
        "B": games(5, "B", points=20.0),
        "E": games(3, "E", points=30.0, turnovers=1.0, assists=2.0),
    })
    assert stat(out, "E", "points") == {"value": 30.0, "percentile": None, "grade": None}
    assert stat(out, "E", "assists_per_turnover")["value"] == 2.0
    assert stat(out, "A", "points")["percentile"] == 0

    people = [person("A"), person("Z")]
    lines = games(5, "A")
    doc = all_players.build(lines, people, [], {}, {"entries": []}, totals_of(lines))
    out = pp.build(people, all_players.played_games(lines, people, []), doc)
    assert out["Z"]["stat_percentiles"] == {k: {"value": None, "percentile": None, "grade": None} for k in STATS}
    assert out["Z"]["role_profile"] == {"ranked": False, "scores": dict.fromkeys(PROFILES), "chips": []}


# ---- the command and the schema ----


def run(season, monkeypatch, tmp_path, lines):  # noqa: F811
    season.lines = lines
    with_prices(monkeypatch, tmp_path / "in", {ABASS: 10.0, LONATI: 3.0})
    assert test_site_data.run(tmp_path / "out") == 0
    return tmp_path / "out"


def lonati(rnd: int, **numbers: float):
    return game_line(LONATI, "LONATI, ACHILLE", "VIR", rnd, **numbers)


def test_the_command_writes_both_blocks_into_every_player_file_and_they_pass_the_schema(season, monkeypatch, tmp_path):
    out = run(season, monkeypatch, tmp_path, [
        *(abass(r, points=12.0, two_points_made=4.0, blocks=1.0, plus_minus=3.0) for r in range(1, 6)),
        *(lonati(r, points=6.0, two_points_made=1.0, steals=2.0, plus_minus=-1.0) for r in range(1, 6)),
    ])
    for path in (out / "players").iterdir():
        doc = json.loads(path.read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        assert list(doc)[-7:-5] == ["role_profile", "stat_percentiles"]

    files = {code: player_file(out, slug) for code, slug in slugs(out).items()}
    abass_file = files[ABASS]
    assert abass_file["role_profile"]["ranked"] is True
    assert abass_file["role_profile"]["scores"]["inside_scorer"] == 100
    assert files[LONATI]["role_profile"]["scores"]["ball_thief"] == 100
    assert abass_file["stat_percentiles"]["points"]["value"] == row(out)["points"]
    assert abass_file["stat_percentiles"]["plus_minus"]["value"] == abass_file["minutes_trend"]["plus_minus"]
    idle = next(f for code, f in files.items() if code not in (ABASS, LONATI))
    assert idle["role_profile"] == {"ranked": False, "scores": dict.fromkeys(PROFILES), "chips": []}


def empty_blocks() -> dict:
    return {
        "role_profile": {"ranked": False, "scores": dict.fromkeys(PROFILES), "chips": []},
        "stat_percentiles": {k: {"value": None, "percentile": None, "grade": None} for k in STATS},
    }


@pytest.mark.parametrize(
    "where, edit",
    [
        ("role_profile", lambda b: b.update(extra=1)),
        ("role_profile", lambda b: b["scores"].pop("creator")),
        ("role_profile", lambda b: b["scores"].update(creator=101)),
        ("role_profile", lambda b: b["scores"].update(creator=50.5)),
        ("role_profile", lambda b: b["chips"].append("hustler")),
        ("stat_percentiles", lambda b: b.pop("plus_minus")),
        ("stat_percentiles", lambda b: b["points"].update(grade="good")),
        ("stat_percentiles", lambda b: b["points"].update(percentile=-1)),
        ("stat_percentiles", lambda b: b["points"].update(rank=1)),
    ],
)
def test_the_two_blocks_are_strict(where, edit):
    doc = test_site_player_cards.empty_doc()
    assert {k: doc[k] for k in ("role_profile", "stat_percentiles")} == empty_blocks()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc[where])
    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))


def test_the_committed_sample_has_both_blocks_and_ranks_many_players():
    sample = test_site_data.REPO / "web" / "sample-data"
    players = json.loads((sample / "players.json").read_text(encoding="utf-8"))["players"]
    rows = {r["code"]: r for r in json.loads((sample / "all-players.json").read_text(encoding="utf-8"))["players"]}
    ranked = 0
    for listed in players:
        doc = json.loads((sample / "players" / f"{listed['slug']}.json").read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        listed_row = rows.get(listed["code"])
        points = doc["stat_percentiles"]["points"]["value"]
        assert points == (listed_row["points"] if listed_row else None)
        ranked += doc["role_profile"]["ranked"]
    assert ranked > 100
