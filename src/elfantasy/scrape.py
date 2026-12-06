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
import json
import logging
import re
import unicodedata
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

from . import config
from .http import get_text
from .models import Injury, InjuryStatus, PreseasonGame, Team

log = logging.getLogger(__name__)

_TAG = re.compile(r"<[^>]+>")
_CELL = re.compile(r"<t[dh].*?</t[dh]>", re.S)

# BasketNews wraps its article body in a table of its own, so club tables and
# club headings all sit nested inside one outer row. Two consequences:
# grouping the page into <table> blocks swallows the nested tables, and a
# plain <tr>...</tr> match swallows the headings between them. Matching only
# innermost rows, then looking up headings by position, survives both.
_ROW = re.compile(r"<tr(?:(?!<tr\b).)*?</tr>", re.S)
_HEADING = re.compile(r"<h[1-6][^>]*>(.*?)</h[1-6]>", re.S)
_RECORD = re.compile(r"\(\s*\d+\s*-\s*\d+\s*\)")

_FIXTURE_OVERRIDES = (
    Path(__file__).resolve().parents[2] / "data" / "fixture-overrides.json"
)

_STATUS_WORDS = {
    "out": InjuryStatus.OUT,
    "doubtful": InjuryStatus.DOUBTFUL,
    "questionable": InjuryStatus.DOUBTFUL,
    # BasketNews' word for a doubt: undisclosed absences and coach's
    # decisions alike. Dropping it left those players looking fit.
    "uncertain": InjuryStatus.DOUBTFUL,
    "expected": InjuryStatus.EXPECTED,
    "probable": InjuryStatus.EXPECTED,
    "available": InjuryStatus.AVAILABLE,
    # A return the report confirms. Dropping it let the fantasy game's older,
    # lower chance of playing stand in for it.
    "ready": InjuryStatus.AVAILABLE,
}

# Generic words shared by club names across the league. City names are NOT in
# here: "Valencia", "Paris" and "Dubai" are the only identifying word in their
# club's name, and stripping them leaves nothing to match on.
_NOISE = {"basket", "basketball", "club", "team"}

#: Spellings the feed's names and aliases do not cover, by league club code.
_CLUB_ALIASES = {"MIL": ("Milano",)}

#: A name must overlap this much with a club's to be accepted...
_MATCH_THRESHOLD = 0.4
#: ...and must beat the runner-up by this much. Several clubs share a city, so
#: "Tel Aviv" alone must never be enough to pick one of them.
_MATCH_MARGIN = 0.1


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
    so matching is on word overlap rather than equality. Overlap is scored
    against the union of both names, not the smaller of the two, so a name that
    shares only a city with a club scores low instead of high — and a match is
    refused unless it clearly beats the runner-up.
    """
    wanted = _tokens(name)
    if not wanted:
        return None

    scores: list[tuple[float, Team]] = []
    for team in teams:
        best_for_team = 0.0
        for candidate in (team.name, team.alias, *_CLUB_ALIASES.get(team.code, ())):
            have = _tokens(candidate)
            if not have:
                continue
            union = wanted | have
            best_for_team = max(best_for_team, len(wanted & have) / len(union))
        scores.append((best_for_team, team))

    scores.sort(key=lambda pair: pair[0], reverse=True)
    if not scores or scores[0][0] < _MATCH_THRESHOLD:
        return None
    if len(scores) > 1 and scores[0][0] - scores[1][0] < _MATCH_MARGIN:
        return None
    return scores[0][1]


# --- injuries --------------------------------------------------------------


def parse_injuries(page: str, teams: Iterable[Team]) -> list[Injury]:
    """Extract injuries from the BasketNews injury report HTML.

    Rows alternate between a club header (a single cell) and player rows of
    ``position | player | status | round | comment``.
    """
    teams = list(teams)
    injuries: list[Injury] = []
    current: Team | None = None

    for row in _ROW.findall(page):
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


@dataclass(frozen=True)
class ReportRow:
    """One player row of the daily report, every cell as printed (blank cells stay blank)."""

    club: str
    position: str
    player: str
    status: str
    round_label: str
    comment: str


def _strip_accents(text: str) -> str:
    # The report writes "Barça" and "Žalgiris"; the club table has no accents.
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))


def report_rows(page: str, teams: Iterable[Team]) -> list[ReportRow]:
    """The report's player rows for the site's injury list.

    Unlike :func:`parse_injuries`, which feeds the projections, a blank cell
    keeps its place instead of shifting the cells after it, and a row is kept
    whatever its status word says. Club header rows are recognised after
    stripping accents, which the projections' reading does not do.
    """
    teams = list(teams)
    rows: list[ReportRow] = []
    current: Team | None = None

    for row in _ROW.findall(page):
        cells = _cells(row)
        filled = [c for c in cells if c]
        if not filled:
            continue
        if len(filled) == 1:
            matched = match_team(_strip_accents(filled[0]), teams)
            if matched:
                current = matched
            continue
        if current is None or len(cells) < 3:
            continue

        position, name, status, round_label, comment = (cells + [""] * 5)[:5]
        if not name or name.lower().startswith("player"):
            continue
        rows.append(ReportRow(current.code, position, " ".join(name.split()), status, round_label, comment))
    return rows


_PAGE_DATE = re.compile(r'"(dateModified|datePublished)"\s*:\s*"([^"]+)"')


def report_date(page: str) -> datetime | None:
    """When the report page says it was last changed: its ``dateModified``, else its
    ``datePublished`` (the article's structured data), in UTC; ``None`` when it gives neither."""
    found = dict(m.groups() for m in _PAGE_DATE.finditer(page))
    for key in ("dateModified", "datePublished"):
        try:
            moment = datetime.strptime(found[key], "%Y-%m-%dT%H:%M:%S%z")
        except (KeyError, ValueError):
            continue
        return moment.astimezone(timezone.utc)
    return None


def fetch_injuries(teams: Iterable[Team], *, ttl: int | None = None) -> list[Injury]:
    """Fetch and parse the daily EuroLeague injury report."""
    page = get_text(config.BASKETNEWS_INJURY_URL, ttl=ttl, suffix=".html")
    injuries = parse_injuries(page, teams)
    log.info("parsed %d injury rows", len(injuries))
    return injuries


# --- preseason -------------------------------------------------------------

#: Scores occasionally carry a note, e.g. ``77-63 (3Q)`` for an abandoned game.
_SCORE = re.compile(r"^(\d{2,3})\s*[-–]\s*(\d{2,3})")


def _club_headings(page: str, teams: list[Team]) -> list[tuple[int, Team]]:
    """Positions of every heading that names a club in the competition."""
    found: list[tuple[int, Team]] = []
    for match in _HEADING.finditer(page):
        label = _RECORD.sub("", _text(match.group(1))).strip()
        team = match_team(label, teams) if label else None
        if team:
            found.append((match.start(), team))
    return found


def parse_preseason(page: str, teams: Iterable[Team]) -> list[PreseasonGame]:
    """Extract preseason results from the BasketNews preseason tracker HTML.

    Each club has a ``date | opponent | score | stats`` table introduced by a
    heading of the form ``Club Name (W-L)``. Every results row is attributed to
    the nearest club heading above it. Per-player lines live behind the stats
    link, not in this table.
    """
    teams = list(teams)
    headings = _club_headings(page, teams)
    if not headings:
        return []

    results: list[PreseasonGame] = []
    for match in _ROW.finditer(page):
        above = [team for position, team in headings if position < match.start()]
        if not above:
            continue
        current = above[-1]

        row = match.group(0)
        cells = _cells(row)
        if len(cells) < 2 or cells[0].lower().startswith("date"):
            continue
        date_label, opponent = cells[0], cells[1]
        if not opponent or not re.search(r"[A-Za-z]", opponent):
            continue

        score = cells[2] if len(cells) > 2 else ""
        if score.lower().startswith("cancel"):
            results.append(PreseasonGame(current.code, opponent, date_label, cancelled=True))
            continue

        parsed = _SCORE.search(score)
        results.append(
            PreseasonGame(
                team_code=current.code,
                opponent=opponent,
                date_label=date_label,
                team_score=int(parsed.group(1)) if parsed else None,
                opponent_score=int(parsed.group(2)) if parsed else None,
                stats_url=_stats_link(row),
            )
        )
    return results


def _fixture_tokens(value: str) -> set[str]:
    return {token for token in re.findall(r"[a-z0-9]+", value.lower()) if len(token) > 2}


def _fixture_date(value: str) -> str:
    match = re.search(r"([a-z]+\s+\d{1,2})", value.lower())
    return match.group(1) if match else ""


def apply_fixture_overrides(
    games: Iterable[PreseasonGame], overrides: Iterable[dict]
) -> list[PreseasonGame]:
    """Replace stale tracker results with verified federation results.

    BasketNews sometimes leaves a completed game as ``TBD`` while an official
    tournament or federation feed already has the final score and box-score
    URL. Overrides are deliberately small, dated records for that gap; they
    do not replace the tracker as the normal fixture source.
    """
    updated = list(games)
    for item in overrides:
        opponent = item.get("opponent", "")
        date_label = item.get("date_label", "")
        tokens = _fixture_tokens(opponent)
        match = next(
            (
                index
                for index, game in enumerate(updated)
                if game.team_code == item.get("team_code")
                and _fixture_date(game.date_label) == _fixture_date(date_label)
                and tokens
                and len(tokens & _fixture_tokens(game.opponent)) / len(tokens | _fixture_tokens(game.opponent)) >= 0.5
            ),
            None,
        )
        replacement = PreseasonGame(
            team_code=item["team_code"],
            opponent=opponent,
            date_label=date_label,
            team_score=item.get("team_score"),
            opponent_score=item.get("opponent_score"),
            stats_url=item.get("stats_url"),
        )
        if match is None:
            updated.append(replacement)
        else:
            updated[match] = replace(
                updated[match],
                opponent=replacement.opponent,
                date_label=replacement.date_label,
                team_score=replacement.team_score,
                opponent_score=replacement.opponent_score,
                stats_url=replacement.stats_url or updated[match].stats_url,
            )
    return updated


def _load_fixture_overrides(path: Path = _FIXTURE_OVERRIDES) -> list[dict]:
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError) as error:
        log.warning("ignoring fixture overrides: %s", error)
        return []


_LINK = re.compile(r'href="([^"]+)"')


def _stats_link(row: str) -> str | None:
    """The box-score link from a results row, if the row carries one.

    Rows link to whatever the host federation or tournament published — a
    statistics system, an article, a PDF or a screenshot. Which of those can
    actually be read is decided later, by :mod:`elfantasy.boxscores`.
    """
    cells = _CELL.findall(row)
    for cell in reversed(cells):
        found = _LINK.search(cell)
        if found:
            return html.unescape(found.group(1))
    return None


def fetch_preseason(teams: Iterable[Team], *, ttl: int | None = None) -> list[PreseasonGame]:
    """Fetch and parse preseason results for every club."""
    page = get_text(config.BASKETNEWS_PRESEASON_URL, ttl=ttl, suffix=".html")
    games = apply_fixture_overrides(parse_preseason(page, teams), _load_fixture_overrides())
    log.info("parsed %d preseason games", len(games))
    return games
