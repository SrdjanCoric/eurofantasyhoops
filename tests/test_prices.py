"""Fantasy prices are refreshed in place, matched on the game's own names."""

import json
from pathlib import Path

import pytest
import requests

from elfantasy import config, prices
from elfantasy.prices import Row, apply


@pytest.fixture(autouse=True)
def no_committed_round_points(monkeypatch, tmp_path_factory):
    """No committed round points unless a test writes its own."""
    monkeypatch.setattr(prices, "ROUND_POINTS", tmp_path_factory.mktemp("no-points") / "fantasy-round-points.json")


def data():
    return {
        "players": [
            {"player": "VEZENKOV, SASHA", "club": "OLY", "fantasy_name": "S. Vezenkov", "price": 17.0},
            {"player": "NUNN, KENDRICK", "club": "PAN", "fantasy_name": "K. Nunn", "price": 16.0},
            {"player": "SMITH, A", "club": "PAN", "fantasy_name": "A. Smith", "price": 5.0},
            {"player": "SMITH, B", "club": "OLY", "fantasy_name": "A. Smith", "price": 6.0},
        ],
        "unmatched": [
            {"id": 9, "name": "P. Mills", "club": "ASV", "our_club": "ASV", "price": "12.3"},
        ],
    }


ROWS = [
    Row(1, "S. Vezenkov", "OLY", 17.6),
    Row(2, "K. Nunn", "PAO", 15.5),
    Row(3, "A. Smith", "PAO", 5.2),
    Row(4, "A. Smith", "OLY", 6.0),
    Row(9, "P. Mills", "ASV", 12.1),
]


def test_prices_move_and_the_changes_are_reported():
    d = data()
    changes = apply(d, ROWS, fetched="2026-09-26")
    assert d["players"][0]["price"] == 17.6
    assert {c.name for c in changes} >= {"VEZENKOV, SASHA", "NUNN, KENDRICK"}
    assert d["fetched"] == "2026-09-26"


def test_the_game_s_club_codes_are_learned_from_the_file():
    # The game calls Panathinaikos PAO; Nunn's unique name teaches the pairing,
    # which then separates two players who share a fantasy name.
    d = data()
    apply(d, ROWS)
    assert d["players"][1]["price"] == 15.5
    assert d["players"][2]["price"] == 5.2
    assert d["players"][3]["price"] == 6.0


def test_unmatched_rows_update_by_id_and_keep_their_format():
    d = data()
    apply(d, ROWS)
    assert d["unmatched"][0]["price"] == "12.1"


def test_an_unchanged_price_is_not_reported():
    d = data()
    changes = apply(d, ROWS)
    assert "SMITH, B" not in {c.name for c in changes}


def test_the_game_s_points_are_recorded_beside_the_price():
    d = data()
    apply(d, [Row(1, "S. Vezenkov", "OLY", 17.6, points=33.0)])
    assert d["players"][0]["points"] == 33.0


def test_a_player_the_game_has_added_since_is_picked_up():
    d = data()
    changes = apply(d, ROWS + [Row(30, "T. Waters", "ASV", 9.4, points=3.2, position="Guard")])
    added = [e for e in d["unmatched"] if e["id"] == 30]
    assert added and added[0]["price"] == 9.4 and added[0]["points"] == 3.2
    assert any(c.name == "T. Waters" and c.old is None for c in changes)


def test_running_twice_does_not_add_the_same_player_again():
    d = data()
    extra = [Row(30, "T. Waters", "ASV", 9.4, points=3.2)]
    apply(d, ROWS + extra)
    apply(d, ROWS + extra)
    assert sum(1 for e in d["unmatched"] if e["id"] == 30) == 1


def test_round_prices_replace_the_table_price_by_id():
    from elfantasy.prices import Row, with_round_prices

    rows = [Row(1, "E. Bryant", "HTA", 16.0, 30.4, "G"), Row(2, "X. Y", "MIL", 5.0, 1.0, "F")]
    out = with_round_prices(rows, {1: 17.1})
    assert out[0].price == 17.1 and out[0].points == 30.4
    assert out[1].price == 5.0


def test_game_injuries_keep_only_flagged_players():
    from elfantasy.prices import game_injuries

    rows = [
        {"first_name": "A", "last_name": "Out", "team": {"abbreviation": "PAO"}, "is_injured": True, "probability_of_playing": 0},
        {"first_name": "B", "last_name": "Maybe", "team": {"abbreviation": "PAO"}, "is_injured": False, "probability_of_playing": 0.5},
        {"first_name": "C", "last_name": "Fit", "team": {"abbreviation": "PAO"}, "is_injured": False, "probability_of_playing": 1},
    ]
    out = game_injuries(4, rows, {"PAO": "PAN"})
    assert [(r["player"], r["club"], r["chance"]) for r in out["players"]] == [("A Out", "PAN", 0.0), ("B Maybe", "PAN", 0.5)]


def test_a_rate_limited_page_is_retried_after_waiting(monkeypatch):
    from elfantasy import prices

    class Response:
        def __init__(self, status, headers=None):
            self.status_code, self.headers = status, headers or {}

        def raise_for_status(self):
            if self.status_code >= 400:
                raise RuntimeError(self.status_code)

        def json(self):
            return {"ok": True}

    answers = iter([Response(429, {"Retry-After": "7"}), Response(429), Response(200)])

    class Session:
        def get(self, *args, **kwargs):
            return next(answers)

    monkeypatch.setattr(prices, "session", lambda: Session())
    waited = []
    assert prices._get("url", {}, {}, sleep=waited.append) == {"ok": True}
    assert waited == [7, 30]


def test_a_player_who_changed_clubs_takes_his_new_price_and_club():
    # Kamenjas left Dubai for Baskonia: the game lists him at KBA, so the
    # name and the old club no longer match together.
    d = data()
    d["players"].append(
        {"player": "KAMENJAS, KENAN", "club": "DUB", "fantasy_name": "K. Kamenjas", "price": 4.8}
    )
    for n in (7, 8):
        d["unmatched"].append({"id": n, "name": f"X. Other{n}", "club": "KBA", "our_club": "BAS", "price": 5.0})
    extra = [Row(7, "X. Other7", "KBA", 5.0), Row(8, "X. Other8", "KBA", 5.0)]
    apply(d, ROWS + extra + [Row(40, "K. Kamenjas", "KBA", 5.4)])
    moved = d["players"][-1]
    assert moved["price"] == 5.4 and moved["club"] == "BAS"
    assert not any(e.get("id") == 40 for e in d["unmatched"])


def test_a_shared_name_is_not_moved_to_another_club():
    d = data()
    d["players"].append({"player": "SMITH, C", "club": "MIL", "fantasy_name": "A. Smith", "price": 4.0})
    apply(d, ROWS)
    assert d["players"][-1] == {"player": "SMITH, C", "club": "MIL", "fantasy_name": "A. Smith", "price": 4.0}


def test_clubs_still_to_play_keep_the_current_round_s_flags():
    from elfantasy.prices import merge_flags

    latest = {"round": 14, "players": [{"player": "A", "club": "BAY", "chance": 0.0}]}
    previous = {"round": 13, "players": [
        {"player": "A", "club": "BAY", "chance": 0.5},
        {"player": "B", "club": "MAD", "chance": 0.0},
    ]}
    out = merge_flags(latest, previous, {"MAD", "OLY"})
    assert out["round"] == 14
    assert sorted((p["player"], p["chance"]) for p in out["players"]) == [("A", 0.0), ("B", 0.0)]


def test_an_unmatched_row_takes_the_game_s_current_name():
    # The game kept Milan's coach row when Banchi replaced Poeta.
    d = data()
    d["unmatched"].append({"id": 50, "name": "G. Poeta", "club": "MIL", "our_club": "MIL",
                           "position": "Head Coach", "price": 4.5})
    apply(d, ROWS + [Row(50, "L. Banchi", "MIL", 4.6, position="Head Coach")])
    coach = [e for e in d["unmatched"] if e["id"] == 50][0]
    assert coach["name"] == "L. Banchi" and coach["price"] == 4.6


def test_ownership_comes_from_the_round_list_in_percent():
    from elfantasy.prices import ownership, with_round_prices

    owned = ownership([{"id": 1, "popularity": 0.511}, {"id": 2, "popularity": 0}, {"id": 3}])
    assert owned == {1: 51.1, 2: 0.0}
    out = with_round_prices([Row(1, "S. Vezenkov", "OLY", 17.0), Row(9, "P. Mills", "ASV", 12.1)], {}, owned)
    assert out[0].owned == 51.1 and out[1].owned is None


def test_ownership_is_recorded_for_matched_and_unmatched_players():
    d = data()
    apply(d, [Row(1, "S. Vezenkov", "OLY", 17.6, owned=51.1), Row(9, "P. Mills", "ASV", 12.1, owned=0.4)])
    assert d["players"][0]["owned"] == 51.1
    assert d["unmatched"][0]["owned"] == 0.4


def test_the_game_s_id_is_recorded_so_price_history_can_be_joined():
    d = data()
    apply(d, ROWS)
    assert d["players"][0]["id"] == 1


def round_row(id_, first, last, club, jersey, position="Guard"):
    """A row of the game's round list, with every field the real list carries."""
    return {
        "id": id_, "first_name": first, "last_name": last, "quotation": 10.0, "jersey": jersey,
        "face_path": None, "avg_pts": 12.0, "is_on_fire": False, "popularity": 0.1,
        "position": {"id": 28, "name": position},
        "team": {"id": 146, "name": "Club " + club, "abbreviation": club, "position": "home"},
        "opponent": {"id": 147, "name": "Other", "abbreviation": "OTH", "position": "away"},
        "round": {"id": 2556, "number": 1}, "is_injured": False, "probability_of_playing": 1,
        "fantasy_team": None, "started_from_bench": False, "label": "opponent",
    }


def test_prices_save_the_newest_round_list_that_covers_every_club(tmp_path, monkeypatch):
    import json

    from elfantasy import overrides, prices

    lists = {
        1: [round_row(7, "Patty", "Mills", "ASV", "8"), round_row(3, "Sergio", "Llull", "RMB", "23")],
        2: [
            round_row(7, "Patty", "Mills", "ASV", "8"),
            round_row(3, "Sergio", "Llull", "RMB", None),
            round_row(90, "Sergio", "Scariolo", "RMB", None, position="Head Coach"),
        ],
        # Real Madrid have not played round 2 yet, so round 3's list lacks them.
        3: [round_row(7, "Patty", "Mills", "ASV", "8")],
    }
    fantasy = tmp_path / "fantasy.json"
    fantasy.write_text(json.dumps({"players": [], "unmatched": []}))
    monkeypatch.setattr(prices, "token", lambda: "secret")
    monkeypatch.setattr(prices, "fetch", lambda competition, bearer: [])
    monkeypatch.setattr(
        prices, "matchday_rows",
        lambda competition, matchday, bearer: lists.get(matchday - prices.FIRST_MATCHDAY + 1, []),
    )
    monkeypatch.setattr(prices, "_still_to_play", lambda number: set())
    monkeypatch.setattr(prices, "HISTORY", tmp_path / "history.json")
    monkeypatch.setattr(prices, "ROUND_PLAYERS", tmp_path / "round-players.json")
    monkeypatch.setattr(overrides, "GAME_INJURIES", tmp_path / "game-injuries.json")

    prices.refresh(fantasy)

    saved = json.loads((tmp_path / "round-players.json").read_text())
    assert saved["round"] == 2
    assert saved["fetched"] == __import__("datetime").date.today().isoformat()
    assert saved["players"] == [
        {"id": 3, "first_name": "Sergio", "last_name": "Llull", "club": "RMB", "jersey": None, "position": "Guard"},
        {"id": 7, "first_name": "Patty", "last_name": "Mills", "club": "ASV", "jersey": "8", "position": "Guard"},
    ]
    assert set(saved) == {"fetched", "round", "players"}
    # The newest list still sets the round and the price history.
    assert json.loads(fantasy.read_text())["round"] == 3
    assert set(json.loads((tmp_path / "history.json").read_text())) == {"3"}


# --- The game's own points per round ------------------------------------------------------

SAMPLES = Path(__file__).parent / "samples"
#: Real trend responses of the game: Jonas Valanciunas (11549) and Mike James (3765), out injured
#: after round 3, whom the game lists with 0 for every round since.
VALANCIUNAS = json.loads((SAMPLES / "dunkest-trend-11549.json").read_text(encoding="utf-8"))
JAMES = json.loads((SAMPLES / "dunkest-trend-3765.json").read_text(encoding="utf-8"))


def test_round_scores_read_the_games_points_for_every_round_of_a_trend():
    scores = prices.round_scores(VALANCIUNAS)

    assert sorted(scores) == list(range(1, 16))
    # Round 14: 2 PIR in the box score, but the game scored the line 3.
    assert (scores[1], scores[13], scores[14], scores[15]) == (26.4, 8.0, 3.0, 21.0)
    assert prices.round_scores(JAMES)[4] == 0.0
    assert prices.round_scores({"data": None}) == {}


class _Trends:
    """The game's trend endpoint: counts the requests and checks the token is sent as a header."""

    def __init__(self, payloads):
        self.payloads, self.calls = payloads, []

    def __call__(self, url, params, headers):
        assert headers["Authorization"] == "Bearer secret-token" and params == {"league": 10}
        player = int(url.rstrip("/").split("/")[-2])
        self.calls.append(player)
        return self.payloads[player]


def test_player_round_scores_read_each_trend_once_and_cache_it_without_the_token(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    trends = _Trends({11549: VALANCIUNAS, 3765: JAMES})
    monkeypatch.setattr(prices, "_get", trends)

    first = prices.player_round_scores([11549, 3765], bearer=lambda: "secret-token")
    again = prices.player_round_scores([11549, 3765], bearer=lambda: "secret-token")

    assert first == again
    assert first[11549][14] == 3.0 and first[3765][1] == 24.0
    assert trends.calls == [11549, 3765]
    assert all("secret-token" not in p.read_text(encoding="utf-8") for p in tmp_path.iterdir())


def test_without_a_token_a_cached_trend_is_still_used_and_an_uncached_player_left_out(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(prices, "_get", _Trends({11549: VALANCIUNAS}))
    prices.player_round_scores([11549], bearer=lambda: "secret-token")

    def no_token():
        raise prices.MissingToken("no token")

    def refuse(*a, **k):
        raise AssertionError("no request without a token")

    monkeypatch.setattr(prices, "_get", refuse)
    scores = prices.player_round_scores([11549, 3765], ttl=0, bearer=no_token)

    assert scores == {11549: prices.round_scores(VALANCIUNAS)}


def test_after_a_failed_request_the_game_is_not_asked_again_in_that_run(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    calls = []

    def down(url, params, headers):
        calls.append(url)
        raise requests.ConnectionError("down")

    monkeypatch.setattr(prices, "_get", down)

    assert prices.player_round_scores([11549, 3765], bearer=lambda: "secret-token") == {}
    assert len(calls) == 1


# --- The committed copy of the game's round points ---------------------------------------
# The deploy has no fantasy-game token and an empty cache, so it reads the game's own points per
# round from data/fantasy-round-points.json, written from this machine's cache.


def committed(path, scores, written="2026-12-07"):
    path.write_text(prices.round_points_text(scores, written=written), encoding="utf-8")
    return path


def test_without_a_token_or_a_cache_the_committed_round_points_are_used(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "empty-cache")
    monkeypatch.setattr(prices, "ROUND_POINTS", committed(tmp_path / "points.json", {3765: {1: 24.0, 2: 11.4}}))

    def no_token():
        raise prices.MissingToken("no token")

    scores = prices.player_round_scores([3765, 11549], bearer=no_token)

    assert scores == {3765: {1: 24.0, 2: 11.4}}


def test_the_games_own_answer_wins_and_the_committed_copy_fills_the_rounds_it_lacks(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(prices, "_get", _Trends({11549: VALANCIUNAS}))
    monkeypatch.setattr(prices, "ROUND_POINTS", committed(tmp_path / "points.json", {11549: {1: 99.0, 16: 7.5}}))

    scores = prices.player_round_scores([11549], bearer=lambda: "secret-token")

    assert scores[11549][1] == 26.4      # the game's answer, not the committed 99
    assert scores[11549][16] == 7.5      # a round only the committed copy has
    assert scores[11549][14] == 3.0


def test_the_round_points_file_lists_one_player_per_line_in_id_order_and_reads_back(tmp_path):
    path = committed(tmp_path / "points.json", {11549: {2: 8.0, 1: 26.4}, 3765: {1: 24.0}}, written="2026-12-07")
    text = path.read_text(encoding="utf-8")

    assert text.splitlines()[0:3] == ["{", ' "written": "2026-12-07",', ' "players": [']
    assert '  {"id": 3765, "rounds": {"1": 24.0}},' in text.splitlines()
    assert '  {"id": 11549, "rounds": {"1": 26.4, "2": 8.0}}' in text.splitlines()
    assert prices.committed_round_scores(path) == {3765: {1: 24.0}, 11549: {1: 26.4, 2: 8.0}}
    assert prices.committed_round_scores(tmp_path / "absent.json") == {}


def test_writing_from_the_cache_only_never_asks_the_game_or_reads_the_token(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(prices, "_get", _Trends({11549: VALANCIUNAS}))
    prices.player_round_scores([11549], bearer=lambda: "secret-token")

    def refuse(*a, **k):
        raise AssertionError("asked the game")

    monkeypatch.setattr(prices, "_get", refuse)
    monkeypatch.setattr(prices, "token", refuse)
    out = tmp_path / "points.json"

    count = prices.write_round_points([11549, 3765], cached_only=True, path=out, written="2026-12-07")

    assert prices.committed_round_scores(out) == {11549: prices.round_scores(VALANCIUNAS)}
    assert count == len(prices.round_scores(VALANCIUNAS))


def test_the_round_points_command_writes_every_linked_player_and_coach_from_the_cache(tmp_path, monkeypatch, capsys):
    from elfantasy import cli, fantasy_join

    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(prices, "_get", _Trends({11549: VALANCIUNAS, 3765: JAMES}))
    prices.player_round_scores([11549, 3765], bearer=lambda: "secret-token")

    def refuse(*a, **k):
        raise AssertionError("asked the game")

    monkeypatch.setattr(prices, "_get", refuse)
    monkeypatch.setattr(prices, "token", refuse)
    ids = fantasy_join.round_point_ids()

    assert cli.main(["round-points", "--cached-only"]) == 0

    written = prices.committed_round_scores(prices.ROUND_POINTS)
    assert set(written) == {11549, 3765} and {11549, 3765} <= set(ids)
    rounds = len(prices.round_scores(VALANCIUNAS)) + len(prices.round_scores(JAMES))
    assert f"2 players, {rounds} player-rounds" in " ".join(capsys.readouterr().out.split())


def test_round_point_ids_cover_the_identity_file_the_round_list_and_the_coaches():
    from elfantasy import fantasy_join, identity, overrides

    ids = set(fantasy_join.round_point_ids())
    doc = identity.load_identity()
    linked = {e["fantasy_id"] for e in doc["players"] if e["fantasy_id"] is not None}
    coaches = {int(r["id"]) for key in ("players", "unmatched") for r in overrides.fantasy().get(key, [])
               if r.get("position") == "Head Coach" and r.get("id") is not None}

    assert linked and coaches
    assert linked <= ids and coaches <= ids
    assert {r["id"] for r in identity.load_round_players()["players"]} <= ids


# --- The command's two token endings -----------------------------------------------------

SECRET = "s3cret-token-value"
#: The game's player table with its columns and no rows.
EMPTY_TABLE = {"data": {"columns": ["name", "team", "quotation", "fpt", "position"], "players": []},
               "meta": {"last_page": 1}}


@pytest.fixture
def run_prices(tmp_path, monkeypatch, capsys):
    """Run ``elfantasy prices`` against a game that answers ``answer(url)``; nothing is written."""
    from elfantasy import cli, overrides

    fantasy = tmp_path / "fantasy.json"
    fantasy.write_text(json.dumps({"players": [], "unmatched": []}))
    monkeypatch.setattr(overrides, "FANTASY", fantasy)
    monkeypatch.setattr(prices, "TOKEN_FILE", tmp_path / "dunkest-token")
    monkeypatch.delenv("ELFANTASY_DUNKEST_TOKEN", raising=False)

    def run(answer=None) -> tuple[int, str]:
        class Session:
            def get(self, url, **kwargs):
                response = requests.Response()
                response.status_code, response.url = answer(url), url
                response._content = json.dumps(EMPTY_TABLE if "/table" in url else {"data": []}).encode()
                return response

        monkeypatch.setattr(prices, "session", lambda: Session())
        code = cli.main(["prices"])
        printed = capsys.readouterr()
        return code, printed.out + printed.err

    return run


def test_without_a_token_the_command_fails_saying_it_is_missing(run_prices):
    asked = []
    code, out = run_prices(lambda url: asked.append(url) or 200)

    assert code != 0
    assert "The fantasy-game token is missing." in out
    assert "GitHub secret ELFANTASY_DUNKEST_TOKEN" in out
    assert str(prices.TOKEN_FILE) in out
    assert "refused" not in out
    assert asked == []


@pytest.mark.parametrize("status", [401, 403])
@pytest.mark.parametrize("refusing", ["table", "matchdays"])
def test_a_refused_token_fails_saying_it_was_refused_without_printing_it(run_prices, monkeypatch, status, refusing):
    monkeypatch.setenv("ELFANTASY_DUNKEST_TOKEN", f"Bearer {SECRET}")

    code, out = run_prices(lambda url: status if f"/{refusing}" in url else 200)

    assert code != 0
    assert "The fantasy game refused the token. It has probably expired." in out
    assert "GitHub secret ELFANTASY_DUNKEST_TOKEN" in out
    assert str(prices.TOKEN_FILE) in out
    assert "missing" not in out
    assert SECRET not in out


def test_a_refused_token_is_not_mistaken_for_another_failure(run_prices, monkeypatch):
    monkeypatch.setenv("ELFANTASY_DUNKEST_TOKEN", SECRET)

    with pytest.raises(requests.HTTPError):
        run_prices(lambda url: 500)
