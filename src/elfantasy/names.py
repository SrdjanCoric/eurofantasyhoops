"""Matching player names across sources.

The official API writes ``SURNAME, FIRST``; BasketNews writes ``First Surname``
with inconsistent spacing and occasional accents. Both are normalised to a
sorted set of ASCII name parts, which survives word order, punctuation and
double-barrelled surnames.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Iterable, TypeVar

T = TypeVar("T")

_SUFFIXES = {"jr", "sr", "ii", "iii", "iv"}


def normalise(name: str) -> frozenset[str]:
    """Reduce a name to its distinctive lowercase ASCII parts."""
    decomposed = unicodedata.normalize("NFKD", name)
    ascii_only = "".join(c for c in decomposed if not unicodedata.combining(c))
    parts = re.findall(r"[a-z]+", ascii_only.lower())
    return frozenset(p for p in parts if len(p) > 1 and p not in _SUFFIXES)


def similarity(left: str, right: str) -> float:
    """Overlap of two names' parts, in ``[0, 1]``."""
    a, b = normalise(left), normalise(right)
    if not a or not b:
        return 0.0
    return len(a & b) / min(len(a), len(b))


#: A name part must be at least this long to identify someone on its own.
_DISTINCTIVE = 4


def best_match(
    name: str,
    candidates: Iterable[T],
    key,
    *,
    threshold: float = 0.6,
    on_unique_part: bool = False,
) -> T | None:
    """Pick the candidate whose name best matches ``name``.

    Returns ``None`` rather than a weak guess when nothing clears ``threshold``;
    a wrong injury attached to the wrong player is worse than a missing one.

    ``on_unique_part`` adds a narrow fallback for players recorded under a
    different given name — box scores list Maozinha Pereira as "Joao PEREIRA",
    which shares only a surname and so scores 0.5. The fallback accepts a
    single shared part, but only when it is long enough to identify someone and
    only when exactly one candidate shares anything at all. Use it only within
    a pool already narrowed to one club, where that is nearly always decisive.
    """
    candidates = list(candidates)
    best, best_score = None, 0.0
    for candidate in candidates:
        score = similarity(name, key(candidate))
        if score > best_score:
            best, best_score = candidate, score
    if best_score >= threshold:
        return best

    if not on_unique_part:
        return None

    parts = normalise(name)
    shared = [
        candidate
        for candidate in candidates
        if any(
            part in normalise(key(candidate))
            for part in parts
            if len(part) >= _DISTINCTIVE
        )
    ]
    return shared[0] if len(shared) == 1 else None
