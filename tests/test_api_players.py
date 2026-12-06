"""Players read from a real people feed keep their bio and photo details.

The sample ``samples/E2026-people.json`` is the season's people feed cut down
to the players and head coaches of four clubs, every entry as served.
"""

from __future__ import annotations

import copy
import json
from datetime import date
from pathlib import Path

import pytest

from elfantasy import api, overrides

SAMPLES = Path(__file__).parent / "samples"
PEOPLE = json.loads((SAMPLES / "E2026-people.json").read_text(encoding="utf-8"))


def read(payload, monkeypatch):
    """Run ``get_players`` on ``payload`` as if the feed had served it."""

    def fake_get_json(url, params=None, **kwargs):
        assert url.endswith("/people")
        return payload

    monkeypatch.setattr(api, "get_json", fake_get_json)
    return {p.code: p for p in api.get_players("E2026")}


def edited(code, edit):
    """The sample with ``edit`` applied to every roster entry of player ``code``."""
    payload = copy.deepcopy(PEOPLE)
    for row in payload["data"]:
        if row["person"]["code"] == code:
            edit(row)
    return payload


def details(player):
    return (player.weight, player.birth_date, player.country_code, player.country_name, player.photo)


def test_a_player_with_every_detail_keeps_them_all(monkeypatch):
    baldwin = read(PEOPLE, monkeypatch)["012597"]

    assert details(baldwin) == (
        86,
        date(1997, 9, 15),
        "USA",
        "United States of America",
        "https://media-cdn.cortextech.io/1dU3kpCqReRp93/1BSdBWIjHHNTPy/"
        "9f6079be-1bf1-4606-9461-ef254a4021dd.png",
    )


def test_a_player_keeps_the_day_his_registration_with_the_club_starts(monkeypatch):
    players = read(PEOPLE, monkeypatch)

    # Bassoumba's ASVEL entry: "startDate": "2026-11-04T07:32:15.007".
    assert players["014277"].start_date == date(2026, 11, 4)
    assert read(edited("014277", lambda row: row.update(startDate=None)), monkeypatch)["014277"].start_date is None


def test_a_player_with_no_head_shot_has_no_photo(monkeypatch):
    bassoumba = read(PEOPLE, monkeypatch)["014277"]

    assert details(bassoumba) == (110, date(2009, 12, 18), "FRA", "France", None)


def test_a_weight_of_zero_is_not_known(monkeypatch):
    bacot = read(PEOPLE, monkeypatch)["014015"]

    assert bacot.weight is None
    assert bacot.birth_date == date(2000, 3, 6)


@pytest.mark.parametrize(
    "edit, field",
    [
        (lambda row: row["person"].pop("weight"), "weight"),
        (lambda row: row["person"].update(weight=None), "weight"),
        (lambda row: row["person"].pop("birthDate"), "birth_date"),
        (lambda row: row["person"].update(birthDate=None), "birth_date"),
        (lambda row: row["person"].update(birthDate="not a date"), "birth_date"),
        (lambda row: row["person"].pop("country"), "country_code"),
        (lambda row: row["person"].pop("country"), "country_name"),
        (lambda row: row["person"].update(country=None), "country_code"),
        (lambda row: row.pop("images"), "photo"),
        (lambda row: row.update(images=None), "photo"),
        (lambda row: row["images"].update(headshot=""), "photo"),
    ],
)
def test_a_detail_the_feed_does_not_have_is_not_known(monkeypatch, edit, field):
    baldwin = read(edited("012597", edit), monkeypatch)["012597"]

    assert getattr(baldwin, field) is None


def test_an_unreadable_birth_date_leaves_the_age_unknown_too(monkeypatch):
    baldwin = read(edited("012597", lambda row: row["person"].update(birthDate="soon")), monkeypatch)["012597"]

    assert (baldwin.birth_date, baldwin.age) == (None, None)


def test_the_country_is_the_nationality_not_the_country_of_birth(monkeypatch):
    def born_elsewhere(row):
        row["person"]["birthCountry"] = {"code": "NGA", "name": "Nigeria"}

    baldwin = read(edited("012597", born_elsewhere), monkeypatch)["012597"]

    assert (baldwin.country_code, baldwin.country_name) == ("USA", "United States of America")


def test_coaches_are_not_read_as_players(monkeypatch):
    coaches = {row["person"]["code"] for row in PEOPLE["data"] if row["typeName"] == "Coach"}

    assert coaches and not coaches & read(PEOPLE, monkeypatch).keys()


def test_a_player_listed_at_two_clubs_keeps_the_details_of_the_entry_already_chosen(monkeypatch):
    players = read(PEOPLE, monkeypatch)

    # Abass moved from Dubai to Virtus; only the Virtus entry carries a head shot.
    abass = players["003527"]
    assert abass.team_code == "VIR"
    assert abass.photo == (
        "https://media-cdn.cortextech.io/1dU3kpCqReRp93/1BSdBWIjHIVrs2/"
        "7e5420d8-b446-4af9-97d2-3562a938a213.png"
    )
    # Dangubic has two Dubai entries: the closed one has no head shot, the open one has.
    assert players["005942"].photo == (
        "https://media-cdn.cortextech.io/1dU3kpCqReRp93/1BSdBWIjCjnONx/"
        "cb63dd32-23db-47ea-94c6-6b7fb0520fab.png"
    )


def test_the_details_follow_the_chosen_entry_not_the_other_one(monkeypatch):
    def differ_by_club(row):
        row["person"] = copy.deepcopy(row["person"])
        row["person"]["weight"] = 100 if row["club"]["code"] == "VIR" else 90

    assert read(edited("003527", differ_by_club), monkeypatch)["003527"].weight == 100


def test_a_placeholder_player_has_none_of_the_details(monkeypatch):
    monkeypatch.setattr(overrides, "fantasy", lambda path=None: {"unmatched": [
        {"name": "M. James", "our_club": "MON", "position": "Guard", "price": "12.0"},
    ]})

    [placeholder] = overrides.supplement([])

    assert details(placeholder) == (None, None, None, None, None)


#: code: (name, club, position, shirt number, height, active) as read before these details existed.
UNCHANGED = {
    "012597": ("BALDWIN, KAMAR", "TEL", "Guard", "44", 185, True),
    "014015": ("BACOT JR., ARMANDO", "TEL", "Center", "5", 208, True),
    "014277": ("BASSOUMBA, YOHAN", "ASV", "Forward", "93", 199, True),
    "003527": ("ABASS, AWUDU", "VIR", "Forward", "50", 200, True),
    "005942": ("DANGUBIC, NEMANJA", "DUB", "Forward", "2", 204, True),
}


def test_what_the_package_already_kept_is_unchanged(monkeypatch):
    players = read(PEOPLE, monkeypatch)

    assert len(players) == 70
    for code, expected in UNCHANGED.items():
        p = players[code]
        assert (p.name, p.team_code, p.position, p.dorsal, p.height, p.active) == expected


def test_age_is_still_worked_out_from_the_birth_date(monkeypatch):
    today = date.today()
    for player in read(PEOPLE, monkeypatch).values():
        born = player.birth_date
        expected = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
        assert player.age == expected
