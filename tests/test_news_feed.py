"""The news feed of injury status changes: ``elfantasy site-data --previous-news`` writes ``news.json``.

The unit tests build the feed from rows copied from the committed sample export
(``web/sample-data``), the output of the real producers, with only the code, name, club and status
changed. The command tests run the whole export on the captured season feed and the real injury
report, as in ``test_site_data_injuries``. Nothing reaches the network.
"""

from __future__ import annotations

import copy
import json
from datetime import datetime, timedelta, timezone

import jsonschema
import pytest
import requests

import test_site_data
from elfantasy import http, news_feed
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_site_data_injuries import sources  # noqa: F401  (fixture)

SAMPLE = test_site_data.REPO / "web" / "sample-data"
SCHEMA = json.loads((test_site_data.SCHEMAS / "news.schema.json").read_text(encoding="utf-8"))
PLAYER_ROW = json.loads((SAMPLE / "players.json").read_text(encoding="utf-8"))["players"][0]
ENTRY = json.loads((SAMPLE / "injuries.json").read_text(encoding="utf-8"))["entries"][0]
INJURIES_DOC = json.loads((SAMPLE / "injuries.json").read_text(encoding="utf-8"))
CLUBS_DOC = json.loads((SAMPLE / "clubs.json").read_text(encoding="utf-8"))
NOW = datetime(2026, 12, 6, 7, 0, 0, tzinfo=timezone.utc)
EARLIER = "2026-12-05T07:00:00Z"
REPORT = {"name": "BasketNews", "url": "https://basketnews.com/news-1.html"}
SPHERE = {"name": "Basketballsphere", "url": "https://basketballsphere.com/en/injuries/euroleague/"}


def player(code: str, name: str, club: str = "PAR") -> dict:
    return {**PLAYER_ROW, "code": code, "name": name, "club": club, "slug": name.lower().replace(" ", "-")}


def entry(code: str, status: str, club: str = "PAR", rounds=(16,), source=REPORT, **fields) -> dict:
    row = copy.deepcopy(ENTRY)
    row.update(player_code=code, club=club, status=status, rounds=list(rounds),
               source={**source, "kind": "report"}, **fields)
    return row


def players_doc(*rows: dict) -> dict:
    return {"players": list(rows)}


def injuries_doc(*entries: dict) -> dict:
    doc = {**copy.deepcopy(INJURIES_DOC), "entries": list(entries)}
    jsonschema.Draft202012Validator(
        json.loads((test_site_data.SCHEMAS / "injuries.schema.json").read_text(encoding="utf-8"))).validate(doc)
    return doc


def previous(statuses: dict, items=()) -> dict:
    doc = {"generated_at": EARLIER, "statuses": statuses, "items": list(items)}
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


def row(status: str, club: str = "PAR", source=REPORT) -> dict:
    return {"status": status, "club": club, "source": None if status == "fit" else source}


HUNTER = player("005985", "Shane Hunter")


def feed(before: dict | None, after_entries=(), people=(HUNTER,), clubs=CLUBS_DOC) -> dict:
    doc = news_feed.build(before, players_doc(*people), injuries_doc(*after_entries), NOW, clubs)
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return doc


# --- Who a player is: the statuses ------------------------------------------------------------


def test_statuses_hold_every_player_with_his_listed_status_or_fit():
    walkup = player("003733", "Thomas Walkup", "OLY")
    doc = feed(None, [entry("005985", "doubtful"), entry("999999", "out", club="OLY")], people=(HUNTER, walkup))

    assert doc["statuses"] == {
        "005985": {"status": "doubtful", "club": "PAR", "source": REPORT},
        "003733": {"status": "fit", "club": "OLY", "source": None},
    }


def test_a_status_takes_the_club_players_json_gives():
    doc = feed(None, [entry("005985", "out", club="OLY")])

    assert doc["statuses"]["005985"]["club"] == "PAR"


# --- Change detection ------------------------------------------------------------------------

#: (previous status, new status, kind, big); kind None means no item.
TABLE = [
    *[(before, "out", "new", True) for before in ("fit", "expected", "unknown", "not_in_squad")],
    *[(before, after, "new", True) for before in ("fit", "expected", "unknown", "not_in_squad")
      for after in ("doubtful", "gtd")],
    ("doubtful", "out", "now", True),
    ("gtd", "out", "now", True),
    ("out", "doubtful", "now", False),
    ("out", "gtd", "now", False),
    ("doubtful", "gtd", "now", False),
    ("gtd", "doubtful", "now", False),
    ("out", "fit", "back", True),
    ("out", "expected", "back", True),
    ("doubtful", "fit", "back", False),
    ("gtd", "expected", "back", False),
    *[(before, after, None, None) for before in ("out", "doubtful", "gtd") for after in ("unknown", "not_in_squad")],
    *[(before, after, None, None) for before in ("fit", "expected", "unknown", "not_in_squad")
      for after in ("fit", "expected", "unknown", "not_in_squad") if before != after],
    *[(status, status, None, None) for status in ("fit", "out", "doubtful", "gtd", "expected", "unknown", "not_in_squad")],
]


@pytest.mark.parametrize(("before", "after", "kind", "big"), TABLE)
def test_each_change_of_status_gives_the_item_the_table_gives(before, after, kind, big):
    doc = feed(previous({"005985": row(before)}), [] if after == "fit" else [entry("005985", after)])

    assert [(i["from"], i["to"], i["kind"], i["big"]) for i in doc["items"]] == (
        [] if kind is None else [(before, after, kind, big)])
    assert doc["statuses"]["005985"]["status"] == after


def test_a_changed_note_round_or_return_alone_is_not_news():
    doc = feed(previous({"005985": row("out")}), [entry("005985", "out", rounds=(17, 18), note="Knee injury.")])

    assert doc["items"] == []


def test_a_player_new_to_players_json_gives_no_item_and_joins_the_statuses():
    doc = feed(previous({}), [entry("005985", "out")])

    assert doc["items"] == []
    assert doc["statuses"]["005985"]["status"] == "out"


def test_a_player_no_longer_in_players_json_gives_no_item_and_leaves_the_statuses():
    walkup = player("003733", "Thomas Walkup", "OLY")
    doc = feed(previous({"005985": row("out"), "003733": row("fit", "OLY")}), [], people=(walkup,))

    assert doc["items"] == []
    assert list(doc["statuses"]) == ["003733"]


def test_a_player_who_left_his_club_gives_no_item_and_leaves_the_statuses():
    gone = {**HUNTER, "left_club_on": "2026-11-16"}
    doc = feed(previous({"005985": row("out")}), [], people=(gone,))

    assert doc["items"] == []
    assert doc["statuses"] == {}


def test_a_player_whose_club_changed_gives_no_item_and_his_new_status_is_the_baseline():
    doc = feed(previous({"005985": row("fit", "OLY")}), [entry("005985", "out")])

    assert doc["items"] == []
    assert doc["statuses"]["005985"] == {"status": "out", "club": "PAR", "source": REPORT}


def test_with_no_previous_state_the_run_is_a_baseline_with_no_items():
    doc = feed(None, [entry("005985", "out")])

    assert doc["items"] == []
    assert doc["statuses"]["005985"]["status"] == "out"


# --- The items --------------------------------------------------------------------------------


def test_an_item_carries_the_new_entrys_facts_and_his_players_json_name_and_club():
    new = entry("005985", "out", club="OLY", rounds=(17, 16), source=SPHERE, reason="injury", injury_type="Ankle",
                note="Ankle injury. Out of rounds 16 to 17.")
    doc = feed(previous({"005985": row("gtd")}), [new])

    assert doc["generated_at"] == "2026-12-06T07:00:00Z"
    assert doc["items"] == [{
        "id": "20261206T070000Z-005985", "seen_at": "2026-12-06T07:00:00Z",
        "player_code": "005985", "player_name": "Shane Hunter", "club": "PAR",
        "from": "gtd", "to": "out", "kind": "now", "big": True, "round": 16,
        "reason": "injury", "injury_type": "Ankle", "note": "Ankle injury. Out of rounds 16 to 17.",
        "note_parts": new["note_parts"], "source": SPHERE, "image": None,
        "post_text": "\U0001f6a8 Shane Hunter (Partizan) is Out for round 16 \u2014 ankle. Source: Basketballsphere",
        "page_url": "https://eurofantasyhoops.com/player/shane-hunter/",
    }]


def test_back_to_fit_has_no_entry_facts_and_cites_his_previous_source():
    doc = feed(previous({"005985": row("out", source=SPHERE)}), [])

    (item,) = doc["items"]
    assert (item["round"], item["reason"], item["injury_type"], item["note"]) == (None, None, None, None)
    assert item["source"] == SPHERE


def test_back_to_expected_carries_the_expected_entry():
    doc = feed(previous({"005985": row("out", source=SPHERE)}), [entry("005985", "expected", rounds=(18,))])

    (item,) = doc["items"]
    assert (item["round"], item["note"], item["source"]) == (18, ENTRY["note"], REPORT)


def test_new_items_come_by_name_before_the_previous_ones_which_are_copied_unchanged():
    walkup = player("003733", "Thomas Walkup", "OLY")
    older = feed(previous({"005985": row("fit")}), [entry("005985", "out")])["items"][0]
    older = {**older, "id": "20261205T070000Z-005985", "seen_at": EARLIER, "player_name": "Old Spelling"}
    doc = feed(previous({"005985": row("out"), "003733": row("fit", "OLY")}, [older]),
               [entry("003733", "gtd", club="OLY")], people=(HUNTER, walkup))

    # Shane Hunter before Thomas Walkup: by name, not by code.
    assert [i["id"] for i in doc["items"]] == ["20261206T070000Z-005985", "20261206T070000Z-003733",
                                               "20261205T070000Z-005985"]
    assert [i["kind"] for i in doc["items"][:2]] == ["back", "new"]
    # The fields made on every run are made from the stored item, so its stored name stays.
    assert doc["items"][2] == {**older, "post_text": older["post_text"].replace("Shane Hunter", "Old Spelling")}


def test_items_seen_more_than_30_days_before_the_run_are_dropped():
    base = feed(previous({"005985": row("fit")}), [entry("005985", "out")])["items"][0]

    def seen(moment: datetime) -> dict:
        stamp = moment.strftime("%Y-%m-%dT%H:%M:%SZ")
        return {**base, "id": moment.strftime("%Y%m%dT%H%M%SZ") + "-005985", "seen_at": stamp}

    kept, dropped = seen(NOW - timedelta(days=30)), seen(NOW - timedelta(days=30, seconds=1))
    doc = feed(previous({"005985": row("out")}, [kept, dropped]), [entry("005985", "out")])

    assert doc["items"] == [kept]


# --- Items added by hand: data/news-backfill.json -----------------------------------------------


def backfilled(moment: datetime) -> dict:
    """A stored item of ``moment`` for Hunter, without the fields made on every run."""
    item = feed(previous({"005985": row("fit")}), [entry("005985", "out")])["items"][0]
    stamp = moment.strftime("%Y-%m-%dT%H:%M:%SZ")
    item = {**item, "id": moment.strftime("%Y%m%dT%H%M%SZ") + "-005985", "seen_at": stamp}
    return {k: v for k, v in item.items() if k not in news_feed.MADE_EACH_RUN}


def test_a_backfill_item_is_added_once_and_a_later_run_does_not_add_it_again():
    added = backfilled(NOW - timedelta(hours=1))
    first = news_feed.build(previous({"005985": row("out")}), players_doc(HUNTER),
                            injuries_doc(entry("005985", "out")), NOW, CLUBS_DOC, backfill=[added])
    jsonschema.Draft202012Validator(SCHEMA).validate(first)

    (item,) = first["items"]
    assert item == {**added, "image": None, "post_text": item["post_text"], "page_url": item["page_url"]}

    second = news_feed.build(first, players_doc(HUNTER), injuries_doc(entry("005985", "out")),
                             NOW + timedelta(hours=1), CLUBS_DOC, backfill=[added])

    assert [i["id"] for i in second["items"]] == [item["id"]]


def test_a_backfill_item_goes_by_its_time_among_the_previous_items():
    made = {"image": None, "post_text": "Shane Hunter is Out.", "page_url": None}
    newer, older = ({**backfilled(NOW - timedelta(hours=hours)), **made} for hours in (1, 3))
    added = {**backfilled(NOW - timedelta(hours=2)), "player_code": "003733", "id": "X-003733"}
    doc = news_feed.build(previous({"005985": row("out")}, [newer, older]), players_doc(HUNTER),
                          injuries_doc(entry("005985", "out")), NOW, CLUBS_DOC, backfill=[added])

    assert [i["id"] for i in doc["items"]] == [newer["id"], "X-003733", older["id"]]


def test_a_backfill_item_older_than_the_keep_window_is_dropped():
    kept, dropped = backfilled(NOW - timedelta(days=30)), backfilled(NOW - timedelta(days=30, seconds=1))
    doc = news_feed.build(previous({"005985": row("out")}), players_doc(HUNTER),
                          injuries_doc(entry("005985", "out")), NOW, CLUBS_DOC, backfill=[kept, dropped])

    assert [i["id"] for i in doc["items"]] == [kept["id"]]


def test_a_baseline_run_adds_no_backfill_item():
    doc = news_feed.build(None, players_doc(HUNTER), injuries_doc(), NOW, CLUBS_DOC,
                          backfill=[backfilled(NOW - timedelta(hours=1))])

    assert doc["items"] == []


def test_the_build_reads_the_backfill_file_and_the_committed_one_is_valid(monkeypatch, tmp_path):
    added = backfilled(NOW - timedelta(hours=1))
    path = tmp_path / "news-backfill.json"
    path.write_text(json.dumps({"items": [added]}), encoding="utf-8")
    monkeypatch.setattr(news_feed, "BACKFILL", path)

    doc = feed(previous({"005985": row("out")}), [entry("005985", "out")])

    assert [i["id"] for i in doc["items"]] == [added["id"]]
    for item in news_feed.read_backfill(test_site_data.REPO / "data" / "news-backfill.json"):
        assert set(item) | set(news_feed.MADE_EACH_RUN) == set(SCHEMA["properties"]["items"]["items"]["required"])


def test_a_backfill_file_off_the_item_schema_is_refused(tmp_path):
    path = tmp_path / "news-backfill.json"
    path.write_text(json.dumps({"items": [{"id": "x"}]}), encoding="utf-8")

    with pytest.raises(jsonschema.ValidationError):
        news_feed.read_backfill(path)


# --- The post line and the page link ------------------------------------------------------------

#: (previous status, new entry fields or None for no entry, the post line).
POSTS = [
    ("fit", dict(status="out", rounds=(17,), reason="injury", injury_type="Knee"),
     "\U0001f6a8 Shane Hunter (Partizan) is Out for round 17 \u2014 knee. Source: BasketNews"),
    ("fit", dict(status="out", rounds=(17,), reason="injury", injury_type="Meniscus injury"),
     "\U0001f6a8 Shane Hunter (Partizan) is Out for round 17 \u2014 meniscus injury. Source: BasketNews"),
    ("fit", dict(status="doubtful", rounds=(17,), reason="illness", injury_type=None),
     "\U0001f6a8 Shane Hunter (Partizan) is Doubtful for round 17 \u2014 illness. Source: BasketNews"),
    ("out", dict(status="gtd", rounds=(17,), reason="coach", injury_type=None),
     "\U0001f6a8 Shane Hunter (Partizan) is a game-time decision for round 17 \u2014 coach's decision. "
     "Source: BasketNews"),
    ("fit", dict(status="out", rounds=(17,), reason="none", injury_type=None),
     "\U0001f6a8 Shane Hunter (Partizan) is Out for round 17. Source: BasketNews"),
    ("fit", dict(status="out", rounds=(17,), reason="injury", injury_type=None),
     "\U0001f6a8 Shane Hunter (Partizan) is Out for round 17. Source: BasketNews"),
    ("out", None, "\u2705 Shane Hunter (Partizan) is no longer on the injury report. Source: BasketNews"),
    ("out", dict(status="expected", rounds=(18, 19), reason="injury", injury_type="Knee"),
     "\u2705 Shane Hunter (Partizan) is listed as expected to play in round 18. Source: BasketNews"),
]


@pytest.mark.parametrize(("before", "fields", "line"), POSTS)
def test_each_kind_of_item_gets_its_post_line(before, fields, line):
    entries = [] if fields is None else [entry("005985", **fields)]
    doc = feed(previous({"005985": row(before)}), entries)

    (item,) = doc["items"]
    assert item["post_text"] == line


def test_a_post_line_leaves_out_the_round_and_the_source_the_item_does_not_have():
    stored = feed(previous({"005985": row("fit")}), [entry("005985", "out")])["items"][0]
    bare = {**stored, "id": "20261205T070000Z-005985", "seen_at": EARLIER, "round": None, "reason": None,
            "injury_type": None, "source": None}
    back = {**bare, "id": "20261205T060000Z-005985", "from": "out", "to": "expected", "kind": "back"}

    doc = feed(previous({"005985": row("out")}, [bare, back]), [entry("005985", "out")])

    assert [i["post_text"] for i in doc["items"]] == [
        "\U0001f6a8 Shane Hunter (Partizan) is Out.",
        "\u2705 Shane Hunter (Partizan) is listed as expected to play.",
    ]


def test_a_club_not_in_clubs_json_is_named_by_its_code():
    doc = feed(previous({"005985": row("fit", "XYZ")}), [entry("005985", "out", club="XYZ", rounds=(17,))],
               people=(player("005985", "Shane Hunter", "XYZ"),))

    assert doc["items"][0]["post_text"].startswith("\U0001f6a8 Shane Hunter (XYZ) is Out for round 17")


def test_the_page_link_is_his_player_page_and_null_once_he_is_gone():
    stored = feed(previous({"005985": row("fit")}), [entry("005985", "out")])["items"][0]
    gone = {**stored, "id": "20261205T070000Z-999999", "seen_at": EARLIER, "player_code": "999999",
            "player_name": "Gone Player"}

    doc = feed(previous({"005985": row("out")}, [gone]), [entry("005985", "out")])

    (item,) = doc["items"]
    assert item["page_url"] is None
    assert item["post_text"].startswith("\U0001f6a8 Gone Player (Partizan) is Out")
    assert stored["page_url"] == "https://eurofantasyhoops.com/player/shane-hunter/"


def test_items_of_a_file_written_before_the_post_fields_are_read_and_gain_them(tmp_path):
    stored = feed(previous({"005985": row("fit")}), [entry("005985", "out", rounds=(17,))])["items"][0]
    older = {k: v for k, v in stored.items() if k not in ("image", "post_text", "page_url")}
    older = {**older, "id": "20261205T070000Z-005985", "seen_at": EARLIER}
    path = tmp_path / "news.json"
    path.write_text(json.dumps({"generated_at": EARLIER, "statuses": {"005985": row("out")}, "items": [older]}),
                    encoding="utf-8")

    before, why = news_feed.read_previous(str(path))
    assert why is None
    doc = feed(before, [entry("005985", "out", rounds=(17,))])

    (item,) = doc["items"]
    assert item == {**older, "image": None, "post_text": stored["post_text"], "page_url": stored["page_url"]}


def test_items_of_a_file_written_before_the_note_parts_are_read_and_carried_with_none(tmp_path):
    stored = feed(previous({"005985": row("fit")}), [entry("005985", "out", rounds=(17,))])["items"][0]
    older = {k: v for k, v in stored.items() if k != "note_parts"}
    older = {**older, "id": "20261205T070000Z-005985", "seen_at": EARLIER}
    path = tmp_path / "news.json"
    path.write_text(json.dumps({"generated_at": EARLIER, "statuses": {"005985": row("out")}, "items": [older]}),
                    encoding="utf-8")

    before, why = news_feed.read_previous(str(path))
    assert why is None
    doc = feed(before, [entry("005985", "out", rounds=(17,))])

    (item,) = doc["items"]
    assert item["note"] == stored["note"] and item["note_parts"] is None


def test_an_item_carries_the_parts_of_its_entrys_note():
    new = entry("005985", "out", rounds=(17,))
    (item,) = feed(previous({"005985": row("fit")}), [new])["items"]
    assert item["note_parts"] == new["note_parts"]


# --- Reading the previous state -----------------------------------------------------------------


def test_a_local_previous_file_is_read(tmp_path):
    path = tmp_path / "news.json"
    doc = previous({"005985": row("out")})
    path.write_text(json.dumps(doc), encoding="utf-8")

    assert news_feed.read_previous(str(path)) == (doc, None)


def test_no_previous_given_is_a_baseline():
    doc, why = news_feed.read_previous(None)

    assert doc is None and why == "no previous news.json was given"


@pytest.mark.parametrize(("content", "why"), [
    (None, "could not be read"),
    ("{not json", "is not valid JSON"),
    (json.dumps({"items": []}), "does not match the news.json schema"),
])
def test_a_missing_unreadable_or_off_schema_file_is_a_baseline(tmp_path, content, why):
    path = tmp_path / "news.json"
    if content is not None:
        path.write_text(content, encoding="utf-8")

    doc, said = news_feed.read_previous(str(path))

    assert doc is None
    assert said.startswith(f"{path} {why}")


class Served:
    def __init__(self, status: int, body: str):
        self.status_code, self.text = status, body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code} Client Error")


def test_a_url_is_read_fresh_every_run_with_a_20_second_limit(monkeypatch):
    doc = previous({"005985": row("out")})
    calls = []

    def get(url, **kwargs):
        calls.append((url, kwargs))
        return Served(200, json.dumps(doc))

    monkeypatch.setattr(http.session(), "get", get)
    url = "https://eurofantasyhoops.com/data/news.json"

    assert news_feed.read_previous(url) == (doc, None)
    assert news_feed.read_previous(url) == (doc, None)
    assert calls == [(url, {"timeout": 20})] * 2


@pytest.mark.parametrize("failure", [Served(404, "Not found"), requests.ConnectionError("offline")])
def test_a_url_that_cannot_be_fetched_is_a_baseline(monkeypatch, failure):
    def get(url, **kwargs):
        if isinstance(failure, Exception):
            raise failure
        return failure

    monkeypatch.setattr(http.session(), "get", get)

    doc, why = news_feed.read_previous("https://eurofantasyhoops.com/data/news.json")

    assert doc is None
    assert why.startswith("https://eurofantasyhoops.com/data/news.json could not be fetched")


# --- The command --------------------------------------------------------------------------------


def run(tmp_path, capsys, name: str, *flags: str) -> tuple[dict, str]:
    out = tmp_path / name
    assert test_site_data.cli.main(["site-data", "--out", str(out), *flags]) == 0
    printed = capsys.readouterr()
    return test_site_data.read(out, "news"), printed.out + printed.err


def test_a_first_run_is_a_baseline_and_a_changed_status_gives_exactly_its_item(league, sources, tmp_path, capsys):
    first, printed = run(tmp_path, capsys, "first")

    jsonschema.Draft202012Validator(SCHEMA).validate(first)
    assert first["items"] == []
    assert "News feed: started a new baseline (no previous news.json was given)" in printed
    assert "News feed: 0 new items" in printed
    injuries = test_site_data.read(tmp_path / "first", "injuries")
    players = test_site_data.read(tmp_path / "first", "players")["players"]
    assert set(first["statuses"]) == {p["code"] for p in players if not p["left_club_on"]}
    hunter = next(p for p in players if p["name"] == "Shane Hunter")
    listed = next(e for e in injuries["entries"] if e["player_code"] == hunter["code"])
    assert first["statuses"][hunter["code"]]["status"] == listed["status"] == "out"

    edited = copy.deepcopy(first)
    edited["statuses"][hunter["code"]]["status"] = "fit"
    edited["statuses"][hunter["code"]]["source"] = None
    (tmp_path / "edited.json").write_text(json.dumps(edited), encoding="utf-8")
    second, printed = run(tmp_path, capsys, "second", "--previous-news", str(tmp_path / "edited.json"))

    (item,) = second["items"]
    assert (item["player_code"], item["player_name"], item["club"]) == (hunter["code"], "Shane Hunter", hunter["club"])
    assert (item["from"], item["to"], item["kind"], item["big"]) == ("fit", "out", "new", True)
    assert (item["round"], item["note"]) == (min(listed["rounds"]), listed["note"])
    assert item["source"] == {"name": listed["source"]["name"], "url": listed["source"]["url"]}
    assert item["seen_at"] == second["generated_at"]
    assert "News feed: 1 new items" in printed
    assert "started a new baseline" not in printed


def test_a_url_with_no_file_yet_starts_a_baseline_and_the_export_goes_on(league, sources, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(http.session(), "get", lambda url, **kwargs: Served(404, "Not found"))

    doc, printed = run(tmp_path, capsys, "out", "--previous-news", "https://eurofantasyhoops.com/data/news.json")

    assert doc["items"] == []
    assert ("News feed: started a new baseline (https://eurofantasyhoops.com/data/news.json could not be fetched"
            in printed)


def test_the_command_drops_a_new_item_whose_status_is_not_the_players_and_warns(league, sources, monkeypatch, tmp_path,
                                                                                  capsys):
    from elfantasy import accuracy
    real = news_feed.build

    def wrong(previous, players, injuries, now, clubs):
        """The real feed with one item of this run whose status is not the player's."""
        doc = real(previous, players, injuries, now, clubs)
        code = next(iter(doc["statuses"]))
        doc["items"] = [{
            "id": "X-" + code, "seen_at": doc["generated_at"], "player_code": code, "player_name": "Someone",
            "club": doc["statuses"][code]["club"], "from": "fit",
            "to": "gtd" if doc["statuses"][code]["status"] != "gtd" else "out", "kind": "new", "big": True,
            "round": None, "reason": None, "injury_type": None, "note": None, "source": None,
            "image": None, "post_text": "\U0001f6a8 Someone is Out.", "page_url": None,
        }]
        return doc

    monkeypatch.setattr(news_feed, "build", wrong)
    # One wrong item of one is more than 2% of the check's lines, which stops the export like any check.
    assert test_site_data.cli.main(["site-data", "--out", str(tmp_path / "refused")]) == 1
    assert "Accuracy check 'News items' failed on 1 of 1 lines" in capsys.readouterr().out
    monkeypatch.setattr(accuracy, "SYSTEMIC_SHARE", 1.0)

    doc, printed = run(tmp_path, capsys, "out")

    assert doc["items"] == []
    warnings = test_site_data.read(tmp_path / "out", "accuracy-warnings")["warnings"]
    assert [w["check"] for w in warnings if w["check"] == accuracy.NEWS] == [accuracy.NEWS]
    assert "Accuracy warning · News items · news.json X-" in printed


# --- Items taken out by hand: data/news-retracted.json ------------------------------------------


def test_a_retracted_item_is_left_out_and_the_others_stay():
    made = {"image": None, "post_text": "Shane Hunter is Out.", "page_url": None}
    wrong, right = ({**backfilled(NOW - timedelta(hours=hours)), **made} for hours in (1, 3))
    doc = news_feed.build(previous({"005985": row("out")}, [wrong, right]), players_doc(HUNTER),
                          injuries_doc(entry("005985", "out")), NOW, CLUBS_DOC, backfill=[],
                          retracted={("005985", wrong["seen_at"])})

    assert [i["id"] for i in doc["items"]] == [right["id"]]


def test_the_retracted_file_is_read_as_pairs(tmp_path):
    path = tmp_path / "news-retracted.json"
    path.write_text('{"items": [{"player_code": "005985", "seen_at": "2026-12-09T13:19:12Z", "player": "x"}]}')

    assert news_feed.read_retracted(path) == {("005985", "2026-12-09T13:19:12Z")}
    assert news_feed.read_retracted(tmp_path / "missing.json") == set()
