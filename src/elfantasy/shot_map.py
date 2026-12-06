"""``member/shots/<page slug>.json``: each player's shot map, points by situation and shot choice by zone.

One file per player page, because a season holds about 50,000 shots, too many for one shared file.
The files sit under ``member/`` apart from the public player files so they can be locked without
being reshaped. Every number comes from the shot records of :mod:`.shots`; free throws are not in
them.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Iterable

from .shot_zones import ShotZones
from .shots import Shot

#: The folder of per-player files, all checked by the one schema ``member/shots.schema.json``.
FOLDER = "member/shots/"
SCHEMA = "member/shots.schema.json"

#: The flagged situation rows in the page's order; each is named for the ``Shot`` flag that fills it.
FLAGS = ("fast_break", "second_chance", "off_turnover")


def _situations(made: list[Shot]) -> list[dict]:
    rows = {"half_court": [s for s in made if not any(getattr(s, flag) for flag in FLAGS)]}
    rows.update({flag: [s for s in made if getattr(s, flag)] for flag in FLAGS})
    return [
        {"situation": name, "baskets": len(baskets), "points": sum(3 if s.three else 2 for s in baskets)}
        for name, baskets in rows.items()
    ]


def _file(code: str, season: str, attempts: list[Shot], zones: ShotZones) -> dict:
    placed = [s for s in attempts if s.x is not None and s.y is not None]
    return {
        "code": code,
        "season": season,
        "shots": [{"x": int(s.x), "y": int(s.y), "made": s.made, "three": s.three} for s in placed],
        # Still his shots: the card counts them in its headline, though the map cannot draw them.
        "unplaced": [{"made": s.made, "three": s.three} for s in attempts if s.x is None or s.y is None],
        "situations": _situations([s for s in attempts if s.made]),
        "zones": zones.block(code),
    }


def build(players: list[dict], season: str, shots: Iterable[Shot]) -> dict[str, dict]:
    """One file per player of ``players.json``, keyed ``member/shots/<slug>.json``; ``shots`` is the
    season's attempts in the reader's order (oldest game first), which each file keeps."""
    shots = list(shots)
    zones = ShotZones(shots)
    by_player: dict[str, list[Shot]] = defaultdict(list)
    for shot in shots:
        by_player[shot.player_code].append(shot)
    return {
        f"{FOLDER}{p['slug']}.json": _file(p["code"], season, by_player.get(p["code"], []), zones) for p in players
    }
