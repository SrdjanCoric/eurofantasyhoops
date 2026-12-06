"""``coaches.json``: each club's head coach in the fantasy game, with his price and fantasy points.

The rules are tested on the builder with ``samples/fantasy-coaches.json``, the head-coach rows and
older coach list of ``data/fantasy-positions.json`` with every name replaced, linked through the
committed club table. The command is then run on the captured feed with that sample and with the
committed fantasy file. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json

import jsonschema
import pytest

import test_site_data
from elfantasy import coaches, overrides, site_data
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)

SAMPLE = test_site_data.SAMPLES / "fantasy-coaches.json"
SCHEMA = json.loads((test_site_data.SCHEMAS / "coaches.schema.json").read_text(encoding="utf-8"))
FIELDS = ["club", "fantasy_id", "name", "credits", "points", "points_per_credit"]
NOTHING = {"fantasy_id": None, "name": None, "credits": None, "points": None, "points_per_credit": None}


def sample() -> dict:
    return json.loads(SAMPLE.read_text(encoding="utf-8"))


def head_coach(doc: dict, fantasy_code: str) -> dict:
    return next(r for r in doc["unmatched"] if r["position"] == "Head Coach" and r["club"] == fantasy_code)


def scores_like_points(doc: dict) -> dict[int, dict[int, float]]:
    """The game's round scores of every head-coach row: one round scored at the row's points."""
    return {
        int(r["id"]): {1: float(r["points"])}
        for key in ("players", "unmatched") for r in doc.get(key, [])
        if r.get("position") == "Head Coach" and r.get("id") is not None and isinstance(r.get("points"), (int, float))
    }


#: Every club has played round 1.
PLAYED = {row["code"]: {1} for row in site_data.load_club_table()}


def built(doc: dict, scores: dict | None = None) -> tuple[dict[str, dict], list[str]]:
    """The entries by club, and the warning lines; the game's round scores are ``scores``, by
    default one round at each row's points."""
    said: list[str] = []
    out = coaches.build(site_data.load_club_table(), doc, say=said.append,
                        round_points=scores_like_points(doc) if scores is None else scores, played_rounds=PLAYED)
    jsonschema.Draft202012Validator(SCHEMA).validate(out)
    return {entry["club"]: entry for entry in out["coaches"]}, said


def test_every_club_gets_one_entry_in_code_order_with_its_head_coach_row():
    out = coaches.build(site_data.load_club_table(), sample(), say=lambda line: None,
                        round_points=scores_like_points(sample()), played_rounds=PLAYED)

    clubs = [row["code"] for row in site_data.load_club_table()]
    assert [entry["club"] for entry in out["coaches"]] == sorted(clubs)
    assert all(list(entry) == FIELDS for entry in out["coaches"])
    by_club = {entry["club"]: entry for entry in out["coaches"]}
    assert by_club["PAN"] == {"club": "PAN", "fantasy_id": 3868, "name": "C. Coach01", "credits": 10.4, "points": 11.0,
                               "points_per_credit": 11.0 / 10.4}
    assert by_club["ULK"] == {"club": "ULK", "fantasy_id": 3897, "name": "C. Coach03", "credits": 8.4, "points": 7.7,
                               "points_per_credit": 7.7 / 8.4}
    # Zero points is a value, not a missing one.
    assert by_club["BES"]["points"] == 0.0


def test_a_row_is_linked_by_the_club_table_not_by_the_club_the_row_names_for_itself():
    doc = sample()
    head_coach(doc, "PAO")["our_club"] = "OLY"
    head_coach(doc, "OLY")["our_club"] = "PAN"

    found, _ = built(doc)

    assert found["PAN"]["fantasy_id"] == 3868
    assert found["OLY"]["fantasy_id"] == 3885


def test_a_club_with_no_head_coach_row_with_an_id_takes_name_and_credits_from_the_older_list():
    doc = sample()
    doc["unmatched"].remove(head_coach(doc, "PAO"))
    del head_coach(doc, "OLY")["id"]
    next(c for c in doc["coaches"] if c["club"] == "MAD")["price"] = "ten"
    doc["unmatched"].remove(head_coach(doc, "RMB"))

    found, said = built(doc)

    # The older list says PAN where the head-coach row says PAO: it is matched on the league code.
    assert found["PAN"] == {"club": "PAN", "fantasy_id": None, "name": "O. Coach01", "credits": 10.0, "points": None,
                             "points_per_credit": None}
    assert found["OLY"] == {"club": "OLY", "fantasy_id": None, "name": "O. Coach02", "credits": 10.0, "points": None,
                             "points_per_credit": None}
    # Text that is not a number is no price.
    assert found["MAD"] == {"club": "MAD", "fantasy_id": None, "name": "O. Coach03", "credits": None, "points": None,
                             "points_per_credit": None}
    assert said == []


def test_a_head_coach_row_wins_over_the_older_list():
    found, _ = built(sample())

    assert found["HTA"] == {"club": "HTA", "fantasy_id": 4172, "name": "C. Coach08", "credits": 6.4, "points": 2.0,
                             "points_per_credit": 2.0 / 6.4}


def test_a_club_with_no_row_at_all_has_every_coach_field_null():
    doc = sample()
    doc["unmatched"].remove(head_coach(doc, "PAO"))
    doc["coaches"] = [c for c in doc["coaches"] if c["club"] != "PAN"]

    found, said = built(doc)

    assert found["PAN"] == {"club": "PAN", **NOTHING}
    assert said == []


def test_a_file_with_no_coaches_at_all_gives_every_club_nulls():
    found, said = built({})

    assert len(found) == 20
    assert all(entry == {"club": club, **NOTHING} for club, entry in found.items())
    assert said == []


@pytest.mark.parametrize("newer_first", [False, True])
def test_two_head_coach_rows_for_one_club_keep_the_higher_fantasy_id_and_warn_once(newer_first):
    doc = sample()
    newer = {**copy.deepcopy(head_coach(doc, "PAO")), "id": 9000, "name": "N. Coach", "price": 5.5, "points": 1.0}
    doc["unmatched"].insert(0 if newer_first else len(doc["unmatched"]), newer)

    found, said = built(doc)

    assert found["PAN"] == {"club": "PAN", "fantasy_id": 9000, "name": "N. Coach", "credits": 5.5, "points": 1.0,
                             "points_per_credit": 1.0 / 5.5}
    assert len(said) == 1 and "PAN" in said[0]


def test_a_head_coach_row_whose_abbreviation_is_not_in_the_table_is_used_for_no_club_and_named_once():
    doc = sample()
    head_coach(doc, "PAO")["club"] = "XYZ"

    found, said = built(doc)

    # PAN falls back to the older list, which is matched on the league code.
    assert found["PAN"]["fantasy_id"] is None and found["PAN"]["name"] == "O. Coach01"
    assert all(entry["fantasy_id"] != 3868 for entry in found.values())
    assert len(said) == 1 and "XYZ" in said[0]


def test_missing_price_or_points_in_a_row_are_null_never_zero():
    doc = sample()
    del head_coach(doc, "PAO")["price"]
    head_coach(doc, "OLY")["points"] = None
    head_coach(doc, "PAR")["price"] = "6.9"

    found, _ = built(doc)

    assert found["PAN"]["credits"] is None and found["PAN"]["points"] == 11.0
    assert found["OLY"]["points"] is None and found["OLY"]["credits"] == 10.8
    assert found["PAR"]["credits"] == 6.9


def test_player_rows_are_never_coaches():
    doc = sample()
    doc["unmatched"].remove(head_coach(doc, "ASV"))
    doc["coaches"] = [c for c in doc["coaches"] if c["club"] != "ASV"]

    found, _ = built(doc)

    # The sample's guard row carries club ASV and an id, but is no head coach.
    assert found["ASV"] == {"club": "ASV", **NOTHING}


@pytest.mark.parametrize(
    ("row", "expected"),
    [
        # Points per credit is points over credits, unrounded, and keeps the sign.
        ({"price": 4.0, "points": -4.7}, -4.7 / 4.0),
        ({"price": 6.9, "points": 0}, 0.0),
        # No points, no credits or zero credits: nothing to divide, never zero.
        ({"price": 6.9, "points": None}, None),
        ({"price": None, "points": 3.0}, None),
        ({"price": 0, "points": 3.0}, None),
        ({"price": "0.0", "points": 3.0}, None),
        # A row with no name keeps its numbers.
        ({"name": "", "price": 5.0, "points": 2.5}, 0.5),
    ],
)
def test_points_per_credit_is_points_over_credits_or_null_when_either_is_missing_or_credits_are_zero(row, expected):
    doc = sample()
    head_coach(doc, "PAO").update(row)

    found, _ = built(doc)

    assert found["PAN"]["points_per_credit"] == expected
    assert list(found["PAN"]) == FIELDS


def test_points_per_credit_divides_the_exact_average_of_the_games_round_scores_not_the_rounded_one():
    doc = sample()
    head_coach(doc, "PAO").update(price=9.2, points=8.7)
    # 130 points over 15 played rounds is 8.666…, which the game publishes as 8.7. Round 16 is not
    # played yet, so its listed 0 is not counted.
    scores = {3868: {**{r: 10.0 for r in range(1, 14)}, 14: 0.0, 15: 0.0, 16: 0.0}}

    found, _ = coaches.build(site_data.load_club_table(), doc, say=lambda line: None, round_points=scores,
                             played_rounds={"PAN": set(range(1, 16))}), None
    pan = next(e for e in found["coaches"] if e["club"] == "PAN")

    assert pan["points"] == 8.7
    assert pan["points_per_credit"] == (130 / 15) / 9.2


def test_points_per_credit_is_null_without_the_games_round_scores():
    found, _ = built(sample(), scores={})

    assert found["PAN"]["points"] == 11.0 and found["PAN"]["points_per_credit"] is None


def test_points_per_credit_is_null_for_a_club_known_only_from_the_older_list():
    doc = sample()
    doc["unmatched"].remove(head_coach(doc, "PAO"))

    found, _ = built(doc)

    assert found["PAN"]["credits"] == 10.0 and found["PAN"]["points"] is None
    assert found["PAN"]["points_per_credit"] is None


# --- The command ---------------------------------------------------------------------


def test_the_command_writes_coaches_from_the_fantasy_file_and_changes_no_tracked_file(
    league, monkeypatch, tmp_path, capsys
):
    doc = sample()
    doc["unmatched"].append({**head_coach(doc, "ZAL"), "id": 9001, "name": "N. Coach"})
    path = tmp_path / "fantasy-positions.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    monkeypatch.setattr(overrides, "FANTASY", path)
    # The game's own round scores for the new coach. Zalgiris has played only round 8 in the feed,
    # so round 9's listed score does not count.
    league.coach_points = {9001: {8: 3.5, 9: 0.0}}
    before = snapshot(test_site_data.REPO)

    assert test_site_data.run(tmp_path / "out") == 0

    assert snapshot(test_site_data.REPO) == before
    written = test_site_data.read(tmp_path / "out", "coaches")
    jsonschema.Draft202012Validator(SCHEMA).validate(written)
    assert len(written["coaches"]) == 20
    by_club = {entry["club"]: entry for entry in written["coaches"]}
    assert by_club["ZAL"] == {"club": "ZAL", "fantasy_id": 9001, "name": "N. Coach", "credits": 6.3, "points": 3.3,
                              "points_per_credit": 3.5 / 6.3}
    assert [line for line in capsys.readouterr().out.splitlines() if "head-coach" in line] == [
        line for line in built(doc)[1]
    ]


def test_on_the_committed_fantasy_file_every_credit_is_that_coach_rows_price(league, tmp_path):
    assert test_site_data.run(tmp_path) == 0

    written = test_site_data.read(tmp_path, "coaches")["coaches"]
    rows = {r["id"]: r for r in overrides.fantasy().get("unmatched", []) if r.get("position") == "Head Coach"}
    assert len(written) == 20
    for entry in written:
        if entry["credits"] is not None:
            assert entry["credits"] == float(rows[entry["fantasy_id"]]["price"])
