"""The ``price`` block of ``players/<slug>.json``: his price at the start of each round.

Prices come from ``data/price-history.json`` through his fantasy id (the ``price_log`` of
:class:`.fantasy_join.FantasyValues`); nothing is asked of the fantasy game. A priced round is a
history round with a price for his id. The chart is the last 12 history rounds, none earlier than
his first priced round; a charted round with no price for him is a gap. A round's move compares
his price with his previous priced round, wherever that is, and his first priced round is
``same``.
"""

from __future__ import annotations

from .fantasy_join import FantasyValues

#: History rounds the chart shows, the latest ones.
CHARTED = 12

EMPTY = {"current": None, "season_change": None, "highest": None, "lowest": None, "rounds": []}


def _move(now: float, before: float | None) -> str:
    if before is None or now == before:
        return "same"
    return "rose" if now > before else "fell"


def block(values: FantasyValues, history_rounds: list[int]) -> dict:
    """His price block; ``history_rounds`` is every round of the history file, in order."""
    log = values.price_log
    if not log:
        return dict(EMPTY)
    first = min(log)
    current = log.get(history_rounds[-1])
    charted = [r for r in history_rounds if r >= first][-CHARTED:]
    rounds = []
    for r in charted:
        price = log.get(r)
        before = max((p for p in log if p < r), default=None)
        rounds.append({
            "round": r,
            "price": price,
            "move": None if price is None else _move(price, None if before is None else log[before]),
        })
    shown = [r["price"] for r in rounds if r["price"] is not None]
    return {
        "current": current,
        "season_change": None if current is None else current - log[first],
        "highest": max(shown, default=None),
        "lowest": min(shown, default=None),
        "rounds": rounds,
    }
