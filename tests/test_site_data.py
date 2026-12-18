"""``elfantasy site-data``: the files the public site is built from.

The league feed is served from the captured samples in ``samples/`` through the
package's own readers, so every file is built from data in the shape the feed
really sends. The committed identity, club and fantasy files are read for real
unless a test points a path at a temporary copy. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import dataclasses
import json
import os
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import jsonschema
import pytest
import requests

from elfantasy import accuracy, analyze, api, cli, config, domestic, fantasy_join, gamelog, identity, injury_list, playbyplay, shots, site_data
from elfantasy.models import Game

SAMPLES = Path(__file__).parent / "samples"
REPO = Path(__file__).resolve().parents[1]
SCHEMAS = REPO / "schemas" / "site-data"
FILES = ["accuracy-warnings.json", "all-players.json", "club-pages.json", "clubs.json", "coaches.json", "defence-vs-position.json", "difficulty.json", "domestic.json", "games.json", "head-to-head.json", "injuries.json", "injury-page.json", "injury-phrases.json", "latest-video.json", "leaders.json", "match-clubs.json", "matches.json", "member/compare.json", "member/game-projections.json", "member/prices.json", "member/projections.json", "member/round-picks.json", "meta.json", "news.json", "player-difficulty.json", "players.json", "round-awards.json", "round-cards.json", "round-pages.json", "round-preview.json", "standings.json", "status.json", "rising-minutes.json", "team-advanced.json", "team-ratings.json", "value-board.json"]
#: The top-level entries of the output folder: each file of FILES or its folder, and the per-item folders.
TOP_LEVEL = sorted({name.split("/")[0] for name in FILES} | {"players", "box-scores"})
FEED = {
    name: json.loads((SAMPLES / f"E2026-{name}.json").read_text(encoding="utf-8"))
    for name in ("clubs", "people", "games")
}
#: Injury inputs for calling ``site_data.build`` directly: no source could be read.
NO_INJURY_SOURCES = injury_list.Inputs(
    manual="not read", report="not read", sphere="not read", flags="not read", today=date(2026, 12, 4),
)
UTC_TIME = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


@pytest.fixture(autouse=True)
def no_network(monkeypatch, tmp_path_factory):
    def refuse(*args, **kwargs):
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(requests.Session, "request", refuse)
    # An empty cache, so no page downloaded by a real run (the injury report) is read here.
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path_factory.mktemp("cache"))
    # Photos and crests are tested in test_site_images; here only the data files are written.
    monkeypatch.setenv("EFH_IMAGES", "off")


class League:
    """The feed the fake league serves: editable copies of the samples, and box-score lines."""

    def __init__(self) -> None:
        self.feed = copy.deepcopy(FEED)
        self.lines: list[gamelog.Line] = []
        #: The shot records the shot reader returns for the season.
        self.shots: list[shots.Shot] = []
        #: The rebuilt or left-out games the play-by-play reader returns for the season.
        self.playbyplay: list[playbyplay.UsedGame | playbyplay.LeftOut] = []
        self.season = "E2026"
        #: The cache lifetime each box-score read was asked for.
        self.ttls: list[int | None] = []
        #: The official team totals the box-score reader returns for the season.
        self.totals: list[gamelog.TeamTotal] = []
        #: The fantasy game's own score of a line: (player code, round) -> points.
        self.line_points: dict[tuple[str, int], float] = {}
        #: Head coach's fantasy id -> round -> the game's own score.
        self.coach_points: dict[int, dict[int, float]] = {}

    def rows(self, name: str, code: str) -> list[dict]:
        """The sample rows of ``name`` for player or game ``code``."""
        if name == "people":
            return [r for r in self.feed[name]["data"] if r["person"]["code"] == code]
        return [r for r in self.feed[name]["data"] if r["gameCode"] == int(code)]


@pytest.fixture
def league(monkeypatch) -> League:
    """The 2026 season served from the samples through the package's own feed readers."""
    served = League()

    def get_json(url, params=None, **kwargs):
        if f"/seasons/{served.season}/" not in url or (params or {}).get("offset"):
            return {"data": [], "total": 0}
        return served.feed[url.rsplit("/", 1)[-1]]

    def fetch(season, games, *, ttl=None, **kwargs):
        if season != served.season:
            return []
        served.ttls.append(ttl)
        return list(served.lines)

    monkeypatch.setattr(api, "get_json", get_json)
    monkeypatch.setattr(api, "get_player_stats", lambda *a, **k: [])
    monkeypatch.setattr(gamelog, "fetch", fetch)
    monkeypatch.setattr(
        gamelog, "fetch_season",
        lambda season, games, **kwargs: (fetch(season, games, **kwargs), list(served.totals) if season == served.season else []),
    )
    monkeypatch.setattr(fantasy_join, "line_points", lambda *a, **k: dict(served.line_points))
    monkeypatch.setattr(fantasy_join, "coach_points",
                        lambda season, ids, **k: {i: served.coach_points[i] for i in ids if i in served.coach_points})
    monkeypatch.setattr(
        shots, "fetch", lambda season, games, **kwargs: list(served.shots) if season == served.season else []
    )
    monkeypatch.setattr(
        playbyplay, "fetch",
        lambda season, games, lines, **kwargs: list(served.playbyplay) if season == served.season else [],
    )
    # The fake league's few made-up lines do not add up to the sample games' scores, so the accuracy
    # checks would hide most of what these tests read; test_accuracy_checks runs them.
    monkeypatch.setattr(accuracy, "RUN_ORDER", ())
    # For the same reason the points check keeps every line; test_site_data_refresh_stats runs it.
    monkeypatch.setattr(gamelog, "add_up", lambda lines, totals, games, unread=None: gamelog.AddUp(
        list(lines), list(totals), []))
    # Every Spanish club is covered with no game read; test_site_data_domestic reads the ACB samples.
    monkeypatch.setattr(domestic, "read", lambda teams, players, **kwargs: {
        team.code: domestic.ClubReport(team.code, domestic.LEAGUE if team.code in domestic.COVERED else None)
        for team in teams
    })
    return served


def run(out: Path, *flags: str) -> int:
    return cli.main([*flags, "site-data", "--out", str(out)])


def read(out: Path, name: str) -> dict:
    return json.loads((out / f"{name}.json").read_text(encoding="utf-8"))


def line(code: str, name: str, club: str, game_code: int, rnd: int) -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=name, team_code=club, game_code=game_code,
        round_number=rnd, opponent="BAR", home=True, won=True, started=False, minutes=12.0,
        pir=5.0, points=4.0, rebounds=2.0, assists=1.0, steals=0.0, turnovers=1.0, blocks=0.0,
        fouls_drawn=1.0, fouls_committed=2.0,
    )


def total(club: str, game_code: int, rnd: int = 1, **numbers: float) -> gamelog.TeamTotal:
    """An official team total of ``club`` in game ``game_code``; every number not given is 0."""
    zero = {f.name: 0.0 for f in dataclasses.fields(gamelog.TeamTotal) if f.type in ("float", float)}
    return gamelog.TeamTotal(team_code=club, game_code=game_code, round_number=rnd, **{**zero, **numbers})


def with_identity(monkeypatch, tmp_path: Path, edit) -> None:
    """Point the command at a copy of the identity file with ``edit`` applied."""
    doc = json.loads(identity.IDENTITY.read_text(encoding="utf-8"))
    edit(doc)
    path = tmp_path / "player-identity.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    monkeypatch.setattr(identity, "IDENTITY", path)


def without_club(monkeypatch, tmp_path: Path, code: str) -> None:
    """Point the command at a copy of the club code table without club ``code``."""
    doc = json.loads(identity.CLUB_CODES.read_text(encoding="utf-8"))
    doc["clubs"] = [c for c in doc["clubs"] if c["code"] != code]
    path = tmp_path / "club-codes.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    monkeypatch.setattr(identity, "CLUB_CODES", path)


def earlier_run(out: Path) -> dict[str, bytes]:
    """A folder holding files from an earlier good run and one the command does not own."""
    out.mkdir(parents=True)
    (out / "meta.json").write_text('{"season": "E2026"}\n', encoding="utf-8")
    (out / "players.json").write_text('{"players": []}\n', encoding="utf-8")
    (out / "notes.txt").write_text("kept\n", encoding="utf-8")
    return contents(out)


def contents(out: Path) -> dict[str, bytes]:
    return {p.name: p.read_bytes() for p in out.iterdir()}


def refused(out: Path, capsys, *flags: str) -> str:
    """Run the command expecting a refusal that leaves ``out`` as it was; the printed text."""
    before = contents(out) if out.exists() else None
    assert run(out, *flags) != 0
    if before is None:
        assert not out.exists()
    else:
        assert contents(out) == before
    return " ".join(capsys.readouterr().out.split())


def sample_players() -> list[dict]:
    return [r for r in FEED["people"]["data"] if r.get("typeName") == "Player"]


# --- Display names -------------------------------------------------------------------


@pytest.mark.parametrize(
    "spelling, name, surname",
    [
        ("WRIGHT, MOSES", "Moses Wright", "Wright"),
        ("BALDWIN IV, WADE", "Wade Baldwin IV", "Baldwin IV"),
        ("HAYES-DAVIS, NIGEL", "Nigel Hayes-Davis", "Hayes-Davis"),
        ("M'BAYE, AMATH", "Amath M'Baye", "M'Baye"),
        ("DE COLO, NANDO", "Nando De Colo", "De Colo"),
        ("CLARK III, JIMMY", "Jimmy Clark III", "Clark III"),
        ("WASHINGTON JR, TYTY", "TyTy Washington Jr.", "Washington Jr."),
        ("BACOT JR., ARMANDO", "Armando Bacot Jr.", "Bacot Jr."),
        ("ALSTON JR. , DERRICK", "Derrick Alston Jr.", "Alston Jr."),
        ("FODZO DADA, MARC-OWEN", "Marc-Owen Fodzo Dada", "Fodzo Dada"),
        ("BRISSETT, O'SHAE J", "O'Shae J Brissett", "Brissett"),
        ("ŠVOB, MATEO", "Mateo Švob", "Švob"),
        ("MCCOLLUM, ERRICK", "Errick McCollum", "McCollum"),
        ("MILLER-MCINTYRE, CODI", "Codi Miller-McIntyre", "Miller-McIntyre"),
        ("SHORTS, TJ", "TJ Shorts", "Shorts"),
        ("JONES, TY", "Ty Jones", "Jones"),
        ("COLE, AJ", "AJ Cole", "Cole"),
        ("SMITH, T.J.", "T.J. Smith", "Smith"),
        ("NG, KEVIN", "Kevin Ng", "Ng"),
        ("NIKOLA MIROTIC", "Nikola Mirotic", "Mirotic"),
        ("TJ SHORTS", "TJ Shorts", "Shorts"),
    ],
)
def test_a_league_spelling_becomes_a_display_name_and_a_surname(spelling, name, surname):
    assert site_data.display_name(spelling) == name
    assert site_data.surname(spelling) == surname


@pytest.mark.parametrize("season, label", [("E2026", "2026-27"), ("E2099", "2099-00")])
def test_the_season_label_is_the_start_year_and_the_next_years_last_two_digits(season, label):
    assert site_data.season_label(season) == label


# --- The four files ------------------------------------------------------------------


def test_the_command_writes_exactly_the_four_files_into_a_folder_it_creates(league, tmp_path):
    out = tmp_path / "site" / "data"

    assert run(out) == 0

    assert sorted(p.name for p in out.iterdir()) == TOP_LEVEL


def test_meta_holds_the_season_its_label_and_the_build_time_in_utc(league, tmp_path):
    before = datetime.now(timezone.utc).replace(microsecond=0)
    assert run(tmp_path) == 0
    meta = read(tmp_path, "meta")

    assert list(meta) == ["season", "season_label", "generated_at"]
    assert meta["season"] == "E2026" and meta["season_label"] == "2026-27"
    assert UTC_TIME.match(meta["generated_at"])
    built = datetime.strptime(meta["generated_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    assert before <= built <= datetime.now(timezone.utc) + timedelta(seconds=1)


def test_clubs_are_every_club_in_code_order_with_the_table_abbreviation_and_short_name(
    league, tmp_path
):
    next(r for r in league.feed["clubs"]["data"] if r["code"] == "ZAL")["country"] = None
    assert run(tmp_path) == 0
    clubs = read(tmp_path, "clubs")["clubs"]

    assert [c["code"] for c in clubs] == sorted(r["code"] for r in FEED["clubs"]["data"])
    assert len(clubs) == 20
    by_code = {c["code"]: c for c in clubs}
    assert list(by_code["MUN"].items()) == [
        ("code", "MUN"), ("fantasy_code", "BAY"), ("name", "FC Bayern Munich"),
        ("short_name", "Bayern"), ("country", "Germany"), ("crest_file", None),
    ]
    assert by_code["ZAL"]["country"] is None
    table = {r["code"]: r for r in json.loads(identity.CLUB_CODES.read_text())["clubs"]}
    for club in clubs:
        assert club["fantasy_code"] == table[club["code"]]["fantasy_code"]
        assert club["short_name"] == table[club["code"]]["short_name"]


def test_the_club_table_carries_the_mockup_short_name_of_all_20_clubs():
    rows = json.loads(identity.CLUB_CODES.read_text())["clubs"]
    assert {r["code"]: r["short_name"] for r in rows} == {
        "ASV": "ASVEL", "BAR": "Barcelona", "BAS": "Baskonia", "BES": "Besiktas", "DUB": "Dubai",
        "HTA": "Hapoel TLV", "IST": "Efes", "MAD": "Real Madrid", "MIL": "Milan", "MUN": "Bayern",
        "OLY": "Olympiacos", "PAM": "Valencia", "PAN": "Panathinaikos", "PAR": "Partizan",
        "PRS": "Paris", "RED": "Crvena Zvezda", "TEL": "Maccabi", "ULK": "Fenerbahce",
        "VIR": "Virtus", "ZAL": "Zalgiris",
    }
    assert all(set(r) == {"code", "fantasy_code", "short_name"} for r in rows)


def test_players_are_every_rostered_player_in_code_order_with_identity_and_position(
    league, tmp_path
):
    (league.rows("people", "012606")[0])["dorsal"] = "00"
    (league.rows("people", "013699")[0])["dorsal"] = ""
    assert run(tmp_path) == 0
    players = read(tmp_path, "players")["players"]

    codes = [p["code"] for p in players]
    assert codes == sorted({r["person"]["code"] for r in sample_players()})
    by_code = {p["code"]: p for p in players}
    assert list(by_code["012606"].items()) == [
        ("code", "012606"), ("slug", "mckinley-wright-iv"), ("fantasy_id", 4096),
        ("name", "McKinley Wright IV"), ("surname", "Wright IV"), ("club", "DUB"),
        ("position", "Guard"), ("shirt_number", "00"), ("credits", 10.7), ("left_club_on", None),
        ("photo_file", None), ("thumb_file", None),
    ]
    assert by_code["013699"]["shirt_number"] is None
    assert by_code["013699"]["surname"] == "Clark III"
    entries = {e["code"]: e for e in identity.load_identity()["players"]}
    for player in players:
        assert player["slug"] == entries[player["code"]]["slug"]
        assert player["fantasy_id"] == entries[player["code"]]["fantasy_id"]
        assert player["position"] in ("Guard", "Forward", "Center")


def test_a_player_with_a_price_but_no_game_this_season_still_has_his_credits(league, tmp_path):
    league.lines = []
    assert run(tmp_path) == 0

    players = {p["code"]: p for p in read(tmp_path, "players")["players"]}

    # No line at all this season, so all-players.json has no row for him; players.json has his price.
    assert "012606" not in {r["code"] for r in read(tmp_path, "all-players")["players"]}
    assert players["012606"]["credits"] == 10.7


def test_the_season_and_no_cache_flags_reach_the_league_load(league, tmp_path):
    league.season = "E2027"
    assert run(tmp_path / "cached") == 0
    assert run(tmp_path / "fresh", "--season", "E2027", "--no-cache") == 0
    # Without --season the command reads the current season, which this fake league does not serve.
    assert read(tmp_path / "cached", "clubs")["clubs"] == []

    meta = read(tmp_path / "fresh", "meta")
    assert (meta["season"], meta["season_label"]) == ("E2027", "2027-28")
    games = read(tmp_path / "fresh", "games")["games"]
    assert games and all(g["id"].startswith("E2027-") and g["season"] == "E2027" for g in games)
    assert league.ttls[-1] == 0


def test_a_rostered_player_with_no_position_anywhere_is_written_with_null(league, monkeypatch, tmp_path):
    from elfantasy import fantasy_join, overrides

    for row in league.rows("people", "014277"):
        row["positionName"], row["position"] = None, None
    monkeypatch.setattr(overrides, "positions", lambda *a, **k: {})
    real = fantasy_join.join

    def join(players, doc=None):
        joined = real(players, doc)
        joined["014277"] = dataclasses.replace(joined["014277"], position=None)
        return joined

    monkeypatch.setattr(fantasy_join, "join", join)
    assert run(tmp_path) == 0
    players = {p["code"]: p for p in read(tmp_path, "players")["players"]}

    assert players["014277"]["position"] is None
    assert players["012606"]["position"] == "Guard"


def test_a_player_without_a_fantasy_id_is_written_with_null(league, tmp_path):
    assert run(tmp_path) == 0
    players = {p["code"]: p for p in read(tmp_path, "players")["players"]}

    assert players["014277"]["fantasy_id"] is None
    assert players["014277"]["name"] == "Yohan Bassoumba"


def test_games_are_every_game_by_date_then_code_with_scores_only_when_played(league, tmp_path):
    league.rows("games", "149")[0]["utcDate"] = "2026-12-03T21:00:00+01:00"
    assert run(tmp_path) == 0
    games = read(tmp_path, "games")["games"]

    assert len(games) == len(FEED["games"]["data"])
    assert [(g["date"], g["game_code"]) for g in games] == sorted((g["date"], g["game_code"]) for g in games)
    assert all(UTC_TIME.match(g["date"]) for g in games)
    by_id = {g["id"]: g for g in games}
    assert list(by_id["E2026-149"].items()) == [
        ("id", "E2026-149"), ("season", "E2026"), ("game_code", 149), ("round", 15),
        ("phase", "RS"), ("date", "2026-12-03T20:00:00Z"), ("home", "VIR"), ("away", "PAR"),
        ("played", True), ("home_score", 83), ("away_score", 89),
    ]
    for game in games:
        assert game["id"] == f"E2026-{game['game_code']}"
        if game["played"]:
            assert isinstance(game["home_score"], int) and isinstance(game["away_score"], int)
        else:
            assert game["home_score"] is None and game["away_score"] is None
    assert sum(g["played"] for g in games) == sum(bool(r.get("played")) for r in FEED["games"]["data"])


def test_games_with_no_date_come_last_in_code_order_with_a_null_date(league):
    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)
    undated = [
        Game(game_code=code, season="E2026", round_number=38, phase="RS", date=None,
             home_code="MAD", away_code="BAR")
        for code in (400, 12)
    ]
    state = dataclasses.replace(state, games=[*undated, *state.games])

    files = site_data.build(
        state, identity.load_identity(), site_data.load_club_table(), now=datetime.now(timezone.utc),
        injuries=NO_INJURY_SOURCES, earlier=[],
    )
    games = files["games.json"]["games"]

    assert [g["id"] for g in games[-2:]] == ["E2026-12", "E2026-400"]
    assert games[-1]["date"] is None and games[-1]["home_score"] is None
    assert all(g["date"] is not None for g in games[:-2])


def test_two_runs_on_the_same_inputs_differ_only_in_the_build_time(league, tmp_path):
    league.rows("people", "012606")[0]["person"]["name"] = "ŠVOB, MATEO"
    assert run(tmp_path / "one") == 0
    assert run(tmp_path / "two") == 0

    for name in FILES:
        one = (tmp_path / "one" / name).read_bytes()
        two = (tmp_path / "two" / name).read_bytes()
        if name in ("meta.json", "news.json", "status.json"):
            one_meta, two_meta = json.loads(one), json.loads(two)
            stamp = "built_at" if name == "status.json" else "generated_at"
            one_meta.pop(stamp), two_meta.pop(stamp)
            assert one_meta == two_meta
        else:
            assert one == two
    text = (tmp_path / "one" / "players.json").read_text(encoding="utf-8")
    assert "Mateo Švob" in text and "\\u" not in text


# --- The schemas ---------------------------------------------------------------------


def _object_schemas(schema):
    """Every subschema that describes an object with listed fields."""
    if isinstance(schema, dict):
        if schema.get("type") == "object":
            yield schema
        for value in schema.values():
            yield from _object_schemas(value)
    elif isinstance(schema, list):
        for value in schema:
            yield from _object_schemas(value)


#: Objects each schema describes, when not the file and its list entries.
OBJECT_SCHEMAS = {"all-players.schema.json": 3, "box-score.schema.json": 4, "club-pages.schema.json": 10, "defence-vs-position.schema.json": 6, "player.schema.json": 27, "difficulty.schema.json": 6, "domestic.schema.json": 9, "head-to-head.schema.json": 6, "injuries.schema.json": 16, "injury-page.schema.json": 3, "leaders.schema.json": 5, "match-clubs.schema.json": 7, "matches.schema.json": 7, "member/compare.schema.json": 5, "member/prices.schema.json": 6, "member/onoff.schema.json": 5, "member/projections.schema.json": 3, "member/shots.schema.json": 6, "meta.schema.json": 1, "news.schema.json": 15, "player-difficulty.schema.json": 3, "rising-minutes.schema.json": 3, "round-awards.schema.json": 3, "round-cards.schema.json": 5, "round-pages.schema.json": 4, "member/round-picks.schema.json": 4, "round-preview.schema.json": 6, "standings.schema.json": 6, "team-advanced.schema.json": 3, "team-ratings.schema.json": 3}

# Fields a row may leave out: a player's last-5 and last-3 blocks are left out when they would only
# repeat his season numbers.
OPTIONAL_FIELDS = {"all-players.schema.json": {"window5", "window3"}}


def test_there_is_one_strict_draft_2020_12_schema_per_file():
    # player.schema.json checks every file in players/, box-score.schema.json every file in box-scores/
    # member/shots.schema.json every file in member/shots/ and member/onoff.schema.json every file in member/onoff/.
    schemas = sorted(SCHEMAS.rglob("*.schema.json"))
    assert [p.relative_to(SCHEMAS).as_posix() for p in schemas] == sorted(
        [name.replace(".json", ".schema.json") for name in FILES]
        + ["player.schema.json", "box-score.schema.json", "member/shots.schema.json", "member/onoff.schema.json"]
    )
    for path in schemas:
        schema = json.loads(path.read_text(encoding="utf-8"))
        assert schema["$schema"] == "https://json-schema.org/draft/2020-12/schema"
        jsonschema.Draft202012Validator.check_schema(schema)
        assert schema["type"] == "object"
        objects = list(_object_schemas(schema))
        name = path.relative_to(SCHEMAS).as_posix()
        assert len(objects) == OBJECT_SCHEMAS.get(name, 2), name
        for obj in objects:
            if "propertyNames" in obj:
                # A map keyed by codes lists no fields: every value has one schema instead.
                assert "properties" not in obj and isinstance(obj["additionalProperties"], dict), path.name
                continue
            assert obj["additionalProperties"] is False, path.name
            optional = OPTIONAL_FIELDS.get(name, set()) & set(obj["properties"])
            assert sorted(obj["required"]) == sorted(set(obj["properties"]) - optional), path.name


def test_every_schema_has_its_row_in_the_schema_folders_readme():
    readme = (SCHEMAS / "README.md").read_text(encoding="utf-8")
    for path in sorted(SCHEMAS.rglob("*.schema.json")):
        assert f"| `{path.relative_to(SCHEMAS).as_posix()}` |" in readme, path.name


def test_news_items_carry_their_picture_post_line_and_page_and_the_readme_names_them():
    schema = json.loads((SCHEMAS / "news.schema.json").read_text(encoding="utf-8"))
    item = schema["properties"]["items"]["items"]
    assert {"image", "post_text", "page_url"} <= set(item["required"])
    check = jsonschema.Draft202012Validator(item["properties"]["image"])
    assert check.is_valid("images/news/20261206T070000Z-005985.png") and check.is_valid(None)
    assert not check.is_valid("images/players/005985.png") and not check.is_valid("../news/x.png")
    check = jsonschema.Draft202012Validator(item["properties"]["page_url"])
    assert check.is_valid("https://eurofantasyhoops.com/player/shane-hunter/") and check.is_valid(None)
    assert not check.is_valid("https://example.com/player/shane-hunter/")
    readme = (SCHEMAS / "README.md").read_text(encoding="utf-8")
    (news_row,) = [line for line in readme.splitlines() if line.startswith("| `news.json` |")]
    assert all(f"`{field}`" in news_row for field in ("image", "post_text", "page_url"))


def test_every_file_written_passes_its_schema(league, tmp_path):
    assert run(tmp_path) == 0
    for name in FILES:
        schema = json.loads((SCHEMAS / name.replace(".json", ".schema.json")).read_text())
        jsonschema.Draft202012Validator(schema).validate(read(tmp_path, name[:-5]))


# --- Who is in players.json ----------------------------------------------------------


def test_a_box_score_player_on_no_roster_is_listed_at_the_club_of_his_latest_line(league, tmp_path):
    league.lines = [
        line("000796", "MIROTIC, NIKOLA", "ULK", 160, 16),
        line("000796", "MIROTIC, NIKOLA", "MAD", 20, 2),
        line("012606", "WRIGHT IV, MCKINLEY", "DUB", 20, 2),
    ]
    assert run(tmp_path) == 0
    players = {p["code"]: p for p in read(tmp_path, "players")["players"]}

    assert players["000796"] == {
        "code": "000796", "slug": "nikola-mirotic", "fantasy_id": 3773, "name": "Nikola Mirotic",
        "surname": "Mirotic", "club": "ULK", "position": None, "shirt_number": None,
        "photo_file": None, "thumb_file": None, "credits": 11.6, "left_club_on": None,
    }
    assert players["012606"]["club"] == "DUB" and players["012606"]["shirt_number"] == "25"
    assert len(players) == len({r["person"]["code"] for r in sample_players()}) + 1


def test_placeholder_players_for_unlisted_fantasy_rows_are_left_out(league, monkeypatch, tmp_path):
    from elfantasy import overrides
    from elfantasy.models import Player

    real = overrides.supplement
    placeholder = Player(code="FG-ASV-SMITH", name="SMITH, J.", team_code="ASV", position="Guard", active=False)
    monkeypatch.setattr(overrides, "supplement", lambda players: [*real(players), placeholder])

    assert run(tmp_path) == 0

    codes = [p["code"] for p in read(tmp_path, "players")["players"]]
    assert not any(code.startswith("FG-") for code in codes)
    assert len(codes) == len({r["person"]["code"] for r in sample_players()})


def test_a_player_with_no_identity_entry_gets_one_and_the_export_still_runs(league, monkeypatch, tmp_path):
    def drop(doc):
        doc["players"] = [e for e in doc["players"] if e["code"] not in ("012606", "000796")]

    with_identity(monkeypatch, tmp_path, drop)
    league.lines = [line("000796", "MIROTIC, NIKOLA", "MAD", 20, 2)]

    assert run(tmp_path / "out") == 0

    by_code = {p["code"]: p for p in read(tmp_path / "out", "players")["players"]}
    # Linked again by the export's own linking, at his plain slug, which no entry holds now.
    assert (by_code["012606"]["fantasy_id"], by_code["012606"]["slug"]) == (4096, "mckinley-wright-iv")
    assert (by_code["000796"]["fantasy_id"], by_code["000796"]["slug"]) == (None, "nikola-mirotic")
    warnings = read(tmp_path / "out", "accuracy-warnings")["warnings"]
    assert [w["shown"] for w in warnings if w["item"] == "000796 · MIROTIC, NIKOLA · MAD"] == ["no fantasy id"]


def test_a_refusal_does_not_create_a_missing_output_folder(league, monkeypatch, tmp_path, capsys):
    without_club(monkeypatch, tmp_path, "ZAL")

    refused(tmp_path / "new", capsys)


# --- Every other refusal leaves the folder as it was ---------------------------------


@pytest.mark.parametrize("text", [None, "{not json", '{"players": "none", "fantasy_only": []}'])
def test_a_missing_or_unreadable_identity_file_is_named(league, monkeypatch, tmp_path, capsys, text):
    path = tmp_path / "player-identity.json"
    if text is not None:
        path.write_text(text, encoding="utf-8")
    monkeypatch.setattr(identity, "IDENTITY", path)
    out = tmp_path / "out"
    earlier_run(out)

    assert str(path) in refused(out, capsys)


def test_a_club_missing_from_the_club_table_is_named(league, monkeypatch, tmp_path, capsys):
    without_club(monkeypatch, tmp_path, "ZAL")
    out = tmp_path / "out"
    earlier_run(out)

    printed = refused(out, capsys)

    assert "ZAL" in printed and "club-codes.json" in printed


def test_a_club_table_without_short_names_is_named(league, monkeypatch, tmp_path, capsys):
    doc = json.loads(identity.CLUB_CODES.read_text(encoding="utf-8"))
    del doc["clubs"][3]["short_name"]
    path = tmp_path / "club-codes.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    monkeypatch.setattr(identity, "CLUB_CODES", path)
    out = tmp_path / "out"
    earlier_run(out)

    printed = refused(out, capsys)

    assert str(path) in printed and "clubs[3].short_name" in printed


def test_content_that_breaks_a_schema_is_refused_naming_the_file_and_the_place(
    league, monkeypatch, tmp_path, capsys
):
    from elfantasy import overrides

    real = overrides.apply
    monkeypatch.setattr(overrides, "apply", lambda players, *a, **k: [
        dataclasses.replace(p, position="Point Guard") if p.code == "012606" else p
        for p in real(players, *a, **k)
    ])
    out = tmp_path / "out"
    earlier_run(out)

    printed = refused(out, capsys)

    index = sorted({r["person"]["code"] for r in sample_players()}).index("012606")
    assert f"players.json $.players[{index}].position" in printed
    assert "Point Guard" in printed


@pytest.mark.parametrize(
    "edit, place",
    [
        (lambda f: f["clubs.json"]["clubs"][0].update(nickname="x"), "clubs.json $.clubs[0]"),
        (lambda f: f["games.json"]["games"][1].pop("phase"), "games.json $.games[1]"),
        (lambda f: f["meta.json"].update(generated_at="2026-12-03 18:04"), "meta.json $.generated_at"),
        (lambda f: f["games.json"]["games"][0].update(played=False), "games.json $.games[0]"),
        (lambda f: f["players.json"]["players"][2].update(shirt_number=7), "players.json $.players[2].shirt_number"),
    ],
)
def test_the_schema_check_names_the_file_and_the_place(league, edit, place):
    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)
    files = site_data.build(
        state, identity.load_identity(), site_data.load_club_table(), now=datetime.now(timezone.utc),
        injuries=NO_INJURY_SOURCES, earlier=[],
    )
    site_data.check(files)
    league_played = files["games.json"]["games"][0]["played"]
    assert league_played, "the first sample game by date is a played one"
    edit(files)

    with pytest.raises(site_data.Refusal) as refusal:
        site_data.check(files)

    assert any(problem.startswith(place) for problem in refusal.value.problems), refusal.value.problems


def test_a_player_at_an_unknown_club_is_named_with_the_code(league, tmp_path, capsys):
    league.lines = [line("000796", "MIROTIC, NIKOLA", "XXX", 20, 2)]
    out = tmp_path / "out"
    earlier_run(out)

    printed = refused(out, capsys)

    assert "players.json" in printed and "000796" in printed and "XXX" in printed


@pytest.mark.parametrize("side", ["local", "road"])
def test_a_game_with_an_unknown_club_is_named_with_the_code(league, tmp_path, capsys, side):
    league.rows("games", "149")[0][side]["club"]["code"] = "XXX"
    out = tmp_path / "out"
    earlier_run(out)

    printed = refused(out, capsys)

    assert "games.json" in printed and "E2026-149" in printed and "XXX" in printed


def test_two_players_with_one_slug_are_named(league, monkeypatch, tmp_path, capsys):
    def share(doc):
        next(e for e in doc["players"] if e["code"] == "013699")["slug"] = "mckinley-wright-iv"

    with_identity(monkeypatch, tmp_path, share)
    out = tmp_path / "out"
    earlier_run(out)

    printed = refused(out, capsys)

    assert "mckinley-wright-iv" in printed and "012606" in printed and "013699" in printed


def test_two_games_with_one_id_are_named(league, tmp_path, capsys):
    league.feed["games"]["data"].append(copy.deepcopy(league.rows("games", "149")[0]))
    out = tmp_path / "out"
    earlier_run(out)

    printed = refused(out, capsys)

    assert "E2026-149" in printed


def test_league_data_that_cannot_be_read_is_said_so(league, monkeypatch, tmp_path, capsys):
    def unreachable(url, params=None, **kwargs):
        raise RuntimeError(f"GET {url} failed after 3 attempts")

    monkeypatch.setattr(api, "get_json", unreachable)
    out = tmp_path / "out"
    earlier_run(out)

    assert "The league data could not be read" in refused(out, capsys)


def test_a_box_score_that_cannot_be_read_stops_the_export_instead_of_thinning_it(league, monkeypatch, tmp_path, capsys):
    # Rate limited by the league feed on an empty cache: one game's box score is still missing
    # after the waits. An export without it would carry fewer lines, so nothing is written.
    asked = []

    def fetch_season(season, games, *, ttl=None, strict=False, **kwargs):
        asked.append((season, strict))
        if strict:
            raise RuntimeError("GET https://live.euroleague.net/api/Boxscore?gamecode=7 failed after 3 attempts")
        return [], []

    def fetch(season, games, *, ttl=None, strict=False, **kwargs):
        asked.append((season, strict))
        return []

    monkeypatch.setattr(gamelog, "fetch_season", fetch_season)
    monkeypatch.setattr(gamelog, "fetch", fetch)
    out = tmp_path / "out"
    earlier_run(out)

    printed = refused(out, capsys)

    assert "The league data could not be read" in printed and "gamecode=7" in printed
    assert asked[0] == ("E2026", True)


def test_last_seasons_box_scores_are_read_strictly_too(league, monkeypatch, tmp_path):
    asked = []
    real = gamelog.fetch

    def fetch(season, games, *, ttl=None, strict=False, **kwargs):
        asked.append((season, strict))
        return real(season, games, ttl=ttl, **kwargs)

    monkeypatch.setattr(gamelog, "fetch", fetch)
    assert run(tmp_path) == 0
    assert (config.BASELINE_SEASON, True) in asked


# --- Read-only -----------------------------------------------------------------------

#: Not project files: tool caches and environments that running Python touches.
_SKIP = {".git", ".venv", "node_modules", "__pycache__", ".pytest_cache"}


def snapshot(root: Path) -> dict[str, tuple[int, int]]:
    """Size and modification time of every file under ``root``."""
    out: dict[str, tuple[int, int]] = {}
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in _SKIP]
        for name in files:
            path = Path(folder, name)
            stat = path.stat()
            out[str(path.relative_to(root))] = (stat.st_size, stat.st_mtime_ns)
    return out


def test_the_export_creates_changes_or_deletes_no_file_in_the_repository(league, tmp_path):
    # The committed identity, club, fantasy, absences and price files are read for real here.
    league.lines = [line("000796", "MIROTIC, NIKOLA", "ULK", 160, 16)]
    before = snapshot(REPO)

    assert run(tmp_path / "out") == 0

    assert snapshot(REPO) == before
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == TOP_LEVEL


def test_the_games_own_score_of_a_line_is_the_fantasy_points_the_export_shows(league, tmp_path):
    league.lines = [line("011196", "SAMPLE, PLAYER", "BAR", 1, 1)]
    league.line_points = {("011196", 1): 8.0}
    assert run(tmp_path) == 0
    rows = {r["code"]: r for r in read(tmp_path, "all-players")["players"]}
    assert rows["011196"]["fantasy_points"] == 8.0
