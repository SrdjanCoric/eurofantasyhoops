"""How a player does with and without each teammate on the court.

Worked out over the used games (see :mod:`elfantasy.playbyplay`) the player played for his current
club. "Together" is the time both were on the court; "without" is the time he was on and the
teammate was not, so a game the teammate missed counts fully as "without". Each of the player's
events falls on the side the teammate was on when it happened, in feed order.
"""

from __future__ import annotations

from dataclasses import dataclass

from .gamelog import Line
from .playbyplay import Counts, LeftOut, UsedGame, counts
from .site_status import _name_key

#: Per-40 numbers from fewer minutes than this on either side are noise.
MIN_MINUTES = 40


@dataclass(frozen=True)
class Per40:
    points: float
    rebounds: float
    assists: float
    pir: float


@dataclass(frozen=True)
class Teammate:
    player_code: str
    minutes_together: float
    together: Per40
    minutes_without: float
    without: Per40
    pir_change: float


@dataclass(frozen=True)
class OnOff:
    player_code: str
    #: Used games he played for his current club.
    games_used: int
    #: Left-out games of his current club in which he played.
    games_excluded: list[LeftOut]
    teammates: list[Teammate]


def _per40(total: Counts, minutes: float) -> Per40:
    rate = 40 / minutes
    return Per40(total.points * rate, total.rebounds * rate, total.assists * rate, total.pir * rate)


def on_off(
    player_code: str,
    club: str,
    teammates: dict[str, str],
    games: list[UsedGame | LeftOut],
    lines: list[Line],
) -> OnOff:
    """The player's row with each teammate.

    ``teammates`` is his club's current roster, player code to display name; anyone else gets no
    row. ``lines`` are the season's box-score lines: a game counts when his line there is for
    ``club`` with minutes above 0. Values are unrounded; rows with fewer than 40 minutes on either
    side are left out; rows run by minutes together, most first, then by name.
    """
    played = {line.game_code for line in lines
              if line.player_code == player_code and line.team_code == club and line.minutes > 0}
    used = [game for game in games if isinstance(game, UsedGame) and game.game_code in played]
    excluded = [game for game in games if isinstance(game, LeftOut) and game.game_code in played]
    stints = [stint for game in used for stint in game.stints if player_code in stint.on_court]
    plays = [play for game in used for play in game.plays if play.event.player_code == player_code]

    rows = []
    for mate, name in teammates.items():
        if mate == player_code:
            continue
        seconds = {True: 0, False: 0}
        totals = {True: Counts(), False: Counts()}
        for stint in stints:
            seconds[mate in stint.on_court] += stint.seconds
        for play in plays:
            side = mate in play.on_court
            totals[side] += counts(play.event)
        together, without = seconds[True] / 60, seconds[False] / 60
        if together < MIN_MINUTES or without < MIN_MINUTES:
            continue
        with_, apart = _per40(totals[True], together), _per40(totals[False], without)
        rows.append((name, Teammate(mate, together, with_, without, apart, with_.pir - apart.pir)))
    rows.sort(key=lambda row: (-row[1].minutes_together, _name_key(row[0]), row[1].player_code))
    return OnOff(player_code, len(used), excluded, [row for _, row in rows])
