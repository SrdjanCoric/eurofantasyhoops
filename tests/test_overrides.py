"""Roster corrections apply narrowly and expire on their own."""

import json

from elfantasy import overrides
from elfantasy.models import Player


def squad(*entries):
    return [
        Player(code=code, name=name, team_code=team, position="Guard", active=True)
        for code, name, team in entries
    ]


MOVE = [{"player": "Jean Montero", "from": "PAM", "to": "OLY"}]


def test_a_player_the_feed_has_at_his_old_club_is_moved():
    players = squad(("P1", "MONTERO, JEAN", "PAM"), ("P2", "PRADILLA, JAIME", "PAM"))

    moved = overrides.apply(players, MOVE)

    assert [(p.name, p.team_code) for p in moved] == [
        ("MONTERO, JEAN", "OLY"),
        ("PRADILLA, JAIME", "PAM"),
    ]


def test_a_move_stops_doing_anything_once_the_feed_agrees():
    players = squad(("P1", "MONTERO, JEAN", "OLY"))

    assert overrides.apply(players, MOVE) == players


def test_a_namesake_at_another_club_is_left_alone():
    players = squad(("P1", "MONTERO, JEAN", "BAR"))

    assert overrides.apply(players, MOVE) == players


def test_a_moved_player_counts_as_registered():
    # The stale registration is exactly what the correction exists to overrule,
    # so the marker that says "registration not current" has to come off too.
    players = [
        Player(
            code="P1", name="MONTERO, JEAN", team_code="PAM",
            position="Guard", active=False,
        )
    ]

    assert overrides.apply(players, MOVE)[0].active is True


def test_an_incomplete_entry_is_ignored_rather_than_guessed_at():
    players = squad(("P1", "MONTERO, JEAN", "PAM"))

    assert overrides.apply(players, [{"player": "Jean Montero", "to": "OLY"}]) == players


def test_no_overrides_leaves_the_roster_untouched():
    players = squad(("P1", "MONTERO, JEAN", "PAM"))

    assert overrides.apply(players, []) == players


def checked(tmp_path, monkeypatch, *entries, game=()):
    """Point both position layers at temporary files.

    ``entries`` is the cross-check against outside sources; ``game`` is the
    fantasy game's own assignment, which outranks it.
    """
    path = tmp_path / "positions.json"
    path.write_text(
        json.dumps(
            {"players": [{"player": n, "positions": list(ps)} for n, ps in entries]}
        )
    )
    monkeypatch.setattr(overrides, "POSITIONS", path)

    played = tmp_path / "fantasy.json"
    played.write_text(
        json.dumps({"players": [{"player": n, "position": p} for n, p in game]})
    )
    monkeypatch.setattr(overrides, "FANTASY", played)


def test_a_corrected_position_replaces_the_feed_one(tmp_path, monkeypatch):
    checked(tmp_path, monkeypatch, ("BERTANS, DAVIS", ["Forward"]))
    players = squad(("P1", "BERTANS, DAVIS", "DUB"), ("P2", "MUSA, DZANAN", "DUB"))

    moved = overrides.apply(players, [])

    assert [(p.name, p.position) for p in moved] == [
        ("BERTANS, DAVIS", "Forward"),
        ("MUSA, DZANAN", "Guard"),
    ]


def test_a_player_listed_at_two_positions_answers_to_both(tmp_path, monkeypatch):
    checked(tmp_path, monkeypatch, ("FOURNIER, EVAN", ["Guard", "Forward"]))
    players = squad(("P1", "FOURNIER, EVAN", "OLY"))

    player = overrides.apply(players, [])[0]

    assert player.position == "Guard"
    assert player.positions == ("Guard", "Forward")


def test_a_player_with_one_position_has_no_second(tmp_path, monkeypatch):
    checked(tmp_path, monkeypatch, ("BERTANS, DAVIS", ["Forward"]))
    players = squad(("P1", "BERTANS, DAVIS", "DUB"))

    assert overrides.apply(players, [])[0].positions == ("Forward",)


def test_a_correction_for_a_name_the_feed_no_longer_uses_does_nothing(tmp_path, monkeypatch):
    # Keyed on the feed's spelling on purpose: an upstream rename should show up
    # as an override that stopped applying, not one that hit the wrong player.
    checked(tmp_path, monkeypatch, ("BERTANS, D.", ["Forward"]))
    players = squad(("P1", "BERTANS, DAVIS", "DUB"))

    assert overrides.apply(players, [])[0].position == "Guard"


def test_the_game_outranks_the_cross_check(tmp_path, monkeypatch):
    # Wikipedia calls Yabusele a centre who plays power forward; the fantasy
    # game lists him as a Forward, and the game is what a lineup is built
    # against — so it wins, and it wins outright rather than adding a second.
    checked(
        tmp_path,
        monkeypatch,
        ("YABUSELE, GUERSCHON", ["Center", "Forward"]),
        game=(("YABUSELE, GUERSCHON", "Forward"),),
    )
    players = squad(("P1", "YABUSELE, GUERSCHON", "PAN"))

    assert overrides.apply(players, [])[0].positions == ("Forward",)


def test_the_cross_check_still_covers_players_the_game_omits(tmp_path, monkeypatch):
    checked(
        tmp_path,
        monkeypatch,
        ("FOURNIER, EVAN", ["Guard", "Forward"]),
        game=(("YABUSELE, GUERSCHON", "Forward"),),
    )
    players = squad(("P1", "FOURNIER, EVAN", "OLY"))

    assert overrides.apply(players, [])[0].positions == ("Guard", "Forward")


def test_players_the_feed_has_not_registered_yet_are_added(tmp_path, monkeypatch):
    path = tmp_path / "fantasy.json"
    path.write_text(
        json.dumps(
            {
                "unmatched": [
                    {"name": "M. James", "our_club": "IST", "position": "Guard"},
                    {"name": "X. Coach", "our_club": "IST", "position": "Head Coach"},
                ]
            }
        )
    )
    monkeypatch.setattr(overrides, "FANTASY", path)
    players = squad(("P1", "LARKIN, SHANE", "IST"))

    added = overrides.supplement(players)

    assert [(p.name, p.team_code, p.position) for p in added[1:]] == [
        ("JAMES, M.", "IST", "Guard")
    ]
    # Real players, but the league has not published their registration.
    assert added[1].active is False


def test_a_player_the_feed_already_has_is_not_added_twice(tmp_path, monkeypatch):
    path = tmp_path / "fantasy.json"
    path.write_text(
        json.dumps(
            {"unmatched": [{"name": "S. Larkin", "our_club": "IST", "position": "Guard"}]}
        )
    )
    monkeypatch.setattr(overrides, "FANTASY", path)
    players = squad(("P1", "LARKIN, SHANE", "IST"))

    assert overrides.supplement(players) == players


def test_a_missing_file_is_not_an_error(tmp_path):
    assert overrides.load(tmp_path / "absent.json") == []


def test_the_checked_in_file_parses():
    for entry in overrides.load():
        assert entry["player"] and entry["from"] and entry["to"]
        # Every correction has to say who says so, or it cannot be re-checked.
        assert entry["confirmed_by"]


def _snapshot(tmp_path, monkeypatch, **data):
    path = tmp_path / "fantasy-positions.json"
    path.write_text(json.dumps({"players": [], "unmatched": [], **data}))
    monkeypatch.setattr(overrides, "FANTASY", path)
    return path


def test_an_unmatched_row_is_priced_once_the_feed_lists_the_player(tmp_path, monkeypatch):
    # The snapshot could not place "J. Valanciunas" on 12 September because the
    # feed had no Zalgiris centre of that name. It does now.
    _snapshot(
        tmp_path, monkeypatch,
        players=[{"player": "BROWN, STERLING", "club": "ZAL", "position": "Guard", "price": 10.6}],
        unmatched=[
            {"name": "J. Valanciunas", "club": "ZAL", "our_club": "ZAL", "position": "Center", "price": "15.5"},
            {"name": "M. James", "club": "EFS", "our_club": "IST", "position": "Guard", "price": "16"},
        ],
    )
    roster = squad(
        ("P1", "VALANCIUNAS, JONAS", "ZAL"), ("P2", "BROWN, STERLING", "ZAL"),
        ("P3", "JAMES, MIKE", "IST"), ("P4", "JAMES, MARCUS", "BAR"),
    )

    priced = overrides.prices(roster=roster)

    assert priced == {"BROWN, STERLING": 10.6, "VALANCIUNAS, JONAS": 15.5, "JAMES, MIKE": 16.0,
                      "VALANCIUNAS, J.": 15.5, "JAMES, M.": 16.0}
    # The game's position is the binding one for a matched player too.
    assert overrides.positions(roster=roster)["VALANCIUNAS, JONAS"] == ["Center"]


def test_an_unmatched_row_that_fits_two_players_stays_unmatched(tmp_path, monkeypatch):
    _snapshot(
        tmp_path, monkeypatch,
        unmatched=[{"name": "J. Jones", "club": "X", "our_club": "OLY", "position": "Guard", "price": "5"}],
    )
    roster = squad(("P1", "JONES, JOHN", "OLY"), ("P2", "JONES, JAMES", "OLY"))

    assert "JONES, JOHN" not in overrides.prices(roster=roster)
    assert "JONES, JAMES" not in overrides.prices(roster=roster)
    # ...but the placeholder name the supplement would use is still priced.
    assert overrides.prices(roster=roster)["JONES, J."] == 5.0


def test_a_double_barrelled_surname_and_a_different_initial_are_told_apart(tmp_path, monkeypatch):
    _snapshot(
        tmp_path, monkeypatch,
        unmatched=[
            {"name": "M. Saint-supery", "club": "PAM", "our_club": "PAM", "position": "Guard", "price": "4.7"},
            {"name": "E. Ndiaye", "club": "MAD", "our_club": "MAD", "position": "Forward", "price": "5"},
        ],
    )
    roster = squad(("P1", "SAINT-SUPERY, MARIO", "PAM"), ("P2", "NDIAYE, MBAYE", "MAD"))

    priced = overrides.prices(roster=roster)

    assert priced["SAINT-SUPERY, MARIO"] == 4.7
    assert "NDIAYE, MBAYE" not in priced  # Mbaye is not E.


def test_a_row_pinned_to_a_roster_name_by_hand_is_priced_as_that_player(tmp_path, monkeypatch):
    _snapshot(
        tmp_path, monkeypatch,
        unmatched=[{"name": "O. Nkamboua", "club": "BAR", "our_club": "BAR", "position": "Forward",
                    "price": "7.8", "player": "NKAMHOUA, OLIVIER"}],
    )
    roster = squad(("P1", "NKAMHOUA, OLIVIER", "BAR"))

    assert overrides.prices(roster=roster) == {"NKAMHOUA, OLIVIER": 7.8}


def test_a_pinned_row_is_not_added_as_a_second_player(tmp_path, monkeypatch):
    _snapshot(
        tmp_path, monkeypatch,
        unmatched=[{"name": "O. Nkamboua", "club": "BAR", "our_club": "BAR", "position": "Forward",
                    "price": "7.8", "player": "NKAMHOUA, OLIVIER"}],
    )
    roster = squad(("P1", "NKAMHOUA, OLIVIER", "BAR"))

    assert overrides.supplement(roster) == roster


def test_a_hand_checked_injury_stops_counting_after_its_date(tmp_path):
    import json
    from datetime import date

    from elfantasy.models import InjuryStatus
    from elfantasy.overrides import injuries

    path = tmp_path / "injuries.json"
    path.write_text(json.dumps({"injuries": [
        {"player": "Shane Larkin", "club": "ULK", "status": "doubtful", "until": "2026-10-02"},
    ]}))
    assert injuries(path, today=date(2026, 10, 2))[0].status is InjuryStatus.DOUBTFUL
    assert injuries(path, today=date(2026, 10, 3)) == []


def test_the_daily_report_wins_over_a_hand_checked_entry():
    from elfantasy.analyze import _with_manual
    from elfantasy.models import Injury, InjuryStatus

    daily = Injury("Shane Larkin", "ULK", InjuryStatus.OUT, source="basketnews")
    manual = Injury("Shane Larkin", "ULK", InjuryStatus.DOUBTFUL, source="manual")
    assert _with_manual([daily], [manual]) == [daily]


def test_a_suffix_on_the_feed_s_surname_does_not_create_a_second_player(monkeypatch):
    from elfantasy import overrides
    from elfantasy.models import Player

    monkeypatch.setattr(overrides, "fantasy", lambda path=None: {"unmatched": [
        {"name": "T. Washington", "our_club": "ASV", "position": "Guard", "price": "9.1"},
    ]})
    roster = [Player(code="1", name="WASHINGTON JR, TYTY", team_code="ASV", position="Guard")]
    assert overrides.supplement(roster) == roster
