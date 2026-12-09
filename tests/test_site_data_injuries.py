"""``elfantasy site-data`` writes ``injuries.json``.

The command runs on the captured season feed through the package's own readers, as in
``test_site_data``. The BasketNews page is the committed real copy, served in place of the
download; the Basketballsphere page is an empty table unless a test serves its real copy; the manual file and the flags file are temporary copies a test writes. Nothing reaches
the network.
"""

from __future__ import annotations

import copy
import json
import os
from datetime import date, datetime, timezone

import jsonschema
import pytest

import test_site_data
from elfantasy import config, http, injury_list, overrides
from test_injury_list import REPORT
from test_read_only_load import snapshot
from test_site_data import league, no_network  # noqa: F401  (fixtures)
from test_standings import SEASON_FEED

SCHEMA = json.loads((test_site_data.SCHEMAS / "injuries.schema.json").read_text(encoding="utf-8"))
DOWNLOADED = datetime(2026, 12, 4, 8, 47, 19, tzinfo=timezone.utc)
TOKEN = "secret-token-4f1c9e"
#: A Basketballsphere page whose injury table has no rows: read, and no claims.
EMPTY_SPHERE = (
    "<html><body><table><thead><tr><th>Player</th><th>Team</th><th>Status</th><th>Injury</th>"
    "<th>Back for</th></tr></thead><tbody></tbody></table></body></html>"
)


@pytest.fixture
def sources(monkeypatch, tmp_path):
    """The real report page, an empty manual file and a flags file, all served locally."""
    served = {"report": (REPORT, DOWNLOADED), "sphere": (EMPTY_SPHERE, DOWNLOADED)}

    def fetcher(name):
        def fetch(ttl=None, fresh=False):
            page = served[name]
            if isinstance(page, Exception):
                raise page
            return page
        return fetch

    monkeypatch.setattr(injury_list, "fetch_report", fetcher("report"))
    monkeypatch.setattr(injury_list, "fetch_sphere", fetcher("sphere"))
    manual, flags = tmp_path / "injury-overrides.json", tmp_path / "game-injuries.json"
    manual.write_text(json.dumps({"injuries": []}), encoding="utf-8")
    flags.write_text(json.dumps({"round": 16, "fetched": "2026-12-04", "players": [
        {"player": "Daniel Theis", "club": "TEL", "chance": 0.0},
        {"player": "Thomas Walkup", "club": "DUB", "chance": 0.5},
        {"player": "Nobody Known", "club": "TEL", "chance": 0.0},
    ]}), encoding="utf-8")
    monkeypatch.setattr(overrides, "INJURIES", manual)
    monkeypatch.setattr(overrides, "GAME_INJURIES", flags)
    monkeypatch.setenv("ELFANTASY_DUNKEST_TOKEN", TOKEN)
    served["manual"], served["flags"] = manual, flags
    return served


def build(tmp_path, capsys) -> tuple[dict, str]:
    assert test_site_data.run(tmp_path / "out") == 0
    printed = capsys.readouterr()
    return test_site_data.read(tmp_path / "out", "injuries"), printed.out + printed.err


def by_name(doc: dict) -> dict[str, dict]:
    return {row["name"]: row for row in doc["sources"]}


def test_the_list_is_built_from_the_real_report_and_passes_its_schema(league, sources, tmp_path, capsys):
    doc, printed = build(tmp_path, capsys)

    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    codes = [e["player_code"] for e in doc["entries"]]
    assert codes and len(codes) == len(set(codes))
    for entry in doc["entries"]:
        assert entry["status"] in injury_list.STATUSES
        assert entry["note"] and entry["source"]["name"] and entry["updated"]
    players = {p["code"]: p for p in test_site_data.read(tmp_path / "out", "players")["players"]}
    assert set(codes) <= set(players)

    listed = {players[e["player_code"]]["name"]: e for e in doc["entries"]}
    hunter = listed["Shane Hunter"]
    assert (hunter["status"], hunter["rounds"], hunter["note"]) == ("out", [16], "Out of round 16.")
    assert hunter["source"] == {"name": "BasketNews", "url": config.BASKETNEWS_INJURY_URL, "kind": "report"}
    # The page's own date (its dateModified, 09:23:21 +02:00), not the download at 08:47.
    assert hunter["updated"] == "2026-12-04T07:23:21Z"
    # "Uncertain" on the report dated 07:23, out in fantasy-game flags read on that day (midnight):
    # the newer report stands.
    theis = listed["Daniel Theis"]
    assert (theis["status"], theis["source"]["name"]) == ("unknown", "BasketNews")
    assert "fantasy game" not in theis["note"]
    # ASVEL's rows say "Round 15"; ASVEL plays round 17 next, so they have passed.
    assert "Lorenz Sanz" not in listed

    report = by_name(doc)["BasketNews"]
    assert (report["read"], report["rows_read"], report["updated"]) == (True, 103, "2026-12-04T07:23:21Z")
    assert report["rows_skipped"] > 0
    # A news site was read, so the fantasy game's flags (a fallback) are not used.
    assert by_name(doc)["Fantasy game"] == {
        "name": "Fantasy game", "rank": 3, "read": False, "reason": "not used: a news site was read",
        "rows_read": 0, "rows_skipped": 0, "updated": None,
    }
    assert [row["name"] for row in doc["sources"]] == [
        "Manual", "BasketNews", "Basketballsphere", "Fantasy game", "Squad rule",
    ]
    # The newest read: the empty Basketballsphere page, which gives no date of its own.
    assert doc["updated_at"] == "2026-12-04T08:47:19Z"


def test_the_squad_rule_lists_a_rostered_player_left_off_his_clubs_last_box_score(league, sources, tmp_path, capsys):
    # VIR's last game is 149 (round 15). Abass is on its box score; Lonati is not.
    league.lines = [test_site_data.line("003527", "ABASS, AWUDU", "VIR", 149, 15)]
    sources["report"] = OSError("offline")

    doc, _ = build(tmp_path, capsys)

    lonati = next(e for e in doc["entries"] if e["player_code"] == "012113")
    assert (lonati["status"], lonati["note"]) == ("not_in_squad", "Not in the round 15 squad. No reason given.")
    assert lonati["source"] == {"name": "EuroLeague box score", "url": "/match/E2026-149/", "kind": "squad_rule"}
    assert lonati["updated"] == "2026-12-03T20:00:00Z"
    assert "003527" not in {e["player_code"] for e in doc["entries"]}
    squad = by_name(doc)["Squad rule"]
    assert (squad["read"], squad["rows_read"], squad["rows_skipped"]) == (True, 17, 0)


def test_an_injured_fantasy_game_player_with_no_league_code_is_listed_and_in_players_json(
    league, sources, tmp_path, capsys,
):
    # The whole season's schedule, on which HTA plays round 16 next and DUB round 15.
    league.feed["games"] = copy.deepcopy(SEASON_FEED)
    # Max Heidegger (HTA, fantasy id 4215) is in the fantasy game only and on no report: the flags
    # alone do not add him.
    sources["flags"].write_text(json.dumps({"round": 16, "fetched": "2026-12-04", "players": [
        {"player": "Max Heidegger", "club": "HTA", "chance": 0.0},
    ]}), encoding="utf-8")

    doc, _ = build(tmp_path, capsys)

    players = {p["name"]: p for p in test_site_data.read(tmp_path / "out", "players")["players"]}
    ennis = players["Tyler Ennis"]
    assert ennis == {
        "code": "FO-4234", "slug": "tyler-ennis", "fantasy_id": 4234, "name": "Tyler Ennis", "surname": "Ennis",
        "club": "HTA", "position": "Guard", "shirt_number": "11", "credits": 4.2, "left_club_on": None,
        "photo_file": None, "thumb_file": None,
    }
    jaiteh = players["Mam Jaiteh"]
    assert (jaiteh["code"], jaiteh["club"], jaiteh["position"], jaiteh["credits"]) == ("FO-3952", "DUB", "Center", 5.3)
    # The fantasy game's PAO is the league's PAN.
    assert players["Ioannis Kouzeloglou"]["club"] == "PAN"
    assert "Max Heidegger" not in players
    # A report player in neither the league feed nor the fantasy game (a youth player) is not listed.
    assert "Jovan Bikic" not in players

    listed = {e["player_code"]: e for e in doc["entries"]}
    assert (listed["FO-4234"]["status"], listed["FO-4234"]["note"]) == ("out", "Achilles injury. Out of round 16.")
    assert (listed["FO-3952"]["status"], listed["FO-3952"]["source"]["name"]) == ("out", "BasketNews")
    assert not [code for code in listed if code.startswith("FO-") and code not in {p["code"] for p in players.values()}]

    # His page has no stats: no games, no averages.
    page = test_site_data.read(tmp_path / "out", "players/tyler-ennis")
    assert page["code"] == "FO-4234"
    assert (page["profile"]["games"], page["profile"]["pir"], page["profile"]["credits"]) == (0, None, 4.2)


@pytest.mark.parametrize("broken", ["report", "manual", "flags"])
def test_an_unreadable_source_is_printed_and_recorded_while_the_rest_is_built(
    league, sources, tmp_path, capsys, broken
):
    if broken == "report":
        sources["report"] = RuntimeError("GET failed after 3 attempts")
    elif broken == "manual":
        sources["manual"].unlink()
    else:
        sources["flags"].write_text("{not json", encoding="utf-8")
    name = {"report": "BasketNews", "manual": "Manual", "flags": "Fantasy game"}[broken]

    doc, printed = build(tmp_path, capsys)

    row = by_name(doc)[name]
    assert (row["read"], row["rows_read"], row["rows_skipped"], row["updated"]) == (False, 0, 0, None)
    assert row["reason"]
    assert f"{name}: not read: {row['reason']}" in " ".join(printed.split())
    others = [r for r in doc["sources"] if r["name"] not in (name, "Fantasy game")]
    assert all(r["read"] for r in others)
    if broken != "report":  # here only the report lists injured players
        assert doc["entries"]


def test_a_report_page_with_no_readable_player_rows_gives_no_claims(league, sources, tmp_path, capsys):
    sources["report"] = ("<html><body>Moved</body></html>", DOWNLOADED)

    doc, printed = build(tmp_path, capsys)

    row = by_name(doc)["BasketNews"]
    assert (row["read"], row["reason"]) == (False, "no player rows could be read")
    assert all(e["source"]["name"] != "BasketNews" for e in doc["entries"])


def test_an_in_date_manual_entry_wins_and_carries_its_own_source(league, sources, tmp_path, capsys):
    sources["manual"].write_text(json.dumps({"injuries": [{
        "player": "Shane Hunter", "club": "TEL", "status": "gtd", "round": "Round 16",
        "until": "2099-01-01", "source": "club statement (4 Dec)", "body_part": "Calf",
        "return_date": "2026-12-12", "source_url": "https://example.org/hunter", "checked": "2026-12-04",
    }]}), encoding="utf-8")

    doc, _ = build(tmp_path, capsys)

    hunter = next(e for e in doc["entries"] if e["player_code"] == "015398")
    assert (hunter["status"], hunter["injury_type"], hunter["reason"]) == ("gtd", "Calf", "injury")
    assert hunter["note"] == "Calf. Game-time decision for round 16. Expected back on 12 Dec."
    assert hunter["expected_return"] == {"round": None, "round_to": None, "date": "2026-12-12", "date_to": None,
                                         "at_least": False, "season_over": False}
    assert hunter["source"] == {"name": "club statement (4 Dec)", "url": "https://example.org/hunter", "kind": "report"}
    assert hunter["updated"] == "2026-12-04T00:00:00Z"
    assert by_name(doc)["Manual"]["updated"] == "2026-12-04T00:00:00Z"


def test_a_manual_file_that_fails_its_check_is_not_read_and_names_the_entry(league, sources, tmp_path, capsys):
    sources["manual"].write_text(json.dumps({"injuries": [{
        "player": "Shane Hunter", "club": "TEL", "status": "injured", "until": "2099-01-01", "source": "x",
    }]}), encoding="utf-8")

    doc, printed = build(tmp_path, capsys)

    assert "entry 1 (Shane Hunter, TEL): status 'injured'" in by_name(doc)["Manual"]["reason"]


def test_a_kept_copy_of_the_page_keeps_the_time_it_was_downloaded(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    path = http._cache_path(config.BASKETNEWS_INJURY_URL, None, ".html")
    path.write_text("<html>kept</html>", encoding="utf-8")
    saved = datetime(2026, 12, 4, 6, 0, tzinfo=timezone.utc).timestamp()
    os.utime(path, (saved, saved))

    page, moment = injury_list.fetch_report(ttl=10 * 365 * 24 * 3600)

    assert page == "<html>kept</html>"
    assert moment == datetime(2026, 12, 4, 6, 0, tzinfo=timezone.utc)


def test_a_fresh_download_is_dated_when_it_was_saved(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)

    class Response:
        text = "<html>fresh</html>"

        def raise_for_status(self):
            pass

    class Session:
        def get(self, *args, **kwargs):
            return Response()

    monkeypatch.setattr(http, "session", lambda: Session())
    before = datetime.now(timezone.utc).replace(microsecond=0)

    page, moment = injury_list.fetch_report(ttl=0)

    assert page == "<html>fresh</html>"
    assert before <= moment <= datetime.now(timezone.utc)


def test_the_list_changes_no_tracked_file_and_never_shows_the_token(league, sources, tmp_path, capsys):
    before = snapshot(test_site_data.REPO)

    doc, printed = build(tmp_path, capsys)

    assert snapshot(test_site_data.REPO) == before
    written = "".join(p.read_text(encoding="utf-8") for p in (tmp_path / "out").glob("*.json"))
    assert TOKEN not in written and TOKEN not in printed


def test_the_command_reads_today_from_the_clock_for_manual_entries(league, sources, tmp_path, capsys, monkeypatch):
    sources["manual"].write_text(json.dumps({"injuries": [{
        "player": "Shane Hunter", "club": "TEL", "status": "expected", "round": "Round 16",
        "until": (date.today()).isoformat(), "source": "x", "source_url": "https://example.org/h",
        "checked": "2026-12-01",
    }]}), encoding="utf-8")

    doc, _ = build(tmp_path, capsys)

    hunter = next(e for e in doc["entries"] if e["player_code"] == "015398")
    assert hunter["status"] == "expected" and hunter["source"]["name"] == "x"


def _failing_download(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(http.time, "sleep", lambda _: None)
    path = http._cache_path(config.BASKETNEWS_INJURY_URL, None, ".html")
    path.write_text("<html>old</html>", encoding="utf-8")
    old = datetime(2026, 11, 24, 15, 46, tzinfo=timezone.utc).timestamp()
    os.utime(path, (old, old))

    class Session:
        def get(self, *args, **kwargs):
            raise http.requests.ConnectionError("down")

    monkeypatch.setattr(http, "session", lambda: Session())


def test_a_failed_download_is_not_read_even_when_an_old_copy_is_cached(monkeypatch, tmp_path):
    _failing_download(monkeypatch, tmp_path)

    inputs = injury_list.load_inputs(
        tmp_path / "m.json", tmp_path / "f.json", ttl=0, today=date(2026, 12, 4)
    )

    assert isinstance(inputs.report, str)
    assert "could not be fetched" in inputs.report


def test_other_downloads_still_fall_back_to_an_old_copy(monkeypatch, tmp_path):
    _failing_download(monkeypatch, tmp_path)

    assert http.get_text(config.BASKETNEWS_INJURY_URL, ttl=0, suffix=".html") == "<html>old</html>"
