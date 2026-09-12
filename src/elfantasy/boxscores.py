"""Per-player preseason box scores.

The EuroLeague API has no preseason phase, and preseason friendlies are played
under whichever federation or tournament hosts them. Each host runs its own
statistics system, so there is no single feed — this module reads the five that
publish machine-readable box scores and computes PIR from them:

===========================  ==================================================
FIBA LiveStats / Genius      ``data.json`` per game; PIR computed from components
Crete tournament             ``ibt.lazarus.gr`` tables; PIR computed
BasketNews Lithuania         ``EFF`` column, already PIR
LNB (French preseason)       ``Eval`` column, already PIR
SegevStats (Israeli games)   ``PIR`` column, already PIR
===========================  ==================================================

The remaining games publish box scores only as images or PDFs. Those are
reported as uncovered rather than guessed at: OCR on these sheets misreads
digits, and a wrong PIR is worse than a missing one.
"""

from __future__ import annotations

import html
import logging
import re
from dataclasses import dataclass, field
from typing import Callable
from urllib.parse import parse_qs, urlparse

from .http import get_json, get_text

log = logging.getLogger(__name__)

_TAG = re.compile(r"<[^>]+>")
_TABLE = re.compile(r"<table.*?</table>", re.S)
_ROW = re.compile(r"<tr.*?</tr>", re.S)
_CELL = re.compile(r"<t[dh].*?</t[dh]>", re.S)


def _text(fragment: str) -> str:
    return " ".join(html.unescape(_TAG.sub(" ", fragment)).split())


def _cells(row: str) -> list[str]:
    return [_text(c) for c in _CELL.findall(row)]


def _number(value: str) -> float:
    """Read a number out of a box-score cell, tolerating stray formatting."""
    match = re.search(r"-?\d+(?:\.\d+)?", value or "")
    return float(match.group()) if match else 0.0


def _minutes(value: str) -> float:
    """Minutes as a decimal, from either ``MM:SS`` or a plain count."""
    value = (value or "").strip()
    if ":" in value:
        minutes, _, seconds = value.partition(":")
        return _number(minutes) + _number(seconds) / 60.0
    return _number(value)


def _made_attempted(value: str) -> tuple[float, float]:
    """Split ``M/A``, ``M-A`` or ``M / A`` into made and attempted."""
    numbers = re.findall(r"\d+", value or "")
    if len(numbers) >= 2:
        return float(numbers[0]), float(numbers[1])
    return 0.0, 0.0


@dataclass
class PlayerLine:
    """One player's line in one game."""

    name: str
    minutes: float = 0.0
    points: float = 0.0
    rebounds: float = 0.0
    assists: float = 0.0
    steals: float = 0.0
    blocks: float = 0.0
    turnovers: float = 0.0
    fouls_drawn: float = 0.0
    fouls_committed: float = 0.0
    blocks_against: float = 0.0
    field_goals_made: float = 0.0
    field_goals_attempted: float = 0.0
    free_throws_made: float = 0.0
    free_throws_attempted: float = 0.0
    reported_pir: float | None = None

    @property
    def pir(self) -> float:
        """Performance Index Rating.

        Uses the figure the source publishes when there is one; otherwise
        applies the league's own formula to the components.
        """
        if self.reported_pir is not None:
            return self.reported_pir
        positive = (
            self.points + self.rebounds + self.assists + self.steals
            + self.blocks + self.fouls_drawn
        )
        negative = (
            (self.field_goals_attempted - self.field_goals_made)
            + (self.free_throws_attempted - self.free_throws_made)
            + self.turnovers + self.blocks_against + self.fouls_committed
        )
        return positive - negative


@dataclass
class BoxScore:
    """Both sides of one friendly."""

    source: str
    url: str
    teams: dict[str, list[PlayerLine]] = field(default_factory=dict)


# --- FIBA LiveStats --------------------------------------------------------

_FIBA_ID = re.compile(r"/u/[^/]+/(\d+)")


def _fiba(url: str) -> BoxScore:
    match = _FIBA_ID.search(url)
    if not match:
        raise ValueError(f"no game id in {url}")
    payload = get_json(
        f"https://fibalivestats.dcd.shared.geniussports.com/data/{match.group(1)}/data.json"
    )
    box = BoxScore("fibalivestats", url)
    for side in (payload.get("tm") or {}).values():
        lines = []
        for player in (side.get("pl") or {}).values():
            lines.append(
                PlayerLine(
                    name=f"{player.get('firstName', '')} {player.get('familyName', '')}".strip(),
                    minutes=_minutes(player.get("sMinutes", "")),
                    points=player.get("sPoints", 0) or 0,
                    rebounds=player.get("sReboundsTotal", 0) or 0,
                    assists=player.get("sAssists", 0) or 0,
                    steals=player.get("sSteals", 0) or 0,
                    blocks=player.get("sBlocks", 0) or 0,
                    turnovers=player.get("sTurnovers", 0) or 0,
                    fouls_drawn=player.get("sFoulsOn", 0) or 0,
                    fouls_committed=player.get("sFoulsPersonal", 0) or 0,
                    blocks_against=player.get("sBlocksReceived", 0) or 0,
                    field_goals_made=player.get("sFieldGoalsMade", 0) or 0,
                    field_goals_attempted=player.get("sFieldGoalsAttempted", 0) or 0,
                    free_throws_made=player.get("sFreeThrowsMade", 0) or 0,
                    free_throws_attempted=player.get("sFreeThrowsAttempted", 0) or 0,
                )
            )
        box.teams[side.get("name") or side.get("shortName") or "?"] = lines
    return box


# --- Crete international tournament ----------------------------------------


def _crete(url: str) -> BoxScore:
    """Read the tournament's statistics frame rather than its wrapper page."""
    page = get_text(url, suffix=".html")
    frame = re.search(r'<iframe[^>]+src="([^"]*ibtbasket[^"]*)"', page)
    if not frame:
        raise ValueError(f"no statistics frame on {url}")
    stats_url = html.unescape(frame.group(1))
    box = BoxScore("crete-ibt", stats_url)

    for table in _TABLE.findall(get_text(stats_url, suffix=".html")):
        rows = _ROW.findall(table)
        if len(rows) < 3:
            continue
        header = _cells(rows[0])
        if not header or "Player" not in header[0]:
            continue
        team = header[0].rsplit("Player", 1)[0].strip()
        lines = []
        for row in rows[2:]:
            cells = _cells(row)
            if len(cells) < 20 or not re.search(r"[A-Za-z]{2}", cells[0]):
                continue
            if cells[0].lower().startswith("total"):
                continue
            fgm2, fga2 = _made_attempted(cells[3])
            fgm3, fga3 = _made_attempted(cells[5])
            ftm, fta = _made_attempted(cells[7])
            lines.append(
                PlayerLine(
                    name=re.sub(r"^\d+\s*", "", cells[0]),
                    minutes=_minutes(cells[1]),
                    points=_number(cells[2]),
                    rebounds=_number(cells[11]),
                    fouls_committed=_number(cells[12]),
                    fouls_drawn=_number(cells[13]),
                    steals=_number(cells[15]),
                    turnovers=_number(cells[16]),
                    assists=_number(cells[17]),
                    blocks=_number(cells[18]),
                    blocks_against=_number(cells[19]),
                    field_goals_made=fgm2 + fgm3,
                    field_goals_attempted=fga2 + fga3,
                    free_throws_made=ftm,
                    free_throws_attempted=fta,
                )
            )
        if lines:
            box.teams[team] = lines
    return box


# --- Column-indexed HTML tables --------------------------------------------


def _column_table(
    url: str,
    source: str,
    *,
    name_header: str,
    minutes_header: str,
    pir_header: str,
    team_from: Callable[[list[str], str], str],
) -> BoxScore:
    """Read box scores from tables that publish a ready-made rating column.

    Columns are located by their header text rather than by position, so a
    source inserting a column does not silently shift the rating.
    """
    box = BoxScore(source, url)
    for table in _TABLE.findall(get_text(url, suffix=".html")):
        rows = _ROW.findall(table)
        if len(rows) < 2:
            continue

        # Some sources put a caption row ("Domicile: Orleans") above the column
        # headings, so the header is located rather than assumed to be first.
        header_at = name_at = minutes_at = pir_at = None
        for index, row in enumerate(rows[:4]):
            lower = [h.lower() for h in _cells(row)]

            def find(label: str) -> int | None:
                label = label.lower()
                return next((i for i, h in enumerate(lower) if h == label), None)

            found = (find(name_header), find(minutes_header), find(pir_header))
            if all(value is not None for value in found):
                header_at = index
                name_at, minutes_at, pir_at = found
                break

        if header_at is None:
            continue
        header = _cells(rows[header_at])

        lines = []
        for row in rows[header_at + 1:]:
            cells = _cells(row)
            if len(cells) <= pir_at:
                continue
            name = cells[name_at]
            if not re.search(r"[A-Za-z]{2}", name) or name.lower().startswith(("total", "команд")):
                continue
            lines.append(
                PlayerLine(
                    name=name,
                    minutes=_minutes(cells[minutes_at]),
                    reported_pir=_number(cells[pir_at]),
                )
            )
        if lines:
            box.teams[team_from(header, table)] = lines
    return box


def _basketnews_lt(url: str) -> BoxScore:
    counter = iter(range(99))
    return _column_table(
        url, "basketnews.lt",
        name_header="Žaidėjas", minutes_header="MIN", pir_header="EFF",
        team_from=lambda header, table: f"team {next(counter) + 1}",
    )


def _segevstats(url: str) -> BoxScore:
    counter = iter(range(99))
    return _column_table(
        url, "segevstats",
        name_header="Name", minutes_header="Min", pir_header="PIR",
        team_from=lambda header, table: f"team {next(counter) + 1}",
    )


#: LNB writes ``No | Joueur | 5d | Min | ... | Eval``. Cells in the middle of a
#: row merge unpredictably — "0 - 0 0" arrives as one cell — so the row length
#: varies and header positions cannot be trusted past the first few columns.
#: Both figures wanted here are safe from that: minutes sit before any merge,
#: and the rating is always the final cell.
_LNB_MINUTES_AT = 3
_LNB_HEADERS = ("No", "Joueur", "5d", "Min", "Pts")


def _lnb(url: str) -> BoxScore:
    """French preseason game boxes, which label the side above each table."""
    box = BoxScore("lnb", url)
    page = get_text(url, suffix=".html")

    for table in _TABLE.findall(page):
        rows = _ROW.findall(table)
        if not rows:
            continue

        header_at = next(
            (
                index
                for index, row in enumerate(rows[:4])
                if _cells(row)[: len(_LNB_HEADERS)] == list(_LNB_HEADERS)
            ),
            None,
        )
        if header_at is None:
            continue

        label = re.search(r"(?:Domicile|Visiteur)\s*:\s*(.{1,40}?)\s+No\s+Joueur", _text(table))
        team = label.group(1).strip() if label else f"team {len(box.teams) + 1}"

        # The first player's cells run on from the header row's own cells.
        header_cells = _cells(rows[header_at])
        candidates = [header_cells[len(_LNB_HEADERS) + 14:]]
        candidates += [_cells(row) for row in rows[header_at + 1:]]

        lines = []
        for cells in candidates:
            if len(cells) <= _LNB_MINUTES_AT + 1:
                continue
            name = cells[1]
            if not re.search(r"[A-Za-z]{2}", name) or name.upper().startswith(
                ("TOTAL", "EQUIPE", "POURCENTAGE")
            ):
                continue
            lines.append(
                PlayerLine(
                    name=name,
                    minutes=_minutes(cells[_LNB_MINUTES_AT]),
                    reported_pir=_number(cells[-1]),
                )
            )
        if lines:
            box.teams[team] = lines
    return box


_ADAPTERS: list[tuple[re.Pattern[str], Callable[[str], BoxScore]]] = [
    (re.compile(r"fibalivestats|geniussports"), _fiba),
    (re.compile(r"crete-ibt\.com|ibt\.lazarus\.gr"), _crete),
    (re.compile(r"basketnews\.lt"), _basketnews_lt),
    (re.compile(r"segevstats\.com"), _segevstats),
    (re.compile(r"lnb\.info"), _lnb),
]


def supported(url: str | None) -> bool:
    """Whether a box-score link points at a source this module can read."""
    return bool(url) and any(pattern.search(url) for pattern, _ in _ADAPTERS)


def fetch(url: str) -> BoxScore | None:
    """Read one box score, or return ``None`` if the source cannot be read.

    A single unreachable or restyled source must not take down a whole
    collection run, so failures are logged and skipped.
    """
    for pattern, adapter in _ADAPTERS:
        if pattern.search(url):
            try:
                return adapter(url)
            except Exception as exc:  # noqa: BLE001 - one bad game, not a crash
                log.warning("could not read box score %s: %s", url, exc)
                return None
    return None
