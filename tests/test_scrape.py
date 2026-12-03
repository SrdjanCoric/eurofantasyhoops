"""Parser tests against HTML shaped like the live BasketNews pages."""

from elfantasy.models import InjuryStatus, Team
from elfantasy.models import PreseasonGame
from elfantasy.scrape import (
    apply_fixture_overrides,
    match_team,
    parse_injuries,
    parse_preseason,
)

TEAMS = [
    Team("IST", "Anadolu Efes Istanbul", "Efes", "Turkiye"),
    Team("MAD", "Real Madrid", "Real", "Spain"),
    Team("PAN", "Panathinaikos AKTOR Athens", "Panathinaikos", "Greece"),
    Team("RED", "Crvena Zvezda Meridianbet Belgrade", "Crvena Zvezda", "Serbia"),
]

INJURY_HTML = """
<table>
<tr><th>P</th><th>Player</th><th>Status</th><th>Round</th><th>Comments</th></tr>
<tr><td colspan="5">Anadolu Efes Istanbul</td></tr>
<tr><td>SG</td><td>Isaia  Cordinier</td><td>Doubtful</td><td>Round 1</td><td>Rehab after surgery</td></tr>
<tr><td>PF</td><td>Ercan  Osmani</td><td>Expected</td><td>Round 1</td><td></td></tr>
<tr><td colspan="5">Crvena Zvezda Meridianbet Belgrade</td></tr>
<tr><td colspan="5">No injured players</td></tr>
<tr><td colspan="5">Panathinaikos AKTOR Athens</td></tr>
<tr><td>G</td><td>Kendrick Nunn</td><td>Out</td><td>Round 1</td><td>Meniscus tear</td></tr>
</table>
"""


def test_parse_injuries_assigns_rows_to_the_club_heading_above_them():
    injuries = parse_injuries(INJURY_HTML, TEAMS)
    assert [(i.player_name, i.team_code) for i in injuries] == [
        ("Isaia Cordinier", "IST"),
        ("Ercan Osmani", "IST"),
        ("Kendrick Nunn", "PAN"),
    ]


def test_parse_injuries_maps_status_words_onto_availability():
    by_name = {i.player_name: i for i in parse_injuries(INJURY_HTML, TEAMS)}
    assert by_name["Isaia Cordinier"].status is InjuryStatus.DOUBTFUL
    assert by_name["Ercan Osmani"].status is InjuryStatus.EXPECTED
    assert by_name["Kendrick Nunn"].status is InjuryStatus.OUT


def test_parse_injuries_reads_uncertain_as_doubtful_and_ready_as_available():
    page = """
<table>
<tr><th>P</th><th>Player</th><th>Status</th><th>Round</th><th>Comments</th></tr>
<tr><td colspan="5">Panathinaikos AKTOR Athens</td></tr>
<tr><td>PG</td><td>Kostas Sloukas</td><td>Uncertain</td><td>Round 5</td><td>DNP on Saturday</td></tr>
<tr><td>SF</td><td>Juan Hernangomez</td><td>Ready</td><td>Round 5</td><td>Played on Saturday</td></tr>
</table>
"""
    by_name = {i.player_name: i for i in parse_injuries(page, TEAMS)}
    assert by_name["Kostas Sloukas"].status is InjuryStatus.DOUBTFUL
    assert by_name["Juan Hernangomez"].status is InjuryStatus.AVAILABLE


def test_parse_injuries_ignores_clubs_with_nobody_injured():
    assert not [i for i in parse_injuries(INJURY_HTML, TEAMS) if i.team_code == "RED"]


def test_parse_injuries_keeps_the_note_and_round():
    nunn = next(i for i in parse_injuries(INJURY_HTML, TEAMS) if "Nunn" in i.player_name)
    assert nunn.note == "Meniscus tear"
    assert nunn.round_label == "Round 1"


PRESEASON_HTML = """
<h3>Real Madrid (2-1)</h3>
<table>
<tr><th>Date</th><th>Opponent</th><th>Score</th><th>Stats</th></tr>
<tr><td>August 29, 20:00 CET</td><td>Rio Breogan</td><td>102-110</td><td>Box score</td></tr>
<tr><td>September 5, 20:00 CET</td><td>Baskonia</td><td>121-80</td><td>Box score</td></tr>
<tr><td>September 9</td><td>La Laguna Tenerife</td><td>97-90</td><td>Box score</td></tr>
</table>
<h3>Panathinaikos AKTOR Athens (0-1)</h3>
<table>
<tr><th>Date</th><th>Opponent</th><th>Score</th><th>Stats</th></tr>
<tr><td>September 4</td><td>Marousi</td><td>86-97</td><td>N/A</td></tr>
<tr><td>September 12</td><td>Askatuak Gipuzkoa</td><td>Cancelled</td><td>N/A</td></tr>
<tr><td>September 20</td><td>TBD</td><td></td><td>N/A</td></tr>
</table>
"""


def test_parse_preseason_attaches_each_table_to_its_own_heading():
    games = parse_preseason(PRESEASON_HTML, TEAMS)
    assert {g.team_code for g in games} == {"MAD", "PAN"}
    assert [g.opponent for g in games if g.team_code == "MAD"] == [
        "Rio Breogan",
        "Baskonia",
        "La Laguna Tenerife",
    ]


def test_parse_preseason_reads_scores_as_team_then_opponent():
    madrid = [g for g in parse_preseason(PRESEASON_HTML, TEAMS) if g.team_code == "MAD"]
    # 2-1 is the record BasketNews itself prints in the heading.
    assert [g.won for g in madrid] == [False, True, True]


def test_parse_preseason_flags_cancelled_and_unplayed_games():
    games = {g.opponent: g for g in parse_preseason(PRESEASON_HTML, TEAMS)}
    assert games["Askatuak Gipuzkoa"].cancelled is True
    assert games["TBD"].won is None


def test_match_team_ignores_sponsors_and_city_suffixes():
    assert match_team("Crvena Zvezda Meridianbet", TEAMS).code == "RED"
    assert match_team("Panathinaikos", TEAMS).code == "PAN"


def test_match_team_rejects_clubs_outside_the_competition():
    assert match_team("Rio Breogan", TEAMS) is None


def test_fixture_overrides_fill_scores_and_stats_for_a_stale_tracker_row():
    games = [PreseasonGame("MAD", "Dubai Basketball", "September 18, 19:00 CET")]
    overrides = [
        {
            "team_code": "MAD",
            "opponent": "Dubai Basketball",
            "date_label": "September 18, 19:00 CET",
            "team_score": 98,
            "opponent_score": 95,
            "stats_url": "https://statssupercup.euroleague.net/api/Boxscore?gamecode=2&seasoncode=SC2026",
        }
    ]

    updated = apply_fixture_overrides(games, overrides)

    assert len(updated) == 1
    assert updated[0].team_score == 98
    assert updated[0].opponent_score == 95
    assert updated[0].stats_url.endswith("gamecode=2&seasoncode=SC2026")
