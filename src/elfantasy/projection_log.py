"""Keep each round's projections as they stood before tip-off.

A projection is only worth trusting if it can be checked against what then
happened, and that needs the number the report actually showed — including
the injury report of the day, which cannot be rebuilt afterwards. Every report
run rewrites the entries for games that have not started yet; a game that has
tipped off is frozen, so the file ends up holding the last projection made
before each game.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from .models import Projection

DIR = Path(__file__).resolve().parents[2] / "data" / "projections"

#: The game's bonus for a win, as the report counts it.
WIN_BONUS = 0.1


def path_for(season: str, round_number: int, directory: Path | None = None) -> Path:
    return (directory or DIR) / f"{season}-R{round_number:02d}.json"


def _entry(projection: Projection, saved: str) -> dict:
    game = projection.game
    return {
        "name": projection.player.name,
        "club": projection.player.team_code,
        "opponent": projection.opponent_code,
        "game": game.game_code,
        "tip": game.date.isoformat() if game.date else None,
        "status": projection.status.value,
        "minutes": round(projection.projected_minutes, 1),
        "pir": round(projection.projected_pir, 2),
        "win": round(projection.win_probability, 3),
        "points": round(projection.projected_pir * (1 + WIN_BONUS * projection.win_probability), 2),
        "saved": saved,
    }


def record(
    projections: list[Projection],
    *,
    directory: Path | None = None,
    now: datetime | None = None,
) -> list[Path]:
    """Save the projections for games that have not tipped off yet.

    Entries already saved for a game that has started are left alone.
    """
    now = now or datetime.now(timezone.utc)
    saved = now.isoformat(timespec="seconds")
    by_round: dict[tuple[str, int], list[Projection]] = {}
    for projection in projections:
        game = projection.game
        if game.played or (game.date is not None and game.date <= now):
            continue
        by_round.setdefault((game.season, game.round_number), []).append(projection)

    written = []
    for (season, round_number), batch in sorted(by_round.items()):
        path = path_for(season, round_number, directory)
        log = (
            json.loads(path.read_text(encoding="utf-8"))
            if path.exists()
            else {"season": season, "round": round_number, "players": {}}
        )
        for projection in batch:
            log["players"][projection.player.code] = _entry(projection, saved)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(log, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        written.append(path)
    return written
