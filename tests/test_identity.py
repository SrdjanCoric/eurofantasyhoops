"""The player identity file: slugs, linking fantasy rows, and the check."""

import json

import pytest

from elfantasy import identity


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("WRIGHT, MOSES", "moses-wright"),
        ("BALDWIN IV, WADE", "wade-baldwin-iv"),
        ("M'BAYE, AMATH", "amath-mbaye"),
        ("HAYES-DAVIS, NIGEL", "nigel-hayes-davis"),
        ("DONČIĆ, LUKA", "luka-doncic"),
        ("MÜLLER, JÖRG", "jorg-muller"),
        ("JONES JR., D.J.", "dj-jones-jr"),
        ("Nemanja Nedovic", "nemanja-nedovic"),
        ("  O'NEALE ,  ROYCE  ", "royce-oneale"),
    ],
)
def test_a_slug_is_the_name_in_reading_order_in_plain_lower_case(name, expected):
    assert identity.slug(name) == expected


def test_a_newcomer_with_a_name_already_in_the_file_gets_his_code_appended():
    slugs = identity.new_slugs({"moses-wright"}, [("014597", "WRIGHT, MOSES")])
    assert slugs == {"014597": "moses-wright-014597"}


def test_two_newcomers_with_one_name_the_lower_code_keeps_the_plain_slug():
    slugs = identity.new_slugs(set(), [("014597", "WRIGHT, MOSES"), ("009001", "WRIGHT, MOSES")])
    assert slugs == {"009001": "moses-wright", "014597": "moses-wright-014597"}


def test_newcomers_with_different_names_get_plain_slugs():
    slugs = identity.new_slugs({"sasha-vezenkov"}, [("1", "WRIGHT, MOSES"), ("2", "M'BAYE, AMATH")])
    assert slugs == {"1": "moses-wright", "2": "amath-mbaye"}


# --- Linking a round-list player to a league player -------------------------

CLUBS = {"RMB": "MAD", "PAO": "PAN", "ASV": "ASV", "OLY": "OLY"}


def league(code, name, club, jersey=""):
    return identity.LeaguePlayer(code=code, name=name, club=club, jersey=jersey)


def fantasy(id_, first, last, club, jersey=None):
    return {"id": id_, "first_name": first, "last_name": last, "club": club,
            "jersey": jersey, "position": "Guard"}


def test_a_full_name_links_after_removing_accents_punctuation_case_and_suffixes():
    roster = [
        league("1", "MILLS, PATTY", "ASV"),
        league("2", "BALDWIN, PATRICK", "MAD"),
        league("3", "MBAYE, AMATH", "PAN"),
        league("4", "DONČIĆ, LUKA", "MAD"),
        league("5", "WASHINGTON JR., TJ", "OLY"),
    ]
    rows = [
        fantasy(10, "Patty", "Mills", "ASV"),
        fantasy(11, "Patrick", "Baldwin Jr", "RMB"),
        fantasy(12, "Amath", "M'baye", "PAO"),
        fantasy(13, "Luka", "Doncic", "RMB"),
        fantasy(14, "T.J.", "Washington", "OLY"),
    ]
    links = identity.link(rows, roster, CLUBS)
    assert links.linked == {10: "1", 11: "2", 12: "3", 13: "4", 14: "5"}
    assert links.ties == {} and links.unlinked == []


def test_a_full_name_at_another_club_does_not_link():
    links = identity.link([fantasy(10, "Patty", "Mills", "OLY")], [league("1", "MILLS, PATTY", "ASV")], CLUBS)
    assert links.linked == {} and links.unlinked == [10]


def test_a_surname_and_jersey_link_when_the_first_name_differs():
    roster = [
        league("1", "ROGKAVOPOULOS, NIKOLAOS", "PAN", jersey="7"),
        league("2", "ROGKAVOPOULOS, DIMITRIS", "PAN", jersey="15"),
    ]
    links = identity.link([fantasy(10, "Nikos", "Rogkavopoulos", "PAO", jersey="7")], roster, CLUBS)
    assert links.linked == {10: "1"}


def test_the_only_player_at_the_club_with_the_surname_links():
    roster = [league("1", "GUEYE, MOUHAMADOU", "MAD", jersey="21"), league("2", "TAVARES, EDY", "MAD")]
    links = identity.link([fantasy(10, "Mo", "Gueye", "RMB", jersey="9")], roster, CLUBS)
    assert links.linked == {10: "1"}


def test_two_players_with_the_surname_and_no_other_clue_do_not_link():
    roster = [league("1", "SMITH, ADAM", "OLY"), league("2", "SMITH, BEN", "OLY")]
    links = identity.link([fantasy(10, "Al", "Smith", "OLY")], roster, CLUBS)
    assert links.linked == {} and links.ties == {} and links.unlinked == [10]


def test_two_league_players_for_the_first_matching_rule_are_a_tie():
    roster = [league("1", "SMITH, ADAM", "OLY", "4"), league("2", "SMITH, ADAM", "OLY", "5")]
    links = identity.link([fantasy(10, "Adam", "Smith", "OLY", "4")], roster, CLUBS)
    # The full-name rule matches both, so the jersey is never consulted.
    assert links.linked == {} and links.unlinked == []
    assert [p.code for p in links.ties[10]] == ["1", "2"]


def test_a_fantasy_player_with_no_league_player_is_unlinked():
    links = identity.link([fantasy(10, "Mouhammad", "Faye", "OLY")], [league("1", "MILLS, PATTY", "ASV")], CLUBS)
    assert links.unlinked == [10]


def test_a_club_missing_from_the_code_table_links_nobody():
    links = identity.link([fantasy(10, "Patty", "Mills", "XXX")], [league("1", "MILLS, PATTY", "XXX")], CLUBS)
    assert links.unlinked == [10]


# --- Reading the league side -------------------------------------------------


def line(code, name, club, round_number):
    from elfantasy.gamelog import Line

    return Line(code, name, club, round_number, round_number, "OPP", True, True, True,
                20.0, 10.0, 8.0, 3.0, 1.0, 0.0, 1.0, 0.0, 1.0, 2.0)


def test_league_players_are_the_roster_plus_box_score_players_not_on_it(monkeypatch):
    from elfantasy import api, gamelog
    from elfantasy.models import Player

    roster = [Player(code="1", name="MILLS, PATTY", team_code="ASV", position="Guard", dorsal="8")]
    lines = [
        line("1", "MILLS, PATTY", "ASV", 1),
        line("2", "GONE, EARLY", "OLY", 1),
        line("2", "GONE, EARLY", "PAN", 3),
    ]
    monkeypatch.setattr(api, "get_players", lambda season: roster)
    monkeypatch.setattr(api, "get_games", lambda season: ["games"])
    seen = {}

    def fetch(season, games, *, ttl=None, strict=False):
        seen.update(season=season, games=games, strict=strict)
        return lines

    monkeypatch.setattr(gamelog, "fetch", fetch)
    players = identity.league_players("E2026")
    assert players == [
        identity.LeaguePlayer("1", "MILLS, PATTY", "ASV", "8"),
        identity.LeaguePlayer("2", "GONE, EARLY", "PAN", ""),
    ]
    assert seen == {"season": "E2026", "games": ["games"], "strict": True}


def test_a_strict_box_score_read_fails_instead_of_skipping_a_game(monkeypatch):
    from datetime import datetime, timezone

    from elfantasy import gamelog
    from elfantasy.models import Game

    game = Game(game_code=1, season="E2026", round_number=1, phase="RS",
                date=datetime(2026, 10, 1, tzinfo=timezone.utc), home_code="ASV",
                away_code="OLY", played=True, home_score=80, away_score=70)

    def unreachable(url, params=None, *, ttl=None, **_):
        raise RuntimeError("GET failed after 3 attempts")

    monkeypatch.setattr(gamelog, "get_json", unreachable)
    assert gamelog.fetch("E2026", [game]) == []
    with pytest.raises(RuntimeError):
        gamelog.fetch("E2026", [game], strict=True)


# --- The check -----------------------------------------------------------------


def clean():
    """A consistent set of inputs: two league players, one fantasy-only row."""
    doc = {
        "players": [
            {"code": "001", "fantasy_id": 10, "slug": "patty-mills", "name": "MILLS, PATTY"},
            {"code": "002", "fantasy_id": None, "slug": "edy-tavares", "name": "TAVARES, EDY"},
        ],
        "fantasy_only": [
            {"fantasy_id": 30, "name": "Tyler Ennis", "club": "RMB", "reason": "not in the league feed"},
        ],
    }
    snapshot = {
        "fetched": "2026-12-03",
        "round": 15,
        "players": [
            {"id": 10, "first_name": "Patty", "last_name": "Mills", "club": "ASV", "jersey": "8", "position": "Guard"},
            {"id": 30, "first_name": "Tyler", "last_name": "Ennis", "club": "RMB", "jersey": "11", "position": "Guard"},
        ],
    }
    clubs = [{"code": "ASV", "fantasy_code": "ASV"}, {"code": "MAD", "fantasy_code": "RMB", "short_name": "Real"}]
    league_side = [league("001", "MILLS, PATTY", "ASV"), league("002", "TAVARES, EDY", "MAD")]
    return doc, snapshot, clubs, league_side, {10, 30}


def run_check(doc, snapshot, clubs, league_side, known):
    return identity.check(doc, snapshot, clubs, league_side, known)


def kinds(problems):
    return [p.kind for p in problems]


def test_a_clean_file_has_no_problems():
    assert run_check(*clean()) == []


#: A matched row of the game's season table (fantasy-positions.json), as the committed file holds
#: Markus Howard's: in the table with an id, though not in the round-16 player list.
TABLE_ROW = {"player": "TAVARES, EDY", "club": "RMB", "position": "Center", "price": 7.1, "fantasy_name": "E. Tavares",
             "points": 0.7, "owned": None, "id": 40}


def test_an_entry_with_no_fantasy_id_that_the_season_table_links_to_an_unused_id_is_named():
    problems = identity.check(*clean(), table=[TABLE_ROW])

    assert [(p.kind, p.detail) for p in problems] == [
        (identity.NOT_LINKED, "002 · TAVARES, EDY · fantasy id 40 at RMB"),
    ]


@pytest.mark.parametrize(
    "row",
    [
        {**TABLE_ROW, "id": 30},  # the id is already in fantasy_only
        {**TABLE_ROW, "player": "MILLS, PATTY"},  # his entry already has an id
        {**TABLE_ROW, "position": "Head Coach"},
        {**TABLE_ROW, "id": None},
    ],
)
def test_a_table_row_already_accounted_for_or_with_no_id_is_no_problem(row):
    assert identity.check(*clean(), table=[row]) == []


def test_a_league_player_with_no_entry_is_printed_with_likely_fantasy_rows():
    doc, snapshot, clubs, league_side, known = clean()
    league_side.append(league("003", "MILLS, DAVID", "ASV"))
    snapshot["players"].append(
        {"id": 40, "first_name": "Dave", "last_name": "Mills", "club": "ASV", "jersey": "3", "position": "Guard"}
    )
    doc["fantasy_only"].append({"fantasy_id": 40, "name": "Dave Mills", "club": "ASV", "reason": "x"})
    known.add(40)
    problems = run_check(doc, snapshot, clubs, league_side, known)
    assert kinds(problems) == [identity.NO_ENTRY]
    detail = problems[0].detail
    assert "003" in detail and "MILLS, DAVID" in detail and "ASV" in detail
    assert "10 Patty Mills" in detail and "40 Dave Mills" in detail


def test_a_snapshot_player_nobody_accounts_for_is_a_problem():
    doc, snapshot, clubs, league_side, known = clean()
    doc["fantasy_only"] = []
    problems = run_check(doc, snapshot, clubs, league_side, known)
    assert kinds(problems) == [identity.UNACCOUNTED]
    assert problems[0].detail == "30 · Tyler Ennis · RMB"


def test_a_head_coach_in_the_snapshot_is_ignored():
    doc, snapshot, clubs, league_side, known = clean()
    snapshot["players"].append(
        {"id": 50, "first_name": "Sergio", "last_name": "Scariolo", "club": "RMB", "jersey": None, "position": "Head Coach"}
    )
    assert run_check(doc, snapshot, clubs, league_side, known) == []


def test_a_club_missing_from_the_code_table_is_a_problem_on_either_side():
    doc, snapshot, clubs, league_side, known = clean()
    league_side.append(league("009", "NEW, GUY", "XXX"))
    doc["players"].append({"code": "009", "fantasy_id": None, "slug": "guy-new", "name": "NEW, GUY"})
    snapshot["players"][1]["club"] = "YYY"
    doc["fantasy_only"][0]["club"] = "YYY"
    problems = [p for p in run_check(doc, snapshot, clubs, league_side, known) if p.kind == identity.NO_CLUB]
    assert sorted(p.detail for p in problems) == ["XXX", "YYY"]


@pytest.mark.parametrize(
    ("field", "value", "kind"),
    [
        ("code", "001", identity.DUPLICATE),
        ("slug", "patty-mills", identity.DUPLICATE),
        ("fantasy_id", 10, identity.DUPLICATE),
        ("fantasy_id", 30, identity.BOTH_LISTS),
        ("fantasy_id", 99, identity.UNKNOWN_ID),
        ("slug", "", identity.BAD_SLUG),
        ("slug", "edy_tavares", identity.BAD_SLUG),
        ("slug", "Edy-Tavares", identity.BAD_SLUG),
    ],
)
def test_entry_mistakes_are_problems(field, value, kind):
    doc, snapshot, clubs, league_side, known = clean()
    doc["players"][1][field] = value
    assert kind in kinds(run_check(doc, snapshot, clubs, league_side, known))


def test_a_fantasy_only_id_unknown_to_the_fantasy_data_is_a_problem():
    doc, snapshot, clubs, league_side, known = clean()
    known.discard(30)
    assert kinds(run_check(doc, snapshot, clubs, league_side, known)) == [identity.UNKNOWN_ID]


def test_an_entry_no_longer_in_the_league_is_allowed():
    doc, snapshot, clubs, league_side, known = clean()
    league_side.pop()
    assert run_check(doc, snapshot, clubs, league_side, known) == []


def test_the_summary_counts_entries_with_and_without_a_fantasy_id():
    doc = clean()[0]
    assert identity.summary(doc) == (
        "player-identity.json is consistent: 2 players, 1 with a fantasy id, "
        "1 without; 1 fantasy-only row"
    )


# --- Reading the committed files, and the command --------------------------

@pytest.fixture
def files(tmp_path, monkeypatch):
    """The clean inputs written where the command reads them."""
    from elfantasy import gamelog, overrides, prices

    doc, snapshot, clubs, league_side, known = clean()
    paths = {
        "identity": tmp_path / "player-identity.json",
        "snapshot": tmp_path / "fantasy-round-players.json",
        "clubs": tmp_path / "club-codes.json",
        "fantasy": tmp_path / "fantasy-positions.json",
        "history": tmp_path / "price-history.json",
    }
    paths["identity"].write_text(json.dumps(doc))
    paths["snapshot"].write_text(json.dumps(snapshot))
    paths["clubs"].write_text(json.dumps({"clubs": clubs}))
    paths["fantasy"].write_text(json.dumps({"players": [{"id": 10}], "unmatched": [], "coaches": []}))
    paths["history"].write_text(json.dumps({"15": {"30": 4.5}}))
    monkeypatch.setattr(identity, "IDENTITY", paths["identity"])
    monkeypatch.setattr(identity, "CLUB_CODES", paths["clubs"])
    monkeypatch.setattr(prices, "ROUND_PLAYERS", paths["snapshot"])
    monkeypatch.setattr(overrides, "FANTASY", paths["fantasy"])
    monkeypatch.setattr(prices, "HISTORY", paths["history"])
    monkeypatch.setattr(identity, "league_players", lambda season, *, ttl=None: league_side)
    return paths


def test_known_ids_come_from_the_fantasy_file_and_the_price_history(files):
    files["fantasy"].write_text(json.dumps(
        {"players": [{"id": 1}, {"player": "NO ID"}], "unmatched": [{"id": 2}], "coaches": [{"id": 3}]}
    ))
    files["history"].write_text(json.dumps({"1": {"4": 5.0}, "2": {"5": 6.0}}))
    assert identity.known_fantasy_ids() == {1, 2, 3, 4, 5}


@pytest.mark.parametrize("name", ["identity", "snapshot", "clubs"])
def test_a_missing_or_broken_input_file_is_named(files, name):
    files[name].unlink()
    with pytest.raises(identity.FileProblem, match=files[name].name):
        identity.load_inputs()
    files[name].write_text("{not json")
    with pytest.raises(identity.FileProblem, match=files[name].name):
        identity.load_inputs()


@pytest.mark.parametrize(
    ("name", "document"),
    [
        ("identity", {"players": []}),
        ("identity", {"players": [{"code": 11987, "fantasy_id": 1, "slug": "a", "name": "A"}], "fantasy_only": []}),
        ("identity", {"players": [{"code": "1", "fantasy_id": "1", "slug": "a", "name": "A"}], "fantasy_only": []}),
        ("identity", {"players": [{"code": "1", "fantasy_id": True, "slug": "a", "name": "A"}], "fantasy_only": []}),
        ("identity", {"players": [], "fantasy_only": [{"fantasy_id": None, "name": "A", "club": "X", "reason": "r"}]}),
        ("identity", {"players": [], "fantasy_only": [{"fantasy_id": 1, "name": "A", "club": "X"}]}),
        ("snapshot", {"fetched": "2026-12-03", "players": []}),
        ("snapshot", {"fetched": "2026-12-03", "round": 15, "players": [
            {"id": 1, "first_name": "A", "last_name": "B", "club": "X", "jersey": 7, "position": "Guard"}]}),
        ("clubs", {"clubs": [{"code": "MAD"}]}),
        ("clubs", [{"code": "MAD", "fantasy_code": "RMB"}]),
    ],
)
def test_an_input_file_in_the_wrong_shape_is_named(files, name, document):
    files[name].write_text(json.dumps(document))
    with pytest.raises(identity.FileProblem, match=files[name].name):
        identity.load_inputs()


def snapshot_of(paths):
    return {name: path.read_bytes() for name, path in paths.items()}


def test_the_command_passes_with_the_summary_and_changes_no_file(files, capsys):
    from elfantasy import cli

    before = snapshot_of(files)
    assert cli.main(["identity-check"]) == 0
    out = capsys.readouterr().out
    assert "2 players, 1 with a fantasy id, 1 without" in out
    assert snapshot_of(files) == before


def test_the_command_fails_and_names_a_player_whose_entry_was_removed(files, capsys):
    from elfantasy import cli

    doc = json.loads(files["identity"].read_text())
    doc["players"] = [e for e in doc["players"] if e["code"] != "002"]
    files["identity"].write_text(json.dumps(doc))
    before = snapshot_of(files)
    assert cli.main(["identity-check"]) == 1
    out = capsys.readouterr().out
    assert identity.NO_ENTRY in out and "002 · TAVARES, EDY · MAD" in out
    assert snapshot_of(files) == before


def test_the_command_fails_when_an_input_file_is_broken(files, capsys):
    from elfantasy import cli

    files["snapshot"].unlink()
    assert cli.main(["identity-check"]) == 1
    assert "fantasy-round-players.json" in capsys.readouterr().out


def test_the_command_fails_when_the_league_data_cannot_be_read(files, monkeypatch, capsys):
    from elfantasy import cli

    def unreachable(season, *, ttl=None):
        raise RuntimeError("GET https://api-live.euroleague.net/... failed after 3 attempts")

    monkeypatch.setattr(identity, "league_players", unreachable)
    assert cli.main(["identity-check"]) == 1
    assert "league data could not be read" in capsys.readouterr().out


# --- Writing the automatic links ---------------------------------------------------------

def test_the_committed_file_is_written_back_byte_for_byte():
    text = identity.IDENTITY.read_text(encoding="utf-8")
    assert identity.dump(json.loads(text)) == text


def test_write_saves_the_automatic_links_and_new_entries_for_a_person_to_commit(files, monkeypatch, capsys):
    from elfantasy import cli

    doc = json.loads(files["identity"].read_text())
    doc["players"][0]["fantasy_id"] = None
    files["identity"].write_text(identity.dump(doc))
    newcomer = league("003", "HEZONJA, MARIO", "MAD")
    monkeypatch.setattr(identity, "league_players", lambda season, *, ttl=None: [*clean()[3], newcomer])

    assert cli.main(["identity-check", "--write"]) == 0

    written = files["identity"].read_text()
    assert written == identity.dump(json.loads(written))
    entries = {e["code"]: e for e in json.loads(written)["players"]}
    assert entries["001"]["fantasy_id"] == 10
    assert entries["003"] == {"code": "003", "fantasy_id": None, "slug": "mario-hezonja", "name": "HEZONJA, MARIO"}
    out = capsys.readouterr().out
    assert "001" in out and "003" in out and "player-identity.json" in out


def test_without_write_the_automatic_links_are_reported_and_nothing_is_written(files, capsys):
    from elfantasy import cli

    doc = json.loads(files["identity"].read_text())
    doc["players"][0]["fantasy_id"] = None
    files["identity"].write_text(identity.dump(doc))
    before = snapshot_of(files)

    assert cli.main(["identity-check"]) == 1

    assert snapshot_of(files) == before
