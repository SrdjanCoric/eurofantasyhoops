"""What the fantasy game says about a player is found through his fantasy id, never his name."""

import json
import logging

import pytest

from elfantasy import fantasy_join, identity, overrides, prices
from elfantasy.models import Player


@pytest.fixture(autouse=True)
def fresh_run(monkeypatch):
    """Each test is its own run, so a warning already given elsewhere is given again."""
    monkeypatch.setattr(fantasy_join, "_warned", set())


def write(tmp_path, monkeypatch, *, rows=(), unmatched=(), coaches=(), entries=(), only=(),
          snapshot=(), history=None):
    """Point every file the join reads at temporary copies holding these rows."""
    files = {
        "fantasy": {"players": list(rows), "unmatched": list(unmatched), "coaches": list(coaches)},
        "identity": {"players": list(entries), "fantasy_only": list(only)},
        "snapshot": {"fetched": "2026-12-04", "round": 16, "players": list(snapshot)},
        "history": history or {},
    }
    for name, data in files.items():
        (tmp_path / f"{name}.json").write_text(json.dumps(data))
    monkeypatch.setattr(overrides, "FANTASY", tmp_path / "fantasy.json")
    monkeypatch.setattr(identity, "IDENTITY", tmp_path / "identity.json")
    monkeypatch.setattr(prices, "ROUND_PLAYERS", tmp_path / "snapshot.json")
    monkeypatch.setattr(prices, "HISTORY", tmp_path / "history.json")


def entry(code, fantasy_id, name):
    return {"code": code, "fantasy_id": fantasy_id, "slug": code.lower(), "name": name}


def snap(id_, first, last, club, position="Guard"):
    return {"id": id_, "first_name": first, "last_name": last, "club": club, "jersey": None,
            "position": position}


def player(code, name, club="OLY"):
    return Player(code=code, name=name, team_code=club, position="Guard")


def warnings(caplog):
    return [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]


def test_a_player_gets_the_row_with_his_fantasy_id_whatever_the_names_and_clubs_say(
    tmp_path, monkeypatch, caplog
):
    write(
        tmp_path, monkeypatch,
        # Named and placed differently from the league's spelling, in either list.
        rows=[{"player": "SOMEONE ELSE, X", "club": "PAN", "id": 11, "position": "Forward",
               "price": 20.1, "points": 25.7, "owned": 51.1}],
        unmatched=[{"id": 22, "name": "P. Mills", "club": "ASV", "our_club": "ASV",
                    "position": "Guard", "price": "12.2", "points": 13.7, "owned": None}],
        entries=[entry("A1", 11, "VEZENKOV, SASHA"), entry("B2", 22, "MILLS, PATTY")],
        snapshot=[snap(11, "Sasha", "Vezenkov", "OLY"), snap(22, "Patty", "Mills", "ASV")],
        history={"2": {"11": 17.5}, "1": {"11": 17.0, "22": 11.0}, "10": {"11": 19.0}},
    )

    values = fantasy_join.join([player("A1", "VEZENKOV, SASHA"), player("B2", "MILLS, PATTY", "ASV")])

    vezenkov, mills = values["A1"], values["B2"]
    assert (vezenkov.price, vezenkov.owned, vezenkov.points, vezenkov.position) == (
        20.1, 51.1, 25.7, "Forward"
    )
    assert vezenkov.price_log == {1: 17.0, 2: 17.5, 10: 19.0}
    assert list(vezenkov.price_log) == [1, 2, 10]
    # A price stored as text is a number all the same; a missing ownership stays missing.
    assert (mills.price, mills.owned, mills.points, mills.position) == (12.2, None, 13.7, "Guard")
    # Only the rounds that priced him.
    assert mills.price_log == {1: 11.0}
    assert warnings(caplog) == []


def test_an_empty_fantasy_id_gives_no_fantasy_values_and_no_warning(tmp_path, monkeypatch, caplog):
    write(
        tmp_path, monkeypatch,
        # Same name and club as the league player: still not his.
        rows=[{"player": "LLULL, SERGIO", "club": "MAD", "id": 5, "position": "Guard", "price": 9.0,
               "points": 8.0, "owned": 3.0}],
        entries=[entry("L1", None, "LLULL, SERGIO"), entry("Z9", 5, "OTHER, ONE")],
        history={"1": {"5": 9.0}},
    )

    [values] = fantasy_join.join([player("L1", "LLULL, SERGIO", "MAD")]).values()

    assert (values.fantasy_id, values.price, values.owned, values.points, values.position) == (
        None, None, None, None, None
    )
    assert values.price_log == {}
    assert warnings(caplog) == []


def test_an_id_no_row_carries_keeps_its_price_history_and_warns_once(tmp_path, monkeypatch, caplog):
    write(
        tmp_path, monkeypatch,
        entries=[entry("A1", 11, "VEZENKOV, SASHA")],
        history={"1": {"11": 17.0}},
    )

    values = fantasy_join.join([player("A1", "VEZENKOV, SASHA")])["A1"]
    fantasy_join.join([player("A1", "VEZENKOV, SASHA")])

    assert (values.price, values.owned, values.points) == (None, None, None)
    assert values.price_log == {1: 17.0}
    [line] = warnings(caplog)
    assert "A1" in line and "VEZENKOV, SASHA" in line and "11" in line


def test_a_league_player_with_no_identity_entry_gets_nothing_and_warns_once(
    tmp_path, monkeypatch, caplog
):
    write(
        tmp_path, monkeypatch,
        rows=[{"player": "NEW, SIGNING", "club": "OLY", "id": 7, "position": "Guard", "price": 5.0}],
        entries=[entry("Z9", 7, "OTHER, ONE")],
    )
    newcomer = player("N1", "NEW, SIGNING")
    placeholder = player("FG-OLY-GHOST", "GHOST, G.")

    values = fantasy_join.join([newcomer, placeholder])
    fantasy_join.join([newcomer, placeholder])

    assert values["N1"].price is None and values["N1"].price_log == {}
    # Placeholders have no league code, so they are never missing from the file.
    [line] = warnings(caplog)
    assert "N1" in line and "NEW, SIGNING" in line


def test_a_row_in_the_round_list_that_no_entry_claims_is_used_for_nobody_and_warns_once(
    tmp_path, monkeypatch, caplog
):
    write(
        tmp_path, monkeypatch,
        rows=[{"player": "JAMES, MIKE", "club": "IST", "id": 3765, "position": "Guard", "price": 14.5,
               "fantasy_name": "M. James"}],
        entries=[entry("M1", None, "JAMES, MIKE")],
        snapshot=[snap(3765, "Mike", "James", "EFS")],
    )

    values = fantasy_join.join([player("M1", "JAMES, MIKE", "IST")])
    fantasy_join.join([player("M1", "JAMES, MIKE", "IST")])

    assert values["M1"].price is None
    [line] = warnings(caplog)
    assert "3765" in line and "M. James" in line and "IST" in line


def test_rows_that_need_no_warning_stay_quiet(tmp_path, monkeypatch, caplog):
    write(
        tmp_path, monkeypatch,
        rows=[
            # An old season-table row: not in the round list.
            {"player": "OLD, ROW", "club": "OLY", "id": 1, "position": "Guard", "price": 4.0},
            # A row the identity file says belongs to no league player.
            {"player": "JAITEH, MAM", "club": "DUB", "id": 2, "position": "Center", "price": 6.0},
        ],
        unmatched=[
            {"id": 3, "name": "X. Coach", "club": "PAN", "our_club": "PAN", "position": "Head Coach",
             "price": "10"},
        ],
        coaches=[{"name": "Z. Obradovic", "club": "PAN", "price": "10"}],
        only=[{"fantasy_id": 2, "name": "Mam Jaiteh", "club": "DUB", "reason": "not in the league feed"}],
        snapshot=[snap(2, "Mam", "Jaiteh", "DUB", "Center"), snap(3, "X", "Coach", "PAN", "Head Coach")],
        entries=[entry("J1", None, "JAITEH, MAM")],
    )

    values = fantasy_join.join([player("J1", "JAITEH, MAM", "DUB")])

    assert values["J1"].price is None
    assert warnings(caplog) == []


def test_the_same_id_on_two_rows_is_one_row(tmp_path, monkeypatch):
    write(
        tmp_path, monkeypatch,
        rows=[
            {"player": "A, A", "club": "OLY", "id": 1, "position": "Guard", "price": 8.8},
            {"player": "A, A", "club": "OLY", "id": 1, "position": "Guard", "price": 9.9},
        ],
        unmatched=[
            {"id": 1, "name": "A. A", "club": "OLY", "our_club": "OLY", "position": "Center", "price": "1"},
            {"id": 2, "name": "B. B", "club": "OLY", "our_club": "OLY", "position": "Forward", "price": "6.1"},
            {"id": 2, "name": "B. B", "club": "OLY", "our_club": "OLY", "position": "Forward", "price": "7"},
        ],
        entries=[entry("A1", 1, "A, A"), entry("B1", 2, "B, B")],
    )

    values = fantasy_join.join([player("A1", "A, A"), player("B1", "B, B")])

    # The matched list wins over the unmatched one; within one list the first row wins.
    assert (values["A1"].price, values["A1"].position) == (8.8, "Guard")
    assert values["B1"].price == 6.1


def test_a_placeholder_keeps_the_values_of_the_row_it_was_made_from(tmp_path, monkeypatch, caplog):
    write(
        tmp_path, monkeypatch,
        unmatched=[{"id": 9, "name": "M. Heidegger", "club": "HTA", "our_club": "HTA",
                    "position": "Guard", "price": "7.4", "points": 11.0, "owned": 0.5}],
        only=[{"fantasy_id": 9, "name": "Max Heidegger", "club": "HTA", "reason": "not in the league feed"}],
        snapshot=[snap(9, "Max", "Heidegger", "HTA")],
        history={"1": {"9": 7.0}},
    )
    [ghost] = overrides.supplement([])

    values = fantasy_join.join([ghost])[ghost.code]

    assert (values.price, values.owned, values.points, values.position) == (7.4, 0.5, 11.0, "Guard")
    assert values.price_log == {1: 7.0}
    assert warnings(caplog) == []


@pytest.mark.parametrize("content", [None, "not json", json.dumps({"players": []})])
def test_a_missing_or_unreadable_identity_file_stops_the_run(tmp_path, monkeypatch, content):
    write(
        tmp_path, monkeypatch,
        rows=[{"player": "VEZENKOV, SASHA", "club": "OLY", "id": 11, "position": "Forward", "price": 20.1}],
    )
    path = tmp_path / "identity.json"
    path.unlink()
    if content is not None:
        path.write_text(content)

    with pytest.raises(identity.FileProblem, match="identity.json"):
        fantasy_join.join([player("A1", "VEZENKOV, SASHA")])


def test_the_command_line_reports_a_missing_identity_file_and_fails(tmp_path, monkeypatch, capsys):
    from elfantasy import analyze, cli

    write(tmp_path, monkeypatch)
    (tmp_path / "identity.json").unlink()
    monkeypatch.setattr(analyze, "load", lambda **_: overrides.apply([player("A1", "X, Y")], []))

    assert cli.main(["export", "--out", str(tmp_path / "out.json")]) == 1
    assert "identity.json" in capsys.readouterr().out


def test_the_game_s_position_is_taken_by_id_and_the_checked_file_covers_the_rest(
    tmp_path, monkeypatch
):
    write(
        tmp_path, monkeypatch,
        rows=[
            {"player": "SOMEONE, ELSE", "club": "PAN", "id": 4, "position": "Forward", "price": 9.0},
            # The name matches, the id does not: no longer binding.
            {"player": "FOURNIER, EVAN", "club": "OLY", "id": 5, "position": "Center", "price": 9.0},
        ],
        entries=[entry("Y1", 4, "YABUSELE, GUERSCHON"), entry("F1", None, "FOURNIER, EVAN")],
    )
    checked = tmp_path / "positions.json"
    checked.write_text(json.dumps({"players": [
        {"player": "YABUSELE, GUERSCHON", "positions": ["Center", "Forward"]},
        {"player": "FOURNIER, EVAN", "positions": ["Guard", "Forward"]},
    ]}))
    monkeypatch.setattr(overrides, "POSITIONS", checked)

    yabusele, fournier = overrides.apply([player("Y1", "YABUSELE, GUERSCHON", "PAN"),
                                          player("F1", "FOURNIER, EVAN")], [])

    assert yabusele.positions == ("Forward",)
    assert fournier.positions == ("Guard", "Forward")


# --- The game's own score of a line ------------------------------------------------------


def test_line_points_reads_the_games_own_scores_through_the_identity_file(tmp_path, monkeypatch):
    write(tmp_path, monkeypatch, entries=[entry("005985", 3765, "JAMES, MIKE"),
                                          entry("000898", 11549, "VALANCIUNAS, JONAS")])
    asked = []

    def round_scores(ids, *, ttl=None):
        asked.append(sorted(ids))
        # As the game's trends give them; 99999 is linked to nobody.
        return {3765: {1: 24.0, 2: 14.3}, 11549: {14: 3.0}, 99999: {1: 5.0}}

    monkeypatch.setattr(prices, "player_round_scores", round_scores)

    scores = fantasy_join.line_points("E2026")

    assert asked == [[3765, 11549]]
    assert scores == {("005985", 1): 24.0, ("005985", 2): 14.3, ("000898", 14): 3.0}


def test_line_points_is_empty_for_a_season_the_game_does_not_cover(tmp_path, monkeypatch):
    write(tmp_path, monkeypatch, entries=[entry("005985", 3765, "JAMES, MIKE")])
    monkeypatch.setattr(prices, "player_round_scores", lambda ids, **k: pytest.fail("asked the game"))

    assert fantasy_join.line_points("E2025") == {}
