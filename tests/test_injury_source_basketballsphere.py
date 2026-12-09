"""The Basketballsphere injury source: reading the page, and the claims its rows give.

The page is the committed real copy (``tests/samples/basketballsphere-injuries.html``), fetched
once on 4 December 2026 with a browser User-Agent and kept exactly as fetched. Nothing here
reaches the network.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

import test_site_data_injuries as sdi
from elfantasy import basketballsphere as bbs
from elfantasy import http
from elfantasy import injury_list as il
from elfantasy import injury_returns as returns
from elfantasy.models import Game
from test_injury_list import TEAMS
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_injuries import sources  # noqa: F401  (fixture)

SAMPLE = (Path(__file__).parent / "samples" / "basketballsphere-injuries.html").read_text(encoding="utf-8")
AS_OF = datetime(2026, 12, 4, 20, 43, 34, tzinfo=timezone.utc)


def page(*tables: str, updated: str = "") -> str:
    return f"<html><body>{updated}<p>Intro.</p>{''.join(tables)}</body></html>"


def league_table(*rows: tuple[str, ...]) -> str:
    head = "<tr><th>Player</th><th>Team</th><th>Status</th><th>Injury</th><th>Back for</th></tr>"
    body = "".join("<tr>" + "".join(f"<td>{cell}</td>" for cell in row) + "</tr>" for row in rows)
    return f'<table class="bs-inj"><thead>{head}</thead><tbody>{body}</tbody></table>'


def club_table(club: str, *rows: tuple[str, ...]) -> str:
    head = "<tr><th>Player</th><th>Status</th><th>Injury</th><th>Expected return</th></tr>"
    body = "".join("<tr>" + "".join(f"<td>{cell}</td>" for cell in row) + "</tr>" for row in rows)
    return f'<h3><a href="/teams/x/">{club}</a></h3><table class="bs-inj"><thead>{head}</thead><tbody>{body}</tbody></table>'


# --- Reading the page ----------------------------------------------------------------


def test_the_real_page_gives_the_league_wide_rows_then_every_club_table_row():
    found = bbs.read_page(SAMPLE)

    assert found.as_of == AS_OF
    league = [r for r in found.rows if r.league_wide]
    clubs = [r for r in found.rows if not r.league_wide]
    assert len(league) == 10 and len(clubs) == 49
    assert found.rows[: len(league)] == tuple(league)
    assert league[0] == bbs.PageRow("Luca Vildoza", "Partizan", "Out", "Left hand fracture", "Unconfirmed", True)
    assert league[2] == bbs.PageRow("Eugene Omoruyi", "Besiktas", "Cleared", "–", "Unconfirmed", True)
    # A club table's club is the heading above it; the status legend is not an injury table.
    assert clubs[0] == bbs.PageRow("Mike James", "Anadolu Efes", "Out", "Achilles Tendon injury", "7-9 months", False)
    assert bbs.PageRow("Codi Miller-McIntyre", "Olympiacos", "Cleared", "–", "Round 15", False) in clubs
    assert {r.club for r in clubs} >= {"Milano", "Zalgiris", "Real Madrid"}
    assert "Paris" not in {r.club for r in clubs}
    assert all(r.status for r in found.rows) and "Status" not in {r.player for r in found.rows}


def test_an_empty_status_cell_is_kept_empty_and_a_missing_one_is_none():
    found = bbs.read_page(page(league_table(("A B", "Bayern", "", "Knee", "–"), ("C D", "Bayern"))))

    assert [r.status for r in found.rows] == ["", None]


@pytest.mark.parametrize(
    "updated, as_of",
    [
        ('<p><time datetime="2026-12-04T20:43:34+00:00">Updated 4 December 2026, 21:43</time></p>', AS_OF),
        ("<p>Updated 3 December 2026, 16:10</p>", datetime(2026, 12, 3, 16, 10, tzinfo=timezone.utc)),
        ("<p>Updated 3 December 2026, 16:10 CET</p>", datetime(2026, 12, 3, 15, 10, tzinfo=timezone.utc)),
        ("<p>Updated 3 June 2026, 16:10 CEST</p>", datetime(2026, 6, 3, 14, 10, tzinfo=timezone.utc)),
        ("<p>Updated 3 December 2026, 16:10 UTC</p>", datetime(2026, 12, 3, 16, 10, tzinfo=timezone.utc)),
        ("<p>Updated 3 December 2026, 16:10 +02:00</p>", datetime(2026, 12, 3, 14, 10, tzinfo=timezone.utc)),
        ("<p>Updated Daily: Who Is Out</p>", None),
        ("", None),
    ],
)
def test_the_as_of_time_is_the_updated_line_with_its_zone_or_utc(updated, as_of):
    found = bbs.read_page(page(league_table(("A B", "Bayern", "Out", "Knee", "–")), updated=updated))

    assert found.as_of == as_of


def test_a_table_with_no_rows_is_read_as_empty():
    found = bbs.read_page(page(league_table(), club_table("Bayern")))

    assert found.rows == ()


NO_TABLE = "no injury table was found: the layout changed, or a challenge or sign-in page came back"


@pytest.mark.parametrize(
    "html, reason",
    [
        ("<html><body><p>Moved</p></body></html>", NO_TABLE),
        (page("<table><tr><th>Status</th><th>What it means</th></tr><tr><td>Out</td><td>x</td></tr></table>"),
         NO_TABLE),
        ('<html><head><title>Just a moment...</title></head><body><div id="challenge-platform"></div></body></html>',
         NO_TABLE),
        (page(league_table(("", "Bayern", "Out", "Knee", "–"), ("A B", "Bayern"))),
         "the layout changed: none of the 2 rows could be read"),
    ],
)
def test_a_page_without_a_readable_injury_table_is_unreadable(html, reason):
    with pytest.raises(bbs.Unreadable) as raised:
        bbs.read_page(html)

    assert str(raised.value) == reason


# --- When a player is expected back ---------------------------------------------------

DAY = date(2026, 12, 4)


def round_and_date(back: bbs.Back) -> tuple:
    return back.round, back.date


@pytest.mark.parametrize(
    "text, back",
    [
        ("Round 15", (15, None)),
        ("round  17 (12 Dec)", (17, date(2026, 12, 12))),
        ("12 Dec", (None, date(2026, 12, 12))),
        ("Dec 12", (None, date(2026, 12, 12))),
        ("3 January", (None, date(2027, 1, 3))),       # no year: the one nearest the as-of day
        ("28 Nov", (None, date(2026, 11, 28))),
        ("12 December 2027", (None, date(2027, 12, 12))),
        ("31 Feb", (None, None)),                        # no such day
        ("Unconfirmed", (None, None)),
        ("–", (None, None)),
        ("", (None, None)),
        ("2 weeks", (None, None)),                       # a duration is read only in a club table
    ],
)
def test_back_for_gives_a_round_a_date_both_or_nothing(text, back):
    said = bbs.when_back(text, DAY, durations=False)

    assert round_and_date(said) == back
    assert said.length is None


@pytest.mark.parametrize(
    "text, first, last, words",
    [
        ("Late January 2027", date(2027, 1, 21), date(2027, 1, 31), "late January 2027"),
        ("February", date(2027, 2, 1), date(2027, 2, 28), "February 2027"),     # the next February
        ("early March", date(2027, 3, 1), date(2027, 3, 10), "early March 2027"),
        ("mid-December", date(2026, 12, 11), date(2026, 12, 20), "mid-December 2026"),
        ("End of April", date(2027, 4, 21), date(2027, 4, 30), "end of April 2027"),
    ],
)
@pytest.mark.parametrize("durations", [False, True])
def test_a_month_in_either_table_is_a_window_of_days_with_its_own_words(text, first, last, words, durations):
    said = bbs.when_back(text, DAY, durations=durations)

    assert said.window == returns.Window(first, last, words)
    assert round_and_date(said) == (None, None)


@pytest.mark.parametrize(
    "text, length",
    [
        ("7-9 months", "7–9 months"),
        ("3-4 months", "3–4 months"),
        ("2-3 weeks", "2–3 weeks"),
        ("8 weeks", "8 weeks"),
        ("2 months", "2 months"),
        ("10 days", "10 days"),
        ("One month", "1 month"),
        ("Six months", "6 months"),
        ("Approximately three months", "about 3 months"),
        ("Expected to miss six weeks", "6 weeks"),
        ("two to three weeks", "2–3 weeks"),
        ("Several months", "several months"),
        ("Reassessment in two weeks", None),           # a check-up is not a return
        ("Will be re-evaluated in 2 weeks", None),
        ("Check-up in one month", None),
        ("–", None),
        ("", None),
    ],
)
def test_a_club_tables_length_of_absence_is_kept_as_a_length_and_never_counted_from_the_as_of_day(text, length):
    said = bbs.when_back(text, DAY, durations=True)

    assert (said.length.text() if said.length else None) == length
    assert round_and_date(said) == (None, None)
    assert said.window is None


def test_a_club_table_still_reads_a_round_or_a_date():
    assert round_and_date(bbs.when_back("Round 15", DAY, durations=True)) == (15, None)
    assert round_and_date(bbs.when_back("12 Dec", DAY, durations=True)) == (None, date(2026, 12, 12))


def test_a_month_added_to_the_end_of_a_month_stops_at_the_last_day():
    assert returns.add(date(2027, 1, 31), 1, "month") == date(2027, 2, 28)


# --- The claims its rows give -------------------------------------------------------

PEOPLE = [
    ("P1", "JAMES, MIKE", "IST"),
    ("P2", "KARUTASU, DAVID", "IST"),
    ("P5", "JONES, CHRIS", "RED"),
    ("P6", "JONES, NIGEL", "RED"),
    ("P9", "BOOKER, DEVIN", "MIL"),
]
NAMES = {"P1": "Mike James", "P2": "David Karutasu", "P9": "Devin Booker"}
#: Round r tips off at 18:00 UTC on a Thursday; round 15, the next one, on 10 December 2026.
ROUND_15 = datetime(2026, 12, 10, 18, 0, tzinfo=timezone.utc)
GAMES = [
    Game(game_code=r, season="E2026", round_number=r, phase="RS", date=ROUND_15 + timedelta(days=7 * (r - 15)),
         home_code=home, away_code=away, played=r < 15)
    for r in range(1, 21)
    for home, away in (("IST", "RED"), ("MIL", "BAR"))
]
DOWNLOADED = datetime(2026, 12, 4, 21, 0, 5, tzinfo=timezone.utc)


def row(player="Mike James", club="Anadolu Efes", status="Out", injury="Achilles", back="Unconfirmed",
        league_wide=True) -> bbs.PageRow:
    return bbs.PageRow(player, club, status, injury, back, league_wide)


def reading(*rows: bbs.PageRow, as_of: datetime | None = AS_OF) -> il.Reading:
    return il.sphere_reading(bbs.Page(rows=rows, as_of=as_of), DOWNLOADED, TEAMS, GAMES, PEOPLE)


def entries(*rows: bbs.PageRow) -> dict[str, dict]:
    return {e["player_code"]: e for e in il.build([reading(*rows)], GAMES, NAMES)["entries"]}


def test_a_row_gives_a_claim_with_the_sources_name_rank_link_and_as_of_time():
    found = reading(row())

    assert (found.read, found.rows_read, found.rows_skipped, found.updated) == (True, 1, 0, AS_OF)
    claim = found.claims[0]
    assert (claim.player_code, claim.club, claim.outcome) == ("P1", "IST", "out")
    assert (claim.rank, claim.kind, claim.name, claim.url, claim.updated) == (
        2, "report", "Basketballsphere", "https://basketballsphere.com/en/injuries/euroleague/", AS_OF,
    )
    assert il.BASKETBALLSPHERE.url == "https://basketballsphere.com/en/injuries/euroleague/"
    assert (claim.reason, claim.injury_type) == ("injury", "Achilles")


def test_without_an_updated_line_the_facts_are_as_of_the_download():
    found = reading(row(), as_of=None)

    assert found.updated == DOWNLOADED and found.claims[0].updated == DOWNLOADED


def test_a_page_with_no_rows_is_read_and_gives_no_claims():
    found = reading()

    assert (found.read, found.rows_read, found.claims, found.updated) == (True, 0, [], AS_OF)


@pytest.mark.parametrize(
    "label, outcome",
    [("Out", "out"), ("DOUBTFUL", "doubtful"), ("Day  to day", "gtd"), (" cleared ", "fit"),
     ("Suspended", "unknown"), ("", "unknown")],
)
def test_a_status_label_gives_our_status(label, outcome):
    found = reading(row(status=label))

    assert [c.outcome for c in found.claims] == [outcome]


def test_a_label_nobody_maps_is_unknown_and_named_in_the_report():
    found = reading(row(status="Suspended"), row(player="David Karutasu", status=""))

    assert found.unmatched == [
        "Basketballsphere: status 'Suspended' not recognised (Mike James, Anadolu Efes)",
        "Basketballsphere: status '' not recognised (David Karutasu, Anadolu Efes)",
    ]


def test_rows_that_cannot_be_used_are_skipped_and_a_repeated_player_keeps_his_first_row():
    found = reading(
        row(club="Nowhere City"),                                  # no league club
        row(player="Kevin Punter"),                                # nobody at the club
        row(player="Jones", club="Crvena Zvezda"),                 # two players fit
        row(status=None),                                          # no status cell
        row(player=""),                                            # no player
        row(status="Doubtful", back="Round 17"),
        row(status="Out", league_wide=False),                      # the same player again
        row(player="Devin Booker", club="Milano", league_wide=False),
    )

    assert [(c.player_code, c.outcome) for c in found.claims] == [("P1", "doubtful"), ("P9", "out")]
    assert (found.rows_read, found.rows_skipped) == (8, 5)
    assert found.unmatched == [
        "Basketballsphere: Kevin Punter (IST) matches no player",
        "Basketballsphere: Jones (RED) matches more than one player",
    ]


def test_a_player_in_both_tables_keeps_his_league_wide_row():
    html = page(
        club_table("Anadolu Efes", ("Mike James", "Out", "Achilles", "7-9 months")),
        league_table(("Mike James", "Anadolu Efes", "Doubtful", "Calf", "Round 15")),
    )

    found = il.sphere_reading(bbs.read_page(html), DOWNLOADED, TEAMS, GAMES, PEOPLE)

    assert [(c.outcome, c.injury_type) for c in found.claims] == [("doubtful", "Calf")]


def test_a_dash_or_empty_injury_cell_gives_no_injury_type():
    for cell in ("–", "-", ""):
        claim = reading(row(injury=cell)).claims[0]
        assert (claim.reason, claim.injury_type) == ("none", None)


# --- Which rounds a claim covers ------------------------------------------------------


def ret(round=None, date=None, *, round_to=None, date_to=None, at_least=False, season_over=False) -> dict:
    """An ``expected_return`` as ``injuries.json`` holds it."""
    return {"round": round, "round_to": round_to, "date": date, "date_to": date_to, "at_least": at_least,
            "season_over": season_over}


@pytest.mark.parametrize(
    "status, back, league_wide, rounds, open_ended, expected_return, note",
    [
        ("Out", "Round 17", True, [15, 16], False, ret(17),
         "Achilles. Out of rounds 15–16. Expected back in round 17."),
        ("Out", "Round 16", True, [15], False, ret(16),
         "Achilles. Out of round 15. Expected back in round 16."),
        ("Out", "Round 17 (24 Dec)", True, [15, 16], False, ret(17, "2026-12-24"),
         "Achilles. Out of rounds 15–16. Expected back on 24 Dec."),
        # A date only: up to the round before his club's first game on or after it.
        ("Out", "24 Dec", True, [15, 16], False, ret(date="2026-12-24"),
         "Achilles. Out of rounds 15–16. Expected back on 24 Dec."),
        ("Out", "25 Dec", True, [15, 16, 17], False, ret(date="2026-12-25"),
         "Achilles. Out of rounds 15–17. Expected back on 25 Dec."),
        # A month: up to the round before the club's first game in it.
        ("Out", "Late December", True, [15, 16], False, ret(date="2026-12-21", date_to="2026-12-31"),
         "Achilles. Out of rounds 15–16. Expected back in late December 2026."),
        # No game on or after the date: open-ended, and the note says the date falls after it.
        ("Out", "12 March 2027", True, [15], True, ret(date="2027-03-12"),
         "Achilles. Out of round 15. Expected back on 12 Mar 2027, after the club's last game."),
        ("Out", "Unconfirmed", True, [15], True, None, "Achilles. Out with no return date."),
        ("Out", "", True, [15], True, None, "Achilles. Out with no return date."),
        # A club table's length has no starting day on the page: it stays a length, with no date.
        ("Out", "2-3 weeks", False, [15], True, None, "Achilles. Out of round 15. Out for 2–3 weeks."),
        ("Out", "Reassessment in two weeks", False, [15], True, None, "Achilles. Out with no return date."),
        # Any other status speaks about the next round only, whatever "Back for" says.
        ("Doubtful", "Round 17", True, [15], False, ret(17),
         "Achilles. Doubtful for round 15. Expected back in round 17."),
        ("Day to day", "Unconfirmed", True, [15], False, None, "Achilles. Game-time decision for round 15."),
        ("Mystery", "Round 18", True, [15], False, ret(18),
         "Achilles. On the injury report for round 15. Expected back in round 18."),
    ],
)
def test_the_rounds_a_claim_covers_follow_back_for_only_when_out(
    status, back, league_wide, rounds, open_ended, expected_return, note
):
    entry = entries(row(status=status, back=back, league_wide=league_wide))["P1"]

    assert (entry["rounds"], entry["open_ended"], entry["expected_return"], entry["note"]) == (
        rounds, open_ended, expected_return, note,
    )
    assert entry["source"] == {"name": "Basketballsphere", "url": il.BASKETBALLSPHERE.url, "kind": "report"}
    assert entry["updated"] == "2026-12-04T20:43:34Z"


@pytest.mark.parametrize("back", ["Round 15", "Round 9", "10 Dec", "Round 15 (10 Dec)"])
def test_an_out_claim_whose_return_is_the_next_round_or_earlier_is_dropped_as_passed(back):
    assert entries(row(back=back)) == {}


# --- When the page cannot be read -------------------------------------------------------


@pytest.mark.parametrize(
    "served, reason",
    [
        (RuntimeError("GET failed after 3 attempts"), "the page could not be fetched: GET failed after 3 attempts"),
        ("<html><body><p>Please sign in</p></body></html>", NO_TABLE),
        (page(league_table(("", "Bayern", "Out", "Knee", "–"))), "the layout changed: none of the 1 rows could be read"),
    ],
)
def test_a_failed_fetch_or_a_changed_layout_leaves_the_list_built_from_the_other_sources(
    league, sources, tmp_path, capsys, served, reason
):
    sources["sphere"] = served if isinstance(served, Exception) else (served, DOWNLOADED)

    doc, printed = sdi.build(tmp_path, capsys)

    assert sdi.by_name(doc)["Basketballsphere"] == {
        "name": "Basketballsphere", "rank": 2, "read": False, "reason": reason, "rows_read": 0,
        "rows_skipped": 0, "updated": None,
    }
    assert f"Basketballsphere: not read: {reason}" in " ".join(printed.split())
    assert all(r["read"] for r in doc["sources"] if r["name"] not in ("Basketballsphere", "Fantasy game"))
    assert doc["entries"] and all(e["source"]["name"] != "Basketballsphere" for e in doc["entries"])


def test_an_empty_table_is_read_and_is_no_failure(league, sources, tmp_path, capsys):
    doc, printed = sdi.build(tmp_path, capsys)

    assert sdi.by_name(doc)["Basketballsphere"] == {
        "name": "Basketballsphere", "rank": 2, "read": True, "reason": None, "rows_read": 0,
        "rows_skipped": 0, "updated": "2026-12-04T08:47:19Z",
    }
    # Only the per-source report names it, as read.
    lines = [line for line in printed.splitlines() if "Basketballsphere" in line]
    assert lines == ["Injury source · Basketballsphere · read · 0 rows read, 0 rows skipped"]


def test_the_page_is_read_once_through_the_cache_and_never_from_an_old_copy(monkeypatch, tmp_path):
    asked = []

    def get_text(url, params=None, **kwargs):
        asked.append((url, params, kwargs))
        return "<html>page</html>"

    monkeypatch.setattr(http, "get_text", get_text)
    monkeypatch.setattr(http, "saved_at", lambda url, params=None, **kw: DOWNLOADED)

    assert il.fetch_sphere(ttl=0) == ("<html>page</html>", DOWNLOADED)
    assert asked == [(il.BASKETBALLSPHERE.url, None, {"ttl": 0, "suffix": ".html", "allow_stale": False, "attempts": 1, "fresh": False})]


# --- Review fixes: untrusted numbers, one attempt, labels --------------------------------


def test_a_single_attempt_asks_the_page_once_and_does_not_retry(monkeypatch, tmp_path):
    from elfantasy import config

    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(http.time, "sleep", lambda _: None)
    asked = []

    class Session:
        def get(self, *args, **kwargs):
            asked.append(args)
            raise http.requests.ConnectionError("down")

    monkeypatch.setattr(http, "session", lambda: Session())

    with pytest.raises(RuntimeError):
        http.get_text("https://example.org/p", ttl=0, suffix=".html", allow_stale=False, attempts=1)

    assert len(asked) == 1


@pytest.mark.parametrize("text", ["99999 months", "99999999 weeks", "99999999999 days", "25 months",
                                  "105 weeks", "731 days"])
def test_a_duration_over_the_cap_is_unknown(text):
    assert bbs.when_back(text, DAY, durations=True) == bbs.Back()


@pytest.mark.parametrize("text", ["24 months", "104 weeks", "730 days"])
def test_a_duration_at_the_cap_is_read(text):
    assert bbs.when_back(text, DAY, durations=True).length.text() == text


@pytest.mark.parametrize("text", ["Re-evaluation on 12 Dec", "Reassessment before Round 17", "Check-up round 16",
                                  "Reassessment in late January"])
def test_a_check_up_phrase_is_unknown_even_with_a_date_or_round(text):
    assert bbs.when_back(text, DAY, durations=False) == bbs.Back()
    assert bbs.when_back(text, DAY, durations=True) == bbs.Back()


def test_a_return_round_outside_the_season_is_unknown_and_the_build_goes_on():
    found = reading(row(back="Round 99999999999"), row(player="David Karutasu", back="Round 21"))

    assert [(c.outcome, c.rounds, c.open_ended, c.expected_return) for c in found.claims] == [
        ("out", (), True, None), ("out", (), True, None),
    ]
    assert reading(row(back="Round 20")).claims[0].expected_return.round == 20


def test_an_error_while_reading_the_rows_makes_the_source_not_read(monkeypatch):
    def boom(*args, **kwargs):
        raise OverflowError("date value out of range")

    monkeypatch.setattr(il, "sphere_reading", boom)

    found = il._sphere((page(league_table(("Mike James", "Anadolu Efes", "Out", "Knee", "–"))), DOWNLOADED),
                       TEAMS, GAMES, PEOPLE)

    assert not found.read and "OverflowError" in found.reason and "\n" not in found.reason


@pytest.mark.parametrize(
    "cell, injury_type, reason",
    [
        ("Traveled to the USA", None, "none"),
        ("Undisclosed", None, "none"),
        ("Undisclosed injury", None, "none"),
        ("Virus", None, "illness"),
        ("Left hand fracture", "Left hand fracture", "injury"),
        ("Soreness", "Soreness", "injury"),
        ("Rupture of the plantar fascia", "Rupture of the plantar fascia", "injury"),
    ],
)
def test_the_injury_cell_is_a_type_only_when_it_names_an_injury(cell, injury_type, reason):
    claim = reading(row(injury=cell)).claims[0]

    assert (claim.injury_type, claim.reason) == (injury_type, reason)


def test_a_long_injury_cell_is_cut_at_a_word_boundary_to_sixty_characters():
    cell = "Partial tear of the right quadriceps tendon with some extraordinary words after it"

    claim = reading(row(injury=cell)).claims[0]

    assert claim.injury_type == "Partial tear of the right quadriceps tendon with some"
    assert len(claim.injury_type) <= 60


def test_an_out_claim_returning_after_the_last_game_says_so_and_not_that_his_season_is_over():
    entry = entries(row(back="12 March 2027"))["P1"]

    # The page gives a date, not the end of his season.
    assert entry["note"] == "Achilles. Out of round 15. Expected back on 12 Mar 2027, after the club's last game."
    assert entry["expected_return"] == ret(date="2027-03-12")


# --- Second review fixes ---------------------------------------------------------------


def _open_ended_decider() -> il.Reading:
    claim = il.Claim(
        player_code="P1", club="IST", outcome="out", rank=2, kind="report", name="BasketNews", url=None,
        updated=AS_OF + timedelta(hours=1), open_ended=True, reason="injury", injury_type="Knee",
    )
    return il.Reading(il.BASKETNEWS, read=True, claims=[claim])


@pytest.mark.parametrize("back", ["5 Jan", "Round 18", "12 March 2027", "Late January 2027"])
def test_a_return_from_a_source_the_row_does_not_link_to_is_left_out(back):
    sphere = reading(row(back=back, injury="Knee"))
    entry = il.build([_open_ended_decider(), sphere], GAMES, NAMES)["entries"][0]

    assert entry["source"]["name"] == "BasketNews"
    assert entry["note"] == "Knee injury. Out with no return date."
    assert entry["expected_return"] is None


def test_a_page_over_two_megabytes_is_unreadable_before_it_is_parsed():
    big = page(league_table(("A B", "Bayern", "Out", "Knee", "–"))) + " " * 2_000_000

    with pytest.raises(bbs.Unreadable, match="larger than 2 MB"):
        bbs.read_page(big)


def test_a_page_that_takes_too_long_to_read_is_unreadable(monkeypatch):
    monkeypatch.setattr(bbs, "TIME_BUDGET", -1.0)

    with pytest.raises(bbs.Unreadable, match="took too long"):
        bbs.read_page(page(league_table(("A B", "Bayern", "Out", "Knee", "–"))))


@pytest.mark.parametrize("shape", ["<table>", "<table><tr><td>", "<table><tr><th>Player</th><th>Status</th></tr><tr>",
                                   "<h3>", "<", "<time "])
def test_unclosed_tags_in_a_large_page_are_read_in_linear_time(shape):
    import time

    start = time.monotonic()
    with pytest.raises(bbs.Unreadable):
        bbs.read_page(shape * 100_000)

    assert time.monotonic() - start < 3


def test_a_page_read_by_the_build_that_is_too_large_is_not_read_and_the_reason_is_named():
    found = il._sphere(("x" * 2_000_001, DOWNLOADED), TEAMS, GAMES, PEOPLE)

    assert not found.read and "larger than 2 MB" in found.reason


def test_cleared_means_available_so_the_player_is_not_listed():
    assert entries(row(status="Cleared", back="Round 15", league_wide=False)) == {}


@pytest.mark.parametrize("cell", ["Torn ACL", "Torn Achilles", "ACL", "Meniscus damage", "Tear of the ligament"])
def test_torn_and_ligament_labels_are_injury_types(cell):
    assert reading(row(injury=cell)).claims[0].injury_type == cell


@pytest.mark.parametrize("status", ["Doubtful", "Day to day"])
@pytest.mark.parametrize("back", ["Round 14", "1 Dec"])
def test_a_return_that_has_passed_is_left_out_of_a_row_that_is_not_out(status, back):
    entry = entries(row(status=status, back=back))["P1"]

    assert entry["expected_return"] is None
    assert "Expected back" not in entry["note"]
