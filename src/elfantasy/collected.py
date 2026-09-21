"""Box scores collected by hand into version-controlled JSON.

Most preseason friendlies publish their box score as a screenshot, a PDF or
nothing at all, so :mod:`elfantasy.boxscores` cannot reach them. Those games are
transcribed once into ``data/preseason/`` and read back here, which keeps the
numbers under review in git rather than re-derived from an image on every run.

Each file records the source URL and how it was found, so the same route can be
walked again when the next round of fixtures is played. ``data/preseason/SCHEMA.md``
is the contract; ``sources-<CLUB>.json`` files carry the per-club source registry
and are documentation, not data, so they are skipped here.
"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from .boxscores import PlayerLine

log = logging.getLogger(__name__)

#: Checked in beside the source tree, two levels up from this package.
DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "preseason"

_MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11,
    "december": 12,
}

_FIELDS = {
    "minutes": "minutes",
    "points": "points",
    "rebounds": "rebounds",
    "assists": "assists",
    "steals": "steals",
    "blocks": "blocks",
    "turnovers": "turnovers",
    "fouls_drawn": "fouls_drawn",
    "fouls_committed": "fouls_committed",
    "blocks_against": "blocks_against",
    "fg_made": "field_goals_made",
    "fg_attempted": "field_goals_attempted",
    "ft_made": "free_throws_made",
    "ft_attempted": "free_throws_attempted",
}


@dataclass
class CollectedGame:
    """One transcribed friendly, for one club."""

    club: str
    opponent: str
    #: ISO date, or ``""`` when the file did not record one.
    date: str
    score: int | None
    source: str
    found_via: str
    lines: list[PlayerLine]
    path: Path

    @property
    def label(self) -> str:
        return f"{self.opponent} ({self.date})" if self.date else self.opponent


def parse_date(label: str, year: int = 2026) -> str:
    """Turn a tracker date label into an ISO date, or ``""`` if it has none.

    Labels arrive as ``September 4``, ``September 4, 17:30 CET`` or
    ``September 12-13``; the first day named is the one we key on.
    """
    match = re.search(r"([A-Za-z]+)\s+(\d{1,2})", label or "")
    if not match:
        return ""
    month = _MONTHS.get(match.group(1).lower())
    if month is None:
        return ""
    return date(year, month, int(match.group(2))).isoformat()


def _line(entry: dict) -> PlayerLine:
    values = {
        attribute: float(entry[key])
        for key, attribute in _FIELDS.items()
        if entry.get(key) is not None
    }
    pir = entry.get("pir")
    return PlayerLine(
        name=entry.get("name", ""),
        reported_pir=float(pir) if pir is not None else None,
        **values,
    )


def _read(path: Path) -> CollectedGame | None:
    try:
        data = json.loads(path.read_text())
    except (OSError, ValueError) as error:
        log.warning("skipping %s: %s", path.name, error)
        return None

    if data.get("verified") is False:
        # The collector could not make the points add up. Its own judgement
        # stands: a box score that disagrees with the scoreboard is not a record
        # of the game, and half of one is worse than none.
        log.warning("skipping %s: marked unverified by its collector", path.name)
        return None

    lines = [_line(entry) for entry in data.get("lines", []) if entry.get("name")]
    if not lines:
        log.warning("skipping %s: no player lines", path.name)
        return None

    score = data.get("score") or [None, None]
    return CollectedGame(
        club=data.get("club", ""),
        opponent=data.get("opponent", ""),
        date=data.get("date", ""),
        score=score[0],
        source=data.get("source", ""),
        found_via=data.get("found_via", ""),
        lines=lines,
        path=path,
    )


def load(directory: Path | None = None) -> dict[str, list[CollectedGame]]:
    """Read every collected box score, grouped by club code."""
    directory = directory or DATA_DIR
    if not directory.is_dir():
        return {}

    games: dict[str, list[CollectedGame]] = {}
    for path in sorted(directory.glob("*.json")):
        if path.name.startswith("sources-"):
            continue
        game = _read(path)
        if game and game.club:
            games.setdefault(game.club, []).append(game)
    return games
