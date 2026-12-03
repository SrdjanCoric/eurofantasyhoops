"""Fantasy scoring model.

EuroLeague Fantasy scores players on PIR (Performance Index Rating), the
league's own valuation:

    PIR = (points + rebounds + assists + steals + blocks + fouls drawn)
        - (missed field goals + missed free throws + turnovers + shots blocked
           against + fouls committed)

Because PIR is an official, per-game statistic served by the API, the model
does not need to rebuild it from components. It projects PIR directly as

    projected PIR = per-minute PIR x projected minutes x context x availability

Last season's EuroLeague numbers are the prior. Once the new season has
games, each player's numbers from them are blended in, weighted by how much
has been seen: a single round moves the prior, it does not replace it. A club
game the player sat out counts as zero minutes, because not being dressed is
the strongest rotation signal there is. Preseason friendlies are only a
fallback for players with no EuroLeague history, and only when asked for —
Round 1 of 2026-27 showed preseason-first projections picking worse than last
season's averages.

The team's chance of winning scales the result: winners put up more PIR than
losers in the same minutes.

with every factor kept separate so the output can explain itself.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Mapping

from . import config
from .models import Game, Injury, InjuryStatus, Player, PlayerStats, Projection
from .preseason import PreseasonLine

#: League-average PIR per minute, used to centre opponent adjustments.
LEAGUE_PIR_PER_MINUTE = 0.35


def _season_minutes(current: PlayerStats | None, club_games: int) -> float:
    """Average minutes over every game the club has played, absences as zero."""
    if club_games <= 0 or current is None:
        return 0.0
    return current.minutes * current.games_played / club_games


def project_minutes(
    stats: PlayerStats | None,
    injury: Injury | None,
    *,
    current: PlayerStats | None = None,
    club_games: int = 0,
    preseason: PreseasonLine | None = None,
    notes: list[str] | None = None,
) -> float:
    """Minutes the player is expected to be on court.

    The prior is last season's EuroLeague minutes; a player with few baseline
    games has an unreliable average, so it is shrunk toward the squad-filler
    assumption. Preseason minutes stand in only for a player with no baseline.
    Games from the current season are then blended in by how many the club has
    played.
    """
    notes = notes if notes is not None else []

    informed = True
    if stats is not None and stats.games_played > 0:
        if stats.games_played < config.MIN_GAMES_FOR_STABLE_MINUTES:
            # Shrink toward the default in proportion to how little we have seen.
            weight = stats.games_played / config.MIN_GAMES_FOR_STABLE_MINUTES
            minutes = weight * stats.minutes + (1 - weight) * config.UNKNOWN_PLAYER_MINUTES
            notes.append(f"only {stats.games_played:.0f} baseline games; minutes shrunk")
        else:
            minutes = stats.minutes
    elif preseason and preseason.games > 0 and preseason.minutes_total > 0:
        minutes = preseason.minutes
        notes.append(f"no EuroLeague baseline; preseason minutes over {preseason.games} games used")
    else:
        informed = False
        notes.append("no EuroLeague baseline; minutes assumed")
        minutes = config.UNKNOWN_PLAYER_MINUTES

    if club_games > 0:
        prior_games = config.MINUTES_PRIOR_GAMES if informed else config.WEAK_PRIOR_GAMES
        weight = club_games / (club_games + prior_games)
        season = _season_minutes(current, club_games)
        minutes = weight * season + (1 - weight) * minutes
        played = int(current.games_played) if current else 0
        notes.append(
            f"played {played} of {club_games} games this season "
            f"({season:.1f} min avg), weighted {weight:.0%}"
        )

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


def project_rate(
    stats: PlayerStats | None,
    *,
    current: PlayerStats | None = None,
    preseason: PreseasonLine | None = None,
    notes: list[str] | None = None,
) -> float:
    """PIR per minute on court.

    Last season's rate is the prior, preseason stands in for a player without
    one, and current-season minutes pull the rate toward what he is doing now in
    proportion to how many of them there are.
    """
    notes = notes if notes is not None else []

    informed = True
    if stats is not None and stats.minutes > 0:
        rate = stats.pir_per_minute
    elif preseason and preseason.games > 0 and preseason.minutes_total > 0:
        rate = preseason.pir_per_minute
        notes.append(f"no EuroLeague baseline; preseason PIR/minute over {preseason.games} games used")
    else:
        informed = False
        rate = LEAGUE_PIR_PER_MINUTE
        notes.append("PIR rate defaulted to league average")

    if current is not None and current.minutes > 0:
        seen = current.minutes * current.games_played
        prior = config.RATE_PRIOR_MINUTES if informed else config.WEAK_RATE_PRIOR_MINUTES
        weight = seen / (seen + prior)
        rate = weight * current.pir_per_minute + (1 - weight) * rate
        notes.append(
            f"this season {current.pir_per_minute:.3f} PIR/min over {seen:.0f} min, "
            f"weighted {weight:.0%}"
        )
    return rate


def win_factor(win_probability: float) -> float:
    """Lift for a likely winner, cut for a likely loser; 1.0 at even odds."""
    return 1.0 + config.WIN_PIR_WEIGHT * (win_probability - 0.5)


def season_win_factor(win_probability: float) -> float:
    """PIR multiplier from the chance of winning, as measured on 2025-26.

    The measured lift is in game points, win bonus included; the report adds
    the bonus itself (x (1 + 0.1 x win chance)), so it is divided out here.
    """
    points = config.WIN_POINTS_BASE + config.WIN_POINTS_SLOPE * win_probability
    return points / (1 + 0.1 * win_probability)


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


@dataclass(frozen=True)
class SeasonForm:
    """What this season alone says about a player.

    ``minutes`` is one entry per club game the player was in the squad for,
    oldest first (0 when sitting); ``available`` is the chance he dresses, from
    how often he was in the squad lately, injuries aside. ``prior_rate`` is
    last season's PIR per minute, when he has one.
    """

    minutes: tuple[float, ...]
    pir: float
    minutes_total: float
    position_rate: float
    available: float = 1.0
    prior_rate: float | None = None


def recent_minutes(minutes: tuple[float, ...], decay: float = config.RECENT_DECAY) -> float:
    """Average minutes, newest game weighted 1, each older one ``decay`` times less."""
    weights = [decay ** (len(minutes) - 1 - i) for i in range(len(minutes))]
    return sum(w * m for w, m in zip(weights, minutes)) / sum(weights)


def season_rate(form: SeasonForm) -> float:
    """This season's PIR per minute, pulled toward last season's rate or,
    without one, the position average."""
    if form.prior_rate is not None:
        k = config.SEASON_RATE_LAST_PRIOR_MINUTES
        return (form.pir + k * form.prior_rate) / (form.minutes_total + k)
    k = config.SEASON_RATE_PRIOR_MINUTES
    return (form.pir + k * form.position_rate) / (form.minutes_total + k)


def build_projection(
    player: Player,
    stats: PlayerStats | None,
    injury: Injury | None,
    game: Game,
    *,
    win_probability: float,
    defence: Mapping[str, float] | None = None,
    preseason: PreseasonLine | None = None,
    current: PlayerStats | None = None,
    club_games: int = 0,
    season: SeasonForm | None = None,
    extra_minutes: float = 0.0,
) -> Projection:
    """Project one player's PIR for one upcoming game.

    With ``season`` (this season's games), only this season counts: recent
    minutes x this season's rate, and the opponent is ignored — on 2025-26 the
    opponent's defence predicted nothing early on. Last season is used only
    for a player who has not appeared yet.
    """
    notes: list[str] = []
    is_home = game.is_home_for(player.team_code)
    opponent = game.opponent_of(player.team_code)

    measured = season is not None and bool(season.minutes)
    if measured:
        minutes = recent_minutes(season.minutes) * season.available + extra_minutes
        rate = season_rate(season)
        if extra_minutes:
            notes.append(f"+{extra_minutes:.0f} min: a regular at the position is out")
        notes.append(
            f"this season only: {recent_minutes(season.minutes):.1f} recent min"
            f" x {rate:.2f} PIR/min"
            + f", {season.available:.0%} chance he dresses"
        )
        status = injury.status if injury else InjuryStatus.UNKNOWN
        if status is InjuryStatus.OUT:
            minutes = 0.0
        elif status is InjuryStatus.DOUBTFUL:
            minutes *= 0.6
            notes.append("doubtful; minutes cut")
        elif status is InjuryStatus.EXPECTED:
            minutes *= 0.85
        opponent_adjustment = 1.0
    else:
        minutes = project_minutes(
            stats, injury, current=current, club_games=club_games,
            preseason=preseason, notes=notes,
        )
        rate = project_rate(stats, current=current, preseason=preseason, notes=notes)
        opponent_adjustment = opponent_factor(opponent, defence)
    availability = (injury.status if injury else InjuryStatus.UNKNOWN).play_probability
    raw_pir = rate * minutes
    if measured:
        # Home court is already inside the win chance.
        home_adjustment = 1.0
        winning = season_win_factor(win_probability)
    else:
        # Home courts in Europe are worth a real edge; PIR follows the scoring.
        home_adjustment = 1.03 if is_home else 0.97
        winning = win_factor(win_probability)
    projected = raw_pir * opponent_adjustment * home_adjustment * winning * availability

    drivers = {
        "projected_minutes": round(minutes, 1),
        "pir_per_minute": round(rate, 3),
        "base_pir": round(raw_pir, 2),
        "opponent_factor": round(opponent_adjustment, 3),
        "home_factor": home_adjustment,
        "win_factor": round(winning, 3),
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
        f"win {d['team_win_probability']:.0%} x{d['win_factor']:.3f}",
    ]
    if d["availability"] < 1.0:
        pieces.append(f"availability x{d['availability']:.2f}")
    return " | ".join(pieces)
