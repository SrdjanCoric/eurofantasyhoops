"""The fantasy game's flags against a newer press report (real pages of 5 and 6 December 2026).

The flags are the rows of ``data/game-injuries.json`` as the 6 December build read it (fetched
4 December, while round 15 was being played): ten players at a chance of 0. The report is the
BasketNews excerpt of ``test_injury_returns``, downloaded on 6 December, which lists nine of them
as Uncertain and Tyler Dorsey as Doubtful. Nothing reaches the network.
"""

from __future__ import annotations

import pytest

from elfantasy import basketballsphere as bbs
from elfantasy import injury_list as il
from elfantasy.scrape import report_rows
from test_injury_list import TEAMS
from test_injury_returns import GAMES, REPORT, REPORT_FETCHED, SPHERE, _people

FLAGGED = [
    ("Alec Peters", "MIL"), ("Theo Maledon", "MAD"), ("Tyler Dorsey", "OLY"), ("Derek  Willis", "PAR"),
    ("Juhann Begarin", "ASV"), ("Alberto Abalde", "MAD"), ("Lamar Stevens", "PAR"), ("Rodions Kurucs", "BAS"),
    ("Umoja Gibson", "BAR"), ("Tosan Evbuomwan", "BAR"),
]


def _entries(fetched: str) -> dict[str, dict]:
    rows = report_rows(REPORT, TEAMS)
    people = _people(rows, bbs.read_page(SPHERE))
    flags = {"round": 16, "fetched": fetched,
             "players": [{"player": name, "club": club, "chance": 0.0} for name, club in FLAGGED]}
    readings = [il.report_reading(rows, REPORT_FETCHED, people), il.fantasy_reading(flags, people)]
    doc = il.build(readings, GAMES, {code: spelling for code, spelling, _ in people})
    return {e["player_code"]: e for e in doc["entries"]}


@pytest.mark.parametrize("code, status", [
    ("MIL-PETERS", "unknown"), ("MAD-MALEDON", "unknown"), ("OLY-DORSEY", "doubtful"), ("PAR-WILLIS", "unknown"),
    ("ASV-BEGARIN", "unknown"), ("MAD-ABALDE", "unknown"), ("PAR-STEVENS", "unknown"), ("BAS-KURUCS", "unknown"),
    ("BAR-GIBSON", "unknown"), ("BAR-EVBUOMWAN", "unknown"),
])
def test_older_fantasy_game_flags_do_not_overrule_the_newer_report_the_row_links_to(code, status):
    entry = _entries("2026-12-04")[code]

    assert (entry["status"], entry["source"]["name"]) == (status, "BasketNews")
    assert "fantasy game" not in entry["note"]


def test_fantasy_game_flags_read_after_the_report_still_list_him_as_out_and_say_so():
    entry = _entries("2026-12-07")["MAD-MALEDON"]

    assert entry["status"] == "out"
    assert entry["note"].endswith("The fantasy game lists him as out.")
