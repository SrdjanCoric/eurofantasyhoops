"""Fantasy scoring model.

EuroLeague Fantasy scores players on PIR (Performance Index Rating), the
league's own valuation:

    PIR = (points + rebounds + assists + steals + blocks + fouls drawn)
        - (missed field goals + missed free throws + turnovers + shots blocked
           against + fouls committed)

Because PIR is an official, per-game statistic served by the API, the model
does not need to rebuild it from components. It projects PIR directly as

    projected PIR = per-minute PIR x projected minutes x context x availability

Before the competition starts, a readable preseason average is the primary
player signal. The previous EuroLeague season remains the fallback for players
without a usable preseason line.

with every factor kept separate so the output can explain itself.
"""

from __future__ import annotations

from typing import Mapping

from . import config
from .models import Game, Injury, InjuryStatus, Player, PlayerStats, Projection
from .preseason import PreseasonLine

#: League-average PIR per minute, used to centre opponent adjustments.
LEAGUE_PIR_PER_MINUTE = 0.35


def project_minutes(
    stats: PlayerStats | None,
    injury: Injury | None,
    *,
    preseason: PreseasonLine | None = None,
    notes: list[str] | None = None,
) -> float:
    """Minutes the player is expected to be on court.

    Readable preseason minutes take priority because they describe the current
    rotation. Otherwise, baseline minutes come from completed EuroLeague
    games. A player with few baseline games has an unreliable average, so their
    minutes are shrunk toward the squad-filler assumption rather than trusted
    outright.
    """
    notes = notes if notes is not None else []

    if preseason and preseason.games > 0 and preseason.minutes_total > 0:
        minutes = preseason.minutes
        notes.append(f"preseason average minutes over {preseason.games} games used")
    elif stats is None or stats.games_played <= 0:
        notes.append("no EuroLeague baseline; minutes assumed")
        minutes = config.UNKNOWN_PLAYER_MINUTES
    elif stats.games_played < config.MIN_GAMES_FOR_STABLE_MINUTES:
        # Shrink toward the default in proportion to how little we have seen.
        weight = stats.games_played / config.MIN_GAMES_FOR_STABLE_MINUTES
        minutes = weight * stats.minutes + (1 - weight) * config.UNKNOWN_PLAYER_MINUTES
        notes.append(f"only {stats.games_played:.0f} baseline games; minutes shrunk")
    else:
        minutes = stats.minutes

    status = injury.status if injury else InjuryStatus.UNKNOWN
    if status is InjuryStatus.OUT:
        return 0.0
    if status is InjuryStatus.DOUBTFUL:
        notes.append("doubtful; minutes cut for likely restricted role")
        minutes *= 0.6
    elif status is InjuryStatus.EXPECTED:
        notes.append("returning from injury; minutes eased in")
        minutes *= 0.85

    return max(0.0, minutes)


def opponent_factor(
    opponent_code: str, defence: Mapping[str, float] | None
) -> float:
    """How much the opponent inflates or suppresses production.

    ``defence`` maps a club code to the points it concedes per game. A club
    conceding more than average lifts the factor above 1.0. Clamped so a single
    extreme defensive season cannot swing a projection wildly.
    """
    if not defence:
        return 1.0
    conceded = defence.get(opponent_code)
    if not conceded:
        return 1.0
    league_average = sum(defence.values()) / len(defence)
    if league_average <= 0:
        return 1.0
    return max(0.85, min(1.15, conceded / league_average))


def build_projection(
    player: Player,
    stats: PlayerStats | None,
    injury: Injury | None,
    game: Game,
    *,
    win_probability: float,
    defence: Mapping[str, float] | None = None,
    preseason: PreseasonLine | None = None,
) -> Projection:
    """Project one player's PIR for one upcoming game."""
    notes: list[str] = []
    is_home = game.is_home_for(player.team_code)
    opponent = game.opponent_of(player.team_code)

    minutes = project_minutes(stats, injury, preseason=preseason, notes=notes)
    using_preseason = bool(
        preseason and preseason.games > 0 and preseason.minutes_total > 0
    )
    if using_preseason:
        rate = preseason.pir_per_minute
        notes.append(f"preseason PIR/minute over {preseason.games} games used")
    else:
        rate = stats.pir_per_minute if stats and stats.minutes > 0 else LEAGUE_PIR_PER_MINUTE
    if not using_preseason and (stats is None or stats.games_played <= 0):
        notes.append("PIR rate defaulted to league average")

    opponent_adjustment = opponent_factor(opponent, defence)
    # Home courts in Europe are worth a real edge; PIR follows the scoring.
    home_adjustment = 1.03 if is_home else 0.97
    availability = (injury.status if injury else InjuryStatus.UNKNOWN).play_probability

    raw_pir = rate * minutes
    projected = raw_pir * opponent_adjustment * home_adjustment * availability

    drivers = {
        "projected_minutes": round(minutes, 1),
        "pir_per_minute": round(rate, 3),
        "base_pir": round(raw_pir, 2),
        "opponent_factor": round(opponent_adjustment, 3),
        "home_factor": home_adjustment,
        "availability": round(availability, 2),
        "team_win_probability": round(win_probability, 3),
    }

    return Projection(
        player=player,
        stats=stats,
        injury=injury,
        game=game,
        opponent_code=opponent,
        is_home=is_home,
        projected_minutes=round(minutes, 1),
        projected_pir=round(projected, 2),
        win_probability=win_probability,
        drivers=drivers,
        notes=notes,
    )


def explain(projection: Projection) -> str:
    """One-line justification of a projected score."""
    d = projection.drivers
    pieces = [
        f"{d['pir_per_minute']:.3f} PIR/min x {d['projected_minutes']:.1f} min"
        f" = {d['base_pir']:.2f}",
        f"opponent x{d['opponent_factor']:.3f}",
        f"{'home' if projection.is_home else 'away'} x{d['home_factor']:.2f}",
    ]
    if d["availability"] < 1.0:
        pieces.append(f"availability x{d['availability']:.2f}")
    return " | ".join(pieces)
