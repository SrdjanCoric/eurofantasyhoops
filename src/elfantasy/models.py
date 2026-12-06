"""Domain types shared across the collectors and the analyser."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from enum import Enum


class InjuryStatus(str, Enum):
    """Availability of a player for the next game.

    Ordered from most to least available. ``UNKNOWN`` means no source reported
    the player, which for a healthy player is the normal case.
    """

    AVAILABLE = "available"
    EXPECTED = "expected"
    DOUBTFUL = "doubtful"
    OUT = "out"
    UNKNOWN = "unknown"

    @property
    def play_probability(self) -> float:
        """Probability the player appears in the next game."""
        return {
            InjuryStatus.AVAILABLE: 1.0,
            InjuryStatus.UNKNOWN: 1.0,
            InjuryStatus.EXPECTED: 0.85,
            InjuryStatus.DOUBTFUL: 0.4,
            InjuryStatus.OUT: 0.0,
        }[self]


@dataclass(frozen=True)
class Venue:
    name: str
    #: Seats; ``None`` when the feed gives none or 0.
    capacity: int | None = None


@dataclass(frozen=True)
class Team:
    code: str
    name: str
    alias: str
    country: str
    #: Web address of the crest image; ``None`` when the feed has none.
    crest: str | None = None
    #: Where the club plays at home; ``None`` when not known.
    venue: Venue | None = None
    #: The clubs feed's own city and venue code, as written there; ``None`` when it gives none.
    #: The venue code is a base code the schedule may extend with digits (``AVB1`` for ``AVB11``).
    city: str | None = None
    venue_code: str | None = None
    #: The club's website as the clubs feed writes it; ``None`` when it gives none.
    website: str | None = None


@dataclass
class Player:
    code: str
    name: str
    team_code: str
    #: The primary position — what the player is picked as.
    position: str
    dorsal: str = ""
    height: int | None = None
    age: int | None = None
    active: bool = True
    #: The day the league's people list ends his registration at the club: a contract end while he
    #: is active, the day he left when he is not. ``None`` when the feed gives none.
    end_date: date | None = None
    #: The day the league's people list starts his registration at the club. ``None`` when the feed
    #: gives none.
    start_date: date | None = None
    #: Bio and photo details. ``None`` is "not known": the feed gave nothing usable.
    weight: int | None = None
    birth_date: date | None = None
    #: Nationality, not country of birth: three-letter code and name.
    country_code: str | None = None
    country_name: str | None = None
    #: Web address of the season's head shot.
    photo: str | None = None
    #: A second position the player is also listed at, where one is recorded.
    #: The registration feed allows only one, which flattens real hybrids:
    #: Evan Fournier is a shooting guard who also plays small forward, and a
    #: filter that admits only one of those hides him from half the league.
    secondary: str = ""

    @property
    def positions(self) -> tuple[str, ...]:
        """Every position the player should match, primary first."""
        return (self.position, self.secondary) if self.secondary else (self.position,)


@dataclass(frozen=True)
class Coach:
    """A head coach registered with a club for the season, as the people feed lists him."""

    code: str
    name: str
    team_code: str
    #: When the registration starts, as the feed writes it; sorts in time order.
    start: str


@dataclass
class PlayerStats:
    """Per-game averages for one player over one season phase."""

    player_code: str
    player_name: str
    team_code: str
    season: str
    games_played: float = 0.0
    games_started: float = 0.0
    minutes: float = 0.0
    points: float = 0.0
    rebounds: float = 0.0
    assists: float = 0.0
    steals: float = 0.0
    turnovers: float = 0.0
    blocks: float = 0.0
    fouls_drawn: float = 0.0
    fouls_committed: float = 0.0
    pir: float = 0.0

    @property
    def pir_per_minute(self) -> float:
        return self.pir / self.minutes if self.minutes > 0 else 0.0


@dataclass
class Injury:
    player_name: str
    team_code: str
    status: InjuryStatus
    note: str = ""
    round_label: str = ""
    source: str = ""


@dataclass
class Game:
    game_code: int
    season: str
    round_number: int
    phase: str
    date: datetime | None
    home_code: str
    away_code: str
    played: bool = False
    home_score: int = 0
    away_score: int = 0
    #: The score with overtime points left out, which the standings count.
    home_standings_score: int = 0
    away_standings_score: int = 0
    #: Where the game is played, as the schedule writes it; ``None`` when not known.
    venue_code: str | None = None
    venue_name: str | None = None
    #: Seats at the venue; ``None`` when the feed gives none or 0.
    venue_capacity: int | None = None
    #: The venue's postal address as the schedule writes it; ``None`` when the feed gives none.
    venue_address: str | None = None
    #: Played at a venue that is neither club's home.
    neutral_venue: bool = False
    #: False when the league has not confirmed the tip-off hour yet.
    hour_confirmed: bool = True
    #: False when the feed leaves a side's score out (null), which it otherwise reads as 0.
    scores_known: bool = True
    #: The referees as the feed spells them ("PEREZ, EMILIO"), in its order; empty when none is named.
    referees: tuple[str, ...] = ()
    #: Points per period as the feed gives them: Q1 to Q4, then each extra period in number order;
    #: ``None`` when the feed gives none.
    home_periods: tuple[int, ...] | None = None
    away_periods: tuple[int, ...] | None = None

    def opponent_of(self, team_code: str) -> str:
        return self.away_code if team_code == self.home_code else self.home_code

    def is_home_for(self, team_code: str) -> bool:
        return team_code == self.home_code


@dataclass
class PreseasonGame:
    """A friendly played before the competition proper.

    Preseason results are only published as prose and images, so these carry
    team-level information and no per-player line.
    """

    team_code: str
    opponent: str
    date_label: str
    team_score: int | None = None
    opponent_score: int | None = None
    cancelled: bool = False
    #: Link to the game's box score, when one was published.
    stats_url: str | None = None

    @property
    def won(self) -> bool | None:
        if self.team_score is None or self.opponent_score is None:
            return None
        return self.team_score > self.opponent_score


@dataclass
class Projection:
    """The analyser's output for one player in one upcoming game."""

    player: Player
    stats: PlayerStats | None
    injury: Injury | None
    game: Game
    opponent_code: str
    is_home: bool
    projected_minutes: float
    projected_pir: float
    win_probability: float
    drivers: dict[str, float] = field(default_factory=dict)
    notes: list[str] = field(default_factory=list)

    @property
    def status(self) -> InjuryStatus:
        # Absence from the injury report is the normal case for a fit player.
        return self.injury.status if self.injury else InjuryStatus.AVAILABLE
