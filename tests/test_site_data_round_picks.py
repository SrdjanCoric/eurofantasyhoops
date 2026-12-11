"""``elfantasy site-data`` writes ``member/round-picks.json``: the round preview's three pick lists.

The rules are tested on the builder with real ``gamelog.Line`` objects and rows shaped as the
site's own files hold them (``games.json``, ``players.json``, ``injuries.json``, ``difficulty.json``,
``player-difficulty.json`` and ``defence-vs-position.json``). The command is then run on the
captured season feed through the package's own readers, as in ``test_site_data``; there round 16
is the preview round. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import gamelog, round_picks
from test_difficulty import game, player
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "member" / "round-picks.schema.json").read_text(encoding="utf-8"))
#: The preview round of :class:`World`: rounds 1 to 8 are played.
ROUND = 9
#: The round's games: MAD hosts BAR, ASV hosts OLY. ZAL and PAN have no game in it.
FIXTURES = {"MAD": (91, "BAR", True), "BAR": (91, "MAD", False), "ASV": (92, "OLY", True), "OLY": (92, "ASV", False)}
POSITION_FIELD = {"G": "guards", "F": "forwards", "C": "centers"}


def line(code: str, club: str, opponent: str, game_code: int, pir: float, *, home: bool) -> gamelog.Line:
    return gamelog.Line(
        player_code=code, player_name=code, team_code=club, game_code=game_code, round_number=1,
        opponent=opponent, home=home, won=False, started=False, minutes=20.0, pir=pir, points=0.0,
        rebounds=0.0, assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0,
        fouls_committed=0.0,
    )


def injury(code: str, club: str, status: str) -> dict:
    """An entry as ``injuries.json`` holds it."""
    return {
        "player_code": code, "club": club, "status": status, "note": "Listed.", "rounds": [ROUND],
        "open_ended": True, "reason": "none", "injury_type": None, "expected_return": None,
        "source": {"name": "Fantasy game", "url": None, "kind": "fantasy_game"},
        "updated": "2026-12-04T00:00:00Z",
    }


class World:
    """Eight played rounds and the preview round 9, with editable inputs for the picks."""

    PAIRS = [("MAD", "BAR"), ("ASV", "OLY"), ("ZAL", "PAN")]

    def __init__(self) -> None:
        self.games: list[dict] = []
        for rnd in range(1, ROUND):
            for i, (home, away) in enumerate(self.PAIRS):
                self.games.append(game(10 * rnd + i, rnd, home, away, f"2026-11-{rnd:02d}T18:00:00Z", played=True))
        self.games.append(game(91, ROUND, "MAD", "BAR", "2026-12-10T18:00:00Z"))
        self.games.append(game(92, ROUND, "ASV", "OLY", "2026-12-10T19:00:00Z"))
        self.lines: list[gamelog.Line] = []
        self.players: list[dict] = []
        self.prices: dict[str, float | None] = {}
        self.injuries: list[dict] = []
        #: Player code -> (level, pct) of his round-9 fixture; missing means no fixture.
        self.own: dict[str, tuple[int | None, int | None]] = {}
        #: (club, position field) -> (value, rank) against that position.
        self.defence: dict[tuple[str, str], tuple[float | None, int | None]] = {}
        #: Club -> team difficulty of its round-9 game; a club left out has no fixture.
        self.levels: dict[str, int] = {"MAD": 3, "BAR": 3, "ASV": 3, "OLY": 3}

    def add(self, code: str, club: str, position: str | None = "Guard", *, rounds=range(1, ROUND),
            pir: float | list[float] = 10.0, price: float | None = 10.0, level: tuple | None = (3, 0),
            name: str | None = None) -> None:
        """A player of ``club`` who played in ``rounds`` with ``pir`` in each (one value, or one per game)."""
        self.players.append({**player(code, position, club), "name": name or code})
        scores = pir if isinstance(pir, list) else [pir] * len(rounds)
        for rnd, score in zip(rounds, scores):
            g = next(g for g in self.games if g["round"] == rnd and club in (g["home"], g["away"]))
            home = g["home"] == club
            self.lines.append(line(code, club, g["away"] if home else g["home"], g["game_code"], score, home=home))
        self.prices[code] = price
        if level is not None:
            self.own[code] = level

    def build(self) -> dict:
        fixtures = []
        for p in self.players:
            if p["code"] in self.own and p["club"] in FIXTURES:
                game_code, opponent, home = FIXTURES[p["club"]]
                level, pct = self.own[p["code"]]
                fixtures.append((p["code"], [{
                    "game_code": game_code, "round": ROUND, "opponent": opponent, "home": home, "level": level,
                    "pct": pct, "points": None, "reason": None if level is not None else "no_opponent_data",
                }]))
            else:
                fixtures.append((p["code"], []))
        player_difficulty = {"weight": 0.62, "players": [{"code": c, "average": None, "fixtures": f} for c, f in fixtures]}
        defence = {"clubs": [
            {
                "club": club, "games": 8,
                **{
                    field: dict(zip(("value", "rank"), self.defence.get((club, field), (10.0, 10))))
                    for field in POSITION_FIELD.values()
                },
                "all": 30.0,
            }
            for club in ("ASV", "BAR", "MAD", "OLY", "PAN", "ZAL")
        ]}
        difficulty = {"clubs": {
            club: [{
                "game_code": FIXTURES[club][0], "round": ROUND, "date": "2026-12-10T18:00:00Z",
                "opponent": FIXTURES[club][1], "home": FIXTURES[club][2],
                "team": {"level": level, "win_chance": 0.5, "expected_margin": 0.0}, "positions": {},
            }]
            for club, level in self.levels.items()
        }}
        injuries = {"updated_at": None, "sources": [], "entries": self.injuries}
        # Every played game has its box score in, as on the site; a player in no list stands for it.
        with_lines = {l.game_code for l in self.lines}
        filler = [line("FILLER", g["home"], g["away"], g["game_code"], 0.0, home=True)
                  for g in self.games if g["played"] and g["game_code"] not in with_lines]
        doc = round_picks.build(self.games, self.lines + filler, self.players, self.prices, injuries, difficulty,
                                player_difficulty, defence)
        jsonschema.Draft202012Validator(SCHEMA).validate(doc)
        return doc


def codes(rows: list[dict]) -> list[str]:
    return [r["player_code"] for r in rows]


# --- Who can be picked -------------------------------------------------------------------


def test_only_regulars_of_clubs_playing_in_the_round_with_a_position_can_be_picked():
    world = World()
    world.add("REGULAR", "MAD")
    world.add("BACK", "MAD", rounds=[1, 2, 6, 7, 8])  # 3 of the club's last five (4 to 8)
    world.add("LONG-GONE", "MAD", rounds=[1, 2, 3, 4, 5])  # 5 games, only 2 of the last five
    world.add("FEW", "BAR", rounds=[5, 6, 7, 8])  # 4 games
    world.add("NO-POSITION", "BAR", position=None)
    world.add("NO-GAME", "ZAL")

    doc = world.build()

    for name in ("difficulty", "defence", "value"):
        assert sorted(codes(doc[name])) == ["BACK", "REGULAR"]


def test_a_player_who_has_left_his_club_is_left_out_of_all_three_lists():
    world = World()
    world.add("STAYED", "MAD")
    world.add("LEFT", "MAD", pir=30.0)
    world.players[-1]["left_club_on"] = "2026-12-03"

    doc = world.build()

    for name in ("difficulty", "defence", "value"):
        assert codes(doc[name]) == ["STAYED"]


def test_a_player_listed_out_or_not_in_squad_is_left_out_of_all_three_lists_and_other_statuses_stay():
    world = World()
    for code, status in [("OUT", "out"), ("NIS", "not_in_squad"), ("DOUBT", "doubtful"), ("GTD", "gtd"),
                         ("UNK", "unknown"), ("EXP", "expected")]:
        world.add(code, "MAD", pir=20.0)
        world.injuries.append(injury(code, "MAD", status))
    world.add("FIT", "BAR")
    del world.levels["BAR"]

    doc = world.build()

    assert {c for name in ("difficulty", "defence", "value") for c in codes(doc[name])} <= {"DOUBT", "GTD", "UNK", "EXP", "FIT"}
    assert not {"OUT", "NIS"} & {c for name in ("difficulty", "defence", "value") for c in codes(doc[name])}
    # The four left are exactly level on both figures, so all four are listed.
    assert sorted(codes(doc["value"])) == ["DOUBT", "EXP", "GTD", "UNK"]


# --- List 1: best player difficulty --------------------------------------------------------


def test_list_one_takes_the_three_largest_gaps_to_his_average_with_his_level_and_pct():
    world = World()
    world.add("A", "MAD", level=(2, 5))
    world.add("B", "BAR", level=(1, 29))
    world.add("C", "ASV", level=(4, -6))
    world.add("D", "OLY", level=(1, 12))

    rows = world.build()["difficulty"]

    assert rows == [
        {"player_code": "B", "club": "BAR", "opponent": "MAD", "home": False, "position": "G", "level": 1, "pct": 29},
        {"player_code": "D", "club": "OLY", "opponent": "ASV", "home": False, "position": "G", "level": 1, "pct": 12},
        {"player_code": "A", "club": "MAD", "opponent": "BAR", "home": True, "position": "G", "level": 2, "pct": 5},
    ]


def test_list_one_ties_go_to_the_higher_season_average_then_name_a_to_z():
    world = World()
    world.add("LOW", "MAD", level=(1, 10), pir=8.0)
    world.add("ZED", "MAD", level=(1, 10), pir=12.0, name="Zed Last")
    world.add("ABE", "BAR", level=(1, 10), pir=12.0, name="Åbe First")

    assert codes(world.build()["difficulty"]) == ["ABE", "ZED", "LOW"]


def test_list_one_leaves_out_a_fixture_with_no_level_and_a_player_with_no_fixture_only():
    world = World()
    world.add("NO-LEVEL", "MAD", level=(None, None))
    world.add("NO-FIXTURE", "BAR", level=None)

    doc = world.build()

    assert doc["difficulty"] == []
    assert sorted(codes(doc["defence"])) == sorted(codes(doc["value"])) == ["NO-FIXTURE", "NO-LEVEL"]


# --- List 2: softest defence vs position -----------------------------------------------------


def test_list_two_takes_the_best_ranked_opponent_against_his_position_with_value_and_rank():
    world = World()
    world.add("GUARD", "MAD", "Guard")  # at BAR's guards
    world.add("CENTER", "OLY", "Center")  # at ASV's centers
    world.add("FORWARD", "BAR", "Forward")  # at MAD's forwards
    world.add("OTHER", "ASV", "Guard")  # at OLY's guards
    world.defence[("BAR", "guards")] = (15.0549, 1)
    world.defence[("ASV", "centers")] = (22.75, 3)
    world.defence[("MAD", "forwards")] = (18.4, 2)
    world.defence[("OLY", "guards")] = (11.0, 12)

    rows = world.build()["defence"]

    assert rows == [
        {"player_code": "GUARD", "club": "MAD", "opponent": "BAR", "home": True, "position": "G", "value": 15.1, "rank": 1},
        {"player_code": "FORWARD", "club": "BAR", "opponent": "MAD", "home": False, "position": "F", "value": 18.4, "rank": 2},
        {"player_code": "CENTER", "club": "OLY", "opponent": "ASV", "home": False, "position": "C", "value": 22.8, "rank": 3},
    ]


def test_list_two_ties_go_to_the_higher_season_average_then_name_and_a_missing_figure_leaves_him_out():
    world = World()
    world.add("LOW", "MAD", pir=5.0)
    world.add("HIGH", "MAD", pir=15.0)
    world.add("BEN", "MAD", pir=10.0, name="Ben")
    world.add("ADA", "MAD", pir=10.0, name="Ada")
    world.add("NONE", "BAR", "Center")
    world.defence[("BAR", "guards")] = (20.0, 1)
    world.defence[("MAD", "centers")] = (None, None)

    assert codes(world.build()["defence"]) == ["HIGH", "ADA", "BEN"]


# --- List 3: value for credits ---------------------------------------------------------------


def test_list_three_is_the_last_five_games_fantasy_points_per_credit_highest_first():
    world = World()
    # Last five games 10, 12, 14, 16, 18: 14 per game; at 7.0 credits that is 2.00.
    world.add("RISING", "MAD", pir=[0.0, 0.0, 0.0, 10.0, 12.0, 14.0, 16.0, 18.0], price=7.0)
    world.add("STEADY", "BAR", pir=10.0, price=5.5)  # 1.818... -> 1.82
    world.add("DEAR", "ASV", pir=10.0, price=20.04)  # 0.50, price 20.0

    rows = world.build()["value"]

    assert rows == [
        {"player_code": "RISING", "club": "MAD", "opponent": "BAR", "home": True, "position": "G", "value": 2.0, "price": 7.0},
        {"player_code": "STEADY", "club": "BAR", "opponent": "MAD", "home": False, "position": "G", "value": 1.82, "price": 5.5},
        {"player_code": "DEAR", "club": "ASV", "opponent": "OLY", "home": True, "position": "G", "value": 0.5, "price": 20.0},
    ]


def test_list_three_takes_only_games_of_difficulty_three_or_lower_with_a_price_and_a_fixture():
    world = World()
    world.levels.update(MAD=4, BAR=3, ASV=5, OLY=1)
    del world.levels["OLY"]
    world.add("HARD", "MAD")
    world.add("HARDEST", "ASV")
    world.add("NO-FIXTURE", "OLY")
    world.add("NO-PRICE", "BAR", price=None)
    world.add("FREE", "BAR", price=0.0)
    world.add("OK", "BAR")

    doc = world.build()

    assert codes(doc["value"]) == ["OK"]
    # Every player is level on pct and season average, so all six are listed.
    assert len(doc["difficulty"]) == 6


def test_list_three_ranks_on_the_exact_value_not_the_shown_one():
    world = World()
    world.add("CHEAP", "MAD", pir=15.0, price=10.0)  # 1.500, shown 1.50
    world.add("DEAR", "MAD", pir=16.52, price=11.0)  # 1.5018, shown 1.50: higher, despite the price

    assert codes(world.build()["value"]) == ["DEAR", "CHEAP"]


def test_a_player_exactly_level_with_the_third_is_listed_too():
    world = World()
    world.add("A", "MAD", level=(1, 29))
    world.add("B", "MAD", level=(1, 20))
    for code in ("C", "D"):
        world.add(code, "BAR", level=(2, 10))
    world.add("E", "BAR", level=(2, 10), pir=9.0)  # level on pct, lower season average

    assert codes(world.build()["difficulty"]) == ["A", "B", "C", "D"]


def test_list_three_ties_on_the_value_go_to_the_lower_price_then_name():
    world = World()
    world.add("DEAR", "MAD", pir=10.0, price=10.0)  # 1.00
    world.add("CHEAP", "MAD", pir=9.0, price=9.0)  # 1.00
    world.add("ZOE", "BAR", pir=8.0, price=8.0, name="Zoe")
    world.add("AMY", "BAR", pir=8.0, price=8.0, name="Amy")

    assert codes(world.build()["value"]) == ["AMY", "ZOE", "CHEAP"]


# --- Size and the empty cases --------------------------------------------------------------


def test_one_club_may_fill_a_list_one_player_may_be_in_every_list_and_fewer_than_three_is_fine():
    world = World()
    world.add("ONLY", "MAD")

    doc = world.build()

    assert codes(doc["difficulty"]) == codes(doc["defence"]) == codes(doc["value"]) == ["ONLY"]


def test_while_the_round_is_in_progress_only_players_of_clubs_still_to_play_in_it_can_be_picked():
    world = World()
    world.add("PLAYED", "MAD")
    world.add("TO-PLAY", "ASV")
    first = next(g for g in world.games if g["game_code"] == 91)
    first["played"] = True
    world.lines.append(line("PLAYED", "MAD", "BAR", 91, 10.0, home=True))

    doc = world.build()

    assert doc["round"] == ROUND
    for name in ("difficulty", "defence", "value"):
        assert codes(doc[name]) == ["TO-PLAY"]


def test_with_no_preview_round_every_list_is_empty():
    world = World()
    world.add("A", "MAD")
    for g in world.games:
        g["played"] = True

    assert world.build() == {"round": None, "difficulty": [], "defence": [], "value": []}


# --- The command, the schema and the committed sample ------------------------------------


@pytest.fixture
def season(league):  # noqa: F811
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    return league


def test_the_command_writes_the_picks_in_a_file_of_their_own_with_list_one_from_player_difficulty(season, tmp_path):
    # Between rounds: round 15, whose last three games the captured feed has unplayed, is finished.
    for row in season.feed["games"]["data"]:
        if row["round"] == 15:
            row["played"] = True
    assert test_site_data.run(tmp_path) == 0
    games = test_site_data.read(tmp_path, "games")["games"]
    players = test_site_data.read(tmp_path, "players")["players"]
    # Box-score lines for every sample player with a position (all at ASV, DUB, TEL and VIR) in his club's games.
    clubs = {"ASV", "DUB", "TEL", "VIR"}
    for p in players:
        if p["club"] not in clubs or not p["position"]:
            continue
        for g in games:
            if g["played"] and p["club"] in (g["home"], g["away"]):
                home = g["home"] == p["club"]
                pir = float(sum(map(ord, p["code"])) % 17 + 3)
                season.lines.append(line(p["code"], p["club"], g["away"] if home else g["home"], g["game_code"], pir, home=home))
    # Every other played game has its box score in too, from a player in no list.
    with_lines = {l.game_code for l in season.lines}
    season.lines += [line("FILLER", g["home"], g["away"], g["game_code"], 0.0, home=True)
                     for g in games if g["played"] and g["game_code"] not in with_lines]

    assert test_site_data.run(tmp_path) == 0

    doc = test_site_data.read(tmp_path, "member/round-picks")
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert doc["round"] == 16
    assert all(len(doc[name]) >= 3 for name in ("difficulty", "defence", "value"))
    own = {p["code"]: p["fixtures"] for p in test_site_data.read(tmp_path, "player-difficulty")["players"]}
    for row in doc["difficulty"]:
        fixture = next(f for f in own[row["player_code"]] if f["round"] == 16)
        assert (row["level"], row["pct"], row["opponent"]) == (fixture["level"], fixture["pct"], fixture["opponent"])
    assert set(test_site_data.read(tmp_path, "round-preview")) == {"round", "games", "difficulty", "key_games", "absences"}


def _full_doc() -> dict:
    who = {"player_code": "P1", "club": "MAD", "opponent": "BAR", "home": True, "position": "G"}
    return {
        "round": 16,
        "difficulty": [{**who, "level": 1, "pct": 29}],
        "defence": [{**who, "value": 15.1, "rank": 1}],
        "value": [{**who, "value": 2.14, "price": 7.2}],
    }


@pytest.mark.parametrize(
    "edit, where",
    [
        (lambda d: d.update(extra=1), "$"),
        (lambda d: d.pop("value"), "$"),
        (lambda d: d["difficulty"][0].update(level=6), "$.difficulty[0].level"),
        (lambda d: d["difficulty"][0].update(pct=None), "$.difficulty[0].pct"),
        (lambda d: d["difficulty"][0].update(position="Guard"), "$.difficulty[0].position"),
        (lambda d: d["defence"][0].update(rank=0), "$.defence[0].rank"),
        (lambda d: d["defence"][0].pop("value"), "$.defence[0]"),
        (lambda d: d["value"][0].update(price=None), "$.value[0].price"),
    ],
)
def test_the_round_picks_schema_is_strict(edit, where):
    doc = _full_doc()
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    edit(doc)

    errors = list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(doc))

    assert errors and {e.json_path for e in errors} == {where}


def test_the_committed_sample_picks_fit_the_sample_round_and_player_difficulty():
    sample = test_site_data.REPO / "web" / "sample-data"
    read = lambda name: json.loads((sample / f"{name}.json").read_text(encoding="utf-8"))  # noqa: E731
    committed = read("member/round-picks")

    jsonschema.Draft202012Validator(SCHEMA).validate(committed)
    assert committed["round"] == read("round-preview")["round"]
    own = {p["code"]: p["fixtures"] for p in read("player-difficulty")["players"]}
    for row in committed["difficulty"]:
        fixture = next(f for f in own[row["player_code"]] if f["round"] == committed["round"])
        assert (row["level"], row["pct"]) == (fixture["level"], fixture["pct"])
