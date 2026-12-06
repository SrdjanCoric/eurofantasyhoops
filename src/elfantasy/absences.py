"""Which missed games were the player's own fault and which were not.

A missed game is a zero for a fantasy team, so a player's value counts it —
unless the player was injured or ill. The coach leaving a fit player out is
exactly the signal a manager needs; an ankle sprain is not.

The injury report only describes the coming round and drops old entries, so
every excused miss it explains is written to ``data/absences.json`` the first
time it is seen and kept from then on.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from .models import Injury

PATH = Path(__file__).resolve().parents[2] / "data" / "absences.json"

#: Words that mark an absence as the club's choice, not a medical one.
_CHOICE = re.compile(
    r"coach|not included|12-man|roster|out of the squad|debut|non-injury|not injur",
    re.IGNORECASE,
)

#: "Round 3", "Round 2-3", "Rounds 1-2", "Round 1 vs. Valencia".
_ROUNDS = re.compile(r"rounds?\s+(\d+)(?:\s*-\s*(\d+))?", re.IGNORECASE)

#: Report labels with no end: the absence covers every round so far, or, when the note names
#: rounds, every round from the first it names.
_OPEN = re.compile(r"indefinite|long-term|several weeks|season", re.IGNORECASE)


def is_medical(injury: Injury) -> bool:
    """Whether the report blames an injury or illness rather than a choice."""
    return not _CHOICE.search(f"{injury.note} {injury.round_label}")


def rounds_covered(injury: Injury, up_to: int) -> set[int]:
    """The rounds an entry says the player missed or will miss.

    Both the round column and the note count: "DNP in Rounds 1-2 (ankle)"
    filed under "Round 3" covers all three. An open label ("Indefinitely")
    covers the rounds from the first one the note names, and every round so
    far only when the note names none: "DNP in Round 15 (thumb injury)" says
    nothing about a game he missed in round 9.
    """
    rounds: set[int] = set()
    for text in (injury.round_label, injury.note):
        for start, end in _ROUNDS.findall(text):
            rounds.update(range(int(start), int(end or start) + 1))
    if _OPEN.search(injury.round_label):
        rounds.update(range(min(rounds, default=1), up_to + 1))
    return {r for r in rounds if r <= up_to}


def load(path: Path | None = None) -> dict[tuple[str, int], str]:
    """Excused misses recorded so far, keyed by player code and round."""
    path = path or PATH
    if not path.exists():
        return {}
    rows = json.loads(path.read_text(encoding="utf-8")).get("excused", [])
    return {(row["code"], int(row["round"])): row["reason"] for row in rows}


def save(excused: dict[tuple[str, int], str], names: dict[str, str], path: Path | None = None) -> None:
    path = path or PATH
    rows = [
        {"code": code, "player": names.get(code, ""), "round": rnd, "reason": reason}
        for (code, rnd), reason in sorted(excused.items(), key=lambda kv: (kv[0][1], names.get(kv[0][0], "")))
    ]
    body = {
        "_comment": [
            "Games a player missed through injury or illness, so they do not",
            "count against the player's points per game. Written by every",
            "refresh from the injury report; entries are never removed.",
        ],
        "excused": rows,
    }
    text = json.dumps(body, indent=2, ensure_ascii=False) + "\n"
    if not path.exists() or path.read_text(encoding="utf-8") != text:
        path.write_text(text, encoding="utf-8")


def update(
    known: dict[tuple[str, int], str],
    missed: set[tuple[str, int]],
    reports: dict[str, Injury],
    up_to: int,
) -> dict[tuple[str, int], str]:
    """Add every miss the current report explains medically.

    ``missed`` holds (player code, round) for each club game the player did
    not play; ``reports`` is the injury entry per player code.
    """
    out = dict(known)
    for code, rnd in missed:
        injury = reports.get(code)
        if injury is None or (code, rnd) in out or not is_medical(injury):
            continue
        if rnd in rounds_covered(injury, up_to):
            out[(code, rnd)] = injury.note or injury.round_label or "injured"
    return out
