"""``elfantasy site-data`` writes each game's header facts into ``matches.json``.

The command runs on the captured, cut-down games feed (``samples/E2026-games.json``: the home games
of ASVEL, Virtus and Hapoel Tel Aviv, played and unplayed, with referees and venues as served)
through the package's own readers, as in ``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import json

import jsonschema
import pytest

import test_site_data
from test_site_data import league, no_network  # noqa: F401  (fixtures)

SCHEMA = json.loads((test_site_data.SCHEMAS / "matches.schema.json").read_text(encoding="utf-8"))


def written(tmp_path) -> dict:
    assert test_site_data.run(tmp_path) == 0
    doc = test_site_data.read(tmp_path, "matches")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


def game(league, code: int) -> dict:  # noqa: F811
    return league.rows("games", str(code))[0]


def test_every_game_of_the_game_list_has_an_entry_in_the_game_lists_order(league, tmp_path):  # noqa: F811
    doc = written(tmp_path)

    games = test_site_data.read(tmp_path, "games")["games"]
    assert list(doc["matches"]) == [g["id"] for g in games]
    assert len(games) == len(league.feed["games"]["data"]) == 57


def test_a_played_game_with_both_scores_is_final_and_any_other_is_scheduled(league, tmp_path):  # noqa: F811
    game(league, 136)["local"]["score"] = None
    game(league, 122)["road"]["score"] = None

    matches = written(tmp_path)["matches"]

    assert matches["E2026-149"]["state"] == "final"
    assert matches["E2026-158"]["state"] == "scheduled"
    assert matches["E2026-136"]["state"] == "scheduled"
    assert matches["E2026-122"]["state"] == "scheduled"


@pytest.mark.parametrize(
    "phase, label",
    [("RS", "Round 15"), ("PI", "Play-in"), ("PO", "Playoffs"), ("FF", "Final Four"), ("TS", "TS")],
)
def test_the_label_is_the_round_in_the_regular_season_and_the_phase_name_otherwise(league, tmp_path, phase, label):  # noqa: F811
    game(league, 149)["phaseType"]["code"] = phase

    assert written(tmp_path)["matches"]["E2026-149"]["label"] == label


def test_arena_referees_and_the_hour_flag_are_taken_from_the_game(league, tmp_path):  # noqa: F811
    game(league, 163)["confirmedHour"] = False

    matches = written(tmp_path)["matches"]

    played = matches["E2026-149"]
    assert (played["arena"], played["referees"], played["hour_confirmed"]) == (
        "Paladozza", ["Emilio Perez", "Saulius Racys", "Piotr Pastusiak"], True,
    )
    # A trailing space in the feed's spelling does not reach the page.
    assert matches["E2026-85"]["referees"] == ["Tomislav Hordov", "Kerem Baki", "Ioannis Tiganis"]
    assert matches["E2026-163"]["hour_confirmed"] is False


def test_a_fourth_referee_is_kept_in_the_feeds_order(league, tmp_path):  # noqa: F811
    game(league, 149)["referee4"] = dict(game(league, 136)["referee1"])
    game(league, 149)["referee2"] = None

    referees = written(tmp_path)["matches"]["E2026-149"]["referees"]

    assert referees == ["Emilio Perez", "Piotr Pastusiak", "Borys Ryzhyk"]


def test_a_missing_arena_or_referees_are_null(league, tmp_path):  # noqa: F811
    game(league, 149)["venue"] = None

    matches = written(tmp_path)["matches"]

    assert matches["E2026-149"]["arena"] is None
    assert matches["E2026-158"]["referees"] is None
    assert matches["E2026-158"]["arena"] == "Virtus Arena"
