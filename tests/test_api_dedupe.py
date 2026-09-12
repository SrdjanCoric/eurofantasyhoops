from elfantasy.api import _dedupe
from elfantasy.models import Player


def player(code, team, active):
    return Player(code=code, name="LARKIN, SHANE", team_code=team, position="Guard", active=active)


def test_dedupe_keeps_the_active_club_after_a_transfer():
    rows = [
        ("2026-08-12T07:32:07", player("007200", "IST", False)),
        ("2026-09-12T10:14:21", player("007200", "ULK", True)),
    ]
    assert [p.team_code for p in _dedupe(rows)] == ["ULK"]


def test_dedupe_falls_back_to_the_latest_entry_when_both_are_active():
    rows = [
        ("2026-08-12T07:32:07", player("007200", "IST", True)),
        ("2026-09-12T10:14:21", player("007200", "ULK", True)),
    ]
    assert [p.team_code for p in _dedupe(rows)] == ["ULK"]


def test_dedupe_leaves_distinct_players_alone():
    rows = [
        ("2026-09-01", player("007200", "ULK", True)),
        ("2026-09-01", player("012613", "MAD", True)),
    ]
    assert len(_dedupe(rows)) == 2
