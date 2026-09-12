"""Scrapers for data the official API does not publish.

The EuroLeague API carries no injury field and no preseason phase, so two
BasketNews pages fill those gaps:

* the daily injury report, a table of player availability for all 20 clubs;
* the preseason tracker, one results table per club.

Both are HTML. Parsing is deliberately structural (tables, rows, cells) rather
than class-name based, because BasketNews restyles far more often than it
changes table shape.
"""

from __future__ import annotations

import html
import logging
import re
from typing import Iterable

from . import config
from .http import get_text
from .models import Injury, InjuryStatus, PreseasonGame, Team

log = logging.getLogger(__name__)

_TAG = re.compile(r"<[^>]+>")
_TABLE = re.compile(r"<table.*?</table>", re.S)
_ROW = re.compile(r"<tr.*?</tr>", re.S)
_CELL = re.compile(r"<t[dh].*?</t[dh]>", re.S)
_HEADING = re.compile(r"<h[1-6][^>]*>(.*?)</h[1-6]>", re.S)

_STATUS_WORDS = {
    "out": InjuryStatus.OUT,
    "doubtful": InjuryStatus.DOUBTFUL,
    "questionable": InjuryStatus.DOUBTFUL,
    "expected": InjuryStatus.EXPECTED,
    "probable": InjuryStatus.EXPECTED,
    "available": InjuryStatus.AVAILABLE,
}

# Words that carry no identifying information when matching a scraped club name
# against an official one ("Crvena Zvezda Meridianbet Belgrade" vs "Crvena
# Zvezda Meridianbet").
_NOISE = {
    "basket", "basketball", "bc", "kk", "fc", "sk", "club", "team",
    "istanbul", "belgrade", "athens", "tel", "aviv", "madrid", "munich",
    "milan", "bologna", "kaunas", "piraeus", "paris", "dubai", "villeurbanne",
    "vitoria", "gasteiz", "valencia",
}


def _text(fragment: str) -> str:
    return " ".join(html.unescape(_TAG.sub(" ", fragment)).split())


def _cells(row: str) -> list[str]:
    return [_text(c) for c in _CELL.findall(row)]


def _tokens(name: str) -> set[str]:
    words = re.findall(r"[a-z]+", name.lower())
    return {w for w in words if len(w) > 2 and w not in _NOISE}


def match_team(name: str, teams: Iterable[Team]) -> Team | None:
    """Resolve a scraped club name to an official club.

    Scraped names carry sponsors and city suffixes in an unpredictable order,
    so matching is on distinctive word overlap rather than on equality.
    """
    wanted = _tokens(name)
    if not wanted:
        return None
    best, best_score = None, 0.0
    for team in teams:
        for candidate in (team.name, team.alias):
            have = _tokens(candidate)
            if not have:
                continue
            overlap = len(wanted & have)
            if not overlap:
                continue
            score = overlap / min(len(wanted), len(have))
            if score > best_score:
                best, best_score = team, score
    return best if best_score >= 0.5 else None


# --- injuries --------------------------------------------------------------


def parse_injuries(page: str, teams: Iterable[Team]) -> list[Injury]:
    """Extract injuries from the BasketNews injury report HTML.

    The report is one table whose rows alternate between a club header (a
    single cell) and player rows of ``position | player | status | round |
    comment``.
    """
    teams = list(teams)
    injuries: list[Injury] = []
    for table in _TABLE.findall(page):
        current: Team | None = None
        for row in _ROW.findall(table):
            cells = [c for c in _cells(row) if c]
            if not cells:
                continue
            if len(cells) == 1:
                matched = match_team(cells[0], teams)
                if matched:
                    current = matched
                continue
            if current is None or len(cells) < 3:
                continue
            name, raw_status = cells[1], cells[2]
            status = _STATUS_WORDS.get(raw_status.strip().lower())
            if status is None or name.lower().startswith("player"):
                continue
            injuries.append(
                Injury(
                    player_name=" ".join(name.split()),
                    team_code=current.code,
                    status=status,
                    round_label=cells[3] if len(cells) > 3 else "",
                    note=cells[4] if len(cells) > 4 else "",
                    source="basketnews",
                )
            )
    return injuries


def fetch_injuries(teams: Iterable[Team], *, ttl: int | None = None) -> list[Injury]:
    """Fetch and parse the daily EuroLeague injury report."""
    page = get_text(config.BASKETNEWS_INJURY_URL, ttl=ttl, suffix=".html")
    injuries = parse_injuries(page, teams)
    log.info("parsed %d injury rows", len(injuries))
    return injuries


# --- preseason -------------------------------------------------------------

_SCORE = re.compile(r"^(\d{2,3})\s*[-–]\s*(\d{2,3})$")


def parse_preseason(page: str, teams: Iterable[Team]) -> list[PreseasonGame]:
    """Extract preseason results from the BasketNews preseason tracker HTML.

    Each club has its own ``date | opponent | score | stats`` table, preceded by
    a heading of the form ``Club Name (W-L)``. Per-player lines are published
    only as box-score images and are therefore not available here.
    """
    teams = list(teams)
    results: list[PreseasonGame] = []
    for match in _TABLE.finditer(page):
        heading = _heading_before(page, match.start())
        team = match_team(heading, teams) if heading else None
        if team is None:
            continue
        for row in _ROW.findall(match.group(0)):
            cells = _cells(row)
            if len(cells) < 2 or cells[0].lower().startswith("date"):
                continue
            date_label, opponent = cells[0], cells[1]
            score = cells[2] if len(cells) > 2 else ""
            if score.lower().startswith("cancel"):
                results.append(
                    PreseasonGame(team.code, opponent, date_label, cancelled=True)
                )
                continue
            parsed = _SCORE.match(score)
            results.append(
                PreseasonGame(
                    team_code=team.code,
                    opponent=opponent,
                    date_label=date_label,
                    team_score=int(parsed.group(1)) if parsed else None,
                    opponent_score=int(parsed.group(2)) if parsed else None,
                )
            )
    return results


def _heading_before(page: str, index: int) -> str | None:
    """Return the club heading immediately preceding a table.

    Each club's results table is introduced by a heading of the form
    ``Club Name (W-L)``. The record in brackets is dropped so it cannot
    interfere with club matching.
    """
    window = page[max(0, index - 2000) : index]
    headings = _HEADING.findall(window)
    if not headings:
        return None
    return re.sub(r"\(\s*\d+\s*-\s*\d+\s*\)", "", _text(headings[-1])).strip() or None


def fetch_preseason(teams: Iterable[Team], *, ttl: int | None = None) -> list[PreseasonGame]:
    """Fetch and parse preseason results for every club."""
    page = get_text(config.BASKETNEWS_PRESEASON_URL, ttl=ttl, suffix=".html")
    games = parse_preseason(page, teams)
    log.info("parsed %d preseason games", len(games))
    return games
