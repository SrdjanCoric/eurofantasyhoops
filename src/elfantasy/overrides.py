"""Corrections to the official roster feed.

The feed names whichever club last registered a player. Through the summer
window that lags reality by weeks: a player turns out for his new club in
friendlies while the feed still lists the old one, so his minutes land on a
squad he has left and his real squad shows him missing.

The feed is right often enough that it stays the default. Only moves an outside
source states plainly are corrected here, from ``data/roster-overrides.json``,
which records who says so and when — the claim is meant to be re-checkable, and
the entry deleted once the feed catches up.
"""

from __future__ import annotations

import json
import logging
from dataclasses import replace
from datetime import date
from pathlib import Path

from .models import Injury, InjuryStatus, Player
from .names import best_match, normalise

log = logging.getLogger(__name__)

_DATA = Path(__file__).resolve().parents[2] / "data"
PATH = _DATA / "roster-overrides.json"
POSITIONS = _DATA / "positions.json"
FANTASY = _DATA / "fantasy-positions.json"
INJURIES = _DATA / "injury-overrides.json"
GAME_INJURIES = _DATA / "game-injuries.json"
DEFENCE = _DATA / "defence-reputation.json"


def fantasy(path: Path | None = None) -> dict:
    """The fantasy game's own roster: positions, prices, and who it carries.

    The game's positions are the ones that constrain a lineup, so they outrank
    both the registration feed and any outside database. Its roster is also the
    fuller of the two while registration is still open — the feed had no Mike
    James, no Valanciunas, and four ASVEL players in mid-September.
    """
    path = path or FANTASY
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError) as error:
        log.warning("ignoring fantasy roster: %s", error)
        return {}


def injuries(path: Path | None = None, *, today: date | None = None) -> list[Injury]:
    """Hand-checked injuries the daily report does not carry, still in date."""
    path = path or INJURIES
    today = today or date.today()
    try:
        doc = json.loads(path.read_text())
    except (OSError, ValueError) as error:
        log.warning("ignoring injury overrides: %s", error)
        return []
    return manual_injuries(doc, today)


def manual_injuries(doc: dict, today: date) -> list[Injury]:
    """The entries of the manual injuries file whose ``until`` day has not passed."""
    return [
        Injury(
            player_name=row["player"],
            team_code=row["club"],
            # The site's game-time decision; the projections have no such status.
            status=InjuryStatus.DOUBTFUL if row["status"] == "gtd" else InjuryStatus(row["status"]),
            note=row.get("note", ""),
            round_label=row.get("round", ""),
            source="manual",
        )
        for row in doc.get("injuries", [])
        if date.fromisoformat(row["until"]) >= today
    ]


def game_injuries(path: Path | None = None) -> list[Injury]:
    """The fantasy game's own flags: out, or a chance of playing under 100%.

    Written by ``elfantasy prices`` for the round the game has priced. The
    game does not say why, so the note carries only the chance.
    """
    path = path or GAME_INJURIES
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return flag_injuries(data)


def flag_injuries(data: dict) -> list[Injury]:
    """The players of the fantasy game's flags file, as :func:`game_injuries` reads them."""
    label = f"Round {data.get('round', '')}"
    return [
        Injury(
            player_name=row["player"],
            team_code=row["club"],
            status=InjuryStatus.OUT if row["chance"] <= 0 else InjuryStatus.DOUBTFUL,
            note=f"Fantasy game: {row['chance']:.0%} chance of playing",
            round_label=label,
            source="game",
        )
        for row in data.get("players", [])
    ]


def defenders(path: Path | None = None) -> dict[tuple[str, str], dict]:
    """Players known as poor or as top defenders, keyed by club and normalised name.

    Reputation, not a statistic: each entry in ``data/defence-reputation.json``
    cites a scouting report, award or article that calls the player's defence
    a weakness (``weak``) or a strength (``strong``). The value carries which,
    and the short reason shown beside the name.
    """
    try:
        data = json.loads((path or DEFENCE).read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        log.warning("ignoring defence reputations: %s", error)
        return {}
    return {
        (row["club"], normalise(row["player"])): {"kind": kind, "note": row.get("note", "")}
        for kind in ("weak", "strong")
        for row in data.get(kind, [])
    }


def load(path: Path | None = None) -> list[dict]:
    """Read the recorded transfers, or nothing if the file is absent."""
    path = path or PATH
    try:
        return json.loads(path.read_text()).get("transfers", [])
    except (OSError, ValueError) as error:
        log.warning("ignoring roster overrides: %s", error)
        return []


def positions(path: Path | None = None) -> dict[str, list[str]]:
    """Positions checked against club rosters and player databases, keyed by the feed's spelling.

    They stand in where the fantasy game does not carry a player; the game's own
    position, joined by fantasy id in :func:`apply`, outranks them. The feed's
    own field is the last resort, since it allows one position per player and
    picks badly often enough to matter. It lists Davis Bertans, 210cm, as a guard.
    """
    checked: dict[str, list[str]] = {}
    try:
        entries = json.loads((path or POSITIONS).read_text()).get("players", [])
    except (OSError, ValueError) as error:
        log.warning("ignoring position corrections: %s", error)
        entries = []
    for entry in entries:
        if entry.get("player") and entry.get("positions"):
            checked[entry["player"]] = list(entry["positions"])
    return checked


def _roster_name(fantasy_name: str) -> str:
    """'M. James' -> 'JAMES, M.', matching the feed's own surname-first style."""
    initial, _, surname = fantasy_name.partition(". ")
    if not surname:
        return fantasy_name.upper()
    return f"{surname.upper()}, {initial.upper()}."


def placeholder_code(entry: dict) -> str | None:
    """The code of the placeholder :func:`supplement` makes from an unmatched row.

    ``None`` for a row it never makes one from: a head coach, a row with no
    club or name, or one pinned by hand to a roster player, who is already listed.
    """
    club, name = entry.get("our_club"), entry.get("name")
    if not club or not name or entry.get("position") == "Head Coach" or entry.get("player"):
        return None
    return f"FG-{club}-{_roster_name(name).split(',')[0]}"


def supplement(players: list[Player]) -> list[Player]:
    """Add the players the fantasy game carries that the feed has not listed.

    Registration runs late into September, so the feed's rosters are still
    filling: four ASVEL players, five at Barcelona. Those squads cannot be
    analysed at all, and their preseason box scores cannot be attributed,
    because the names to match against are simply absent. The fantasy game has
    the full squads, so it fills the gaps.

    These carry no player code from the feed, so they get one prefixed ``FG-``
    and are marked ``registered=False`` — they are real players, but the league
    has not published their registration yet.
    """
    data = fantasy()
    if not data:
        return players

    # Surnames are compared without suffixes: the feed's "WASHINGTON JR" is the
    # game's "T. Washington", not a second player.
    known = {(p.team_code, normalise(p.name.split(",")[0])) for p in players}
    added = []
    for entry in data.get("unmatched", []):
        code = placeholder_code(entry)
        if code is None:
            continue
        club, roster_name = entry["our_club"], _roster_name(entry["name"])
        if (club, normalise(roster_name.split(",")[0])) in known:
            continue
        # The game can list one player twice; add him once.
        known.add((club, normalise(roster_name.split(",")[0])))
        added.append(
            Player(
                code=code,
                name=roster_name,
                team_code=club,
                position=entry["position"],
                active=False,
            )
        )
    if added:
        log.info("%d players added from the fantasy roster", len(added))
    return players + added


def apply(players: list[Player], transfers: list[dict] | None = None) -> list[Player]:
    """Move players the feed has at the wrong club.

    A transfer only applies when the player is still found at the club it says
    he left — once the feed catches up, the entry stops doing anything, and it
    can be deleted at leisure rather than urgently.
    """
    from . import fantasy_join

    transfers = load() if transfers is None else transfers
    corrected = positions()
    game = fantasy_join.join(players)

    moved = []
    for player in players:
        # The game's position is the binding one, so it wins outright rather
        # than adding a second. Checked corrections are keyed on the feed's own
        # spelling, so a rename upstream shows up as one that stopped applying
        # rather than one that quietly attached to the wrong player.
        own = game[player.code].position
        listed = [own] if own else corrected.get(player.name)
        if listed:
            player = replace(
                player,
                position=listed[0],
                secondary=listed[1] if len(listed) > 1 else "",
            )
        moved.append(player)

    if not transfers:
        return moved
    for entry in transfers:
        name, source, destination = entry.get("player"), entry.get("from"), entry.get("to")
        if not (name and source and destination):
            continue
        at_source = [p for p in moved if p.team_code == source]
        player = best_match(name, at_source, key=lambda p: p.name)
        if player is None:
            continue
        log.info("override: %s moved from %s to %s", player.name, source, destination)
        moved[moved.index(player)] = replace(player, team_code=destination, active=True)
    return moved
