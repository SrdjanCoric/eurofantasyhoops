"""``elfantasy site-data`` writes each final game's points per period and its overtime flag into
``matches.json``.

The command runs on the captured, cut-down games feed (``samples/E2026-games.json``: every played
game carries its period scores as served, and game 113 went to an extra period) through the
package's own readers, as in ``test_site_data``. Nothing reaches the network.
"""

from __future__ import annotations

import json

import test_site_data
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_match_header import game, written


def test_a_final_game_carries_each_clubs_four_quarters_and_no_overtime(league, tmp_path):  # noqa: F811
    match = written(tmp_path)["matches"]["E2026-149"]

    assert match["periods"] == {"home": [22, 10, 25, 26], "away": [27, 20, 15, 27]}
    assert match["overtime"] is False


def test_an_extra_period_follows_the_quarters_and_sets_the_overtime_flag(league, tmp_path):  # noqa: F811
    match = written(tmp_path)["matches"]["E2026-113"]

    assert match["periods"] == {"home": [18, 18, 18, 28, 13], "away": [28, 21, 12, 21, 15]}
    assert match["overtime"] is True


def test_extra_periods_come_in_number_order_whatever_the_feeds_key_order(league, tmp_path):  # noqa: F811
    row = game(league, 113)
    row["local"]["score"], row["road"]["score"] = 88, 90
    row["local"]["partials"]["extraPeriods"] = {"2": 6, "1": 0, "10": 0}
    row["road"]["partials"]["extraPeriods"] = {"10": 0, "2": 8, "1": 0}

    match = written(tmp_path)["matches"]["E2026-113"]

    assert match["periods"] == {"home": [18, 18, 18, 28, 0, 6, 0], "away": [28, 21, 12, 21, 0, 8, 0]}
    assert match["overtime"] is True


def test_periods_that_do_not_add_up_to_either_final_score_are_null_for_both_clubs(league, tmp_path):  # noqa: F811
    game(league, 149)["road"]["partials"]["partials2"] = 21
    game(league, 136)["local"]["partials"] = {"partials1": 0, "partials2": 0, "partials3": 0, "partials4": 0, "extraPeriods": {}}
    game(league, 122)["road"]["partials"] = None

    matches = written(tmp_path)["matches"]

    assert [matches[g]["periods"] for g in ("E2026-149", "E2026-136", "E2026-122")] == [None, None, None]
    assert matches["E2026-119"]["periods"] is not None


def test_the_overtime_flag_follows_the_feeds_extra_periods_even_when_periods_are_null(league, tmp_path):  # noqa: F811
    game(league, 113)["local"]["partials"]["partials1"] = 30

    match = written(tmp_path)["matches"]["E2026-113"]

    assert (match["periods"], match["overtime"]) == (None, True)


def test_a_game_that_is_not_final_has_no_periods_and_no_overtime(league, tmp_path):  # noqa: F811
    game(league, 136)["local"]["score"] = None

    matches = written(tmp_path)["matches"]

    for gid in ("E2026-158", "E2026-136"):
        assert (matches[gid]["periods"], matches[gid]["overtime"]) == (None, False)


def test_every_final_games_periods_add_up_to_its_score_in_games_json(league, tmp_path):  # noqa: F811
    matches = written(tmp_path)["matches"]
    games = test_site_data.read(tmp_path, "games")["games"]

    finals = [g for g in games if matches[g["id"]]["state"] == "final"]
    assert len(finals) == 22
    for g in finals:
        periods = matches[g["id"]]["periods"]
        assert (sum(periods["home"]), sum(periods["away"])) == (g["home_score"], g["away_score"])


def test_the_committed_samples_periods_add_up_to_its_final_scores_and_mark_overtime():
    sample = test_site_data.REPO / "web" / "sample-data"
    games = {g["id"]: g for g in json.loads((sample / "games.json").read_text(encoding="utf-8"))["games"]}
    matches = json.loads((sample / "matches.json").read_text(encoding="utf-8"))["matches"]

    for gid, match in matches.items():
        if match["state"] != "final":
            assert (match["periods"], match["overtime"]) == (None, False)
            continue
        periods = match["periods"]
        assert (sum(periods["home"]), sum(periods["away"])) == (games[gid]["home_score"], games[gid]["away_score"])
        assert match["overtime"] == (len(periods["home"]) > 4)
    assert matches["E2026-113"]["overtime"] is True
