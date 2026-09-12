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


def best_match(
    name: str, candidates: Iterable[T], key, *, threshold: float = 0.6
) -> T | None:
    """Pick the candidate whose name best matches ``name``.

    Returns ``None`` rather than a weak guess when nothing clears ``threshold``;
    a wrong injury attached to the wrong player is worse than a missing one.
    """
    best, best_score = None, 0.0
    for candidate in candidates:
        score = similarity(name, key(candidate))
        if score > best_score:
            best, best_score = candidate, score
    return best if best_score >= threshold else None
