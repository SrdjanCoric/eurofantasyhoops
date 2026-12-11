"""``elfantasy site-data`` writes ``round-preview.json``.

The command runs on the season's whole captured games feed (``samples/E2026-games-season.json``)
and the captured clubs feed (``samples/E2026-clubs.json``) through the package's own readers, as in
``test_site_data``. In the games feed rounds 1 to 14 are complete and round 15 has started, so the
preview round is 16. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import round_preview, site_status
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "round-preview.schema.json").read_text(encoding="utf-8"))
#: No standings, no injury list and no players: the key games and absences are tested in their own files.
NO_EXTRAS = {
    "standings": {"after_round": None, "tables": {"all": [], "home": [], "away": []}},
    "injuries": {"updated_at": None, "sources": [], "entries": []},
    "players": [],
    "done": set(),
}


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def feed_game(season, code: int) -> dict:
    return next(r for r in season.feed["games"]["data"] if r["gameCode"] == code)


def written(tmp_path) -> dict:
    assert test_site_data.run(tmp_path) == 0
    doc = test_site_data.read(tmp_path, "round-preview")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


# --- Games of the round ----------------------------------------------------------------


def test_the_preview_round_is_the_next_round_with_every_game_its_clubs_tipoff_and_venue(season, tmp_path):
    doc = written(tmp_path)

    status = test_site_data.read(tmp_path, "status")
    assert doc["round"] == status["next_round"] == 16
    assert [
        (g["id"], g["home"], g["away"], g["date"], g["arena"], g["city"]) for g in doc["games"]
    ] == [
        ("E2026-155", "ULK", "IST", "2026-12-10T17:45:00Z", "Ulker Sports and Event Hall", "Istanbul"),
        ("E2026-152", "ZAL", "BAS", "2026-12-10T18:00:00Z", "Zalgirio Arena", "Kaunas"),
        # Hapoel's home games are in Sofia, not at the Tel Aviv arena the clubs feed names.
        ("E2026-151", "HTA", "ASV", "2026-12-10T18:45:00Z", "Arena 8888 Sofia", None),
        # The Unipol Forum's address is in Assago, not Milan: no city rather than the club's.
        ("E2026-153", "MIL", "MUN", "2026-12-10T19:30:00Z", "Unipol Forum", None),
        ("E2026-157", "PAM", "RED", "2026-12-10T19:30:00Z", "Roig Arena", "Valencia"),
        # The schedule writes Paris's arena AVB11; the clubs feed gives the club AVB1.
        ("E2026-154", "PRS", "MAD", "2026-12-10T19:45:00Z", "Adidas Arena", "Paris"),
        ("E2026-156", "DUB", "BES", "2026-12-11T16:00:00Z", "Coca-Cola Arena", "Dubai"),
        # Its address is in Marousi, not Athens.
        ("E2026-160", "PAN", "OLY", "2026-12-11T19:15:00Z", "Telekom Center Athens", None),
        ("E2026-158", "VIR", "TEL", "2026-12-11T19:30:00Z", "Virtus Arena", "Bologna"),
        # Partizan plays this one at the Aleksandar Nikolic Hall, whose address is in Belgrade too.
        ("E2026-159", "PAR", "BAR", "2026-12-11T19:45:00Z", "Aleksandar Nikolic Hall", "Belgrade"),
    ]
    games = {g["id"]: g for g in test_site_data.read(tmp_path, "games")["games"]}
    assert all(games[g["id"]]["round"] == 16 and not games[g["id"]]["played"] for g in doc["games"])


def test_games_at_the_same_time_go_by_home_short_name(season, tmp_path):
    # Zalgiris (game 152) at Fenerbahce's time: Fenerbahce comes first though its game code is higher.
    feed_game(season, 152)["utcDate"] = feed_game(season, 155)["utcDate"]

    order = [g["id"] for g in written(tmp_path)["games"]]

    assert order[:2] == ["E2026-155", "E2026-152"]


def test_games_with_no_tipoff_go_last():
    games = [
        {"id": "E-1", "game_code": 1, "round": 3, "date": None, "home": "ASV", "away": "BAR", "played": False},
        {"id": "E-2", "game_code": 2, "round": 3, "date": "2026-12-10T19:00:00Z", "home": "ZAL", "away": "MAD", "played": False},
    ]
    names = {"ZAL": "Zalgiris", "BAR": "Barcelona", "ASV": "ASVEL", "MAD": "Real Madrid"}

    doc = round_preview.build(games, {}, {}, names, {"clubs": {}}, **NO_EXTRAS)

    assert [(g["id"], g["date"]) for g in doc["games"]] == [("E-2", "2026-12-10T19:00:00Z"), ("E-1", None)]


def test_a_missing_venue_or_city_is_null(season, tmp_path):
    feed_game(season, 152)["venue"] = None
    feed_game(season, 155)["venue"]["name"] = ""
    feed_game(season, 156)["venue"]["address"] = ""
    for club in season.feed["clubs"]["data"]:
        if club["code"] == "PAM":
            club["city"] = None

    games = {g["id"]: (g["arena"], g["city"]) for g in written(tmp_path)["games"]}

    assert games["E2026-152"] == (None, None)
    # The address still names Istanbul, so the city is known though the arena name is not.
    assert games["E2026-155"] == (None, "Istanbul")
    assert games["E2026-157"] == ("Roig Arena", None)
    # No address: nothing says where the arena is.
    assert games["E2026-156"] == ("Coca-Cola Arena", None)


@pytest.mark.parametrize(
    "given, shown",
    [
        ("ZALGIRIO ARENA", "Zalgirio Arena"),
        ("VITORIA-GASTEIZ", "Vitoria-Gasteiz"),
        ("COCA-COLA ARENA", "Coca-Cola Arena"),
        ("ARENA 8888 SOFIA", "Arena 8888 Sofia"),
        ("OAKA Altion", "OAKA Altion"),
        ("Kaunas", "Kaunas"),
        ("PalaDozza", "PalaDozza"),
        # Initials keep their capitals; joining words stay small after the first word.
        ("LDLC ARENA", "LDLC Arena"),
        ("SAP GARDEN", "SAP Garden"),
        ("BMW PARK", "BMW Park"),
        ("PEACE AND FRIENDSHIP STADIUM", "Peace and Friendship Stadium"),
        ("ULKER SPORTS AND EVENT HALL", "Ulker Sports and Event Hall"),
        ("PABELLON FUENTE DE SAN LUIS", "Pabellon Fuente de San Luis"),
        ("AND ARENA", "And Arena"),
        ("SAPPORO HALL", "Sapporo Hall"),
    ],
)
def test_a_name_in_capitals_only_is_recased_and_any_other_is_kept(given, shown):
    assert round_preview.recase(given) == shown


@pytest.mark.parametrize(
    "city, address, shown",
    [
        # Real venue addresses from the league schedule.
        ("Kaunas", "Karaliaus Mindaugo Av. 50, 44287 Kaunas", "Kaunas"),
        ("ISTANBUL", "Barbaros Mah. Ihlamur Sok. Batı Ataşehir, 34764 Istanbul, Turkiye ", "Istanbul"),
        ("Milan", "Via G. Di Vittorio 6, 20090 Assago", None),
        ("Athens", "37 Kifisias Avenue, 15123 Marousi", None),
        ("Munich", "Toni-Merkens-Weg 4, 80809 Munich - Germany", "Munich"),
        ("Lyon-Villeurbanne", "40/44 Av. Marcel Cerdan, 69100 Villeurbanne, France", None),
        ("Bologna", "Via Nannetti 1, 40122 Bologna - Italy", "Bologna"),
        # A whole word only, accents and capitals aside.
        ("Bar", "Barbaros Mah. 34764 Istanbul", None),
        ("Malaga", "Calle Mar 1, 29004 Málaga", "Malaga"),
        ("Kaunas", None, None),
        (None, "Karaliaus Mindaugo Av. 50, 44287 Kaunas", None),
    ],
)
def test_the_city_is_the_home_clubs_only_when_the_venue_address_names_it(city, address, shown):
    assert round_preview.venue_city(city, address) == shown


# --- Opponent difficulty by team -------------------------------------------------------


def test_every_club_of_the_round_has_one_difficulty_row_with_its_side_of_the_model(season, tmp_path):
    doc = written(tmp_path)

    difficulty = test_site_data.read(tmp_path, "difficulty")["clubs"]
    rows = {r["club"]: r for r in doc["difficulty"]}
    assert len(doc["difficulty"]) == len(rows) == 20
    for game in doc["games"]:
        code = int(game["id"].split("-")[1])
        home, away = rows[game["home"]], rows[game["away"]]
        assert (home["opponent"], home["home"], away["opponent"], away["home"]) == (game["away"], True, game["home"], False)
        for row in (home, away):
            team = next(f for f in difficulty[row["club"]] if f["game_code"] == code)["team"]
            assert row["level"] == team["level"]
        model = next(f for f in difficulty[game["home"]] if f["game_code"] == code)["team"]
        assert home["win_chance"] == int(model["win_chance"] * 100 + 0.5)
        assert home["win_chance"] + away["win_chance"] == 100
        assert home["expected_margin"] == round_preview.one_decimal(model["expected_margin"])
        assert away["expected_margin"] == -home["expected_margin"] or home["expected_margin"] == away["expected_margin"] == 0


def test_the_difficulty_rows_start_easiest_first_then_by_win_chance_then_by_short_name(season, tmp_path):
    doc = written(tmp_path)

    names = {c["code"]: c["short_name"] for c in test_site_data.read(tmp_path, "clubs")["clubs"]}
    keys = [(r["level"], -r["win_chance"], names[r["club"]].casefold()) for r in doc["difficulty"]]
    assert keys == sorted(keys)


def test_the_starting_order_breaks_ties_by_short_name_and_puts_a_missing_level_last():
    games = [
        {"id": "E-1", "game_code": 1, "round": 3, "date": None, "home": "ZAL", "away": "BAR", "played": False},
        {"id": "E-2", "game_code": 2, "round": 3, "date": None, "home": "ASV", "away": "MAD", "played": False},
    ]
    even = {"level": 3, "win_chance": 0.5, "expected_margin": 0.0}
    difficulty_doc = {"clubs": {
        "ZAL": [{"game_code": 1, "team": even}],
        "BAR": [{"game_code": 1, "team": even}],
        "ASV": [{"game_code": 2, "team": even}],
    }}
    names = {"ZAL": "Zalgiris", "BAR": "Barcelona", "ASV": "ASVEL", "MAD": "Real Madrid"}

    doc = round_preview.build(games, {}, {}, names, difficulty_doc, **NO_EXTRAS)

    assert [r["club"] for r in doc["difficulty"]] == ["ASV", "BAR", "ZAL", "MAD"]
    assert doc["difficulty"][-1] == {
        "club": "MAD", "opponent": "ASV", "home": False, "level": None, "win_chance": None, "expected_margin": None,
    }


@pytest.mark.parametrize(
    "chance, margin, home, away",
    [
        (0.905, 13.649, (91, 13.6), (9, -13.6)),
        (0.5, 0.04, (50, 0.0), (50, 0.0)),
        (0.4949, -0.05, (49, -0.1), (51, 0.1)),
        (0.125, 2.25, (13, 2.3), (87, -2.3)),
    ],
)
def test_win_chances_add_to_100_and_margins_mirror_after_rounding(chance, margin, home, away):
    games = [{"id": "E-1", "game_code": 1, "round": 3, "date": None, "home": "ZAL", "away": "BAR", "played": False}]
    difficulty_doc = {"clubs": {
        "ZAL": [{"game_code": 1, "team": {"level": 2, "win_chance": chance, "expected_margin": margin}}],
        "BAR": [{"game_code": 1, "team": {"level": 4, "win_chance": 1 - chance, "expected_margin": -margin}}],
    }}

    rows = {r["club"]: r for r in round_preview.build(games, {}, {}, {"ZAL": "Z", "BAR": "B"}, difficulty_doc, **NO_EXTRAS)["difficulty"]}

    assert (rows["ZAL"]["win_chance"], rows["ZAL"]["expected_margin"]) == home
    assert (rows["BAR"]["win_chance"], rows["BAR"]["expected_margin"]) == away
    assert str(rows["BAR"]["expected_margin"]) != "-0.0" and str(rows["ZAL"]["expected_margin"]) != "-0.0"


# --- The round in progress -------------------------------------------------------------


def test_while_a_round_is_in_progress_the_preview_is_its_games_still_to_play(season, tmp_path):
    # Round 15 of the captured feed: seven games played on Thursday, three left on Friday.
    played = [r for r in season.feed["games"]["data"] if r["round"] == 15 and r["played"]]
    season.lines = [test_site_data.line("P1", "One", "MAD", r["gameCode"], 15) for r in played]

    doc = written(tmp_path)

    status = test_site_data.read(tmp_path, "status")
    assert doc["round"] == status["current_round"] == 15
    assert status["next_round"] == 16
    assert [(g["id"], g["home"], g["away"]) for g in doc["games"]] == [
        ("E2026-146", "BES", "PAN"), ("E2026-147", "ZAL", "DUB"), ("E2026-150", "OLY", "ASV"),
    ]
    assert sorted(r["club"] for r in doc["difficulty"]) == ["ASV", "BES", "DUB", "OLY", "PAN", "ZAL"]
    assert sorted(c["club"] for c in doc["absences"]) == ["ASV", "BES", "DUB", "OLY", "PAN", "ZAL"]


def test_a_postponed_or_played_game_of_the_round_in_progress_is_left_out_with_its_clubs_absences():
    games = [
        {"id": "E-1", "game_code": 1, "round": 16, "date": "2026-12-10T18:00:00Z", "home": "ZAL", "away": "MAD", "played": True},
        {"id": "E-2", "game_code": 2, "round": 16, "date": "2026-12-11T19:00:00Z", "home": "ASV", "away": "BAR", "played": False},
        {"id": "E-3", "game_code": 3, "round": 16, "date": None, "home": "PAN", "away": "OLY", "played": False},
        {"id": "E-4", "game_code": 4, "round": 17, "date": "2026-12-16T19:00:00Z", "home": "ZAL", "away": "PAN", "played": False},
    ]
    names = {"ZAL": "Zalgiris", "MAD": "Real Madrid", "ASV": "ASVEL", "BAR": "Barcelona", "PAN": "Panathinaikos", "OLY": "Olympiacos"}
    entries = [
        {"player_code": code, "club": club, "status": "out", "expected_return": None}
        for code, club in (("P1", "ZAL"), ("P2", "ASV"), ("P3", "PAN"))
    ]
    extras = {
        **NO_EXTRAS,
        "injuries": {"updated_at": None, "sources": [], "entries": entries},
        "players": [{"code": code, "name": code} for code in ("P1", "P2", "P3")],
        "done": {"E-1"},
    }

    doc = round_preview.build(games, {}, {}, names, {"clubs": {}}, **extras)

    assert doc["round"] == 16
    assert [g["id"] for g in doc["games"]] == ["E-2"]
    assert {c["club"]: [p["player_code"] for p in c["players"]] for c in doc["absences"]} == {"ASV": ["P2"], "BAR": []}


# --- No preview round ------------------------------------------------------------------


def test_with_no_preview_round_the_file_says_so_and_holds_no_games(season, tmp_path):
    for row in season.feed["games"]["data"]:
        if row["round"] >= 16:
            row["played"] = True

    doc = written(tmp_path)

    assert doc == {"round": None, "games": [], "difficulty": [], "key_games": [], "absences": []}


# --- The schema and the committed sample -----------------------------------------------


def _full_doc() -> dict:
    return {
        "round": 16,
        "games": [{"id": "E2026-1", "home": "ZAL", "away": "BAS", "date": "2026-12-10T18:00:00Z", "arena": "Zalgirio Arena", "city": "Kaunas"}],
        "difficulty": [{"club": "ZAL", "opponent": "BAS", "home": True, "level": 2, "win_chance": 61, "expected_margin": 3.2}],
        "key_games": [{"id": "E2026-1", "top_eight": True, "expected_margin": 3.2}],
        "absences": [{"club": "ZAL", "players": [{"player_code": "P1", "status": "out", "applies": "round"}]}],
    }


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda d: d.update(extra=1), "$"),
        (lambda d: d.pop("games"), "$"),
        (lambda d: d.update(round="16"), "$.round"),
        (lambda d: d["games"][0].pop("city"), "$.games[0]"),
        (lambda d: d["games"][0].update(date="10 Dec"), "$.games[0].date"),
        (lambda d: d["games"][0].update(arena=""), "$.games[0].arena"),
        (lambda d: d["difficulty"][0].update(level=6), "$.difficulty[0].level"),
        (lambda d: d["difficulty"][0].update(win_chance=0.61), "$.difficulty[0].win_chance"),
        (lambda d: d["difficulty"][0].update(win_chance=101), "$.difficulty[0].win_chance"),
        (lambda d: d["difficulty"][0].update(extra=1), "$.difficulty[0]"),
        (lambda d: d["key_games"][0].update(expected_margin=-3.2), "$.key_games[0].expected_margin"),
        (lambda d: d["absences"][0]["players"][0].update(status="injured"), "$.absences[0].players[0].status"),
        (lambda d: d["absences"][0]["players"][0].update(applies="R16"), "$.absences[0].players[0].applies"),
        (lambda d: d["absences"][0].update(extra=1), "$.absences[0]"),
    ],
)
def test_the_round_preview_schema_is_strict(edit, where):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert errors and {e.json_path for e in errors} == {where}


def test_the_committed_sample_round_preview_fits_the_sample_games_status_and_difficulty():
    sample = test_site_data.REPO / "web" / "sample-data"
    read = lambda name: json.loads((sample / f"{name}.json").read_text(encoding="utf-8"))  # noqa: E731
    committed, games, status = read("round-preview"), read("games")["games"], read("status")

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    assert committed["round"] == site_status.next_round(games) == status["next_round"]
    assert sorted(g["id"] for g in committed["games"]) == sorted(status["next_round_games"])
    difficulty = read("difficulty")["clubs"]
    for row in committed["difficulty"]:
        game = next(f for f in difficulty[row["club"]] if f["round"] == committed["round"])
        assert (row["opponent"], row["home"], row["level"]) == (game["opponent"], game["home"], game["team"]["level"])
