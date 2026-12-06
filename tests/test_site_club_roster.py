"""``elfantasy site-data`` writes each club's roster rows and four leaders into ``club-pages.json``.

The command runs on the season's whole captured feeds through the package's own readers, as in
``test_site_data``, with box-score lines for rostered sample players made here. In the people
sample Virtus (VIR) has 17 active players; Abass moved there from Dubai, and Kamenjas left Dubai,
so both have a closed Dubai entry. Nothing reaches the network.
"""

from __future__ import annotations

import dataclasses
import json

import pytest

import test_site_data
from test_site_club_profile import season, written  # noqa: F401  (fixture)
from test_site_data import league, no_network  # noqa: F401  (fixtures)

ABASS, LONATI, HACKETT, DIOUF, KAMENJAS = "003527", "012113", "001844", "013374", "008325"
VIRTUS = [
    r["person"]["code"] for r in test_site_data.FEED["people"]["data"]
    if r["typeName"] == "Player" and r["club"]["code"] == "VIR"
]
WEB_SAMPLE = test_site_data.REPO / "web" / "sample-data"


def played(code: str, club: str, rnd: int, **numbers: float):
    line = test_site_data.line(code, "SAMPLE, PLAYER", club, 1000 + rnd, rnd)
    return dataclasses.replace(line, **numbers)


def rows(doc: dict, club: str) -> dict[str, dict]:
    return {r["player_code"]: r for r in doc["clubs"][club]["roster"]}


# --- Roster rows -----------------------------------------------------------------------


def test_the_roster_is_every_active_player_of_the_club(season, tmp_path):  # noqa: F811
    doc = written(tmp_path)

    assert sorted(rows(doc, "VIR")) == sorted(VIRTUS) and len(VIRTUS) == 17
    # Abass and Kamenjas have only a closed entry at Dubai.
    assert ABASS not in rows(doc, "DUB") and KAMENJAS not in rows(doc, "DUB")
    assert len(rows(doc, "DUB")) == 16


def test_a_row_holds_per_game_averages_over_the_games_he_played_for_this_club_only(season, tmp_path):  # noqa: F811
    season.lines = [
        # Before his move: Dubai's game, not Virtus's.
        played(ABASS, "DUB", 1, minutes=20, pir=10, points=8, rebounds=4, assists=2, steals=1, blocks=0,
               two_points_attempted=4, three_points_attempted=2, free_throws_attempted=2),
        played(ABASS, "VIR", 2, minutes=30, pir=21, points=13, rebounds=7, assists=1, steals=0, blocks=1,
               two_points_attempted=6, three_points_attempted=3, free_throws_attempted=3),
        played(ABASS, "VIR", 4, minutes=20, pir=11, points=7, rebounds=3, assists=3, steals=2, blocks=1,
               two_points_attempted=4, three_points_attempted=1, free_throws_attempted=2),
        # Did not get on court: not a game played.
        played(ABASS, "VIR", 3, minutes=0, pir=0, points=0, rebounds=0, assists=0, steals=0, blocks=0),
    ]

    abass = rows(written(tmp_path), "VIR")[ABASS]

    assert abass == {
        "player_code": ABASS,
        "games": 2,
        "minutes": 25.0,
        "pir": 16.0,
        "points": 10.0,
        "rebounds": 5.0,
        "assists": 2.0,
        "steals": 1.0,
        "blocks": 1.0,
        "true_shooting_pct": pytest.approx(20 / (2 * (14 + 0.44 * 5)) * 100),
        "small_sample": True,
        # Both Virtus games were wins with no score from the game: PIR plus a tenth, (23.1 + 12.1) / 2.
        "fantasy_points": pytest.approx(17.6),
        "last5": pytest.approx(17.6),
    }


def test_his_fantasy_points_and_last_5_count_this_clubs_games_with_the_games_own_score(season, tmp_path):  # noqa: F811
    season.lines = (
        [played(ABASS, "DUB", r, pir=30, fantasy_points=33.0) for r in range(1, 4)]
        + [played(ABASS, "VIR", r, pir=10, fantasy_points=f) for r, f in zip(range(4, 11), [9, 9, 10, 10, 11, 12, 13])]
    )

    abass = rows(written(tmp_path), "VIR")[ABASS]

    assert abass["fantasy_points"] == pytest.approx(74 / 7)
    assert abass["last5"] == pytest.approx(56 / 5)


def test_games_for_another_club_do_not_count_toward_the_leaders_minimum(season, tmp_path):  # noqa: F811
    season.lines = (
        [played(ABASS, "DUB", r, pir=30) for r in range(1, 3)]
        + [played(ABASS, "VIR", r, pir=30) for r in range(3, 7)]
        + [played(LONATI, "VIR", r, pir=12) for r in range(1, 6)]
    )

    leaders = written(tmp_path)["clubs"]["VIR"]["leaders"]

    # Abass has four Virtus games: under the five the card states.
    assert leaders["pir"]["player_codes"] == [LONATI]


def test_a_player_with_no_game_has_zero_games_and_nulls(season, tmp_path):  # noqa: F811
    hackett = rows(written(tmp_path), "VIR")[HACKETT]

    assert hackett == {
        "player_code": HACKETT, "games": 0, "minutes": None, "pir": None, "points": None, "rebounds": None,
        "assists": None, "steals": None, "blocks": None, "true_shooting_pct": None, "small_sample": True,
        "fantasy_points": None, "last5": None,
    }


def test_a_player_with_games_but_no_shot_has_no_true_shooting(season, tmp_path):  # noqa: F811
    season.lines = [played(DIOUF, "VIR", 1, points=0, two_points_attempted=0, three_points_attempted=0,
                           free_throws_attempted=0)]

    assert rows(written(tmp_path), "VIR")[DIOUF]["true_shooting_pct"] is None


@pytest.mark.parametrize("games, small", [(7, True), (8, False)])
def test_small_sample_is_fewer_than_eight_games(season, tmp_path, games, small):  # noqa: F811
    season.lines = [played(DIOUF, "VIR", r) for r in range(1, games + 1)]

    assert rows(written(tmp_path), "VIR")[DIOUF]["small_sample"] is small


def test_rows_go_by_pir_highest_first_then_name_and_players_with_no_game_last_by_name(season, tmp_path):  # noqa: F811
    season.lines = [
        played(LONATI, "VIR", 1, pir=12),
        played(ABASS, "VIR", 1, pir=12),
        played(DIOUF, "VIR", 1, pir=20),
    ]

    doc = written(tmp_path)

    names = {p["code"]: p["name"] for p in test_site_data.read(tmp_path, "players")["players"]}
    order = [r["player_code"] for r in doc["clubs"]["VIR"]["roster"]]
    # Lonati and Abass have the same PIR: "Achille Lonati" comes before "Awudu Abass".
    assert order[:3] == [DIOUF, LONATI, ABASS]
    rest = order[3:]
    assert rest == sorted(rest, key=lambda c: names[c].casefold())


# --- Club leaders ----------------------------------------------------------------------


def test_each_leader_is_the_highest_average_among_players_with_five_games(season, tmp_path):  # noqa: F811
    season.lines = (
        [played(ABASS, "VIR", r, pir=10, points=20, rebounds=3, assists=1) for r in range(1, 6)]
        + [played(LONATI, "VIR", r, pir=12, points=5, rebounds=8, assists=6) for r in range(1, 6)]
        # Four games only: not a candidate, though his numbers are higher.
        + [played(DIOUF, "VIR", r, pir=40, points=40, rebounds=40, assists=40) for r in range(1, 5)]
    )

    leaders = written(tmp_path)["clubs"]["VIR"]["leaders"]

    assert leaders == {
        "min_games": 5,
        "pir": {"player_codes": [LONATI], "value": 12.0},
        "points": {"player_codes": [ABASS], "value": 20.0},
        "rebounds": {"player_codes": [LONATI], "value": 8.0},
        "assists": {"player_codes": [LONATI], "value": 6.0},
    }


def test_players_exactly_level_all_lead_more_games_first_then_name_a_to_z(season, tmp_path):  # noqa: F811
    season.lines = (
        [played(ABASS, "VIR", r, pir=10, points=10) for r in range(1, 7)]
        + [played(LONATI, "VIR", r, pir=10, points=12 if r == 1 else 10) for r in range(1, 6)]
        + [played(DIOUF, "VIR", r, pir=10, points=10, rebounds=0) for r in range(1, 7)]
    )

    leaders = written(tmp_path)["clubs"]["VIR"]["leaders"]

    # PIR: all three at 10 lead together; Abass and Diouf have six games, "Awudu Abass" before
    # "Mouhamet Diouf"; Lonati has five.
    assert leaders["pir"] == {"player_codes": [ABASS, DIOUF, LONATI], "value": 10.0}
    assert leaders["points"] == {"player_codes": [LONATI], "value": 10.4}


def test_with_fewer_club_games_than_five_the_minimum_is_the_clubs_games(season, tmp_path):  # noqa: F811
    virtus = [
        g for g in season.feed["games"]["data"]
        if "VIR" in (g["local"]["club"]["code"], g["road"]["club"]["code"]) and g["played"]
    ]
    for game in sorted(virtus, key=lambda g: g["utcDate"])[2:]:
        game["played"] = False
    season.lines = [played(ABASS, "VIR", 1, pir=9)] + [played(LONATI, "VIR", r, pir=6) for r in (1, 2)]

    leaders = written(tmp_path)["clubs"]["VIR"]["leaders"]

    # The minimum the card states is the club's two games.
    assert leaders["min_games"] == 2
    assert leaders["pir"] == {"player_codes": [LONATI], "value": 6.0}


def test_with_no_candidate_a_leader_is_null(season, tmp_path):  # noqa: F811
    season.lines = [played(ABASS, "VIR", r, pir=9) for r in range(1, 5)]

    clubs = written(tmp_path)["clubs"]

    assert clubs["VIR"]["leaders"] == {"min_games": 5, "pir": None, "points": None, "rebounds": None, "assists": None}
    assert clubs["MAD"]["leaders"] == {"min_games": 5, "pir": None, "points": None, "rebounds": None, "assists": None}


# --- The committed sample --------------------------------------------------------------


def test_the_committed_sample_has_club_pages_and_team_ratings_for_every_club_and_names_sample_players():
    pages = json.loads((WEB_SAMPLE / "club-pages.json").read_text(encoding="utf-8"))
    ratings = json.loads((WEB_SAMPLE / "team-ratings.json").read_text(encoding="utf-8"))
    clubs = [c["code"] for c in json.loads((WEB_SAMPLE / "clubs.json").read_text(encoding="utf-8"))["clubs"]]
    players = {p["code"] for p in json.loads((WEB_SAMPLE / "players.json").read_text(encoding="utf-8"))["players"]}
    games = {g["id"] for g in json.loads((WEB_SAMPLE / "games.json").read_text(encoding="utf-8"))["games"]}

    assert list(pages["clubs"]) == sorted(clubs) and [r["club"] for r in ratings["clubs"]] == sorted(clubs)
    for club in pages["clubs"].values():
        assert {r["player_code"] for r in club["roster"]} <= players
        assert {u["game"] for u in club["upcoming"]} | set(club["last_ten"]) <= games
        assert all(leader is None or set(leader["player_codes"]) <= players
                   for key, leader in club["leaders"].items() if key != "min_games")
        assert club["leaders"]["min_games"] == max(1, min(5, club["record"]["games"]))
