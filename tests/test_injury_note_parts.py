"""The injury note as parts: everything its sentences depend on, so the site can write the note in any
language. The site's English from the parts is checked against :func:`injury_list.note` with the
shared cases in ``web/tests/fixtures/injury-notes.json``."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import pytest

from elfantasy import injury_list as il
from elfantasy import injury_returns as returns

CASES_FILE = Path(__file__).resolve().parents[1] / "web" / "tests" / "fixtures" / "injury-notes.json"

R = il.Return

#: (name, the facts note() and note_parts() take). Every sentence form of the note at least once.
CASES: list[tuple[str, dict]] = [
    ("body part from the source's words", dict(status="out", rounds=[16], open_ended=False, reason="injury", injury_type="Ankle")),
    ("injury with no body part", dict(status="out", rounds=[16], open_ended=False, reason="injury")),
    ("body part as the source's injury field", dict(status="doubtful", rounds=[16], open_ended=False, reason="injury", injury_type="knee", type_from_field=True)),
    ("our label for a named injury", dict(status="out", rounds=[16], open_ended=False, reason="injury", injury_type="Torn ACL", type_from_field=True)),
    ("the source's own wording", dict(status="out", rounds=[16], open_ended=False, reason="injury", injury_type="plantar fasciitis", type_from_field=True)),
    ("illness", dict(status="gtd", rounds=[15], open_ended=False, reason="illness")),
    ("coach's decision", dict(status="expected", rounds=[15], open_ended=False, reason="coach")),
    ("personal reasons", dict(status="out", rounds=[16], open_ended=False, reason="personal")),
    ("family reasons", dict(status="doubtful", rounds=[16], open_ended=False, reason="family")),
    ("rest", dict(status="out", rounds=[16], open_ended=False, reason="rest")),
    ("suspension", dict(status="out", rounds=[16, 17], open_ended=False, reason="suspension")),
    ("no reason, out", dict(status="out", rounds=[16], open_ended=False)),
    ("no reason, on the report", dict(status="unknown", rounds=[16], open_ended=False)),
    ("no reason, on the report with a comment", dict(status="unknown", rounds=[16], open_ended=False, commented=True)),
    ("not in the squad", dict(status="not_in_squad", rounds=[16], open_ended=False, squad_round=15)),
    ("a run of rounds", dict(status="out", rounds=[16, 17, 18], open_ended=False)),
    ("rounds broken by a moved game", dict(status="out", rounds=[16, 17, 18, 19, 20, 21, 22, 24, 23], open_ended=False)),
    ("two rounds", dict(status="doubtful", rounds=[16, 18], open_ended=False)),
    ("open-ended with no return", dict(status="out", rounds=[16], open_ended=True, reason="injury", injury_type="Achilles")),
    ("open-ended with a return", dict(status="out", rounds=[16], open_ended=True, expected_return=R(round=18))),
    ("fantasy game's Out", dict(status="out", rounds=[16], open_ended=False, reason="injury", injury_type="Calf", fantasy_out=True)),
    ("season over", dict(status="out", rounds=[16], open_ended=True, reason="injury", injury_type="Knee", expected_return=R(season_over=True))),
    ("season over while doubtful", dict(status="doubtful", rounds=[16], open_ended=False, expected_return=R(season_over=True))),
    ("owner's note", dict(status="out", rounds=[16], open_ended=False, own_note="Rested after a long trip.", reason="injury", injury_type="Knee", type_from_field=True, expected_return=R(date=date(2026, 12, 7)), fantasy_out=True, season_year=2026)),
    ("owner's note, season over", dict(status="out", rounds=[16], open_ended=True, own_note="Surgery on Monday.", expected_return=R(season_over=True))),
    ("return day", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2026, 12, 7)), season_year=2026)),
    ("return day next year", dict(status="out", rounds=[16], open_ended=False, expected_return=R(round=18, date=date(2027, 1, 2)), season_year=2026)),
    ("return day in September", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2027, 9, 5)), season_year=2026)),
    ("return round", dict(status="out", rounds=[16], open_ended=False, expected_return=R(round=18))),
    ("return round the status is for", dict(status="doubtful", rounds=[16], open_ended=False, expected_return=R(round=16))),
    ("return rounds", dict(status="out", rounds=[16], open_ended=False, expected_return=R(round=19, round_to=21))),
    ("return round at the earliest", dict(status="out", rounds=[16], open_ended=False, expected_return=R(round=21, at_least=True))),
    ("late in a month", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2027, 1, 21), date_to=date(2027, 1, 31), period="late January 2027"))),
    ("end of a month", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2027, 4, 21), date_to=date(2027, 4, 30), period="end of April 2027"))),
    ("between two parts of months", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2027, 2, 11), date_to=date(2027, 3, 20), period="mid-February to mid-March 2027"))),
    ("between months of two years", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2026, 12, 1), date_to=date(2027, 1, 10), period="December 2026 to early January 2027"))),
    ("not before a month", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2027, 2, 1), at_least=True, period="February 2027"))),
    ("a month after the last game", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2027, 6, 1), date_to=date(2027, 6, 30), period="June 2027", after_last_game=True))),
    ("a length with a range of days", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2026, 12, 10), date_to=date(2026, 12, 17), length="2–3 weeks", since=date(2026, 11, 26)), season_year=2026)),
    ("about a length", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2027, 1, 2), length="about 1 month", since=date(2026, 12, 2)), season_year=2026)),
    ("up to a length", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date_to=date(2027, 2, 6), length="up to 3 months", since=date(2026, 11, 6)), season_year=2026)),
    ("a length after the last game", dict(status="out", rounds=[16], open_ended=False, expected_return=R(date=date(2027, 6, 8), length="6 months", since=date(2026, 12, 8), after_last_game=True), season_year=2026)),
    ("a length with no day to count from", dict(status="out", rounds=[16], open_ended=False, expected_return=R(length="several months"))),
    ("a single day of length", dict(status="gtd", rounds=[16], open_ended=False, expected_return=R(length="1 day"))),
    ("return day after the last game", dict(status="out", rounds=[16], open_ended=True, expected_return=R(date=date(2027, 7, 5), after_last_game=True), season_year=2026)),
]


def _cases() -> list[dict]:
    return [{"name": name, "note": il.note(**facts), "parts": il.note_parts(**facts)} for name, facts in CASES]


def test_the_sites_shared_cases_are_the_notes_of_today():
    """The site writes each case's note from its parts word for word (web/tests/text-list-pages.test.tsx)."""
    assert json.loads(CASES_FILE.read_text(encoding="utf-8")) == _cases()


@pytest.mark.parametrize(
    "facts, reason",
    [
        # A body part from the fixed list: a key the site translates.
        (dict(reason="injury", injury_type="Ankle"), {"kind": "injury", "part": "ankle"}),
        (dict(reason="injury", injury_type="ankle", type_from_field=True), {"kind": "part", "part": "ankle"}),
        # Our own label for an injury named without a body part: a key too.
        (dict(reason="injury", injury_type="Meniscus injury", type_from_field=True), {"kind": "named", "injury": "meniscus"}),
        # Any other wording from the source: shown as the source wrote it.
        (dict(reason="injury", injury_type="plantar fasciitis", type_from_field=True), {"kind": "written", "text": "Plantar fasciitis"}),
        (dict(reason="injury"), {"kind": "injury", "part": None}),
        (dict(reason="illness"), {"kind": "illness"}),
        (dict(reason="coach"), {"kind": "coach"}),
        (dict(reason="personal"), {"kind": "personal"}),
        (dict(reason="family"), {"kind": "family"}),
        (dict(reason="rest"), {"kind": "rest"}),
        (dict(reason="suspension"), {"kind": "suspension"}),
        (dict(), None),
    ],
)
def test_each_reason_reaches_the_site_as_a_known_kind_or_as_written(facts, reason):
    assert il.note_parts("out", [16], False, **facts)["reason"] == reason


@pytest.mark.parametrize(
    "wording, kind, sentence",
    [
        # The common non-medical reasons, read from the source's own words: a known kind the site
        # translates, never the source's text.
        ("DNP in Round 15 (personal reasons)", "personal", "Personal reasons."),
        ("Out for personal reasons", "personal", "Personal reasons."),
        ("Personal", "personal", "Personal reasons."),
        ("Away for family reasons", "family", "Family reasons."),
        ("Missed the trip because of a family matter", "family", "Family reasons."),
        ("Personal family matters", "family", "Family reasons."),
        ("DNP in Round 15 (rest)", "rest", "Rest."),
        ("Rested in Round 15", "rest", "Rest."),
        ("Load management, resting", "rest", "Rest."),
        ("Suspended for one game", "suspension", "Suspension."),
        ("DNP in Round 15 (suspension)", "suspension", "Suspension."),
        ("Serving a two-game suspension", "suspension", "Suspension."),
        ("DNP in Round 14 (Illness)", "illness", "Illness."),
        ("DNP in Rounds 1-15 (coach's decision)", "coach", "Coach's decision."),
        ("Coach decided to rest him", "coach", "Coach's decision."),
    ],
)
def test_a_common_non_medical_reason_in_the_source_wording_is_a_known_kind(wording, kind, sentence):
    reason, injury_type = il.text_facts(wording)
    assert (reason, injury_type) == (kind, None)
    assert il.note_parts("out", [16], False, reason=reason)["reason"] == {"kind": kind}
    assert il.note("out", [16], False, reason=reason) == f"{sentence} Out of round 16."


@pytest.mark.parametrize(
    "wording",
    ["Out for the rest of the season", "Expected back for the rest of the regular season", "Personnel change", "Familiar setup"],
)
def test_words_that_only_look_like_a_common_reason_give_none(wording):
    assert il.text_facts(wording) == ("none", None)


def test_the_owners_note_is_kept_as_written():
    parts = il.note_parts("out", [16], False, own_note="Rested after a long trip.", reason="injury", injury_type="Knee")
    assert parts["written"] == "Rested after a long trip."


def test_no_reason_on_the_report_and_not_in_squad_come_as_status_and_round():
    report = il.note_parts("unknown", [16], False)
    squad = il.note_parts("not_in_squad", [16], False, squad_round=15)
    assert (report["reason"], report["status"], report["rounds"], report["commented"]) == (None, "unknown", [16], False)
    assert (squad["reason"], squad["status"], squad["squad_round"]) == (None, "not_in_squad", 15)


def test_the_return_comes_with_every_fact_its_sentence_needs():
    back = R(date=date(2026, 12, 10), date_to=date(2026, 12, 17), length="2–3 weeks", since=date(2026, 11, 26))
    assert il.note_parts("out", [16], False, expected_return=back, season_year=2026)["return"] == {
        "season_over": False, "after_last_game": False, "round": None, "round_to": None, "at_least": False,
        "date": "2026-12-10", "date_to": "2026-12-17", "since": "2026-11-26", "period": None,
        "length": {"low": 2, "high": 3, "unit": "week", "kind": ""}, "season_year": 2026,
    }


@pytest.mark.parametrize(
    "text, today",
    [
        ("late January", date(2026, 12, 6)),
        ("Early February 2027", date(2026, 12, 6)),
        ("mid-Feb/mid-March", date(2026, 12, 6)),
        ("end of the April", date(2026, 12, 6)),
        ("December to early January", date(2026, 12, 6)),
        ("until late Dec 2026 - Jan 2027", date(2026, 12, 6)),
    ],
)
def test_a_months_wording_comes_back_as_its_parts(text, today):
    span = returns.window(text, today)
    parts = returns.period_parts(span.text)
    start, end = parts["from"], parts["to"]
    assert date(start["year"], start["month"], 1) <= span.first
    assert (end or start)["month"] == span.last.month and (end or start)["year"] == span.last.year


@pytest.mark.parametrize(
    "text, parts",
    [
        ("out 2-3 weeks", {"low": 2, "high": 3, "unit": "week", "kind": ""}),
        ("about five months", {"low": 5, "high": None, "unit": "month", "kind": "about"}),
        ("up to 3 months", {"low": 3, "high": None, "unit": "month", "kind": "up_to"}),
        ("several weeks", {"low": None, "high": None, "unit": "week", "kind": "several"}),
        ("a week", {"low": 1, "high": None, "unit": "week", "kind": ""}),
        ("10 days", {"low": 10, "high": None, "unit": "day", "kind": ""}),
    ],
)
def test_a_lengths_wording_comes_back_as_its_parts(text, parts):
    assert returns.length_parts(returns.length(text).text()) == parts
