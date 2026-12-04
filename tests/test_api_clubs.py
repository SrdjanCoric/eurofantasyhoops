"""Clubs read from real clubs and games feeds keep their crest and home venue.

``samples/E2026-clubs.json`` is the season's whole clubs feed.
``samples/E2026-games.json`` is the season's games feed cut down to the home
games of ASVEL (ASV), Virtus (VIR) and Hapoel Tel Aviv (TEL), every entry as
served. In it each of the three played at two venues, and the last home game
played is not at the venue of the first one still to come for ASV and VIR.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from elfantasy import api
from elfantasy.models import Venue

SAMPLES = Path(__file__).parent / "samples"
CLUBS = json.loads((SAMPLES / "E2026-clubs.json").read_text(encoding="utf-8"))
GAMES = json.loads((SAMPLES / "E2026-games.json").read_text(encoding="utf-8"))


def read(monkeypatch, clubs=CLUBS, games=GAMES):
    """Run ``get_teams`` on the two payloads as if the feeds had served them."""
    feeds = {"/clubs": clubs, "/games": games}

    def fake_get_json(url, params=None, **kwargs):
        return feeds["/" + url.rsplit("/", 1)[1]]

    monkeypatch.setattr(api, "get_json", fake_get_json)
    return {t.code: t for t in api.get_teams("E2026")}


def with_games(keep=lambda game: True, edit=lambda game: None):
    payload = copy.deepcopy(GAMES)
    payload["data"] = [g for g in payload["data"] if keep(g)]
    payload["total"] = len(payload["data"])
    for game in payload["data"]:
        edit(game)
    return payload


def test_every_club_keeps_its_crest_address(monkeypatch):
    teams = read(monkeypatch)

    assert len(teams) == 20
    assert teams["IST"].crest == (
        "https://media-cdn.cortextech.io/1dU3kpCqReRp93/1BSdBWIjCgOCxM/"
        "a844756c-a58d-4666-93b8-48f7337bc79d.png"
    )
    assert teams["RED"].crest == "https://media-cdn.incrowdsports.com/d2eef4a8-62df-4fdd-9076-276004268515.png"
    assert all(t.crest and t.crest.startswith("https://") for t in teams.values())


@pytest.mark.parametrize(
    "edit",
    [
        lambda club: club.pop("images"),
        lambda club: club.update(images=None),
        lambda club: club.update(images={}),
        lambda club: club["images"].update(crest=""),
    ],
)
def test_a_crest_the_feed_does_not_have_is_not_known(monkeypatch, edit):
    clubs = copy.deepcopy(CLUBS)
    for club in clubs["data"]:
        if club["code"] == "IST":
            edit(club)

    teams = read(monkeypatch, clubs=clubs)

    assert teams["IST"].crest is None
    assert teams["MAD"].crest is not None


def test_what_the_package_already_kept_is_unchanged(monkeypatch):
    ist = read(monkeypatch)["IST"]

    assert (ist.code, ist.name, ist.alias, ist.country) == (
        "IST", "Anadolu Efes Istanbul", "Efes", "Turkiye",
    )


def test_the_home_venue_is_that_of_the_latest_home_game_played(monkeypatch):
    teams = read(monkeypatch)

    # Virtus last played at home on 3 December at the PalaDozza; its next home game is at the Virtus Arena.
    assert teams["VIR"].venue == Venue("PALADOZZA", 5570)
    # ASVEL's next home game is at the Astroballe; its latest one played was at the LDLC Arena.
    assert teams["ASV"].venue == Venue("LDLC ARENA", 12523)
    # Hapoel opened the season in Belgrade before moving to Cyprus.
    assert teams["TEL"].venue == Venue("SPYROS KYPRIANOU ATHLETIC CENTER", 6552)


def test_with_no_home_game_played_yet_it_is_the_first_one_scheduled(monkeypatch):
    teams = read(monkeypatch, games=with_games(keep=lambda g: not g["played"]))

    assert teams["ASV"].venue == Venue("ASTROBALLE", 5560)
    assert teams["VIR"].venue == Venue("VIRTUS ARENA", 9800)


def test_a_club_with_no_home_game_in_the_feed_has_no_venue(monkeypatch):
    teams = read(monkeypatch)

    assert {code for code, team in teams.items() if team.venue is None} == set(teams) - {"ASV", "VIR", "TEL"}


def test_the_clubs_own_venue_code_is_not_used(monkeypatch):
    # Hapoel's clubs-feed venue code is that of a Tel Aviv arena it does not play in.
    assert read(monkeypatch, games=with_games(keep=lambda g: False))["TEL"].venue is None


def latest_virtus_home_game(game):
    return game["local"]["club"]["code"] == "VIR" and game["utcDate"].startswith("2026-12-03")


@pytest.mark.parametrize(
    "edit",
    [
        lambda venue: venue.update(capacity=0),
        lambda venue: venue.update(capacity=None),
        lambda venue: venue.pop("capacity"),
    ],
)
def test_a_capacity_the_feed_does_not_have_is_not_known_and_the_name_is_kept(monkeypatch, edit):
    def change(game):
        if latest_virtus_home_game(game):
            edit(game["venue"])

    assert read(monkeypatch, games=with_games(edit=change))["VIR"].venue == Venue("PALADOZZA", None)


def test_the_chosen_game_carrying_no_venue_leaves_the_venue_unknown(monkeypatch):
    def drop(game):
        if latest_virtus_home_game(game):
            game["venue"] = None

    assert read(monkeypatch, games=with_games(edit=drop))["VIR"].venue is None
