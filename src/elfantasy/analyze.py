"""Orchestration: assemble every source into one analysable league state."""

from __future__ import annotations

import logging
import re
from collections import defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timezone
from typing import Callable, Iterable
from zoneinfo import ZoneInfo

from . import (
    absences,
    api,
    config,
    fantasy,
    fantasy_join,
    gamelog,
    overrides,
    preseason as preseason_stats,
    ratings,
    scrape,
)
from .models import (
    Coach,
    Game,
    Injury,
    InjuryStatus,
    Player,
    PlayerStats,
    PreseasonGame,
    Projection,
    Team,
)
from .names import best_match, normalise

log = logging.getLogger(__name__)



def _dress_chance(dressed: list[bool]) -> float:
    """Chance of dressing next game from the club's last few counted games."""
    recent = dressed[-config.DRESS_CHANCE_GAMES:]
    if not recent:
        return config.DRESS_CHANCE_DEFAULT
    return config.DRESS_CHANCE.get((sum(recent), len(recent)), config.DRESS_CHANCE_DEFAULT)


def _last_rate(stats: PlayerStats | None, position_rate: float) -> float | None:
    """Last season's PIR per minute, pulled toward the position average by
    how few minutes it rests on."""
    if not stats or stats.minutes <= 0 or stats.games_played <= 0:
        return None
    total = stats.minutes * stats.games_played
    k = config.LAST_RATE_PRIOR_MINUTES
    return (stats.pir_per_minute * total + k * position_rate) / (total + k)


@dataclass
class LeagueState:
    """Everything the analyser needs, fetched once."""

    season: str
    teams: list[Team]
    players: list[Player]
    games: list[Game]
    #: Last season's per-game numbers: the prior every projection starts from.
    stats: dict[str, PlayerStats]
    stats_season: str
    injuries: list[Injury]
    preseason: list[PreseasonGame]
    elo: dict[str, float]
    form: dict[str, float]
    defence: dict[str, float]
    #: Per-player preseason minutes and PIR, keyed by player code.
    preseason_stats: dict[str, "preseason_stats.PreseasonLine"] = field(default_factory=dict)
    #: Which preseason games could be read, per club.
    preseason_coverage: dict[str, "preseason_stats.Coverage"] = field(default_factory=dict)
    #: This season's per-game numbers so far, keyed by player code.
    current: dict[str, PlayerStats] = field(default_factory=dict)
    #: Whether preseason friendlies were loaded at all.
    with_preseason: bool = True
    #: Every player's box-score line from every game played so far.
    gamelog: list["gamelog.Line"] = field(default_factory=list)
    #: Each club's official box-score totals per game this season, team rebounds and bench fouls in.
    team_totals: list["gamelog.TeamTotal"] = field(default_factory=list)
    #: The same lines for the whole of last season, for how high a player can go.
    baseline_log: list["gamelog.Line"] = field(default_factory=list)
    #: Missed games excused by injury or illness: (player code, round) -> reason.
    excused: dict[tuple[str, int], str] = field(default_factory=dict)
    #: This season's head coaches, every club.
    coaches: list[Coach] = field(default_factory=list)
    #: Played games whose box-score lines were left out by the points check (``load(check_points=True)``).
    box_problems: list["gamelog.Problem"] = field(default_factory=list)
    _injury_index: dict[str, Injury] = field(default_factory=dict)

    def team(self, code: str) -> Team | None:
        return next((t for t in self.teams if t.code == code), None)

    def roster(self, team_code: str) -> list[Player]:
        return [p for p in self.players if p.team_code == team_code]

    def injury_for(self, player: Player) -> Injury | None:
        return self._injury_index.get(player.code)

    def position_rates(self) -> dict[str, float]:
        """This season's PIR per minute for each position, league-wide."""
        if not hasattr(self, "_position_rates"):
            position = {p.code: p.position for p in self.players}
            pir: dict[str, float] = defaultdict(float)
            minutes: dict[str, float] = defaultdict(float)
            for line in self.gamelog:
                if line.player_code in position:
                    pir[position[line.player_code]] += line.pir
                    minutes[position[line.player_code]] += line.minutes
            self._position_rates = {k: pir[k] / minutes[k] for k in minutes if minutes[k]}
        return self._position_rates

    def season_form(self, player: Player) -> "fantasy.SeasonForm | None":
        """This season's games for the player's current club, or ``None``.

        Games the player missed through injury are left out entirely; games they
        were left out of for any other reason count as not available.
        """
        own = {
            line.round_number: line
            for line in self.gamelog
            if line.player_code == player.code and line.team_code == player.team_code
        }
        if not own:
            return None
        first = min(own)
        club_rounds = sorted(
            g.round_number for g in self.games
            if g.played and player.team_code in (g.home_code, g.away_code) and g.round_number >= first
        )
        minutes: list[float] = []
        dressed: list[bool] = []
        for rnd in club_rounds:
            excused = (player.code, rnd) in self.excused
            line = own.get(rnd)
            if excused and (line is None or not line.played):
                continue
            dressed.append(line is not None)
            if line is not None:
                minutes.append(line.minutes)
        if not minutes:
            return None
        played = [own[r] for r in own]
        position_rate = self.position_rates().get(player.position, fantasy.LEAGUE_PIR_PER_MINUTE)
        return fantasy.SeasonForm(
            minutes=tuple(minutes),
            pir=sum(line.pir for line in played),
            minutes_total=sum(line.minutes for line in played),
            position_rate=position_rate,
            available=_dress_chance(dressed),
            prior_rate=_last_rate(self.stats.get(player.code), position_rate),
        )

    def stats_for(self, player: Player) -> PlayerStats | None:
        return self.stats.get(player.code)

    def current_for(self, player: Player) -> PlayerStats | None:
        return self.current.get(player.code)

    def club_games(self, team_code: str) -> int:
        """Games the club has completed this season with player stats published.

        The schedule can mark a game final before its box score reaches the
        statistics feed. Counting it then would read every player on the club as
        having sat it out, so the count is capped at the most games any of the
        club's players has on record.
        """
        played = sum(
            1 for g in self.games
            if g.played and team_code in (g.home_code, g.away_code)
        )
        recorded = max(
            (int(s.games_played) for s in self.current.values() if s.team_code == team_code),
            default=0,
        )
        return min(played, recorded)

    @property
    def basis(self) -> str:
        """What the current form numbers are: this season's games, or friendlies."""
        return "season" if self.current or not self.with_preseason else "preseason"

    def preseason_for(self, player: Player) -> "preseason_stats.PreseasonLine | None":
        return self.preseason_stats.get(player.code)

    def upcoming(self, *, limit: int | None = None, now: datetime | None = None) -> list[Game]:
        """Unplayed games in chronological order."""
        now = now or datetime.now(timezone.utc)
        future = [
            g
            for g in self.games
            if not g.played and (g.date is None or g.date >= now)
        ]
        return future[:limit] if limit else future

    def next_game_for(self, team_code: str, *, now: datetime | None = None) -> Game | None:
        for game in self.upcoming(now=now):
            if team_code in (game.home_code, game.away_code):
                return game
        return None


#: Game days are counted in Central European time, where the league plays.
LEAGUE_TIME = ZoneInfo("Europe/Madrid")


def round_turns(games: Iterable[Game]) -> dict[int, tuple[int, date]]:
    """Each game's turn within its round: 1 for the first game day, 2 for the next.

    A round is spread over two days, and the fantasy game treats each day as a
    turn of its own, so a lineup is really two decisions. Keyed by game code;
    games without a date are left out.
    """
    days: dict[int, set[date]] = defaultdict(set)
    local: dict[int, tuple[int, date]] = {}
    games = [g for g in games if g.date is not None]
    for game in games:
        days[game.round_number].add(game.date.astimezone(LEAGUE_TIME).date())
    for game in games:
        day = game.date.astimezone(LEAGUE_TIME).date()
        local[game.game_code] = (sorted(days[game.round_number]).index(day) + 1, day)
    return local


def _current_stats(season: str) -> list[PlayerStats]:
    """This season's player statistics so far.

    The whole-season query has been seen returning nothing at all for a season
    in progress while the regular-season query answered in full (25 September
    2026, just after Round 1 closed), so an empty answer is retried on the
    regular season before being believed.
    """
    return api.get_player_stats(season) or api.get_player_stats(
        season, phase_type_code="RS"
    )


def _points_conceded(games: Iterable[Game]) -> dict[str, float]:
    """Average points allowed per completed game, per club."""
    conceded: dict[str, list[int]] = defaultdict(list)
    for game in games:
        if not game.played or not (game.home_score or game.away_score):
            continue
        conceded[game.home_code].append(game.away_score)
        conceded[game.away_code].append(game.home_score)
    return {code: sum(v) / len(v) for code, v in conceded.items() if v}


def _with_manual(scraped: list[Injury], manual: list[Injury]) -> list[Injury]:
    """The daily report, plus hand-checked entries for players it leaves out."""
    listed = {(i.team_code, normalise(i.player_name)) for i in scraped}
    return scraped + [
        i for i in manual if (i.team_code, normalise(i.player_name)) not in listed
    ]


def _with_game(reported: list[Injury], game: list[Injury]) -> list[Injury]:
    """The reports, plus the fantasy game's flags where they say nothing.

    One exception: a report that only calls a player doubtful yields to the
    game ruling him out. "Uncertain" on the daily report covers everything
    from a coach's decision to a meniscus tear, and a 0% chance is the
    sharper answer.
    """
    flags = {(i.team_code, normalise(i.player_name)): i for i in game}
    out = []
    for injury in reported:
        flag = flags.pop((injury.team_code, normalise(injury.player_name)), None)
        if (
            flag is not None
            and injury.status is InjuryStatus.DOUBTFUL
            and flag.status is InjuryStatus.OUT
        ):
            injury = Injury(
                player_name=injury.player_name,
                team_code=injury.team_code,
                status=InjuryStatus.OUT,
                note=f"{injury.note}. {flag.note}" if injury.note else flag.note,
                round_label=injury.round_label or flag.round_label,
                source=injury.source,
            )
        out.append(injury)
    return out + list(flags.values())


def _last_round(label: str) -> int | None:
    """The last round a report entry covers, or ``None`` when it is open-ended.

    "Round 3" and "Round 2-3" end at 3; "Indefinitely" and "Long-term" have no
    end. The daily report is not always rewritten the moment a round finishes,
    so an entry that ended last round must not keep a player out of this one.
    """
    if "round" not in label.lower():
        return None
    numbers = [int(n) for n in re.findall(r"\d+", label)]
    return max(numbers) if numbers else None


def _current_injuries(injuries: list[Injury], next_round: int | None) -> list[Injury]:
    """Drop entries whose stated rounds are already over."""
    if next_round is None:
        return injuries
    kept = []
    for injury in injuries:
        last = _last_round(injury.round_label)
        if last is not None and last < next_round:
            log.info("%s: report entry ended in round %d", injury.player_name, last)
            continue
        kept.append(injury)
    return kept


def _by_surname(name: str, candidates: list[Player]) -> Player | None:
    """The one club player whose whole surname appears in ``name``.

    A given name can differ between the two sources ("Juan" in the report,
    "Juancho" on the roster). Only the surname is trusted for this: a shared
    first name would pair "Ognjen Simjanovski" with Ognjen Dobric.
    """
    parts = normalise(name)
    hits = [
        player for player in candidates
        if (surname := normalise(player.name.split(",")[0])) and surname <= parts
    ]
    return hits[0] if len(hits) == 1 else None


def _index_injuries(injuries: Iterable[Injury], players: Iterable[Player]) -> dict[str, Injury]:
    """Attach each scraped injury to an API player, per club.

    Matching is restricted to the club named in the report, which removes
    almost all ambiguity between similar names across the league.
    """
    by_team: dict[str, list[Player]] = defaultdict(list)
    for player in players:
        by_team[player.team_code].append(player)

    index: dict[str, Injury] = {}
    unmatched = 0
    for injury in injuries:
        candidates = by_team.get(injury.team_code, [])
        player = best_match(
            injury.player_name, candidates, key=lambda p: p.name
        ) or _by_surname(injury.player_name, candidates)
        if player is None:
            unmatched += 1
            log.debug("no roster match for %s (%s)", injury.player_name, injury.team_code)
            continue
        index[player.code] = injury
    if unmatched:
        log.info("%d injury rows had no roster match", unmatched)
    return index


def merge_injuries(
    scraped: list[Injury], manual: list[Injury], game: list[Injury], games: list[Game]
) -> list[Injury]:
    """The projections' injury list from the daily report, the manual file and the game's flags.

    Stale report entries go first, so a hand-checked entry for the same
    player is not shadowed by one that is about to be dropped.
    The fantasy game's own flags come last: they fill gaps but never
    overrule a report that says why.
    """
    unplayed = [g.round_number for g in games if not g.played]
    return _with_game(
        _with_manual(_current_injuries(scraped, min(unplayed) if unplayed else None), manual),
        game,
    )


def _explained(
    excused: dict[tuple[str, int], str],
    box_lines: list["gamelog.Line"],
    players: list[Player],
    games: list[Game],
    scraped: list[Injury],
    manual: list[Injury],
) -> dict[tuple[str, int], str]:
    """``excused`` plus the misses the report explains; the full report, stale rounds
    included, is what explains past misses."""
    return absences.update(
        excused,
        gamelog.misses(box_lines, players, games),
        _index_injuries(_with_manual(scraped, manual), players),
        max(line.round_number for line in box_lines),
    )


def with_injuries(
    state: LeagueState, scraped: list[Injury], manual: list[Injury], game: list[Injury]
) -> LeagueState:
    """``state``, loaded without injuries, as :func:`load` with injuries makes it, read-only."""
    injuries = merge_injuries(scraped, manual, game, state.games)
    excused = (
        _explained(state.excused, state.gamelog, state.players, state.games, scraped, manual)
        if state.gamelog else state.excused
    )
    return replace(
        state, injuries=injuries, excused=excused, _injury_index=_index_injuries(injuries, state.players)
    )


#: A finished season's box scores are final; a year is as good as forever.
FINISHED_SEASON_TTL = 365 * 24 * 3600


def load(
    *,
    season: str = config.CURRENT_SEASON,
    with_injuries: bool = True,
    with_preseason: bool = True,
    ttl: int | None = None,
    read_only: bool = False,
    strict: bool = False,
    fresh: bool = False,
    check_points: bool = False,
) -> LeagueState:
    """Fetch and assemble the full league state.

    ``read_only`` leaves every file in the repository as it was: absences the
    injury report newly explains are in the returned state but not recorded in
    ``data/absences.json``. The network cache is still written.

    ``strict`` raises when a played game's box score, this season's or last season's, cannot be
    read (:func:`.gamelog.fetch_season`), instead of leaving the game out.

    ``fresh`` downloads this season's fixture list, clubs and rosters, and the box scores of its
    games not yet settled, never answering from a kept copy; a game whose box score cannot be read
    is then left out instead of raising. ``check_points`` leaves out the lines of every played game
    of this season whose box score is unusable (:func:`.gamelog.add_up`) and names them in
    ``box_problems``.
    """
    teams = api.get_teams(season, fresh=fresh)
    players = overrides.supplement(overrides.apply(api.get_players(season, fresh=fresh)))
    games = api.get_games(season, fresh=fresh)
    log.info("%d teams, %d players, %d games", len(teams), len(players), len(games))

    stats_season = config.BASELINE_SEASON
    stats = {
        row.player_code: row
        for row in api.get_player_stats(stats_season)
        if row.player_code
    }
    log.info("baseline stats from %s (%d players)", stats_season, len(stats))
    # Built from each game's box score, which is out within minutes; the
    # league's season table can trail a whole round behind.
    unread: dict[int, str] | None = {} if fresh else None
    box_lines, team_totals = gamelog.fetch_season(
        season, games, ttl=ttl, strict=strict, fresh=fresh, unread=unread) if season != stats_season else ([], [])
    box_problems: list[gamelog.Problem] = []
    if check_points and season != stats_season:
        checked = gamelog.add_up(box_lines, team_totals, games, unread)
        box_lines, team_totals, box_problems = checked.lines, checked.totals, checked.problems
    box_lines = gamelog.with_game_scores(box_lines, fantasy_join.line_points(season, ttl=ttl))
    current = gamelog.averages(box_lines, season) or ({
        row.player_code: row
        for row in _current_stats(season)
        if row.player_code and row.games_played
    } if season != stats_season else {})
    log.info("%s stats so far for %d players", season, len(current))

    baseline_games = api.get_games(config.BASELINE_SEASON)
    # Last season is over, so its box scores never change: read them once and
    # keep them, even when the rest of the run bypasses the cache.
    baseline_log = gamelog.fetch(config.BASELINE_SEASON, baseline_games, ttl=FINISHED_SEASON_TTL, strict=strict)
    elo = ratings.carry_over(ratings.fit_elo(baseline_games))
    # Clubs promoted or newly licensed have no history, so they start at the
    # rating of the current field rather than at zero.
    if elo:
        mean = sum(elo.values()) / len(elo)
        for team in teams:
            elo.setdefault(team.code, mean)
    # Current-season results, once they exist, continue from the carried ratings.
    elo = ratings.fit_elo(games, initial=elo)

    defence = _points_conceded(games) or _points_conceded(baseline_games)

    scraped = scrape.fetch_injuries(teams, ttl=ttl) if with_injuries else []
    manual = overrides.injuries() if with_injuries else []
    game = overrides.game_injuries() if with_injuries else []
    injuries = merge_injuries(scraped, manual, game, games)

    excused = absences.load()
    if with_injuries and box_lines:
        excused = _explained(excused, box_lines, players, games, scraped, manual)
        if not read_only:
            absences.save(excused, {p.code: p.name for p in players})
    preseason = scrape.fetch_preseason(teams, ttl=ttl) if with_preseason else []
    form = ratings.preseason_form(preseason)

    lines, coverage = (
        preseason_stats.collect(preseason, players) if with_preseason else ({}, {})
    )

    return LeagueState(
        season=season,
        teams=teams,
        players=players,
        games=games,
        stats=stats,
        stats_season=stats_season,
        injuries=injuries,
        preseason=preseason,
        elo=elo,
        form=form,
        defence=defence,
        preseason_stats=lines,
        preseason_coverage=coverage,
        current=current,
        with_preseason=with_preseason,
        gamelog=box_lines,
        team_totals=team_totals,
        baseline_log=baseline_log,
        excused=excused,
        coaches=api.get_coaches(season),
        box_problems=box_problems,
        _injury_index=_index_injuries(injuries, players),
    )


def _is_out(injury: Injury | None) -> bool:
    return injury is not None and injury.status is InjuryStatus.OUT


def _teammate_out_minutes(
    state: LeagueState, team_code: str, out: Callable[[Player], bool] | None = None
) -> dict[str, float]:
    """Extra minutes per player when a regular at the position is newly out.

    A regular is a player averaging 15+ recent minutes who was in the squad for
    the club's last game; "out" is the injury report's word, not a guess, unless
    ``out`` says who is out (for a later round).
    """
    if out is None:
        out = lambda player: _is_out(state.injury_for(player))
    roster = state.roster(team_code)
    last_round = max(
        (g.round_number for g in state.games if g.played and team_code in (g.home_code, g.away_code)),
        default=None,
    )
    if last_round is None:
        return {}
    in_last = {
        line.player_code for line in state.gamelog
        if line.team_code == team_code and line.round_number == last_round
    }
    out_positions: list[str] = []
    for player in roster:
        if not out(player) or player.code not in in_last:
            continue
        form = state.season_form(player)
        if form and fantasy.recent_minutes(form.minutes) >= config.TEAMMATE_OUT_REGULAR:
            out_positions.append(player.position)
    extra: dict[str, float] = {}
    for position in out_positions:
        for player in roster:
            if player.position == position and not out(player):
                extra[player.code] = extra.get(player.code, 0.0) + config.TEAMMATE_OUT_MINUTES
    return extra


def project_game(
    state: LeagueState, game: Game, *, with_preseason: bool | None = None
) -> list[Projection]:
    """Project every player on both sides of one game.

    ``with_preseason`` lets preseason friendlies stand in for players with no
    EuroLeague history; it defaults to whether the state loaded them at all.
    """
    use_preseason = state.with_preseason if with_preseason is None else with_preseason
    projections: list[Projection] = []
    for team_code in (game.home_code, game.away_code):
        win = ratings.win_probability(
            state.elo, game.home_code, game.away_code,
            for_team=team_code, form=state.form if use_preseason else None,
        )
        extra = _teammate_out_minutes(state, team_code) if not use_preseason else {}
        for player in state.roster(team_code):
            projections.append(
                fantasy.build_projection(
                    player,
                    state.stats_for(player),
                    state.injury_for(player),
                    game,
                    win_probability=win,
                    defence=state.defence,
                    preseason=state.preseason_for(player) if use_preseason else None,
                    current=state.current_for(player),
                    club_games=state.club_games(team_code),
                    season=None if use_preseason else state.season_form(player),
                    extra_minutes=extra.get(player.code, 0.0),
                )
            )
    projections.sort(key=lambda p: p.projected_pir, reverse=True)
    return projections


def project_round(
    state: LeagueState,
    round_number: int | None = None,
    *,
    with_preseason: bool | None = None,
) -> list[Projection]:
    """Project every player with a fixture in ``round_number``.

    Without a round number the next unplayed round is used.
    """
    upcoming = state.upcoming()
    if not upcoming:
        return []
    if round_number is None:
        round_number = upcoming[0].round_number

    projections: list[Projection] = []
    for game in (g for g in upcoming if g.round_number == round_number):
        projections.extend(project_game(state, game, with_preseason=with_preseason))
    projections.sort(key=lambda p: p.projected_pir, reverse=True)
    return projections


def injury_report(state: LeagueState) -> list[tuple[Team | None, Injury, Player | None]]:
    """Injuries joined to clubs and, where matched, to roster players."""
    by_code = {p.code: p for p in state.players}
    player_for_injury = {
        id(injury): by_code.get(code)
        for code, injury in state._injury_index.items()
    }
    rows = [
        (state.team(injury.team_code), injury, player_for_injury.get(id(injury)))
        for injury in state.injuries
    ]
    rows.sort(key=lambda row: (row[1].team_code, row[1].status.value))
    return rows


def availability_summary(state: LeagueState) -> dict[str, dict[str, int]]:
    """Count of players per availability status, per club."""
    summary: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for player in state.players:
        status = state.injury_for(player)
        key = (status.status if status else InjuryStatus.AVAILABLE).value
        summary[player.team_code][key] += 1
    return {code: dict(counts) for code, counts in summary.items()}
