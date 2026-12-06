"""A player the league's people list no longer has at his club is no club's player.

The captured people feed (``samples/E2026-people.json``) is the league's own Dubai list: Justin
Anderson's entry there is ``active: false`` with ``endDate`` 2026-12-03, as on the live list after
his registration ended. Once that day has passed he is on no injury card, absence list or fixture
list of Dubai, while players.json keeps the club he last played for and says when he left.
"""

from __future__ import annotations

from datetime import datetime, timezone

import test_site_data
from elfantasy import analyze, identity, site_data
from test_site_data import league, line, no_network  # noqa: F401  (fixtures)

ANDERSON = "012795"
WRIGHT = "012606"
#: Dubai's last played game in the captured feed: round 13 at Hapoel Tel Aviv.
DUBAI_LAST = 122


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
