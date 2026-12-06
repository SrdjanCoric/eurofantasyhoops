"""``elfantasy site-data`` writes each club's header facts into ``club-pages.json``.

The command runs on the season's whole captured games feed (``samples/E2026-games-season.json``),
the captured clubs feed and the captured people feed through the package's own readers, as in
``test_site_data``. In the games feed rounds 1 to 14 are complete and round 15 has started.
Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json

import jsonschema
import pytest

import test_site_data
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "club-pages.schema.json").read_text(encoding="utf-8"))


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def written(tmp_path) -> dict:
    assert test_site_data.run(tmp_path) == 0
    doc = test_site_data.read(tmp_path, "club-pages")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


def club_row(season, code: str) -> dict:
    return next(r for r in season.feed["clubs"]["data"] if r["code"] == code)


def home_games(season, code: str, played: bool = True) -> list[dict]:
    return [
        g for g in season.feed["games"]["data"]
        if g["local"]["club"]["code"] == code and g["played"] is played
    ]


def coach(code: str, name: str, club: str, start: str, *, kind: str = "Coach", active: bool = True) -> dict:
    """A people-feed row for a member of a club's staff, in the shape the feed sends a coach."""
    row = copy.deepcopy(next(r for r in test_site_data.FEED["people"]["data"] if r["typeName"] == "Coach"))
    row["person"].update(code=code, name=name)
    row["typeName"], row["type"] = kind, "E" if kind == "Coach" else "A"
    row["active"], row["startDate"] = active, start
    row["club"] = copy.deepcopy(next(r["club"] for r in test_site_data.FEED["people"]["data"] if r["club"]["code"] == club))
    return row


# --- Every club, header facts ----------------------------------------------------------


def test_every_club_has_an_entry_by_league_code_with_its_header_facts(season, tmp_path):
    doc = written(tmp_path)

    clubs = [c["code"] for c in test_site_data.read(tmp_path, "clubs")["clubs"]]
    assert list(doc["clubs"]) == sorted(clubs) and len(clubs) == 20
    bas = doc["clubs"]["BAS"]
    assert {k: bas[k] for k in ("city", "website", "arena", "capacity", "coaches")} == {
        # Buesa Arena's address is "Ctra. Zurbano s/n, 01013 Vitoria": it does not name Vitoria-Gasteiz.
        "city": None,
        "website": "http://www.baskonia.com",
        "arena": "Buesa Arena",
        "capacity": 15431,
        "coaches": [],
    }
    assert bas["record"] == {"games": 15, "wins": 3, "losses": 12, "win_share": 0.2}


def test_a_city_not_in_capitals_is_kept_and_a_missing_city_or_website_is_null(season, tmp_path):
    club_row(season, "PAM")["city"] = None
    club_row(season, "ZAL").pop("website")
    club_row(season, "MUN")["website"] = ""

    clubs = written(tmp_path)["clubs"]

    assert clubs["MUN"]["city"] == "Munich"
    assert clubs["PAM"]["city"] is None
    assert clubs["ZAL"]["website"] is None and clubs["MUN"]["website"] is None


def test_the_city_is_given_only_when_the_arenas_own_address_names_it(season, tmp_path):
    clubs = written(tmp_path)["clubs"]

    # "…, 28009, Madrid" and "…, 46013 Valencia" name the club's city, recased from capitals.
    assert (clubs["MAD"]["city"], clubs["PAM"]["city"]) == ("Madrid", "Valencia")
    # Milan plays in Assago, Panathinaikos in Marousi, ASVEL in Décines-Charpieu; Maccabi's and
    # Hapoel's arenas have no address. Beside the arena, the club's city would read as the arena's.
    assert [clubs[c]["city"] for c in ("MIL", "PAN", "ASV", "TEL", "HTA")] == [None] * 5


def test_a_club_with_no_arena_keeps_its_city(season, tmp_path):
    for g in season.feed["games"]["data"]:
        if g["local"]["club"]["code"] == "MIL":
            g["venue"] = None

    clubs = written(tmp_path)["clubs"]

    assert (clubs["MIL"]["arena"], clubs["MIL"]["city"]) == (None, "Milan")


def test_a_website_that_is_not_a_web_address_is_left_out(season, tmp_path):
    club_row(season, "ZAL")["website"] = "javascript:alert(1)"
    club_row(season, "MUN")["website"] = "www.fcbayernbasketball.com"

    clubs = written(tmp_path)["clubs"]

    assert clubs["ZAL"]["website"] is None and clubs["MUN"]["website"] is None
    assert clubs["DUB"]["website"] == "https://dubaibasketball.com/"


# --- Arena and capacity ----------------------------------------------------------------


def test_the_arena_is_the_venue_of_most_home_games_of_the_season_played_or_not(season, tmp_path):
    clubs = written(tmp_path)["clubs"]

    # Hapoel: 17 home games in Sofia, 2 in Botevgrad.
    assert (clubs["HTA"]["arena"], clubs["HTA"]["capacity"]) == ("Arena 8888 Sofia", 12373)
    # Partizan: 17 at the Belgrade Arena, 2 at the Aleksandar Nikolic Hall.
    assert (clubs["PAR"]["arena"], clubs["PAR"]["capacity"]) == ("Belgrade Arena", 21000)


def test_a_club_that_moved_arena_shows_where_it_plays_its_season_not_its_first_games(season, tmp_path):
    clubs = written(tmp_path)["clubs"]

    # Virtus played its first 7 home games at the Paladozza; all 12 still to come are at the Virtus Arena.
    assert (clubs["VIR"]["arena"], clubs["VIR"]["capacity"]) == ("Virtus Arena", 9800)
    # Maccabi: 4 played at the Aleksandar Nikolic Hall; 3 played and 12 to come at Spyros Kyprianou.
    assert (clubs["TEL"]["arena"], clubs["TEL"]["capacity"]) == ("Spyros Kyprianou Athletic Center", 6552)
    # Olympiacos: 9 at the Sunel Arena (7 played), 10 to come at the Peace and Friendship Stadium.
    assert clubs["OLY"]["capacity"] == 12700


def test_a_tie_between_venues_goes_to_the_latest_home_game(season, tmp_path):
    games = sorted(home_games(season, "PAR") + home_games(season, "PAR", played=False), key=lambda g: g["utcDate"])
    hall = next(g["venue"] for g in games if g["venue"]["code"] == "AUF4")
    arena = next(g["venue"] for g in games if g["venue"]["code"] == "ATM8")
    games[0]["venue"] = None
    # Nine at each venue, alternating, so the latest game is at the Hall.
    for i, game in enumerate(games[1:]):
        game["venue"] = copy.deepcopy(hall if i % 2 else arena)
    assert len(games) == 19

    clubs = written(tmp_path)["clubs"]

    assert (clubs["PAR"]["arena"], clubs["PAR"]["capacity"]) == ("Aleksandar Nikolic Hall", 8000)

    games[-1]["venue"], games[-2]["venue"] = copy.deepcopy(arena), copy.deepcopy(hall)
    assert (written(tmp_path)["clubs"]["PAR"]["arena"]) == "Belgrade Arena"


def test_neutral_venue_games_are_left_out_of_the_arena(season, tmp_path):
    for game in home_games(season, "HTA") + home_games(season, "HTA", played=False):
        if game["venue"]["code"] == "AVK1":
            game["isNeutralVenue"] = True

    clubs = written(tmp_path)["clubs"]

    assert (clubs["HTA"]["arena"], clubs["HTA"]["capacity"]) == ("Arena Botevgrad", 3800)


@pytest.mark.parametrize("venue", [None, {}, {"name": "", "code": "AUC", "capacity": 15431}])
def test_with_no_venue_on_any_home_game_arena_and_capacity_are_null(season, tmp_path, venue):
    for game in home_games(season, "BAS") + home_games(season, "BAS", played=False):
        game["venue"] = copy.deepcopy(venue)

    bas = written(tmp_path)["clubs"]["BAS"]

    assert (bas["arena"], bas["capacity"]) == (None, None)


def test_with_no_home_game_played_yet_the_arena_comes_from_the_schedule(season, tmp_path):
    for game in season.feed["games"]["data"]:
        game["played"] = False

    bas = written(tmp_path)["clubs"]["BAS"]

    assert (bas["arena"], bas["capacity"]) == ("Buesa Arena", 15431)


@pytest.mark.parametrize("capacity", [0, None])
def test_a_capacity_of_zero_or_none_is_null_and_the_arena_is_kept(season, tmp_path, capacity):
    for game in home_games(season, "BAS") + home_games(season, "BAS", played=False):
        game["venue"]["capacity"] = capacity

    bas = written(tmp_path)["clubs"]["BAS"]

    assert (bas["arena"], bas["capacity"]) == ("Buesa Arena", None)


# --- Coaches ---------------------------------------------------------------------------


def test_the_coach_is_the_clubs_head_coach_shown_first_name_first(season, tmp_path):
    clubs = written(tmp_path)["clubs"]

    assert clubs["ASV"]["coaches"] == ["Tony Parker"]
    assert clubs["DUB"]["coaches"] == ["Xavi Pascual"]


def test_every_head_coach_of_the_season_is_listed_by_start_date_and_assistants_are_not(season, tmp_path):
    season.feed["people"]["data"] += [
        coach("C1", "PERASOVIC, VELIMIR", "ASV", "2026-10-15T10:40:18.093"),
        coach("C2", "GALBIATI, PAOLO", "ASV", "2026-09-01T15:57:22.127", active=False),
        coach("C3", "ASPE, XABIER", "ASV", "2026-09-07T10:43:47.345", kind="Assitant coach"),
    ]

    clubs = written(tmp_path)["clubs"]

    assert clubs["ASV"]["coaches"] == ["Paolo Galbiati", "Tony Parker", "Velimir Perasovic"]


# --- Record ----------------------------------------------------------------------------


def test_the_record_counts_final_scores_with_overtime_in_every_phase(season, tmp_path):
    game = next(g for g in home_games(season, "BAS") if g["local"]["score"] < g["road"]["score"])
    game["phaseType"]["code"] = "PI"
    # Level after regulation, won in overtime.
    game["local"]["standingsScore"] = game["road"]["standingsScore"] = 80
    game["local"]["score"], game["road"]["score"] = 92, 88

    bas = written(tmp_path)["clubs"]["BAS"]

    assert bas["record"] == {"games": 15, "wins": 4, "losses": 11, "win_share": 4 / 15}


def test_with_no_game_played_the_record_is_zero_and_zero_with_no_share(season, tmp_path):
    for game in season.feed["games"]["data"]:
        game["played"] = False

    clubs = written(tmp_path)["clubs"]

    assert all(c["record"] == {"games": 0, "wins": 0, "losses": 0, "win_share": None} for c in clubs.values())


# --- Schema ----------------------------------------------------------------------------


@pytest.mark.parametrize(
    "edit",
    [
        lambda d: d["clubs"]["BAS"].pop("city"),
        lambda d: d["clubs"]["BAS"].update(extra=1),
        lambda d: d["clubs"]["BAS"].update(capacity="15,431"),
        lambda d: d["clubs"].update(bas=d["clubs"]["BAS"]),
        lambda d: d.update(extra=1),
    ],
)
def test_the_club_pages_schema_is_strict(season, tmp_path, edit):
    doc = written(tmp_path)
    edit(doc)

    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
