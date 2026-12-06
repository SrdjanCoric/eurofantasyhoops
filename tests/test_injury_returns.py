"""When a listed player is back: only what the row's linked source says, never counted from the
day a page was updated.

The pages are real excerpts of the two copies the 6 December 2026 build read, kept as served:
``samples/basketnews-injury-report-2026-12-05-excerpt.html`` (page stamp 2026-12-05 11:10,
downloaded 6 December 09:05 UTC) and ``samples/basketballsphere-injuries-2026-12-05-excerpt.html``
("Updated 5 December 2026, 16:59"). The schedule is the season's captured games feed with rounds
1 to 15 played, so every club's next round is 16 and its last regular-season game is on 15 or 16
April 2027. Nothing reaches the network.
"""

from __future__ import annotations

import json
from dataclasses import replace
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from elfantasy import api, injury_page
from elfantasy import basketballsphere as bbs
from elfantasy import injury_list as il
from elfantasy.injury_games import is_injury
from elfantasy import injury_returns as returns
from elfantasy.scrape import match_team, report_rows
from test_injury_list import TEAMS

SAMPLES = Path(__file__).parent / "samples"
REPORT = (SAMPLES / "basketnews-injury-report-2026-12-05-excerpt.html").read_text(encoding="utf-8")
SPHERE = (SAMPLES / "basketballsphere-injuries-2026-12-05-excerpt.html").read_text(encoding="utf-8")
REPORT_FETCHED = datetime(2026, 12, 6, 9, 5, tzinfo=timezone.utc)
SPHERE_FETCHED = datetime(2026, 12, 6, 9, 5, tzinfo=timezone.utc)


def _games() -> list:
    feed = json.loads((SAMPLES / "E2026-games-season.json").read_text(encoding="utf-8"))["data"]
    original = api._paged
    api._paged = lambda *args, **kwargs: iter(feed)
    try:
        games = api.get_games("E2026")
    finally:
        api._paged = original
    return [replace(g, played=g.round_number <= 15) for g in games]


GAMES = _games()


def _people(rows, page) -> list[tuple[str, str, str]]:
    """One made-up player code per name the two pages list, spelled as the league spells names."""
    people: dict[tuple[str, str], str] = {}

    def add(name: str, club: str) -> None:
        words = name.split()
        surname = words[-1].upper()
        if (surname, club) not in people:
            people[(surname, club)] = f"{surname}, {' '.join(words[:-1]).upper()}"

    for r in rows:
        add(r.player, r.club)
    for r in page.rows:
        team = match_team(r.club, TEAMS)
        if team and r.player:
            add(r.player, team.code)
    return [(f"{club}-{surname}", spelling, club) for (surname, club), spelling in people.items()]


def _games_rows() -> list[dict]:
    return [
        {"game_code": g.game_code, "season": g.season, "round": g.round_number, "phase": g.phase,
         "date": g.date.isoformat().replace("+00:00", "Z") if g.date else None,
         "home": g.home_code, "away": g.away_code, "played": g.played}
        for g in GAMES
    ]


@pytest.fixture(scope="module")
def listed() -> dict[str, dict]:
    """Each listed player's injuries.json entry, with his injury page Return and Misses added, by
    code ("RED-JONES") and, when no one else listed has it, by surname ("PUNTER")."""
    return _listed(with_sphere=True)


@pytest.fixture(scope="module")
def report_only() -> dict[str, dict]:
    """As ``listed``, from the BasketNews copy alone: each entry as BasketNews' own row gives it,
    also where Basketballsphere's clear status decides the merged list."""
    return _listed(with_sphere=False)


def _listed(with_sphere: bool) -> dict[str, dict]:
    rows = report_rows(REPORT, TEAMS)
    page = bbs.read_page(SPHERE)
    people = _people(rows, page)
    readings = [il.report_reading(rows, REPORT_FETCHED, people, il.last_played(GAMES))]
    if with_sphere:
        readings.append(il.sphere_reading(page, SPHERE_FETCHED, TEAMS, GAMES, people))
    names = {code: spelling for code, spelling, _ in people}
    doc = il.build(readings, GAMES, names)
    shown = injury_page.build(doc, [{"code": c, "position": "G"} for c, _, _ in people], _games_rows(), [], {},
                              {"players": []})
    pages = {r["player_code"]: r for r in shown["rows"]}
    found = {
        e["player_code"]: {**e, "page": {k: pages[e["player_code"]][k] for k in (
            "return", "return_to", "misses", "misses_to")}}
        for e in doc["entries"]
    }
    # By surname as well, for a surname no other listed player has.
    surnames = [code.split("-", 1)[1] for code in found]
    found.update({code.split("-", 1)[1]: e for code, e in list(found.items())
                  if surnames.count(code.split("-", 1)[1]) == 1})
    return found


def test_what_the_sources_say_now_about_each_listed_player_in_their_own_words():
    rows = report_rows(REPORT, TEAMS)
    page = bbs.read_page(SPHERE)
    people = _people(rows, page)
    readings = [
        il.report_reading(rows, REPORT_FETCHED, people, il.last_played(GAMES)),
        il.sphere_reading(page, SPHERE_FETCHED, TEAMS, GAMES, people),
    ]

    now = il.said_now(readings, GAMES)

    # The whole comment, dates and earlier rounds included: the teammate picker reads the span of
    # the absence from it.
    assert any("11.22" in text for text in now["BAR-NEBO"])
    assert any("Round 19-21" in text for text in now["ULK-KEY"])
    # Basketballsphere's injury cell.
    assert any(text and "(" not in text for text in now["PRS-ETIENNE"])
    # Listed with no reason or for a coach's decision: their words name no injury.
    assert not any(is_injury(text) for code in ("DUB-PREPELIC", "BAR-KONE", "BES-AKSU") for text in now.get(code, []))


def test_the_excerpts_hold_the_rows_the_tests_use():
    assert len(report_rows(REPORT, TEAMS)) == 34
    assert bbs.read_page(SPHERE).as_of == datetime(2026, 12, 5, 15, 59, 46, tzinfo=timezone.utc)


def page(ret, ret_to, misses, misses_to) -> dict:
    return {"return": ret, "return_to": ret_to, "misses": misses, "misses_to": misses_to}


@pytest.mark.parametrize(
    "player, note, shown",
    [
        # "set to be out for six weeks until Round 18": the round it names.
        ("PUNTER", "Out of round 16. Expected back in round 18.", page(18, None, 2, None)),
        # "Out for eight weeks and at least until Round 21": round 21 or later.
        ("CASARIN", "Out of round 16. Expected back in round 21 at the earliest.", page(21, "open", 5, "open")),
        # "Out for up to three months (11.06)": by 6 Feb at the latest.
        ("BOOKER", "Out of round 16. Out for up to 3 months from 6 Nov: back by 6 Feb 2027.",
         page(None, 28, "unknown", 12)),
        # "Underwent knee surgery after an injury playing for national team (12.04). Will miss about
        # five months": 4 Dec dates the surgery, after the injury; the source does not say when the
        # five months start, so nothing is counted.
        ("GIEDRAITIS", "Out of round 16. Out for about 5 months.", page(None, None, "unknown", None)),
        # "(11.22) ... out 3 to 4 months": 22 Feb to 22 Mar.
        ("NEBO", "Out of round 16. Out for 3–4 months from 22 Nov: back between 22 Feb 2027 and "
                 "22 Mar 2027.", page(29, 33, 13, 17)),
        # "Out for around a month after suffering a ... injury in a national team game last week
        # (12.02)": the injury came the week before 2 Dec, on a day the source does not give, so
        # the month has no start and nothing is counted.
        ("DJURISIC", "Out of round 16. Out for about 1 month.", page(None, None, "unknown", None)),
    ],
)
def test_a_return_is_counted_only_from_what_the_linked_source_says(listed, player, note, shown):
    entry = listed[player]

    assert entry["source"]["name"] == "BasketNews"
    assert entry["note"].endswith(note)
    assert entry["page"] == shown


def test_a_length_with_an_injury_day_gives_a_range_for_a_player_not_listed_as_out(report_only):
    # In the merged list Basketballsphere's "Out" decides; BasketNews' own row is read here.
    mitoglou = report_only["MITOGLOU"]

    # BasketNews: "Injured ... (11.26). Out for 2-3 weeks": 10 to 17 Dec.
    assert mitoglou["expected_return"] == {
        "round": None, "round_to": None, "date": "2026-12-10", "date_to": "2026-12-17", "at_least": False,
        "season_over": False,
    }
    assert "Out for 2–3 weeks from 26 Nov: back between 10 Dec and 17 Dec." in mitoglou["note"]
    assert "19 Dec" not in mitoglou["note"]


def test_a_month_the_linked_source_gives_is_shown_as_that_month(listed):
    etienne = listed["ETIENNE"]

    # Basketballsphere, his only source: "Back for: Late January 2027".
    assert etienne["source"]["name"] == "Basketballsphere"
    # Paris play round 22 on 12 Jan, round 24 on 21 Jan, round 23 on 26 Jan (moved), round 25 on
    # 28 Jan and round 26 on 2 Feb. Before late January (21 Jan) come rounds 16-22: 7 games. Before
    # its end (the first game from the 31st is round 26) come those, 24, 23 and 25: 10 games.
    assert etienne["note"] == "Little finger fracture. Out of rounds 16–22. Expected back in late January 2027."
    assert etienne["rounds"] == [16, 17, 18, 19, 20, 21, 22]
    assert etienne["page"] == page(24, 26, 7, 10)


def test_the_rounds_he_is_out_of_follow_the_clubs_own_game_order():
    # Paris have played round 24 (21 Jan) but not round 23, moved to 26 Jan. A claim naming rounds
    # 22 to 25 leaves the rounds Paris has still to play, in the order it plays them.
    games = [replace(g, played=g.round_number <= 22 or g.game_code == 234) for g in GAMES]
    said = il.Claim(player_code="PRS-X", club="PRS", outcome="out", rank=2, kind="report", name="BasketNews",
                    url=None, updated=REPORT_FETCHED, rounds=(22, 23, 24, 25), reason="injury",
                    injury_type="Ankle")
    reading = il.Reading(il.BASKETNEWS, read=True, claims=[said])

    entry = il.build([reading], games, {"PRS-X": "X"})["entries"][0]

    assert entry["rounds"] == [23, 25]
    assert entry["note"] == "Ankle injury. Out of rounds 23 and 25."


@pytest.mark.parametrize("rounds, text", [
    ([16], "round 16"),
    ([16, 17, 18], "rounds 16–18"),
    ([16, 17, 18, 19, 20, 21, 22, 24, 23], "rounds 16–22, 24 and 23"),
])
def test_rounds_are_named_in_the_order_the_club_plays_them(rounds, text):
    assert il._rounds_text(rounds) == text


@pytest.mark.parametrize(
    "player, sentence, shown",
    [
        ("KEY", "Expected back in rounds 19–21.", page(19, 21, 3, 5)),
        ("MELLI", "Expected back in rounds 19–21.", page(19, 21, 3, 5)),
        ("DECK", "Expected back between mid-February and mid-March 2027.", page(28, 33, 12, 17)),
        ("LUNDBERG", "Not expected back before February 2027.", page(26, "open", 10, "open")),
        ("REUVERS", "Out for several months.", page(None, None, "unknown", None)),
    ],
)
def test_a_range_or_a_month_the_source_gives_is_carried_over(listed, player, sentence, shown):
    entry = listed[player]

    assert entry["source"]["name"] == "BasketNews"
    assert entry["note"].endswith(sentence)
    assert entry["page"] == shown


def test_a_return_after_the_last_game_does_not_say_his_season_is_over(listed):
    montero = listed["MONTERO"]

    # BasketNews: "expected to be sidelined until the end of April"; the regular season ends 16 Apr.
    assert montero["note"].endswith(
        "Out of round 16. Expected back at the end of April 2027, after the club's last game."
    )
    assert "rest of the season" not in montero["note"]
    assert montero["expected_return"]["season_over"] is False
    assert montero["page"] == page("after_last_game", None, 23, None)


def test_out_for_the_season_is_said_only_when_the_source_says_it(listed):
    james = listed["JAMES"]

    assert james["note"].endswith("Out for the rest of the season.")
    assert james["page"] == page("season_over", None, 23, None)


@pytest.mark.parametrize(
    "player, note",
    [
        # "Not included in 12-man roster after travelling with the team for Round 15 following DNP in
        # Round 14 (national team duties) and in Rounds 8-13 (coach's decision)": no reason is given
        # for round 15, his latest absence; each bracket belongs to the earlier rounds before it.
        ("PREPELIC", "On the injury report for round 16."),
        # "DNP in Round 1-15 (coach's decision)": the reason covers round 15.
        ("KONE", "Coach's decision. On the injury report for round 16."),
        # "Ruled out for Round 15 (coach's decision) after DNP in Rounds 6-14".
        ("DORSEY", "Coach's decision. Doubtful for round 16."),
        # "Not included in 12-man roster after DNP in Rounds 1-14 (coach's decision)": the reason is
        # for rounds 1-14; the source gives none for being left out of the round-15 roster.
        ("AKSU", "Doubtful for round 16."),
    ],
)
def test_a_reason_is_given_only_for_the_rounds_the_source_attaches_it_to(listed, player, note):
    assert listed[player]["note"] == note


@pytest.mark.parametrize(
    "comment, reason",
    [
        ("Not included for Round 15 following DNP in Round 14 (national team duties) and in Rounds 8-13 "
         "(coach's decision)", ("none", None)),
        ("DNP in Round 15 (right hamstring tendinosis), also dealing with recurring knee problems",
         ("injury", "Hamstring")),
        ("DNP in Round 12 (ankle), played in Round 13, DNP in Round 14-15 (illness)", ("illness", None)),
        ("Out for 2-3 weeks (bone bruise, 11.09)", ("injury", None)),
        ("Not included in 12-man roster after DNP in Rounds 1-14 (coach's decision)", ("none", None)),
        ("Not included in 12-man roster in Round 15 after DNP in Round 14 (back)", ("none", None)),
        ("Ruled out for Round 15 (ankle sprain) after DNP in Round 14 (coach's decision)", ("injury", "Ankle")),
        ("Expected to be out for 6-8 weeks after undergoing surgery because of a meniscus.", ("injury", None)),
    ],
)
def test_the_reason_read_from_a_comment_is_the_one_for_its_latest_round(comment, reason):
    # Round 15 is the club's last played round.
    assert il.text_facts(il.latest_reason(comment, 15)) == reason


@pytest.mark.parametrize(
    "comment, label, back",
    [
        ("Out for 2-3 weeks", "Round 16", il.Return(length="2–3 weeks")),           # no day to count from
        ("(11.20) Out for 2 weeks, re-checked on 12.01", "Round 16", il.Return(length="2 weeks")),  # two days
        ("Out for 2 weeks (11.20)", "Round 16",
         il.Return(date=date(2026, 12, 4), length="2 weeks", since=date(2026, 11, 20))),
        # The day is when the news was written; the injury came before it, on a day not given.
        ("Out for 2 weeks after an injury last week (11.20)", "Round 16", il.Return(length="2 weeks")),
        ("Hurt his ankle a few days ago (11.20). Out for 2 weeks", "Round 16", il.Return(length="2 weeks")),
        ("Injured yesterday (11.20), out for 2 weeks", "Round 16", il.Return(length="2 weeks")),
        # The day dates the surgery, which came after the injury.
        ("Underwent knee surgery after an injury (11.20). Will miss about two months", "Round 16",
         il.Return(length="about 2 months")),
        ("Underwent ankle surgery (11.20), out for 6 weeks", "Round 16", il.Return(length="6 weeks")),
        ("Expected back in round 18", "Round 16", None),                            # no rule reads this
        ("DNP in Rounds 1-15 (coach's decision)", "Round 16", None),
        ("Suffered an Achilles tendon injury", "Out for season", il.Return(season_over=True)),
    ],
)
def test_the_report_rules(comment, label, back):
    assert il.report_return(comment, label, date(2026, 12, 6)) == back


@pytest.mark.parametrize(
    "text, first, last, words",
    [
        ("mid-February/mid-March.", date(2027, 2, 11), date(2027, 3, 20), "mid-February to mid-March 2027"),
        ("December to January", date(2026, 12, 1), date(2027, 1, 31), "December 2026 to January 2027"),
        ("the end of April", date(2027, 4, 21), date(2027, 4, 30), "end of April 2027"),
        ("Late January 2027", date(2027, 1, 21), date(2027, 1, 31), "late January 2027"),
    ],
)
def test_a_window_is_the_days_its_words_name(text, first, last, words):
    assert returns.window(text, date(2026, 12, 6)) == returns.Window(first, last, words)


@pytest.mark.parametrize("text", ["he may return", "Round 16", "Marcus Carr", "decision"])
def test_words_that_only_look_like_a_month_give_no_window(text):
    assert returns.window(text, date(2026, 12, 6)) is None
