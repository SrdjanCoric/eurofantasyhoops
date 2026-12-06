"""The injury list's notes: built from facts by fixed rules, never copied from a source."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone

import pytest

from elfantasy import injury_list as il
from elfantasy.scrape import report_rows
from test_injury_list import LATE, NAMES, PEOPLE, REPORT, TEAMS, claim, entries, game, read, report_row
from test_injury_returns import listed, report_only  # noqa: F401  (fixtures)

FETCHED = datetime(2026, 12, 4, 8, 47, 19, tzinfo=timezone.utc)


# --- Facts from free text ------------------------------------------------------------


@pytest.mark.parametrize(
    "text, reason, injury_type",
    [
        ("Out with an ANKLE sprain", "injury", "Ankle"),
        ("Suffered an Achilles tendon injury", "injury", "Achilles"),
        ("quad strain", "injury", "Quadriceps"),
        ("bruised ribs", "injury", "Rib"),
        ("hip/psoas muscle injury", "injury", "Hip"),
        ("knee and ankle soreness", "none", None),           # two body parts: no reason at all
        ("left knee, then the knee again", "injury", "Knee"),
        ("DNP in Round 14 (Illness)", "illness", None),
        ("down with the flu", "illness", None),
        ("DNP in Rounds 1-15 (coach's decision)", "coach", None),
        ("knee injury, coach says rest", "injury", "Knee"),   # a body part comes first
        ("sick, coach's call", "illness", None),
        ("DNP in Round 15 (undisclosed)", "none", None),
        ("Left thigh injury, expected to be back on Monday (12.07)", "injury", "Thigh"),
        # Two body parts: the one in the first bracket, where BasketNews gives the reason he missed a game.
        ("DNP in Round 15 (right hamstring tendinosis), also dealing with recurring knee problems "
         "(missed Rounds 10-11 due to a right knee strain)", "injury", "Hamstring"),
        ("(knee and ankle) soreness, then the hip", "none", None),
        # "back" alone in brackets, or beside a word for a complaint, is the body part.
        ("Not included in 12-man roster in Round 15 after DNP in Round 14 (back)", "injury", "Back"),
        ("DNP in Round 15 (back problems), expected to play in domestic league", "injury", "Back"),
        # An injury that names no body part.
        ("DNP in Round 15 (tendonitis), set to undergo treatment", "injury", None),
        ("Out for eight weeks (bone bruise, 11.09)", "injury", None),
        ("Not included in 12-man roster after DNP in Rounds 8-15 (undisclosed injury)", "injury", None),
        ("Expected back next week", "none", None),            # "back" meaning return is no body part
        ("lower back strain", "injury", "Back"),
        ("back spasms", "injury", "Back"),
        ("Back injury", "injury", "Back"),
        ("back pain, expected to be back soon", "injury", "Back"),
        ("kneecap", "none", None),                            # whole words only
        ("", "none", None),
    ],
)
def test_free_text_gives_a_reason_only_by_the_fixed_word_rules(text, reason, injury_type):
    assert il.text_facts(text) == (reason, injury_type)


def test_the_report_reads_its_facts_from_the_comment_and_the_round_label():
    rows = [report_row(comment="Missed practice", label="Round 16 (ankle)"),
            report_row(player="David Karutasu", comment="(coach's decision)")]

    listed = entries(il.report_reading(rows, FETCHED, PEOPLE))

    assert (listed["P1"]["reason"], listed["P1"]["injury_type"]) == ("injury", "Ankle")
    assert (listed["P3"]["reason"], listed["P3"]["injury_type"]) == ("coach", None)


# --- The sentence table --------------------------------------------------------------


@pytest.mark.parametrize(
    "status, rounds, open_ended, text",
    [
        ("out", [16], False, "Out of round 16."),
        ("out", [16, 17], False, "Out of rounds 16–17."),
        ("out", [16], True, "Out with no return date."),
        ("doubtful", [16], False, "Doubtful for round 16."),
        ("doubtful", [16], True, "Doubtful for round 16."),
        ("gtd", [16, 17, 18], False, "Game-time decision for rounds 16–18."),
        ("expected", [17], False, "Expected to play in round 17."),
        ("unknown", [16], False, "On the injury report for round 16. No details given."),
    ],
)
def test_each_status_has_its_sentence(status, rounds, open_ended, text):
    assert il.note(status, rounds, open_ended) == text


def test_unknown_says_no_details_were_given_only_when_the_source_wrote_nothing():
    assert il.note("unknown", [16], False, commented=True) == "On the injury report for round 16."


def test_not_in_squad_names_the_round_of_the_clubs_last_game():
    squad = il.Reading(il.SQUAD, read=True, claims=[claim("P3", "not_in_squad", il.SQUAD, squad_round=15)])

    assert entries(squad)["P3"]["note"] == "Not in the round 15 squad. No reason given."


@pytest.mark.parametrize(
    "facts, text",
    [
        (dict(reason="injury", injury_type="Ankle"), "Ankle injury. Out of round 16."),
        (dict(reason="injury", injury_type="concussion", type_from_field=True), "Concussion. Out of round 16."),
        (dict(reason="injury"), "Injury. Out of round 16."),
        (dict(reason="illness"), "Illness. Out of round 16."),
        (dict(reason="coach"), "Coach's decision. Out of round 16."),
        (dict(reason="none"), "Out of round 16."),
    ],
)
def test_the_reason_comes_first(facts, text):
    assert il.note("out", [16], False, **facts) == text


@pytest.mark.parametrize(
    "back, text",
    [
        (il.Return(date=date(2026, 12, 7)), "Out of round 16. Expected back on 7 Dec."),
        (il.Return(round=18, date=date(2027, 1, 2)), "Out of round 16. Expected back on 2 Jan 2027."),
        (il.Return(round=18), "Out of round 16. Expected back in round 18."),
        (il.Return(round=19, round_to=21), "Out of round 16. Expected back in rounds 19–21."),
        (il.Return(round=21, at_least=True), "Out of round 16. Expected back in round 21 at the earliest."),
        (il.Return(season_over=True), "Out for the rest of the season."),
        (il.Return(date=date(2027, 1, 21), date_to=date(2027, 1, 31), period="late January 2027"),
         "Out of round 16. Expected back in late January 2027."),
        (il.Return(date=date(2027, 4, 21), date_to=date(2027, 4, 30), period="end of April 2027"),
         "Out of round 16. Expected back at the end of April 2027."),
        (il.Return(date=date(2027, 2, 11), date_to=date(2027, 3, 20), period="mid-February to mid-March 2027"),
         "Out of round 16. Expected back between mid-February and mid-March 2027."),
        (il.Return(date=date(2027, 2, 1), at_least=True, period="February 2027"),
         "Out of round 16. Not expected back before February 2027."),
        (il.Return(date=date(2026, 12, 10), date_to=date(2026, 12, 17), length="2–3 weeks", since=date(2026, 11, 26)),
         "Out of round 16. Out for 2–3 weeks from 26 Nov: back between 10 Dec and 17 Dec."),
        (il.Return(date=date(2027, 1, 2), length="about 1 month", since=date(2026, 12, 2)),
         "Out of round 16. Out for about 1 month from 2 Dec: back around 2 Jan 2027."),
        (il.Return(date_to=date(2027, 2, 6), length="up to 3 months", since=date(2026, 11, 6)),
         "Out of round 16. Out for up to 3 months from 6 Nov: back by 6 Feb 2027."),
        (il.Return(length="several months"), "Out of round 16. Out for several months."),
    ],
)
def test_each_form_of_expected_return_has_its_sentence(back, text):
    assert il.note("out", [16], False, expected_return=back, season_year=2026) == text


@pytest.mark.parametrize(
    "back, text",
    [
        (date(2026, 12, 7), "Out of round 16. Expected back on 7 Dec."),
        (date(2027, 6, 5), "Out of round 16. Expected back on 5 Jun 2027."),
    ],
)
def test_a_return_date_in_the_next_calendar_year_carries_its_year(back, text):
    assert il.note("out", [16], False, expected_return=il.Return(date=back), season_year=2026) == text


def test_a_return_date_after_the_last_game_says_so_and_does_not_end_his_season():
    back = il.Return(date=date(2027, 7, 5), after_last_game=True)
    assert il.note("out", [16], True, expected_return=back, season_year=2026) == (
        "Out of round 16. Expected back on 5 Jul 2027, after the club's last game."
    )


def test_a_manual_note_replaces_the_reason_and_status_but_keeps_the_return_and_fantasy_sentences():
    manual = read(il.MANUAL, claim(
        "P1", "doubtful", il.MANUAL, note="Rested after a long trip.", reason="injury",
        injury_type="Knee", type_from_field=True, expected_return=il.Return(date=date(2026, 12, 7)),
    ))
    fantasy = read(il.FANTASY, claim("P1", "out", il.FANTASY, rounds=(16,), updated=LATE))

    entry = entries(manual, fantasy)["P1"]

    assert entry["status"] == "out"
    assert entry["note"] == "Rested after a long trip. Expected back on 7 Dec. The fantasy game lists him as out."
    assert entry["injury_type"] == "Knee"


def test_the_fantasy_upgrade_adds_its_sentence_last():
    report = read(il.BASKETNEWS, claim("P1", "unknown", reason="illness"))
    fantasy = read(il.FANTASY, claim("P1", "out", il.FANTASY, rounds=(16,), updated=LATE))

    assert entries(report, fantasy)["P1"]["note"] == "Illness. Out of round 16. The fantasy game lists him as out."


# --- Nothing copied ------------------------------------------------------------------


def _sentences(text: str) -> list[str]:
    """The comment's sentences and bracketed phrases of three words or more."""
    pieces = re.split(r"(?<=[.!?])\s+|[()]", text)
    return [p.strip(" .") for p in pieces if len(p.split()) >= 3]


def test_no_note_built_from_the_real_report_repeats_a_sentence_of_its_comment_column():
    rows = report_rows(REPORT, TEAMS)
    people = [(f"C{i}", f"{r.player.split()[-1].upper()}, {' '.join(r.player.split()[:-1]).upper()}", r.club)
              for i, r in enumerate(rows)]

    codes = sorted({t.code for t in TEAMS})
    games = [game(900 + i, 16, home, away, False) for i, (home, away) in enumerate(zip(codes[::2], codes[1::2]))]

    doc = il.build([il.report_reading(rows, FETCHED, people)], games, NAMES)

    assert len(doc["entries"]) > 60, "the sample should produce entries to check"
    comments = {s for r in rows for s in _sentences(r.comment)}
    for entry in doc["entries"]:
        for sentence in comments:
            assert sentence not in entry["note"], (entry["note"], sentence)


# --- The note and the injury page's Return column agree --------------------------------


def _page_return(entry: dict) -> int | str | None:
    """The injury page's Return for ``entry``, from the same games the list was built from."""
    from test_injury_list import GAMES

    from elfantasy import injury_page

    rows = [
        {"game_code": g.game_code, "season": g.season, "round": g.round_number, "phase": g.phase,
         "date": g.date.isoformat().replace("+00:00", "Z") if g.date else None,
         "home": g.home_code, "away": g.away_code, "played": g.played}
        for g in GAMES
    ]
    return injury_page._return(entry["expected_return"], entry["club"], injury_page._Schedule(rows))


@pytest.mark.parametrize(
    "back, note, page",
    [
        # A date after the club's last game: Return reads "After last game", and the note says so.
        (il.Return(date=date(2027, 6, 5)),
         "Knee injury. Out of round 16. Expected back on 5 Jun 2027, after the club's last game.",
         ("after_last_game", None)),
        # A date with a game after it: a round on the page, the date in the note.
        (il.Return(date=date(2026, 12, 7)), "Knee injury. Out of round 16. Expected back on 7 Dec.", (14, None)),
        # A round wins over a late date on the page, so the note keeps the round's wording too.
        (il.Return(round=17, date=date(2027, 6, 5)), "Knee injury. Out of round 16. Expected back on 5 Jun 2027.",
         (17, None)),
    ],
)
def test_the_note_says_after_the_last_game_exactly_when_the_return_column_does(back, note, page):
    entry = entries(read(il.MANUAL, claim(
        "P1", "out", il.MANUAL, rounds=(16,), reason="injury", injury_type="Knee", expected_return=back,
    )))["P1"]

    assert entry["note"] == note
    assert _page_return(entry) == page


# --- The injury named is the one the linked source names (real 5 December 2026 pages) ----


def test_the_injury_named_is_the_one_the_linked_source_names(listed):
    maledon = listed["MALEDON"]

    # Basketballsphere (the row's link, its "Out" deciding over BasketNews' "Uncertain"): "Knee
    # injury"; BasketNews says "DNP in Round 15 (right hamstring tendinosis), also dealing with
    # recurring knee problems", which is not borrowed.
    assert maledon["source"]["name"] == "Basketballsphere"
    assert (maledon["reason"], maledon["injury_type"]) == ("injury", "Knee injury")
    assert maledon["note"] == "Knee injury. Out with no return date."


@pytest.mark.parametrize(
    "player, note",
    [
        # "DNP in Round 15 (tendonitis), set to undergo treatment in Belgrade"
        ("RED-JONES", "Tendinitis. On the injury report for round 16."),
        # "Not included in 12-man roster in Round 15 after DNP in Round 14 (back)": the back is the
        # reason for round 14 only; the source gives none for round 15.
        ("WALKUP", "On the injury report for round 16."),
        # "Not included in 12-man roster in Round 15 as he traveled to the United States"
        ("MILLS", "On the injury report for round 16."),
        # "Injured in FIBA game vs. Georgia (11.26). Out for 2-3 weeks with a left hamstring injury"
        ("MITOGLOU", "Hamstring injury. On the injury report for round 16. "
                     "Out for 2–3 weeks from 26 Nov: back between 10 Dec and 17 Dec."),
    ],
)
def test_a_source_that_gives_details_is_never_said_to_give_none(report_only, player, note):
    # BasketNews' own rows: in the merged list Basketballsphere's clear status decides some of them.
    entry = report_only[player]

    assert entry["source"]["name"] == "BasketNews"
    assert entry["note"] == note
