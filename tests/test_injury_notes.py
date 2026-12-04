"""The injury list's notes: built from facts by fixed rules, never copied from a source."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone

import pytest

from elfantasy import injury_list as il
from elfantasy.scrape import report_rows
from test_injury_list import NAMES, PEOPLE, REPORT, TEAMS, claim, entries, game, read, report_row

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


def test_not_in_squad_names_the_round_of_the_clubs_last_game():
    squad = il.Reading(il.SQUAD, read=True, claims=[claim("P3", "not_in_squad", il.SQUAD, squad_round=15)])

    assert entries(squad)["P3"]["note"] == "Not in the round 15 squad. No reason given."


@pytest.mark.parametrize(
    "facts, text",
    [
        (dict(reason="injury", injury_type="Ankle"), "Ankle injury. Out of round 16."),
        (dict(reason="injury", injury_type="concussion", type_from_field=True), "Concussion. Out of round 16."),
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
        (il.Return(round=18, date=date(2027, 1, 2)), "Out of round 16. Expected back on 2 Jan."),
        (il.Return(round=18), "Out of round 16. Expected back in round 18."),
        (il.Return(season_over=True), "Out of round 16. Out for the rest of the season."),
    ],
)
def test_each_form_of_expected_return_has_its_sentence(back, text):
    assert il.note("out", [16], False, expected_return=back) == text


def test_a_manual_note_replaces_the_reason_and_status_but_keeps_the_return_and_fantasy_sentences():
    manual = read(il.MANUAL, claim(
        "P1", "doubtful", il.MANUAL, note="Rested after a long trip.", reason="injury",
        injury_type="Knee", type_from_field=True, expected_return=il.Return(date=date(2026, 12, 7)),
    ))
    fantasy = read(il.FANTASY, claim("P1", "out", il.FANTASY, rounds=(16,)))

    entry = entries(manual, fantasy)["P1"]

    assert entry["status"] == "out"
    assert entry["note"] == "Rested after a long trip. Expected back on 7 Dec. The fantasy game lists him as out."
    assert entry["injury_type"] == "Knee"


def test_the_fantasy_upgrade_adds_its_sentence_last():
    report = read(il.BASKETNEWS, claim("P1", "unknown", reason="illness"))
    fantasy = read(il.FANTASY, claim("P1", "out", il.FANTASY, rounds=(16,)))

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
