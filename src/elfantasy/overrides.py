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
        rows = json.loads(path.read_text()).get("injuries", [])
    except (OSError, ValueError) as error:
        log.warning("ignoring injury overrides: %s", error)
        return []
    return [
        Injury(
            player_name=row["player"],
            team_code=row["club"],
            status=InjuryStatus(row["status"]),
            note=row.get("note", ""),
            round_label=row.get("round", ""),
            source="manual",
        )
        for row in rows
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


def positions(path: Path | None = None, roster: list[Player] | None = None) -> dict[str, list[str]]:
    """Checked positions in order, keyed by the feed's spelling of the name.

    Two layers, in order of authority. The fantasy game's own assignment comes
    first: it is what a lineup is actually built against. Where the game does
    not carry a player, the cross-check against club rosters and player
    databases stands in — the feed's own field is the last resort, since it
    allows one position per player and picks badly often enough to matter. It
    lists Davis Bertans, 210cm, as a guard.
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

    data = fantasy()
    for entry in data.get("players", []):
        if entry.get("player") and entry.get("position"):
            # One position, and it is the binding one — a second from a looser
            # source would only blur what the game actually allows.
            checked[entry["player"]] = [entry["position"]]
    for name, entry in _resolved(data, roster).items():
        if entry.get("position"):
            checked[name] = [entry["position"]]
    return checked


def prices(path: Path | None = None, roster: list[Player] | None = None) -> dict[str, float]:
    """What the fantasy game charges for each player, keyed by roster name.

    Rows the snapshot could not match when it was taken are matched again here
    against ``roster``, which by now may well list the player — the feed had no
    Valanciunas on 12 September and does on the 20th.
    """
    return _column("price", path, roster)


def points(path: Path | None = None, roster: list[Player] | None = None) -> dict[str, float]:
    """The fantasy game's own points per game so far, keyed by roster name."""
    return _column("points", path, roster)


def owned(path: Path | None = None, roster: list[Player] | None = None) -> dict[str, float]:
    """Percent of the game's teams that have each player, keyed by roster name."""
    return _column("owned", path, roster)


def price_log(path: Path | None = None, roster: list[Player] | None = None) -> dict[str, dict[int, float]]:
    """Each player's price at the start of every round, keyed by roster name.

    The history file is keyed by the game's own player id, so only players
    whose id the last price refresh recorded are here.
    """
    from . import prices

    if not prices.HISTORY.exists():
        return {}
    history = json.loads(prices.HISTORY.read_text(encoding="utf-8"))
    out: dict[str, dict[int, float]] = {}
    for name, raw in _column("id", path, roster).items():
        key = str(int(raw))
        log = {int(number): row[key] for number, row in history.items() if key in row}
        if log:
            out[name] = dict(sorted(log.items()))
    return out


def _column(key: str, path: Path | None, roster: list[Player] | None) -> dict[str, float]:
    """One numeric field of the fantasy file, keyed by roster name."""
    data = fantasy(path)
    values = {
        entry["player"]: float(entry[key])
        for entry in data.get("players", [])
        if entry.get("player") and entry.get(key) is not None
    }
    for name, entry in _resolved(data, roster).items():
        if entry.get(key) is not None and name not in values:
            values[name] = float(entry[key])
    return values


def _resolved(data: dict, roster: list[Player] | None) -> dict[str, dict]:
    """The snapshot's unmatched rows, keyed by the roster name each one is.

    A row is ``M. James`` at a club; it is the roster player at that club whose
    surname is the row's and whose given name starts with its initial. The
    ``FG-`` placeholders :func:`supplement` makes are named from the row itself,
    so they resolve too. Anything ambiguous stays unmatched.
    """
    resolved: dict[str, dict] = {}
    for entry in data.get("unmatched", []):
        club, name = entry.get("our_club"), entry.get("name")
        if not club or not name or entry.get("position") == "Head Coach":
            continue
        if entry.get("player"):
            # Spelled differently by the game and the feed ("O. Nkamboua" for
            # Nkamhoua), so the roster name was pinned by hand in the file.
            resolved[entry["player"]] = entry
            continue
        initial, _, surname = name.partition(". ")
        if not surname:
            continue
        wanted = normalise(surname)
        hits = [
            p for p in roster or []
            if p.team_code == club
            and wanted
            and wanted <= normalise(p.name.split(",")[0])
            and p.name.partition(",")[2].strip()[:1].upper() == initial[:1].upper()
        ]
        if len(hits) == 1:
            resolved[hits[0].name] = entry
        resolved.setdefault(_roster_name(name), entry)
    return resolved


def _roster_name(fantasy_name: str) -> str:
    """'M. James' -> 'JAMES, M.', matching the feed's own surname-first style."""
    initial, _, surname = fantasy_name.partition(". ")
    if not surname:
        return fantasy_name.upper()
    return f"{surname.upper()}, {initial.upper()}."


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
        club, name = entry.get("our_club"), entry.get("name")
        if not club or not name or entry.get("position") == "Head Coach":
            continue
        if entry.get("player"):
            continue  # pinned by hand to a roster player, so already listed
        roster_name = _roster_name(name)
        if (club, normalise(roster_name.split(",")[0])) in known:
            continue
        # The game can list one player twice; add him once.
        known.add((club, normalise(roster_name.split(",")[0])))
        added.append(
            Player(
                code=f"FG-{club}-{roster_name.split(',')[0]}",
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
    transfers = load() if transfers is None else transfers
    corrected = positions(roster=players)

    moved = []
    for player in players:
        # Corrections are keyed on the feed's own spelling, so a rename upstream
        # shows up as one that stopped applying rather than one that quietly
        # attached to the wrong player.
        listed = corrected.get(player.name)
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
