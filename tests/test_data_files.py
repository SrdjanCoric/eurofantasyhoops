"""The checked-in data files have to keep their documented shape.

These files are written by hand, a few per round of friendlies, so the failure
mode is drift rather than a bug: a renamed field, a bare list where an object
belongs, a game whose points stopped matching its score. Each of those would be
absorbed silently by the loader and quietly change somebody's lineup, so they
are checked here instead.
"""

import json
import re

import pytest

from elfantasy import collected, identity, overrides, prices

GAMES = sorted(p for p in collected.DATA_DIR.glob("*.json") if not p.name.startswith("sources-"))
REGISTRIES = sorted(collected.DATA_DIR.glob("sources-*.json"))


@pytest.mark.parametrize("path", GAMES, ids=lambda p: p.stem)
def test_a_collected_game_says_where_it_came_from(path):
    game = json.loads(path.read_text())

    assert game["club"] and game["opponent"]
    assert game["source"], "a transcribed game must name the source it was read from"
    # The date is what lets a later pass skip games already covered.
    assert game["date"].startswith("2026-")
    assert path.name.startswith(f"{game['club']}-{game['date']}-")


@pytest.mark.parametrize("path", GAMES, ids=lambda p: p.stem)
def test_a_collected_game_adds_up_to_its_own_score(path):
    game = json.loads(path.read_text())
    if not game.get("verified", True):
        pytest.skip("the collector already marked this one unverified")

    points = sum(line.get("points", 0) for line in game["lines"])
    assert abs(points - game["score"][0]) <= 1, (
        f"{path.name}: player points total {points} against a score of {game['score'][0]}"
    )


@pytest.mark.parametrize("path", GAMES, ids=lambda p: p.stem)
def test_every_line_has_the_minutes_a_rate_is_divided_by(path):
    game = json.loads(path.read_text())

    for line in game["lines"]:
        assert line["name"]
        assert line.get("minutes") is not None, f"{path.name}: {line['name']} has no minutes"


def club_of(path):
    """The club a registry belongs to, or None if it documents a technique."""
    name = path.stem.removeprefix("sources-")
    return name if len(name) == 3 and name.isupper() else None


@pytest.mark.parametrize("path", REGISTRIES, ids=lambda p: p.stem)
def test_a_source_registry_keeps_its_shape(path):
    registry = json.loads(path.read_text())

    assert isinstance(registry, dict), "a registry is an object, not a bare list"
    club = club_of(path)
    if club is None:
        # Some routes are not a club's at all — resolving an X post to its
        # full-size image works for whoever posted it. Those are recorded by
        # technique instead, and only have to say something.
        assert registry
        return

    assert registry["club"] == club
    for source in registry["sources"]:
        assert source["site"]
        # A dead end is as useful as a working source, but only if it says which
        # it is. Three states, not two: true, false, and null for a lead nobody
        # has tried — which is honest, where guessing either way is not.
        assert source.get("works", True) in (True, False, None)


# --- The player identity file and the files it is checked against -----------


def test_the_club_code_table_has_every_club_in_code_order():
    clubs = json.loads(identity.CLUB_CODES.read_text())["clubs"]
    pairs = {c["code"]: c["fantasy_code"] for c in clubs}
    assert [c["code"] for c in clubs] == sorted(pairs) and len(pairs) == 20
    assert pairs == {
        "ASV": "ASV", "BAR": "BAR", "BAS": "KBA", "BES": "BJK", "DUB": "DUB",
        "HTA": "HTA", "IST": "EFS", "MAD": "RMB", "MIL": "MIL", "MUN": "BAY",
        "OLY": "OLY", "PAM": "VBC", "PAN": "PAO", "PAR": "PAR", "PRS": "PBB",
        "RED": "CZV", "TEL": "MTA", "ULK": "FBT", "VIR": "VIR", "ZAL": "ZAL",
    }


def test_the_round_player_snapshot_keeps_only_the_listed_fields_in_id_order():
    snapshot = json.loads(prices.ROUND_PLAYERS.read_text())
    assert set(snapshot) == {"fetched", "round", "players"}
    ids = [p["id"] for p in snapshot["players"]]
    assert ids == sorted(set(ids))
    for player in snapshot["players"]:
        assert set(player) == {"id", "first_name", "last_name", "club", "jersey", "position"}
        assert player["position"] in {"Guard", "Forward", "Center"}


def test_the_committed_round_points_keep_their_shape_in_id_order():
    doc = json.loads(prices.ROUND_POINTS.read_text())
    assert set(doc) == {"written", "players"}
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", doc["written"])
    ids = [p["id"] for p in doc["players"]]
    assert ids and ids == sorted(set(ids))
    for player in doc["players"]:
        assert set(player) == {"id", "rounds"} and isinstance(player["id"], int)
        assert player["rounds"], f"fantasy id {player['id']} has no rounds"
        assert [int(r) for r in player["rounds"]] == sorted(int(r) for r in player["rounds"])
        assert all(r.isdigit() and int(r) >= 1 for r in player["rounds"])
        assert all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in player["rounds"].values())
    # Exactly the text the writer makes, so a refresh changes only the lines that moved.
    assert prices.ROUND_POINTS.read_text() == prices.round_points_text(
        prices.committed_round_scores(), written=doc["written"])


def test_the_identity_file_is_in_its_stated_order():
    doc = json.loads(identity.IDENTITY.read_text())
    assert set(doc) == {"players", "fantasy_only"}
    assert [e["code"] for e in doc["players"]] == sorted(e["code"] for e in doc["players"])
    assert [e["fantasy_id"] for e in doc["fantasy_only"]] == sorted(e["fantasy_id"] for e in doc["fantasy_only"])
    assert all(set(e) == {"code", "fantasy_id", "slug", "name"} for e in doc["players"])
    assert all(set(e) == {"fantasy_id", "name", "club", "reason"} for e in doc["fantasy_only"])


def test_the_identity_file_accounts_for_the_committed_fantasy_data():
    # With no league side, this is everything the check can say from the
    # committed files alone: duplicates, slugs, ids, and every snapshot player
    # linked or listed. Season-table rows outside the snapshot are not asked for.
    doc, snapshot, clubs = identity.load_inputs()
    # The season table's matched rows too: Markus Howard is in it (id 3816) though not in the round
    # list, and his entry must carry that id, or the game's own scores of his games are never read.
    problems = identity.check(doc, snapshot, clubs, [], identity.known_fantasy_ids(), overrides.fantasy()["players"])
    assert problems == []


def test_every_fantasy_id_in_the_identity_file_resolves_without_a_warning(caplog):
    import logging

    from elfantasy import fantasy_join
    from elfantasy.models import Player

    doc = json.loads(identity.IDENTITY.read_text())
    linked = [e for e in doc["players"] if e["fantasy_id"] is not None]
    players = [Player(code=e["code"], name=e["name"], team_code="", position="") for e in linked]

    with caplog.at_level(logging.WARNING, logger="elfantasy.fantasy_join"):
        values = fantasy_join.join(players)

    assert linked
    unresolved = [e["code"] for e in linked
                  if values[e["code"]].price is None and not values[e["code"]].price_log]
    assert unresolved == []
    assert [r.getMessage() for r in caplog.records] == []


# --- The manual injury file ----------------------------------------------------


def test_the_manual_injury_file_passes_its_check():
    from datetime import date

    from elfantasy import injury_list, overrides

    doc = json.loads(overrides.INJURIES.read_text())
    assert injury_list.manual_problems(doc, date.today()) == []
    assert "wins over the daily report" in " ".join(doc["_comment"])


def _entry(**fields):
    entry = {"player": "Mike James", "club": "IST", "status": "out", "round": "Round 16",
             "until": "2026-12-10", "source": "club (3 Dec)",
             "source_url": "https://example.org/x", "checked": "2026-12-03"}
    entry.update(fields)
    return {key: value for key, value in entry.items() if value is not None}


@pytest.mark.parametrize(
    "fields, problem",
    [
        (dict(status="injured"), "entry 2 (Mike James, IST): status 'injured' is not one of out, doubtful, gtd, expected, unknown, available"),
        (dict(source_url=None), "entry 2 (Mike James, IST): an entry still in date needs source_url"),
        (dict(checked=None), "entry 2 (Mike James, IST): an entry still in date needs checked"),
        (dict(checked="3 Dec"), "entry 2 (Mike James, IST): checked '3 Dec' is not a YYYY-MM-DD date"),
        (dict(return_date="soon"), "entry 2 (Mike James, IST): return_date 'soon' is not a YYYY-MM-DD date"),
        (dict(until=None), "entry 2 (Mike James, IST): until is missing"),
    ],
)
def test_the_manual_injury_check_names_a_broken_entry(fields, problem):
    from datetime import date

    from elfantasy import injury_list

    doc = {"injuries": [_entry(), _entry(**fields)]}
    assert injury_list.manual_problems(doc, date(2026, 12, 4)) == [problem]


def test_an_entry_past_its_until_date_needs_no_source_url_or_checked_day():
    from datetime import date

    from elfantasy import injury_list

    doc = {"injuries": [_entry(until="2026-12-03", source_url=None, checked=None),
                        _entry(status="gtd", body_part="Knee", return_date="2026-12-12")]}
    assert injury_list.manual_problems(doc, date(2026, 12, 4)) == []
