"""The one rule every ranked list of the site follows.

A list sorts on the exact value, never on the value as shown: ``exact`` only drops float noise
(1.5 × 8.8 is 13.200000000000001), so two values the data makes equal are equal and nothing else
is. Entries exactly level share a rank, 1 plus the number of entries ahead of them, so after two
players level in 4th the next is 6th. A list cut at the top N keeps every entry ranked N or
better, so an entry level with the last one shown is shown too. Ties keep a fixed order inside a
shared rank (``then``) only so the page reads the same each time; it never changes a rank.
"""

from __future__ import annotations

from typing import Callable, Iterable, TypeVar

T = TypeVar("T")

#: Decimal places kept when comparing: far finer than any shown value, far coarser than float noise.
PLACES = 9


def exact(value: float) -> float:
    """``value`` without float noise, ``-0.0`` made ``0.0``."""
    return round(value, PLACES) + 0.0


def rank(value: float, values: Iterable[float], *, higher_first: bool = True) -> int:
    """The rank of ``value`` among ``values``: 1 plus the number strictly better than it."""
    own = exact(value)
    better = (lambda v: v > own) if higher_first else (lambda v: v < own)
    return 1 + sum(1 for v in values if better(exact(v)))


def _key(value: float | tuple[float, ...]) -> tuple[float, ...]:
    """A value, or a tuple of values compared in turn, without float noise."""
    return tuple(exact(v) for v in value) if isinstance(value, tuple) else (exact(value),)


def ranked(
    items: Iterable[T],
    value: Callable[[T], float | tuple[float, ...]],
    *,
    top: int | None = None,
    then: Callable[[T], tuple] = lambda item: (),
    higher_first: bool = True,
) -> list[tuple[int, T]]:
    """``items`` best first, each with its rank; with ``top``, only those ranked ``top`` or better.

    ``value`` may give a tuple, compared in turn, for a list ranked on two shown figures: entries
    are level only when every figure is."""
    sign = -1 if higher_first else 1
    ordered = sorted(items, key=lambda item: (*(sign * v for v in _key(value(item))), *then(item)))
    out: list[tuple[int, T]] = []
    for position, item in enumerate(ordered, start=1):
        level = out and _key(value(out[-1][1])) == _key(value(item))
        place = out[-1][0] if level else position
        if top is not None and place > top:
            break
        out.append((place, item))
    return out
