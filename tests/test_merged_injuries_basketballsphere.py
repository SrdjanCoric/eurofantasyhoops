"""Basketballsphere's facts in the merged list that ``elfantasy site-data`` writes.

The command runs on the captured season feed with the committed real copies of both report pages
(see ``test_site_data_injuries``). Nothing reaches the network.
"""

from __future__ import annotations

import html
import json
import re
from datetime import datetime, timezone

import jsonschema

import test_site_data
import test_site_data_injuries as sdi
from elfantasy import injury_list
from test_injury_source_basketballsphere import SAMPLE
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_injuries import sources  # noqa: F401  (fixture)

SPHERE_DOWNLOADED = datetime(2026, 12, 4, 21, 0, 5, tzinfo=timezone.utc)




def built(tmp_path, capsys) -> tuple[dict, dict[str, dict], str]:
    doc, printed = sdi.build(tmp_path, capsys)
    players = {p["code"]: p["name"] for p in test_site_data.read(tmp_path / "out", "players")["players"]}
    return doc, {players[e["player_code"]]: e for e in doc["entries"]}, printed


def test_the_real_page_joins_the_merged_list_with_our_status_and_our_note(league, sources, tmp_path, capsys):
    sources["sphere"] = (SAMPLE, SPHERE_DOWNLOADED)
    before = snapshot(test_site_data.REPO)

    doc, listed, _ = built(tmp_path, capsys)

    assert snapshot(test_site_data.REPO) == before
    jsonschema.Draft202012Validator(sdi.SCHEMA).validate(doc)
    assert sdi.by_name(doc)["Basketballsphere"] == {
        "name": "Basketballsphere", "rank": 2, "read": True, "reason": None, "rows_read": 59,
        # Tyler Ennis and Mam Jaiteh, in the fantasy game only, are matched: both reports list them.
        "rows_skipped": 46, "updated": "2026-12-04T20:43:34Z",
    }
    assert [row["name"] for row in doc["sources"]] == [
        "Manual", "BasketNews", "Basketballsphere", "Fantasy game", "Squad rule",
    ]
    assert doc["updated_at"] == "2026-12-04T20:43:34Z"
    # BasketNews says "Uncertain" at 08:47; Basketballsphere's newer "Out" decides at the same rank.
    theis = listed["Daniel Theis"]
    assert (theis["status"], theis["rounds"], theis["open_ended"], theis["note"]) == (
        "out", [16], True, "Out with no return date.",
    )
    assert theis["source"] == {"name": "Basketballsphere", "url": injury_list.BASKETBALLSPHERE.url, "kind": "report"}
    assert theis["updated"] == "2026-12-04T20:43:34Z"
    # A club table's "8 weeks" has no starting day on the page: it stays a length and is never
    # counted from the day the page was updated.
    casarin = listed["Davide Casarin"]
    assert casarin["source"]["name"] == "Basketballsphere"
    assert casarin["expected_return"] is None
    assert (casarin["injury_type"], casarin["note"]) == ("Bone bruise", "Bone bruise. Out of round 16. Out for 8 weeks.")


def _prose(page: str) -> list[str]:
    """Every sentence of four words or more in the page's text outside its tables."""
    text = re.sub(r"<(script|style|table)\b.*?</\1>", " ", page, flags=re.S | re.I)
    text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text)).split())
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if len(s.split()) >= 4]


def test_no_sentence_or_link_from_the_page_reaches_the_list_or_the_site_data(league, sources, tmp_path, capsys):
    sources["sphere"] = (SAMPLE, SPHERE_DOWNLOADED)

    doc, listed, _ = built(tmp_path, capsys)

    assert any(e["source"]["name"] == "Basketballsphere" for e in doc["entries"])
    written = " ".join(
        " ".join(json.dumps(json.loads(p.read_text(encoding="utf-8")), ensure_ascii=False).split())
        for p in (tmp_path / "out").glob("*.json")
    )
    sentences = _prose(SAMPLE)
    assert len(sentences) > 50
    assert [s for s in sentences if s in written] == []
    links = set(re.findall(r"https?://basketballsphere\.com[^\s\"']*", written))
    assert links == {injury_list.BASKETBALLSPHERE.url}
