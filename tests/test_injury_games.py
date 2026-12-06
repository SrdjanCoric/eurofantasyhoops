"""The teammate picker's injury count: which of a player's missed club games a source line puts
inside an injury absence.

One rule: a game he missed while on the club's roster counts when a source line puts it inside an
injury absence: a round it names, every round of a range it names, or the span from a dated injury
to his return. The notes are the real ones of ``data/absences.json`` and of the two injury pages of
6 December 2026; the schedule is a club's real game days of rounds 1 to 15.
"""

from __future__ import annotations

from datetime import date, datetime, timezone

import pytest

from elfantasy import injury_games
from elfantasy.injury_games import Said
from elfantasy.models import Game

#: Bayern's game days of rounds 1 to 15.
DAYS = {1: "09-25", 2: "09-29", 3: "10-02", 4: "10-08", 5: "10-14", 6: "10-16", 7: "10-22", 8: "10-27",
        9: "10-29", 10: "11-05", 11: "11-12", 12: "11-17", 13: "11-19", 14: "11-24", 15: "12-03"}
GAMES = [
    Game(game_code=r, season="E2026", round_number=r, phase="RS",
         date=datetime.fromisoformat(f"2026-{DAYS[r]}T19:00:00+00:00"), home_code="MUN", away_code="ZAL", played=True)
    for r in range(1, 16)
]


def count(played: set[int], recorded: dict[int, str] | None = None, now: tuple[str, ...] = (),
          joined: date | None = None, lined: set[int] | None = None) -> int:
    """His count, playing the rounds in ``played``, with box-score lines in ``lined`` (default: the
    rounds he played), the recorded notes by round and what the sources say now."""
    said = [Said(text, r) for r, text in (recorded or {}).items()] + [Said(text) for text in now]
    return injury_games.count(said, GAMES, on_court=set(played), lined=played if lined is None else lined,
                              joined=joined, season_year=2026)


def test_a_dated_injury_counts_every_game_to_his_return_whatever_words_a_later_line_uses():
    # Devin Booker: BasketNews "Out for up to three months (11.06)", recorded for rounds 11-13 too;
    # Basketballsphere "Right thigh tendon tear". No line in rounds 10-15; 6 Nov falls after round 10.
    note = "Out for up to three months (11.06)."
    assert count(set(range(1, 10)), {11: note, 12: note, 13: note}, (note, "Right thigh tendon tear")) == 5


def test_a_range_counts_every_game_inside_it_while_he_is_on_the_roster():
    # Juhann Begarin: "Not included in 12-man roster after DNP in Rounds 8-15 (undisclosed injury)";
    # on the club's list since 12 Oct and in no box score this season.
    now = ("Not included in 12-man roster after DNP in Rounds 8-15 (undisclosed injury). DNP in the domestic cup "
           "(12.02)",)
    assert count(set(), now=now, joined=date(2026, 10, 12)) == 8
    # With no day he joined and no box-score line, nothing shows him on the roster.
    assert count(set(), now=now) == 0


def test_one_injury_counts_to_his_return_through_notes_with_no_injury_word():
    # Daquan Jeffries: injured in round 1, back in round 11.
    recorded = {r: "Suffered left wrist fracture in Round 1 vs. Valencia" for r in range(2, 7)}
    recorded |= {r: "Expected to rejoin the team at the beginning of November" for r in (7, 8, 9)}
    recorded[10] = ("Out indefinitely after injury in Round 1 (wrist fracture), expected to rejoin the team at the "
                    "beginning of November")
    assert count({1} | set(range(11, 16)), recorded) == 9
    # Facundo Campazzo: hurt on 1 Nov, back in round 15; round 11 has no note.
    note = "Out indefinitely after suffering a left hamstring injury in a domestic league game (11.01)"
    recorded = {10: note, 12: note, 13: note,
                14: "Ruled out for Round 14 but is reportedly expected to return for Round 15 (left hamstring injury)"}
    assert count(set(range(1, 10)) | {15}, recorded) == 5


def test_a_round_a_line_names_with_an_injury_counts_even_when_the_latest_absence_has_no_reason():
    # Thomas Walkup: back trouble in rounds 7-11, then "(back)" for round 14; round 15 has no reason.
    recorded = {7: "DNP in Round 7 Back discomfort", 8: "DNP in Rounds 7-8 (back discomfort)",
                9: "DNP in Rounds 7-8 (back discomfort)", 10: "Out indefinitely after DNP in Rounds 7-9 (back injury)",
                11: "Out indefinitely after DNP in Rounds 7-11 (back injury)"}
    now = ("Not included in 12-man roster in Round 15 after DNP in Round 14 (back)",)
    assert count(set(range(1, 7)) | {12, 13}, recorded, now) == 6


@pytest.mark.parametrize("recorded, counted", [
    ({14: "DNP in Round 14 (adductor discomfort)"}, 1),                                   # Leandro Bolmaro
    ({7: "DNP in Round 7 (Physical discomfort)"}, 1),                                     # Dario Brizuela
    ({2: "Foot injury (official Round 2 report)", 3: "Leg; missed Round 3"}, 2),          # Jacob Toppin
    ({4: "Knee knock"}, 1),
    ({4: "DNP in Round 4 (undisclosed injury)"}, 1),
    ({4: "DNP in Round 4 (illness)"}, 1),
    ({4: "DNP in Round 4 (coach's decision)"}, 0),
    ({4: "DNP in Round 4 (rest)"}, 0),
    ({4: "Personal reasons (birth of his daughter)"}, 0),
    ({4: "DNP in Rounds 1-4 (suspension)"}, 0),
    ({4: "Not in squad"}, 0),
    ({4: "DNP in Round 4 (undisclosed)"}, 0),
    ({4: "Ruled out for Round 4 (national team duties)"}, 0),
])
def test_the_words_that_name_an_injury(recorded, counted):
    rounds = set(recorded)
    assert count(set(range(1, 16)) - rounds, recorded) == counted


def test_a_note_that_says_he_played_since_ends_the_absence():
    # Stefano Tonut: in no box score in rounds 2-13; a contusion in round 4, then he played at home.
    recorded = {4: "Left hand contusion",
                5: "Played in the domestic league (10.11) after a DNP in Round 4 (left hand contusion)"}
    assert count({1, 14, 15}, recorded) == 1


def test_a_note_written_only_about_later_games_explains_no_earlier_one():
    # Marjon Beauchamp: data/absences.json gives his round-9 game of 29 Oct the round-15 comment.
    note = "DNP in Round 15 (thumb injury), underwent surgery 12.03"
    assert count(set(range(1, 16)) - {3, 9, 15}, {3: "Undisclosed", 9: note, 15: note}, (note,)) == 1


def test_a_round_a_line_gives_another_reason_does_not_count_inside_an_injury():
    recorded = {9: "Muscle injury (10.29)", 12: "Ruled out for Round 12 (coach's decision) after DNP in Rounds 9-11"}
    # The muscle injury runs from round 9 to his return in round 13, but round 12 was the coach's call.
    assert count(set(range(1, 9)) | {13, 14, 15}, recorded) == 3
    # Nikola Mirotic's notes: rounds 9 to 12, back in round 13.
    recorded[12] = "Ruled out for Round 12 after DNP in Rounds 9-11 ( muscle injury )"
    assert count(set(range(1, 9)) | {13, 14, 15}, recorded) == 4


def test_a_range_without_a_date_ends_where_it_ends():
    # Frank Ntilikina: "DNP in Rounds 5-6 (muscle pain)"; no line in rounds 7-8 and no source for them.
    recorded = {5: "DNP in Rounds 5-6 (muscle pain)", 6: "DNP in Rounds 5-6 (muscle pain)", 10: "DNP in Round 10 (undisclosed)"}
    assert count({2, 9} | set(range(11, 16)), recorded) == 2


def test_the_day_of_a_game_he_missed_or_played_dates_no_injury():
    # Kosta Kondic: hip injury in rounds 10-13, round 14 with no source, back in round 15.
    recorded = {10: "Ruled out for Round 11 after DNP in Round 10 (hip/psoas muscle injury)",
                11: "DNP in Round 10-11 (hip/psoas muscle injury)",
                12: "Ruled out for Round 12 after DNP in Round 10-11 (hip/psoas muscle injury). DNP in the domestic "
                    "league (11.15)",
                13: "DNP in Rounds 10-12, out indefinitely (hip/psoas muscle injury)"}
    assert count(set(range(3, 10)) | {15}, recorded, lined=set(range(1, 10)) | {14, 15}) == 4


def test_a_still_open_absence_counts_from_its_first_injured_game_to_now():
    # Nicolo Melli: out since round 11, recorded to round 13, still out with no date given.
    recorded = {11: "DNP in Round 11 (undisclosed injury)",
                12: "Out indefinitely after DNP in Round 11 (meniscus injury). Might require surgery",
                13: "Expected to be out for 6-8 weeks after undergoing surgery because of a meniscus. Estimated return "
                    "is Round 19-21"}
    now = (recorded[13],)
    assert count(set(range(1, 11)), recorded, now) == 5
    # Bar Timor: ill in rounds 5-6, then left out by the coach and back playing at home.
    recorded = {5: "Didn't travel with the team for double-round week, set to undergo tests (illness)",
                6: "Didn't travel with the team for double-round week, set to undergo tests (illness)"}
    now = ("DNP in Rounds 7-15 (coach's decision). Played in the domestic league (12.05)",)
    assert count(set(), recorded, now, lined={1, 2, 3, 4}) == 2


def test_an_injury_suffered_with_the_national_team_is_an_injury():
    # Dovydas Giedraitis: no line in round 15 (3 Dec).
    now = ("Underwent knee surgery after an injury playing for national team (12.04)",)
    assert count(set(range(1, 15)), now=now) == 0
    now = ("Underwent knee surgery after an injury playing for national team (12.02)",)
    assert count(set(range(1, 15)), now=now) == 1
