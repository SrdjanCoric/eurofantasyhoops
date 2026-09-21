"""Box scores transcribed by hand are read back exactly as written."""

import json

from elfantasy import collected, preseason
from elfantasy.models import PreseasonGame


def write(directory, name, **overrides):
    game = {
        "club": "MAD",
        "opponent": "Rio Breogan",
        "date": "2026-08-29",
        "score": [102, 110],
        "source": "https://example.test/box",
        "found_via": "the club's results page",
        "verified": True,
        "lines": [
            {
                "name": "Facundo Campazzo",
                "minutes": 21.5,
                "points": 12,
                "rebounds": 3,
                "assists": 5,
                "pir": 15,
            }
        ],
    }
    game.update(overrides)
    path = directory / name
    path.write_text(json.dumps(game))
    return path


def test_a_collected_game_is_read_back_with_its_provenance(tmp_path):
    write(tmp_path, "MAD-2026-08-29-rio-breogan.json")

    games = collected.load(tmp_path)

    assert list(games) == ["MAD"]
    game = games["MAD"][0]
    assert game.date == "2026-08-29"
    assert game.source == "https://example.test/box"
    assert game.found_via == "the club's results page"
    assert game.lines[0].minutes == 21.5
    assert game.lines[0].pir == 15


def test_the_source_registry_files_are_documentation_not_games(tmp_path):
    write(tmp_path, "MAD-2026-08-29-rio-breogan.json")
    (tmp_path / "sources-MAD.json").write_text(json.dumps({"club": "MAD", "sources": []}))

    assert len(collected.load(tmp_path)["MAD"]) == 1


def test_a_game_its_own_collector_could_not_verify_is_refused(tmp_path):
    write(tmp_path, "MAD-2026-08-29-rio-breogan.json", verified=False)

    assert collected.load(tmp_path) == {}


def test_a_game_with_no_player_lines_is_refused(tmp_path):
    write(tmp_path, "MAD-2026-08-29-rio-breogan.json", lines=[])

    assert collected.load(tmp_path) == {}


def test_unreadable_json_is_skipped_rather_than_raised(tmp_path):
    (tmp_path / "MAD-broken.json").write_text("{not json")

    assert collected.load(tmp_path) == {}


def test_components_survive_the_round_trip_so_pir_can_be_computed(tmp_path):
    write(
        tmp_path,
        "MAD-2026-08-29-rio-breogan.json",
        lines=[
            {
                "name": "Walter Tavares",
                "minutes": 20,
                "points": 10,
                "rebounds": 8,
                "assists": 1,
                "steals": 1,
                "blocks": 2,
                "turnovers": 2,
                "fouls_drawn": 3,
                "fouls_committed": 1,
                "blocks_against": 0,
                "fg_made": 4,
                "fg_attempted": 6,
                "ft_made": 2,
                "ft_attempted": 3,
            }
        ],
    )

    line = collected.load(tmp_path)["MAD"][0].lines[0]

    # No rating column in the source, so PIR comes from the components:
    # (10 + 8 + 1 + 1 + 2 + 3) - ((6-4) + (3-2) + 2 + 0 + 1) = 25 - 6.
    assert line.reported_pir is None
    assert line.pir == 19


def test_tracker_date_labels_become_iso_dates():
    assert collected.parse_date("September 4") == "2026-09-04"
    assert collected.parse_date("September 4, 17:30 CET") == "2026-09-04"
    assert collected.parse_date("September 12-13") == "2026-09-12"
    assert collected.parse_date("") == ""


def fixture(opponent, date_label):
    return PreseasonGame(
        team_code="MAD",
        opponent=opponent,
        date_label=date_label,
        team_score=102,
        opponent_score=110,
        cancelled=False,
        stats_url=None,
    )


def game(opponent, date):
    return collected.CollectedGame(
        club="MAD",
        opponent=opponent,
        date=date,
        score=102,
        source="https://example.test/box",
        found_via="",
        lines=[],
        path=None,
    )


def test_a_fixture_finds_its_transcript_through_a_differently_spelled_opponent():
    pool = [game("Tofas Bursa", "2026-09-01")]

    assert preseason._collected_for(fixture("Tofas", "September 1"), pool) is pool[0]


def test_two_meetings_with_one_opponent_stay_apart():
    pool = [game("MoraBanc Andorra", "2026-09-06"), game("MoraBanc Andorra", "2026-09-10")]

    found = preseason._collected_for(fixture("MoraBanc Andorra", "September 10"), pool)

    assert found is pool[1]


def test_an_unrelated_opponent_is_not_claimed():
    pool = [game("Rio Breogan", "2026-08-29")]

    assert preseason._collected_for(fixture("Unicaja Malaga", "August 29"), pool) is None
