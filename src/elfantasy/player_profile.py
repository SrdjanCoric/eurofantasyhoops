"""``players/<slug>.json``: one file per player in ``players.json``, as named blocks for his page.

This module writes the ``profile`` block: what the header band and trading card show beyond the
name, club, position and shirt number ``players.json`` already holds. Season numbers are taken
from his ``all-players.json`` row, so both pages show one computation; a player with no row has
played no game, so 0 games and ``null`` averages. A bio value the league feed does not give is
``null``, never 0.
"""

from __future__ import annotations

from .fantasy_join import FantasyValues
from .models import Player

#: The all-players.json numbers the profile repeats, under the same names.
_SEASON = ("pir", "points", "rebounds", "assists", "minutes")


def _first_names(name: str, surname: str) -> str | None:
    """The display name without the surname at its end; ``None`` when nothing is left."""
    rest = name[: -len(surname)] if name.endswith(surname) else name
    return rest.strip() or None


def _profile(player: dict, bio: Player | None, row: dict | None, values: FantasyValues) -> dict:
    return {
        "first_names": _first_names(player["name"], player["surname"]),
        "surname": player["surname"],
        "age": bio.age if bio else None,
        "height_cm": (bio.height or None) if bio else None,
        "weight_kg": (bio.weight or None) if bio else None,
        "country": bio.country_name if bio else None,
        "games": row["games"] if row else 0,
        **{key: row[key] if row else None for key in _SEASON},
        "credits": values.price,
    }


def build(roster: list[Player], players: list[dict], all_players: dict,
          fantasy: dict[str, FantasyValues], blocks: dict[str, dict]) -> dict[str, dict]:
    """The per-player files, as ``"players/<slug>.json" -> content``, in ``players`` order.

    ``roster`` is the league feed's players (bio values), ``players`` the list of
    ``players.json``, ``all_players`` the content of ``all-players.json`` and ``fantasy`` each
    player's fantasy values by league code. ``blocks`` holds each player's other blocks by league
    code, written after the profile in their order.
    """
    bios = {p.code: p for p in roster}
    rows = {r["code"]: r for r in all_players["players"]}
    return {
        f"players/{p['slug']}.json": {
            "code": p["code"],
            "profile": _profile(p, bios.get(p["code"]), rows.get(p["code"]), fantasy.get(p["code"], FantasyValues())),
            **blocks[p["code"]],
        }
        for p in players
    }
