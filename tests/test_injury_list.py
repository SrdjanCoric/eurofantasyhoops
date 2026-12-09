"""The site's injury list: sources, matching, rounds and merging (``elfantasy.injury_list``)."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

from elfantasy import injury_list as il
from elfantasy.models import Game, Player, Team
from elfantasy.scrape import ReportRow, parse_injuries, report_date, report_rows

SAMPLES = Path(__file__).parent / "samples"
#: A real copy of the BasketNews daily report, downloaded once on 4 December 2026.
REPORT = (SAMPLES / "basketnews-injury-report.html").read_text(encoding="utf-8")
TEAMS = [
    Team(code=row["code"], name=row["name"], alias=row.get("editorialName") or row["name"], country="")
    for row in json.loads((SAMPLES / "E2026-clubs.json").read_text(encoding="utf-8"))["data"]
]
FETCHED = datetime(2026, 12, 4, 8, 47, 19, tzinfo=timezone.utc)


def person(code: str, spelling: str, club: str) -> tuple[str, str, str]:
    return (code, spelling, club)


# --- Reading the report's rows -------------------------------------------------------


def test_the_real_report_is_read_row_by_row_with_every_cell_in_its_place():
    rows = report_rows(REPORT, TEAMS)

    assert len(rows) == 103
    first = rows[0]
    assert (first.club, first.position, first.player, first.status, first.round_label) == (
        "IST", "SG", "Isaia Cordinier", "Out", "Round 16",
    )
    assert first.comment == "Out indefinitely (rehab after surgery)"
    # A status word nobody maps is kept for the list to call Unknown.
    mintz = next(r for r in rows if r.player == "Davion Mintz")
    assert (mintz.club, mintz.status) == ("DUB", "Game-time")
    # "Barça" and "Žalgiris" are headers that only match once accents are stripped.
    assert {r.club for r in rows} >= {"IST", "MIL", "RED", "PAN", "MAD", "VIR", "BAR", "ZAL"}
    assert next(r for r in rows if r.player == "Kevin Punter").club == "BAR"
    assert next(r for r in rows if r.player == "Nigel Williams-Goss").club == "ZAL"


def test_a_blank_status_cell_stays_blank_and_does_not_shift_the_cells_after_it():
    page = """
<table>
<tr><th>P</th><th>Player</th><th>Status</th><th>Round</th><th>Comments</th></tr>
<tr><td colspan="5">Real Madrid</td></tr>
<tr><td>PG</td><td>Facundo  Campazzo</td><td></td><td>Round 16</td><td>Knee soreness</td></tr>
<tr><td>C</td><td>Walter Tavares</td><td>Wobbly</td><td></td><td></td></tr>
</table>
"""
    rows = report_rows(page, TEAMS)

    assert [(r.player, r.status, r.round_label, r.comment) for r in rows] == [
        ("Facundo Campazzo", "", "Round 16", "Knee soreness"),
        ("Walter Tavares", "Wobbly", "", ""),
    ]
    # The projections' own reading still drops both rows.
    assert parse_injuries(page, TEAMS) == []


def test_the_projections_reading_of_the_real_report_is_unchanged():
    injuries = parse_injuries(REPORT, TEAMS)

    # "Game-time" is no word the projections know, so its three rows stay dropped.
    assert len(injuries) == 103 - 3
    assert not [i for i in injuries if i.player_name == "Davion Mintz"]


# --- Matching a source's name to a player --------------------------------------------

PEOPLE = [
    person("P1", "JAMES, MIKE", "IST"),
    person("P2", "BALDWIN JR, PATRICK", "RED"),
    person("P3", "KARUTASU, DAVID", "IST"),
    person("P4", "HERNANGOMEZ, JUANCHO", "PAN"),
    person("P5", "JONES, CHRIS", "RED"),
    person("P6", "JONES, NIGEL", "RED"),
    person("P7", "ŠVOB, MATEO", "PAN"),
    person("P8", "JAMES, MIKE", "BAR"),
]


@pytest.mark.parametrize(
    "name, club, code",
    [
        ("Mike James", "IST", "P1"),            # same parts, any order
        ("mike  JAMES", "IST", "P1"),
        ("Patrick Baldwin Jr.", "RED", "P2"),   # suffixes dropped
        ("D. Karutasu", "IST", "P3"),           # single letters dropped, then the surname rule
        ("Juan Hernangomez", "PAN", "P4"),      # a different given name: the surname rule
        ("Mateo Svob", "PAN", "P7"),            # accents removed
        ("Mike James", "BAR", "P8"),            # only that club's players are looked at
        ("Jones", "RED", None),                 # the surname fits two players
        ("Kevin Punter", "BAR", None),          # nobody
        ("Mike James", "MAD", None),            # nobody at that club
    ],
)
def test_a_name_is_matched_within_its_club_by_the_two_rules(name, club, code):
    assert il.match(name, club, PEOPLE) == code


def test_a_name_whose_parts_fit_two_players_ends_the_matching_with_no_player():
    people = [person("A", "JONES, CHRIS", "RED"), person("B", "JONES, CHRIS", "RED")]

    assert il.match("Chris Jones", "RED", people) is None


# --- What each source claims ---------------------------------------------------------

TODAY = date(2026, 12, 4)


def manual_entry(**fields) -> dict:
    entry = {
        "player": "Mike James", "club": "IST", "status": "out", "note": "", "round": "Round 16",
        "until": "2026-12-10", "source": "club statement (3 Dec)",
        "source_url": "https://example.org/statement", "checked": "2026-12-03",
    }
    entry.update(fields)
    return entry


def outcomes(reading: il.Reading) -> dict[str, str]:
    return {c.player_code: c.outcome for c in reading.claims}


@pytest.mark.parametrize(
    "status, outcome",
    [("out", "out"), ("doubtful", "doubtful"), ("gtd", "gtd"), ("expected", "expected"),
     ("unknown", "unknown"), ("available", "fit")],
)
def test_a_manual_status_gives_its_claim(status, outcome):
    reading = il.manual_reading({"injuries": [manual_entry(status=status)]}, PEOPLE, TODAY)

    assert outcomes(reading) == {"P1": outcome}
    claim = reading.claims[0]
    assert (claim.rank, claim.kind, claim.name, claim.url) == (
        1, "report", "club statement (3 Dec)", "https://example.org/statement",
    )
    assert claim.updated == datetime(2026, 12, 3, tzinfo=timezone.utc)


def test_an_expired_or_unmatched_manual_entry_gives_no_claim_and_only_the_unmatched_one_is_skipped():
    doc = {"injuries": [
        manual_entry(until="2026-12-03"),                         # past: no claim, not skipped
        manual_entry(player="Kevin Punter", checked="2026-12-04"),  # nobody at IST: skipped
        manual_entry(player="David Karutasu", checked="2026-12-02"),
        manual_entry(until="2026-12-04", checked="2026-12-01"),   # until today still counts
    ]}

    reading = il.manual_reading(doc, PEOPLE, TODAY)

    assert [c.player_code for c in reading.claims] == ["P3", "P1"]
    assert (reading.read, reading.rows_read, reading.rows_skipped) == (True, 4, 1)
    # The newest checked day among entries that gave a claim, not the skipped one's.
    assert reading.updated == datetime(2026, 12, 2, tzinfo=timezone.utc)
    assert reading.unmatched == ["Manual: Kevin Punter (IST) matches no player"]


def report_row(player="Mike James", club="IST", status="Out", label="Round 16", comment="") -> ReportRow:
    return ReportRow(club, "PG", player, status, label, comment)


@pytest.mark.parametrize(
    "word, outcome",
    [("Out", "out"), ("DOUBTFUL", "doubtful"), (" questionable ", "gtd"), ("Uncertain", "unknown"),
     ("Expected", "expected"), ("probable", "expected"), ("Available", "fit"), ("Ready", "fit"),
     ("Game-time", "gtd"), ("Mystery", "unknown"), ("", "unknown")],
)
def test_a_report_status_word_gives_its_claim(word, outcome):
    reading = il.report_reading([report_row(status=word)], FETCHED, PEOPLE)

    assert outcomes(reading) == {"P1": outcome}
    claim = reading.claims[0]
    assert (claim.rank, claim.kind, claim.name, claim.url, claim.updated) == (
        2, "report", "BasketNews", il.BASKETNEWS.url, FETCHED,
    )


def test_an_unmatched_report_row_gives_no_claim_and_is_counted_as_skipped():
    rows = [report_row(), report_row(player="Jones", club="RED"), report_row(player="Nobody Here")]

    reading = il.report_reading(rows, FETCHED, PEOPLE)

    assert outcomes(reading) == {"P1": "out"}
    assert (reading.rows_read, reading.rows_skipped, reading.updated) == (3, 2, FETCHED)
    assert reading.unmatched == [
        "BasketNews: Jones (RED) matches more than one player",
        "BasketNews: Nobody Here (IST) matches no player",
    ]


def test_a_report_with_no_readable_player_rows_is_not_read():
    reading = il.report_reading([], FETCHED, PEOPLE)

    assert (reading.read, reading.reason, reading.claims) == (False, "no player rows could be read", [])
    assert (reading.rows_read, reading.rows_skipped, reading.updated) == (0, 0, None)


def flags(*players, rnd=16, fetched="2026-12-04") -> dict:
    return {"round": rnd, "fetched": fetched, "players": [
        {"player": name, "club": club, "chance": chance} for name, club, chance in players
    ]}


@pytest.mark.parametrize(
    "chance, outcome",
    [(0, "out"), (0.0, "out"), (0.01, "doubtful"), (0.49, "doubtful"), (0.5, "gtd"), (0.74, "gtd"),
     (0.75, "expected"), (0.99, "expected"), (1, None), (1.5, None)],
)
def test_the_fantasy_game_chance_gives_its_claim(chance, outcome):
    reading = il.fantasy_reading(flags(("Mike James", "IST", chance)), PEOPLE)

    assert outcomes(reading) == ({"P1": outcome} if outcome else {})
    assert (reading.rows_read, reading.rows_skipped) == (1, 0)
    assert reading.updated == datetime(2026, 12, 4, tzinfo=timezone.utc)
    if outcome:
        claim = reading.claims[0]
        assert (claim.rank, claim.kind, claim.name, claim.url, claim.rounds) == (
            3, "fantasy_game", "Fantasy game", "https://euroleaguefantasy.euroleaguebasketball.net/", (16,),
        )


def test_a_player_the_flags_do_not_list_has_no_fantasy_claim_and_an_unmatched_one_is_skipped():
    reading = il.fantasy_reading(flags(("Mike James", "IST", 0), ("Ghost Player", "IST", 0)), PEOPLE)

    assert outcomes(reading) == {"P1": "out"}
    assert (reading.rows_read, reading.rows_skipped) == (2, 1)


@pytest.mark.parametrize("today, used", [
    (date(2026, 12, 4), True), (date(2026, 12, 5), True), (date(2026, 12, 6), False), (date(2026, 12, 9), False),
])
def test_the_flags_are_used_for_a_day_after_they_were_saved_and_then_left_out(today, used):
    reading = il.fantasy_reading(flags(("Mike James", "IST", 0)), PEOPLE, today)

    assert reading.read is used
    assert outcomes(reading) == ({"P1": "out"} if used else {})
    if not used:
        assert reading.reason == "saved on 2026-12-04, more than 1 day old; not used"


# --- The squad rule ------------------------------------------------------------------

DAY = datetime(2026, 11, 1, 19, 0, tzinfo=timezone.utc)


def game(code: int, rnd: int, home: str, away: str, played: bool, days: int | None = None) -> Game:
    when = DAY + timedelta(days=7 * rnd if days is None else days)
    return Game(game_code=code, season="E2026", round_number=rnd, phase="RS", date=when,
                home_code=home, away_code=away, played=played)


def box(code: str, club: str, game_code: int, rnd: int, minutes: float = 10.0):
    from elfantasy import gamelog

    return gamelog.Line(
        player_code=code, player_name="", team_code=club, game_code=game_code, round_number=rnd,
        opponent="", home=True, won=True, started=False, minutes=minutes, pir=0.0, points=0.0,
        rebounds=0.0, assists=0.0, steals=0.0, turnovers=0.0, blocks=0.0, fouls_drawn=0.0,
        fouls_committed=0.0,
    )


def roster(*rows: tuple[str, str, str]) -> list[Player]:
    return [Player(code=code, name=spelling, team_code=club, position="Guard") for code, spelling, club in rows]


SQUAD_GAMES = [
    game(10, 14, "IST", "RED", True), game(20, 15, "RED", "IST", True),
    game(30, 16, "IST", "RED", False), game(40, 16, "PAN", "MAD", False),
]


def test_a_rostered_player_missing_from_his_clubs_last_box_score_is_not_in_squad():
    players = roster(("P1", "JAMES, MIKE", "IST"), ("P3", "KARUTASU, DAVID", "IST"),
                     ("P5", "JONES, CHRIS", "RED"), ("P4", "HERNANGOMEZ, JUANCHO", "PAN"))
    people = [*PEOPLE[:5], person("B1", "BOX, ONLY", "IST")]
    lines = [
        box("P1", "IST", 20, 15),
        box("P3", "IST", 10, 14),             # played the game before, not the last one
        box("P5", "RED", 20, 15, minutes=0),  # on the box score but did not play
        box("B1", "IST", 10, 14),             # in players.json only through a box score
    ]

    reading = il.squad_reading(players, SQUAD_GAMES, lines, people)

    assert outcomes(reading) == {"P3": "not_in_squad"}
    claim = reading.claims[0]
    assert (claim.rank, claim.kind, claim.name, claim.url, claim.squad_round) == (
        4, "squad_rule", "EuroLeague box score", "/match/E2026-20/", 15,
    )
    assert claim.updated == SQUAD_GAMES[1].date
    # PAN has played no game: its player is not checked and has no claim.
    assert (reading.rows_read, reading.rows_skipped) == (3, 0)
    assert reading.updated == SQUAD_GAMES[1].date


def test_a_club_that_has_played_no_game_gives_no_squad_claim():
    reading = il.squad_reading(roster(("P4", "HERNANGOMEZ, JUANCHO", "PAN")), SQUAD_GAMES, [], PEOPLE)

    assert (reading.claims, reading.rows_read, reading.updated) == ([], 0, SQUAD_GAMES[1].date)
    nothing = il.squad_reading(roster(("P4", "HERNANGOMEZ, JUANCHO", "PAN")), SQUAD_GAMES[2:], [], PEOPLE)
    assert nothing.updated is None


# --- Rounds, merging and the file ----------------------------------------------------

#: IST, RED, PAN and MAD play round 16 next; ZAL has no game left.
GAMES = [
    game(10, 14, "IST", "RED", True), game(20, 15, "RED", "IST", True), game(25, 15, "ZAL", "PAN", True),
    game(30, 16, "IST", "RED", False), game(40, 16, "PAN", "MAD", False), game(50, 17, "MAD", "IST", False),
]
NAMES = {"P1": "Mike James", "P2": "Patrick Baldwin Jr.", "P3": "David Karutasu", "P4": "Juancho Hernangomez",
         "P5": "Chris Jones", "P7": "Mateo Švob", "Z1": "Zed Zalgiris"}
EARLY = datetime(2026, 12, 3, tzinfo=timezone.utc)
LATE = datetime(2026, 12, 4, 9, 0, tzinfo=timezone.utc)
HOOPS = il.Source("Hoops Wire", 2, "report", "https://hoops.example/injuries", {"injured": "out", "day-to-day": "gtd"})


def claim(code: str, outcome: str, source: il.Source = il.BASKETNEWS, club: str = "IST", **fields) -> il.Claim:
    values = dict(player_code=code, club=club, outcome=outcome, rank=source.rank, kind=source.kind,
                  name=source.name, url=source.url, updated=EARLY)
    values.update(fields)
    return il.Claim(**values)


def read(source: il.Source, *claims: il.Claim, **fields) -> il.Reading:
    return il.Reading(source, read=True, rows_read=len(claims), claims=list(claims), **fields)


def entries(*readings: il.Reading) -> dict[str, dict]:
    return {e["player_code"]: e for e in il.build(list(readings), GAMES, NAMES)["entries"]}


@pytest.mark.parametrize(
    "label, rounds, open_ended",
    [("Round 16", [16], False), ("Round 17", [17], False), ("Round 15-17", [16, 17], False),
     ("Rounds 16–17", [16, 17], False), ("", [16], False), ("Next game", [16], False),
     ("Out indefinitely", [16], True), ("Long-term", [16], True), ("Several weeks", [16], True),
     ("Out for season", [16], True), ("Round 15", None, None), ("Round 13-15", None, None)],
)
def test_a_report_label_covers_its_rounds_and_a_passed_claim_is_dropped(label, rounds, open_ended):
    rows = [report_row(label=label)]

    entry = entries(il.report_reading(rows, FETCHED, PEOPLE)).get("P1")

    if rounds is None:
        assert entry is None
    else:
        assert (entry["rounds"], entry["open_ended"]) == (rounds, open_ended)


def test_a_passed_claim_is_dropped_before_merging_so_it_cannot_shadow_another_source():
    manual = read(il.MANUAL, claim("P1", "out", il.MANUAL, rounds=(15,)))
    report = read(il.BASKETNEWS, claim("P1", "doubtful", rounds=(16,)))

    assert entries(manual, report)["P1"]["status"] == "doubtful"


def test_fantasy_and_squad_claims_cover_their_rounds_and_a_club_with_no_game_left_has_none():
    fantasy = read(il.FANTASY, claim("P1", "doubtful", il.FANTASY, rounds=(17,)),
                   claim("P5", "out", il.FANTASY, club="RED", rounds=(15,)))
    squad = read(il.SQUAD, claim("P3", "not_in_squad", il.SQUAD, squad_round=15),
                 claim("Z1", "not_in_squad", il.SQUAD, club="ZAL", squad_round=15))
    report = read(il.BASKETNEWS, claim("Z1", "out", club="ZAL", open_ended=True))

    listed = entries(fantasy, squad, report)

    assert sorted(listed) == ["P1", "P3"]
    assert listed["P1"]["rounds"] == [17]
    assert listed["P3"]["rounds"] == [16]


def test_the_best_rank_decides():
    manual = read(il.MANUAL, claim("P1", "expected", il.MANUAL))
    report = read(il.BASKETNEWS, claim("P1", "out", updated=LATE))
    fantasy = read(il.FANTASY, claim("P3", "doubtful", il.FANTASY), claim("P1", "out", il.FANTASY))
    squad = read(il.SQUAD, claim("P3", "not_in_squad", il.SQUAD, squad_round=15))

    listed = entries(manual, report, fantasy, squad)

    assert listed["P1"]["status"] == "expected" and listed["P1"]["source"]["name"] == "Manual"
    assert listed["P3"]["status"] == "doubtful" and listed["P3"]["source"]["kind"] == "fantasy_game"


@pytest.mark.parametrize(
    "first, second, decides",
    [((EARLY, "out"), (LATE, "expected"), "expected"),   # newer facts decide
     ((LATE, "expected"), (EARLY, "out"), "expected"),
     ((LATE, "expected"), (LATE, "gtd"), "gtd"),          # equal times: the more serious
     ((None, "doubtful"), (LATE, "expected"), "doubtful"),  # an unknown time: the more serious
     ((LATE, "not_in_squad"), (LATE, "gtd"), "not_in_squad"),
     ((LATE, "doubtful"), (LATE, "not_in_squad"), "doubtful")],
)
def test_between_two_sources_of_one_rank_newer_facts_then_the_more_serious_outcome_decide(first, second, decides):
    report = read(il.BASKETNEWS, claim("P1", first[1], updated=first[0]))
    hoops = read(HOOPS, claim("P1", second[1], HOOPS, updated=second[0]))

    assert entries(report, hoops)["P1"]["status"] == decides


@pytest.mark.parametrize(
    "first, second, decides",
    [((LATE, "unknown"), (EARLY, "out"), "out"),           # a clear status wins over a newer unknown
     ((EARLY, "unknown"), (LATE, "doubtful"), "doubtful"),
     ((LATE, "unknown"), (EARLY, "gtd"), "gtd"),
     ((LATE, "unknown"), (EARLY, "expected"), "expected"),
     ((None, "unknown"), (LATE, "expected"), "expected"),  # an unknown time changes nothing
     ((LATE, "unknown"), (EARLY, "fit"), None),            # fit is a clear status too: no entry
     ((LATE, "unknown"), (EARLY, "unknown"), "unknown"),   # all unknown: unknown
     ((LATE, "out"), (EARLY, "expected"), "out")],         # two clear statuses: the newest, as before
)
def test_between_claims_of_one_rank_unknown_never_outranks_a_clear_status(first, second, decides):
    report = read(il.BASKETNEWS, claim("P1", first[1], updated=first[0]))
    hoops = read(HOOPS, claim("P1", second[1], HOOPS, updated=second[0]))

    assert entries(report, hoops).get("P1", {}).get("status") == decides


SPHERE_0612 = SAMPLES / "basketballsphere-injuries-2026-12-06.html"
REPORT_0612 = SAMPLES / "basketnews-injury-report-2026-12-06.html"
#: When the build of 6 December 2026 downloaded both pages (the copies in ``samples/``).
FETCHED_0612 = datetime(2026, 12, 6, 15, 41, 39, tzinfo=timezone.utc)
#: The BasketNews copy's own date: its ``dateModified``, 5 Dec 2026 13:10:37 +02:00.
BASKETNEWS_DATE_0612 = datetime(2026, 12, 5, 11, 10, 37, tzinfo=timezone.utc)


@pytest.fixture(scope="module")
def export_0612() -> tuple[list[il.Reading], dict[str, dict]]:
    """The 6 December 2026 copies of both report pages, merged on the season's schedule with
    rounds 1 to 15 played: the readings and each entry by code ("MAD-MALEDON")."""
    # Imported here: test_injury_returns imports this module's TEAMS.
    import test_injury_returns as real

    from elfantasy import basketballsphere as bbs

    report = REPORT_0612.read_text(encoding="utf-8")
    rows = report_rows(report, TEAMS)
    page = bbs.read_page(SPHERE_0612.read_text(encoding="utf-8"))
    people = real._people(rows, page)
    readings = [
        il.report_reading(rows, FETCHED_0612, people, il.last_played(real.GAMES), as_of=report_date(report)),
        il.sphere_reading(page, FETCHED_0612, TEAMS, real.GAMES, people),
    ]
    doc = il.build(readings, real.GAMES, {code: spelling for code, spelling, _ in people})
    return readings, {e["player_code"]: e for e in doc["entries"]}


def test_the_real_maledon_pair_shows_basketballsphere_out_over_basketnews_newer_uncertain(export_0612):
    readings, listed = export_0612
    said = {r.source.name: c for r in readings for c in r.claims if c.player_code == "MAD-MALEDON"}
    # The real pair: BasketNews "Uncertain", dated 5 Dec; Basketballsphere "Out", updated 6 Dec.
    assert (said["BasketNews"].outcome, said["Basketballsphere"].outcome) == ("unknown", "out")
    assert said["BasketNews"].updated == BASKETNEWS_DATE_0612 < said["Basketballsphere"].updated

    maledon = listed["MAD-MALEDON"]

    assert maledon["status"] == "out"
    assert maledon["source"]["name"] == "Basketballsphere"
    assert maledon["updated"] == il._stamp(said["Basketballsphere"].updated)
    # The note, reason and injury come from the Basketballsphere row the entry links to.
    assert (maledon["note"], maledon["injury_type"]) == ("Knee injury. Out with no return date.", "Knee injury")


@pytest.mark.parametrize("code, status", [
    ("MAD-MALEDON", "out"), ("MAD-ABALDE", "out"), ("MIL-PETERS", "out"), ("HTA-CABOCLO", "out"),
    ("ASV-BEGARIN", "out"), ("PAR-STEVENS", "out"), ("ZAL-WILLIAMS-GOSS", "out"), ("ULK-FORREST", "out"),
    ("RED-JONES", "doubtful"), ("VIR-CARR", "gtd"), ("BAS-KURUCS", "gtd"),
])
def test_the_6_december_export_shows_the_players_basketnews_calls_uncertain_with_their_clear_status(
    export_0612, code, status,
):
    assert listed_status(export_0612, code) == (status, "Basketballsphere")


def listed_status(export, code: str) -> tuple[str, str]:
    entry = export[1][code]
    return entry["status"], entry["source"]["name"]


def test_in_the_6_december_export_unknown_is_left_only_where_no_source_gives_a_clear_status(export_0612):
    readings, listed = export_0612
    clear = {c.player_code for r in readings for c in r.claims if c.outcome != "unknown"}
    uncertain = {code for code, e in listed.items() if e["status"] == "unknown"}

    assert uncertain and not uncertain & clear


def test_the_basketnews_page_carries_its_own_date():
    assert report_date(REPORT_0612.read_text(encoding="utf-8")) == BASKETNEWS_DATE_0612
    assert report_date(REPORT) == datetime(2026, 12, 4, 7, 23, 21, tzinfo=timezone.utc)
    published_only = '<script type="application/ld+json">{"datePublished":"2026-12-05T13:10:37+0200"}</script>'
    assert report_date(published_only) == BASKETNEWS_DATE_0612
    assert report_date("<html><body>no date</body></html>") is None
    assert report_date('{"dateModified":"yesterday"}') is None


def test_basketnews_claims_carry_the_pages_own_date_and_its_download_without_one():
    dated = il.report_reading([report_row()], FETCHED, PEOPLE, as_of=FETCHED - timedelta(days=1))
    undated = il.report_reading([report_row()], FETCHED, PEOPLE, as_of=None)

    assert (dated.claims[0].updated, dated.updated) == (FETCHED - timedelta(days=1),) * 2
    assert (undated.claims[0].updated, undated.updated) == (FETCHED, FETCHED)


def test_a_build_dates_basketnews_by_the_page_it_downloaded():
    import test_injury_returns as real

    page = REPORT_0612.read_text(encoding="utf-8")
    people = real._people(report_rows(page, TEAMS), il.basketballsphere.read_page(SPHERE_0612.read_text("utf-8")))
    inputs = il.Inputs(manual={"injuries": []}, report=(page, FETCHED_0612), sphere="not fetched",
                       flags="not read", today=FETCHED_0612.date())

    report = next(r for r in il.readings(inputs, TEAMS, [], real.GAMES, [], people) if r.source is il.BASKETNEWS)

    assert report.updated == BASKETNEWS_DATE_0612
    assert {c.updated for c in report.claims} == {BASKETNEWS_DATE_0612}


@pytest.mark.parametrize("report, sphere, used", [
    ("not fetched", "not fetched", True),    # both news sites failed: the flags fill in
    ("<html><body>x</body></html>", "not fetched", False),  # BasketNews read, no rows: still a page
    ("not fetched", "<html></html>", False),
])
def test_the_flags_are_a_fallback_only_when_no_news_site_was_read(report, sphere, used, monkeypatch):
    fake = il.Reading(il.BASKETNEWS, read=True)
    monkeypatch.setattr(il, "report_reading", lambda *a, **k: fake)
    monkeypatch.setattr(il, "report_rows", lambda *a, **k: [])
    monkeypatch.setattr(il, "report_date", lambda *a, **k: None)
    monkeypatch.setattr(il, "_sphere", lambda sphere, *a: il.Reading(il.BASKETBALLSPHERE, read=True) if sphere != "not fetched"
                        else il.unread(il.BASKETBALLSPHERE, sphere))
    inputs = il.Inputs(manual={"injuries": []}, report=report if report == "not fetched" else (report, FETCHED),
                       sphere=sphere, flags=flags(("Mike James", "IST", 0)), today=date(2026, 12, 4))

    fantasy = next(r for r in il.readings(inputs, TEAMS, [], [], [], PEOPLE) if r.source is il.FANTASY)

    assert fantasy.read is used
    assert outcomes(fantasy) == ({"P1": "out"} if used else {})
    if not used:
        assert fantasy.reason == "not used: a news site was read"


@pytest.mark.parametrize("code, status, source", [
    # Clear statuses that disagree: the newer report (Basketballsphere, 6 Dec) wins.
    ("DUB-BERTANS", "out", "Basketballsphere"),
    ("BAS-FARIED", "gtd", "Basketballsphere"),
    ("BAS-SEDEKERSKIS", "gtd", "Basketballsphere"),
    ("MUN-HOLLATZ", "out", "Basketballsphere"),
    ("MUN-VOIGTMANN", "out", "Basketballsphere"),
    # The benchmarks hold.
    ("MAD-MALEDON", "out", "Basketballsphere"),
    ("HTA-BLAKENEY", "doubtful", "Basketballsphere"),
])
def test_in_the_6_december_export_the_newer_report_decides_by_its_own_date(export_0612, code, status, source):
    assert listed_status(export_0612, code) == (status, source)


def test_the_benchmark_notes_hold(export_0612):
    listed = export_0612[1]

    assert listed["MAD-MALEDON"]["note"] == "Knee injury. Out with no return date."
    assert listed["HTA-BLAKENEY"]["note"] == "Knee discomfort. Doubtful for round 16."


def test_when_both_reports_give_the_same_status_the_details_come_from_the_newer_one(export_0612):
    giedraitis = export_0612[1]["ZAL-GIEDRAITIS"]

    # BasketNews (5 Dec): "Will miss about five months"; Basketballsphere (6 Dec): knee, 2 months.
    assert giedraitis["source"]["name"] == "Basketballsphere"
    assert giedraitis["note"].startswith("Knee injury. Out of ")
    assert "5 months" not in giedraitis["note"]


def test_basketballsphere_cleared_means_available(export_0612):
    readings, listed = export_0612
    sphere = next(r for r in readings if r.source is il.BASKETBALLSPHERE)

    assert il.BASKETBALLSPHERE.outcomes["cleared"] == il.FIT
    assert {c.player_code: c.outcome for c in sphere.claims}["BAR-EVBUOMWAN"] == il.FIT
    # BasketNews says Uncertain for both; Cleared is a clear status, so neither is listed.
    assert "BAR-EVBUOMWAN" not in listed and "BAR-GIBSON" not in listed


@pytest.mark.parametrize("code, note", [
    ("HTA-ENNIS", "Torn Achilles. Out with no return date."),
    ("DUB-JAITEH", "Achilles injury. Out with no return date."),
])
def test_injured_players_who_have_not_played_are_listed_by_the_newer_report(export_0612, code, note):
    entry = export_0612[1][code]

    assert (entry["status"], entry["source"]["name"], entry["note"]) == ("out", "Basketballsphere", note)


def test_only_players_a_report_decides_count_as_reported():
    report = read(il.BASKETNEWS, claim("P1", "doubtful"), claim("P3", "fit"))
    flags = read(il.FANTASY, claim("P4", "out", il.FANTASY, club="PAN", rounds=(16,)))
    squad = read(il.SQUAD, claim("P5", "not_in_squad", il.SQUAD, club="RED", squad_round=15))
    # P3 is fit by the report: no entry, so not reported.

    assert il.reported([report, flags, squad], GAMES) == {"P1"}


@pytest.mark.parametrize("player, club, note", [
    ("Usman Garuba", "MAD", "Torn ACL. Out of round 16."),
    ("Nicolo Melli", "ULK", "Meniscus injury. Out of round 16. Expected back in rounds 19–21."),
    ("Davide Casarin", "VIR", "Bone bruise. Out of round 16. Expected back in round 21 at the earliest."),
    ("Isaia Cordinier", "IST", "Rehab after surgery. Out of round 16."),
    ("Chris Jones", "RED", "Tendinitis. On the injury report for round 16."),
    # An injury the comment does not name stays "Injury".
    ("Wenyen Gabriel", "BES", "Injury. Out of round 16."),
])
def test_a_basketnews_comment_that_names_the_injury_gives_it_as_the_reason(player, club, note):
    import test_injury_returns as real

    rows = [r for r in report_rows(REPORT_0612.read_text(encoding="utf-8"), TEAMS) if r.player == player]
    people = real._people(rows, il.basketballsphere.Page(rows=(), as_of=None))

    reading = il.report_reading(rows, FETCHED_0612, people, il.last_played(real.GAMES))
    entry = il.build([reading], real.GAMES, {})["entries"][0]

    assert entry["note"] == note
    assert entry["evidence"]["reason"]


@pytest.mark.parametrize("code, note", [
    ("MAD-GARUBA", "Torn ACL."),
    ("ULK-MELLI", "Meniscus injury."),
    ("VIR-CASARIN", "Bone bruise."),
    ("IST-CORDINIER", "Rehab after surgery."),
    ("MIL-BOOKER", "Right thigh tendon tear."),
])
def test_the_6_december_export_gives_the_reports_full_reason(export_0612, code, note):
    assert export_0612[1][code]["note"].startswith(note)


FANTASY_SAYS ={"out": "out", "doubtful": "doubtful", "nothing": None}


@pytest.mark.parametrize(
    "report, fantasy, status, upgraded",
    [("fit", "out", None, False), ("out", "nothing", "out", False), ("out", "doubtful", "out", False),
     ("doubtful", "out", "out", True), ("gtd", "out", "out", True), ("unknown", "out", "out", True),
     ("doubtful", "doubtful", "doubtful", False), ("gtd", "nothing", "gtd", False),
     ("unknown", "doubtful", "unknown", False), ("expected", "out", "expected", False),
     (None, "doubtful", "doubtful", False), (None, "out", "out", False), (None, "nothing", None, False)],
)
def test_each_row_of_the_result_table(report, fantasy, status, upgraded):
    readings = []
    if report:
        readings.append(read(il.BASKETNEWS, claim("P1", report)))
    if FANTASY_SAYS[fantasy]:
        # The flags were read after the report.
        readings.append(read(il.FANTASY, claim("P1", FANTASY_SAYS[fantasy], il.FANTASY, rounds=(16,), updated=LATE)))

    entry = entries(*readings).get("P1")

    if status is None:
        assert entry is None
        return
    assert entry["status"] == status
    assert entry["source"]["kind"] == ("report" if report else "fantasy_game")
    assert entry["note"].endswith("The fantasy game lists him as out.") is upgraded


@pytest.mark.parametrize("report_time, flags_time, upgraded", [
    (EARLY, LATE, True),     # the fantasy game's flag is newer: it is shown, and labelled as its own
    (LATE, EARLY, False),    # the report is newer: its own status stands
    (LATE, LATE, False),     # read at the same time: the better-ranked report stands
    (None, LATE, False),     # no time to compare: the report stands
])
def test_the_fantasy_games_out_wins_over_a_reports_doubt_only_when_its_flag_is_newer(report_time, flags_time, upgraded):
    report = read(il.BASKETNEWS, claim("P1", "unknown", updated=report_time))
    fantasy = read(il.FANTASY, claim("P1", "out", il.FANTASY, rounds=(16,), updated=flags_time))

    entry = entries(report, fantasy)["P1"]

    assert entry["status"] == ("out" if upgraded else "unknown")
    assert entry["source"]["name"] == "BasketNews"
    assert entry["note"].endswith("The fantasy game lists him as out.") is upgraded


def test_only_the_squad_rule_gives_not_in_squad_and_no_claim_gives_no_entry():
    squad = read(il.SQUAD, claim("P3", "not_in_squad", il.SQUAD, squad_round=15,
                                 name="EuroLeague box score", url="/match/E2026-20/"))

    assert list(entries(squad)) == ["P3"]
    assert entries(squad)["P3"]["status"] == "not_in_squad"
    assert entries() == {}


def test_facts_come_only_from_the_deciding_claim_whose_source_the_row_links_to():
    manual = read(il.MANUAL, claim("P1", "out", il.MANUAL),
                  claim("P3", "out", il.MANUAL, reason="injury", injury_type="Knee", type_from_field=True))
    report = read(il.BASKETNEWS, claim("P1", "doubtful", reason="injury", injury_type="Ankle"),
                  claim("P3", "doubtful", reason="injury", injury_type="Ankle", updated=LATE))
    hoops = read(HOOPS, claim("P4", "gtd", HOOPS, club="PAN", updated=LATE))
    sphere = read(il.BASKETBALLSPHERE, claim("P4", "out", il.BASKETBALLSPHERE, club="PAN", reason="injury",
                                             injury_type="Knee injury", type_from_field=True))

    listed = entries(manual, report, hoops, sphere)

    # The manual entry decides P1 and names no injury: BasketNews' ankle is not shown under its link.
    assert (listed["P1"]["reason"], listed["P1"]["injury_type"]) == ("none", None)
    assert "Ankle" not in listed["P1"]["note"]
    assert (listed["P3"]["injury_type"], listed["P3"]["expected_return"]) == ("Knee", None)
    # Hoops Wire's newer row decides P4 at rank 2 and names nothing; the older knee is not borrowed.
    assert listed["P4"]["source"]["name"] == "Hoops Wire"
    assert (listed["P4"]["injury_type"], listed["P4"]["note"]) == (None, "Game-time decision for round 16.")


def test_the_return_comes_only_from_the_deciding_claim_whose_source_the_row_links_to():
    manual = read(il.MANUAL, claim("P1", "out", il.MANUAL))
    hoops = read(HOOPS, claim("P1", "out", HOOPS, expected_return=il.Return(date=date(2026, 12, 7)), updated=LATE),
                 claim("P3", "out", HOOPS, expected_return=il.Return(date=date(2026, 12, 7)), updated=LATE))

    listed = entries(manual, hoops)

    # The manual entry decides P1 and gives no return: Hoops Wire's date is not shown under its link.
    assert listed["P1"]["source"]["name"] == "Manual"
    assert listed["P1"]["expected_return"] is None
    assert "Expected back" not in listed["P1"]["note"]
    assert listed["P3"]["expected_return"] == {
        "round": None, "round_to": None, "date": "2026-12-07", "date_to": None, "at_least": False,
        "season_over": False,
    }


def test_a_made_up_report_source_slots_in_with_only_its_table_rank_facts_and_name():
    rows = [
        il.Row(player="Mike James", club="IST", value="Injured", round_label="Round 16-17",
               injury_type="Achilles", expected_return=il.Return(round=18), updated=LATE),
        il.Row(player="Chris Jones", club="RED", value="Sore", updated=LATE),
        il.Row(player="Juan Hernangomez", club="PAN", value="Day-To-Day", updated=EARLY),
    ]
    hoops = il.rows_reading(HOOPS, rows, PEOPLE)
    report = il.report_reading([report_row(player="Juan Hernangomez", club="PAN", status="Expected")],
                               LATE, PEOPLE)

    listed = entries(hoops, report)

    assert listed["P1"]["status"] == "out" and listed["P1"]["rounds"] == [16, 17]
    assert listed["P1"]["source"] == {"name": "Hoops Wire", "url": "https://hoops.example/injuries", "kind": "report"}
    assert listed["P1"]["note"] == "Achilles. Out of rounds 16–17. Expected back in round 18."
    assert listed["P5"]["status"] == "unknown"           # a value its table does not list
    assert listed["P4"]["status"] == "expected"          # BasketNews' newer facts win at rank 2
    assert hoops.updated == LATE


def test_the_file_holds_the_per_source_report_in_rank_order_and_entries_by_name():
    readings = [
        read(il.SQUAD, claim("P3", "not_in_squad", il.SQUAD, squad_round=15, updated=EARLY), updated=EARLY),
        read(il.FANTASY, claim("P7", "doubtful", il.FANTASY, club="PAN", rounds=(16,)), rows_skipped=2,
             updated=EARLY),
        il.unread(il.BASKETNEWS, "the page could not be fetched: timed out"),
        read(il.MANUAL, claim("P1", "out", il.MANUAL, updated=LATE), updated=LATE),
    ]

    doc = il.build(readings, GAMES, NAMES)

    assert list(doc) == ["updated_at", "sources", "entries"]
    assert doc["updated_at"] == "2026-12-04T09:00:00Z"
    assert doc["sources"] == [
        {"name": "Manual", "rank": 1, "read": True, "reason": None, "rows_read": 1, "rows_skipped": 0,
         "updated": "2026-12-04T09:00:00Z"},
        {"name": "BasketNews", "rank": 2, "read": False, "reason": "the page could not be fetched: timed out",
         "rows_read": 0, "rows_skipped": 0, "updated": None},
        {"name": "Fantasy game", "rank": 3, "read": True, "reason": None, "rows_read": 1, "rows_skipped": 2,
         "updated": "2026-12-03T00:00:00Z"},
        {"name": "Squad rule", "rank": 4, "read": True, "reason": None, "rows_read": 1, "rows_skipped": 0,
         "updated": "2026-12-03T00:00:00Z"},
    ]
    # David Karutasu, Mateo Švob (as "svob"), Mike James.
    assert [e["player_code"] for e in doc["entries"]] == ["P3", "P7", "P1"]
    assert list(doc["entries"][0]) == [
        "player_code", "club", "status", "note", "note_parts", "rounds", "open_ended", "reason", "injury_type",
        "expected_return", "evidence", "source", "updated",
    ]
    assert doc["entries"][2]["updated"] == "2026-12-04T09:00:00Z"


def test_nothing_read_means_no_update_time():
    doc = il.build([il.unread(il.MANUAL, "missing")], GAMES, NAMES)

    assert (doc["updated_at"], doc["entries"]) == (None, [])


def test_a_player_known_only_from_a_box_score_is_matched_by_a_report_but_never_by_the_squad_rule():
    people = [*PEOPLE, person("B1", "OKAFOR, CHIMEZIE", "IST")]

    reading = il.report_reading([report_row(player="Chimezie Okafor", status="Doubtful")], FETCHED, people)
    squad = il.squad_reading(roster(("P1", "JAMES, MIKE", "IST")), SQUAD_GAMES, [box("P1", "IST", 20, 15)], people)

    assert outcomes(reading) == {"B1": "doubtful"}
    assert outcomes(squad) == {}
