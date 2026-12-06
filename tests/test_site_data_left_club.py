"""A player the league's people list no longer has at his club is no club's player.

The captured people feed (``samples/E2026-people.json``) is the league's own Dubai list: Justin
Anderson's entry there is ``active: false`` with ``endDate`` 2026-12-03, as on the live list after
his registration ended. Once that day has passed he is on no injury card, absence list or fixture
list of Dubai, while players.json keeps the club he last played for and says when he left.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import test_site_data
from elfantasy import analyze, compare, identity, player_career, price_model, projection_rounds, site_data
from test_site_data import league, line, no_network  # noqa: F401  (fixtures)

ANDERSON = "012795"
WRIGHT = "012606"
#: Dubai's last played game in the captured feed: round 13 at Hapoel Tel Aviv.
DUBAI_LAST = 122
SAMPLE = Path(__file__).resolve().parents[1] / "web" / "sample-data"


def files(now: datetime) -> dict[str, dict]:
    state = analyze.load(with_injuries=False, with_preseason=False, read_only=True)
    return site_data.build(
        state, identity.load_identity(), site_data.load_club_table(), now=now,
        injuries=test_site_data.NO_INJURY_SOURCES, earlier=[],
    )


def before_and_after(league) -> tuple[dict, dict]:  # noqa: F811
    # Anderson played Dubai's round 10 game; Wright alone is on the round 13 box score.
    league.lines = [line(ANDERSON, "ANDERSON, JUSTIN", "DUB", 98, 10), line(WRIGHT, "WRIGHT IV, MCKINLEY", "DUB", 98, 10),
                    line(WRIGHT, "WRIGHT IV, MCKINLEY", "DUB", DUBAI_LAST, 13)]
    return (files(datetime(2026, 12, 2, 12, tzinfo=timezone.utc)),
            files(datetime(2026, 12, 4, 12, tzinfo=timezone.utc)))


def test_players_json_says_when_he_left_and_keeps_his_last_club(league):  # noqa: F811
    before, after = before_and_after(league)

    def player(doc: dict, code: str) -> dict:
        return next(p for p in doc["players.json"]["players"] if p["code"] == code)

    assert (player(before, ANDERSON)["club"], player(before, ANDERSON)["left_club_on"]) == ("DUB", None)
    assert (player(after, ANDERSON)["club"], player(after, ANDERSON)["left_club_on"]) == ("DUB", "2026-12-03")
    assert player(after, WRIGHT)["left_club_on"] is None


def test_once_he_has_left_no_source_puts_him_on_the_injury_list(league):  # noqa: F811
    before, after = before_and_after(league)

    def listed(doc: dict) -> set[str]:
        return {e["player_code"] for e in doc["injuries.json"]["entries"]}

    # Before 3 December he is still Dubai's: left off its last box score, he is not in the squad.
    assert ANDERSON in listed(before)
    assert ANDERSON not in listed(after)


def test_once_he_has_left_he_has_no_next_game_and_no_fixtures(league):  # noqa: F811
    before, after = before_and_after(league)

    def row(doc: dict, name: str) -> dict:
        return next(r for r in doc[name]["players"] if r["code"] == ANDERSON)

    assert row(before, "all-players.json")["next_tipoff"] is not None
    assert row(before, "player-difficulty.json")["fixtures"]
    assert row(after, "all-players.json")["next_tipoff"] is None
    assert row(after, "player-difficulty.json")["fixtures"] == []


def test_once_he_has_left_compare_projections_and_the_price_rule_give_him_no_next_game(league, monkeypatch):  # noqa: F811
    clubs_priced: list[dict[str, str]] = []
    build = price_model.build
    monkeypatch.setattr(price_model, "build", lambda **kw: clubs_priced.append(kw["clubs"]) or build(**kw))
    before, after = before_and_after(league)

    def compared(doc: dict) -> dict:
        return next(p for p in doc[compare.FILE]["players"] if p["code"] == ANDERSON)

    def projected(doc: dict) -> set[str]:
        return {p["code"] for p in doc[projection_rounds.FILE]["players"]}

    assert compared(before)["next"] is not None
    assert compared(after)["next"] is None
    assert ANDERSON in projected(before) and WRIGHT in projected(before)
    assert ANDERSON not in projected(after) and WRIGHT in projected(after)
    # The price rule looks for his club's game of the next round: a player who has left has none.
    assert clubs_priced[0][ANDERSON] == "DUB"
    assert ANDERSON not in clubs_priced[1] and clubs_priced[1][WRIGHT] == "DUB"


def test_once_he_has_left_no_club_is_his_next_opponent_on_his_player_page():
    lines = [line(ANDERSON, "ANDERSON, JUSTIN", "DUB", 98, 10), line(WRIGHT, "WRIGHT IV, MCKINLEY", "DUB", 98, 10)]
    players = [{"code": ANDERSON, "club": "DUB", "left_club_on": "2026-12-03"},
               {"code": WRIGHT, "club": "DUB", "left_club_on": None}]

    blocks = player_career.build(players, "E2026", lines, [], {"DUB": "Dubai", "BAR": "Barcelona"}, {"DUB": "BAR"},
                                 lambda season: season)

    assert [(r["club"], r["next"]) for r in blocks[ANDERSON]["opponents"]["rows"]] == [("BAR", False)]
    assert [(r["club"], r["next"]) for r in blocks[WRIGHT]["opponents"]["rows"]] == [("BAR", True)]


def test_the_committed_samples_give_the_players_who_left_no_next_game():
    read = lambda name: json.loads((SAMPLE / name).read_text(encoding="utf-8"))  # noqa: E731
    left = {p["code"]: p["slug"] for p in read("players.json")["players"] if p["left_club_on"]}
    assert len(left) == 7

    assert [p["next"] for p in read(compare.FILE)["players"] if p["code"] in left] == [None] * 5
    assert not left.keys() & {p["code"] for p in read(projection_rounds.FILE)["players"]}
    priced = [p for p in read(price_model.FILE)["players"] if p["code"] in left]
    assert len(priced) == 4
    assert all((p["expected_change"], p["break_even"], p["break_even_any"]) == (None, None, False) for p in priced)
    for slug in left.values():
        assert not any(r["next"] for r in read(f"players/{slug}.json")["opponents"]["rows"])
