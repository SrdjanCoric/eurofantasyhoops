"""Position-by-position previews of a fixture.

A fantasy lineup is filled by position, so the useful question before a round
is not "who is good" but "who is good against what he is about to face". This
module lines both squads up by position and says where each club's strength
meets the other's weakness.

The comparison runs on either basis the state can offer: the season's own
games, or preseason friendlies. Which one is the caller's choice.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .analyze import LeagueState
from .models import Game, InjuryStatus, Player

#: Positions in the order a lineup is filled.
POSITIONS = ("Guard", "Forward", "Center")

#: How many players at a position decide the group's strength. A club plays
#: roughly this many meaningful minutes per position in a game; counting the
#: whole squad would let a deep bench outweigh a better starting five.
DEPTH = {"Guard": 3, "Forward": 3, "Center": 2}

#: A PIR-per-game gap under this is not worth calling an edge — preseason
#: samples are two or three games long, and a point of PIR is inside the noise.
MEANINGFUL = 2.0


@dataclass
class PlayerForm:
    """One player's current form, ready to line up against an opponent."""

    name: str
    club: str
    position: str
    games: int
    minutes: float
    pir: float
    status: str
    available: bool
    price: float | None = None
    note: str = ""
    #: The league player code, which fantasy values are keyed by.
    code: str = ""

    @property
    def pir_per_minute(self) -> float:
        return self.pir / self.minutes if self.minutes else 0.0


@dataclass
class PositionMatchup:
    """Both clubs' players at one position, strongest first."""

    position: str
    home: list[PlayerForm] = field(default_factory=list)
    away: list[PlayerForm] = field(default_factory=list)

    def strength(self, side: list[PlayerForm]) -> float:
        """Combined PIR of the players who will actually take the minutes."""
        playing = [p for p in side if p.available]
        return sum(p.pir for p in playing[: DEPTH[self.position]])

    @property
    def home_strength(self) -> float:
        return self.strength(self.home)

    @property
    def away_strength(self) -> float:
        return self.strength(self.away)

    def measured(self, side: list[PlayerForm]) -> int:
        """How many of the players who decide this position have any form."""
        playing = [p for p in side if p.available]
        return sum(1 for p in playing[: DEPTH[self.position]] if p.games)

    @property
    def complete(self) -> bool:
        """Whether both sides have enough form for the comparison to mean much.

        A club whose friendlies nobody published is not weak, it is unmeasured —
        and scoring its players as zero would invent an edge out of a gap in the
        data. One measured player short of the depth is tolerable; two is not.
        """
        needed = DEPTH[self.position] - 1
        return self.measured(self.home) >= needed and self.measured(self.away) >= needed

    @property
    def edge(self) -> str:
        """Which club is stronger here, or ``""`` when there is no saying."""
        if not self.complete:
            return ""
        gap = self.home_strength - self.away_strength
        if abs(gap) < MEANINGFUL:
            return ""
        return "home" if gap > 0 else "away"

    @property
    def gap(self) -> float:
        return abs(self.home_strength - self.away_strength)

    def unanswered(self) -> PlayerForm | None:
        """The player whose form most outruns anyone facing him.

        This is the one worth starting: not simply the best player in the
        fixture, but the one whose opposite numbers have nobody close.
        """
        if not self.complete:
            return None
        best = None
        for side, other in ((self.home, self.away), (self.away, self.home)):
            playing = [p for p in side if p.available and p.games]
            rivals = [p for p in other if p.available and p.games]
            if not playing or not rivals:
                continue
            top, against = playing[0], rivals[0].pir
            margin = top.pir - against
            if margin >= MEANINGFUL and (best is None or margin > best[0]):
                best = (margin, top)
        return best[1] if best else None


@dataclass
class Preview:
    """One fixture, previewed position by position."""

    game: Game
    home: str
    away: str
    home_name: str
    away_name: str
    win_probability: float
    positions: list[PositionMatchup] = field(default_factory=list)

    @property
    def dominators(self) -> list[PlayerForm]:
        """Players with no answer at their position, best margin first."""
        found = [m.unanswered() for m in self.positions]
        return [p for p in found if p is not None]


def _numbers(state: LeagueState, player: Player, basis: str) -> tuple[int, float, float]:
    """Games, minutes and PIR per game on the chosen basis."""
    if basis == "season":
        line = state.current_for(player)
        if line is None or not line.games_played:
            return 0, 0.0, 0.0
        return int(line.games_played), line.minutes, line.pir
    line = state.preseason_for(player)
    if line is None or not line.games:
        return 0, 0.0, 0.0
    return line.games, line.minutes, line.pir


def _form_of(state: LeagueState, player: Player, basis: str) -> PlayerForm:
    injury = state.injury_for(player)
    status = injury.status if injury else InjuryStatus.AVAILABLE
    games, minutes, pir = _numbers(state, player, basis)
    return PlayerForm(
        code=player.code,
        name=player.name,
        club=player.team_code,
        position=player.position,
        games=games,
        minutes=minutes,
        pir=pir,
        status=status.value,
        available=status.play_probability > 0,
        note=injury.note if injury else "",
    )


def _squad(state: LeagueState, club: str, position: str, basis: str) -> list[PlayerForm]:
    forms = [
        _form_of(state, player, basis)
        for player in state.roster(club)
        if position in player.positions
    ]
    # Unavailable players stay in the list — knowing a club's best centre is
    # out is the point — but they sort below everyone who can play.
    forms.sort(key=lambda f: (f.available, f.pir), reverse=True)
    return forms


def preview(state: LeagueState, game: Game, basis: str | None = None) -> Preview:
    """Line both squads up position by position for one fixture."""
    basis = basis or state.basis
    from . import ratings

    home = state.team(game.home_code)
    away = state.team(game.away_code)
    return Preview(
        game=game,
        home=game.home_code,
        away=game.away_code,
        home_name=home.name if home else game.home_code,
        away_name=away.name if away else game.away_code,
        win_probability=ratings.win_probability(
            state.elo, game.home_code, game.away_code,
            for_team=game.home_code,
            form=state.form if basis == "preseason" else None,
        ),
        positions=[
            PositionMatchup(
                position=position,
                home=_squad(state, game.home_code, position, basis),
                away=_squad(state, game.away_code, position, basis),
            )
            for position in POSITIONS
        ],
    )


def round_preview(
    state: LeagueState, round_number: int | None = None, *, basis: str | None = None
) -> list[Preview]:
    """Preview every fixture in a round, defaulting to the next one."""
    upcoming = state.upcoming()
    if not upcoming:
        return []
    wanted = round_number or upcoming[0].round_number
    return [preview(state, game, basis) for game in upcoming if game.round_number == wanted]
