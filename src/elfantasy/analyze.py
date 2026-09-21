"""Orchestration: assemble every source into one analysable league state."""

from __future__ import annotations

import logging
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Iterable

from . import (
    api,
    config,
    fantasy,
    overrides,
    preseason as preseason_stats,
    ratings,
    scrape,
)
from .models import (
    Game,
    Injury,
    InjuryStatus,
    Player,
    PlayerStats,
    PreseasonGame,
    Projection,
    Team,
)
from .names import best_match

log = logging.getLogger(__name__)

#: Games a club must have played in the current season before its own results
#: replace last season's as the statistical baseline.
BASELINE_SWITCH_GAMES = 5


@dataclass
class LeagueState:
    """Everything the analyser needs, fetched once."""

    season: str
    teams: list[Team]
    players: list[Player]
    games: list[Game]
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
    _injury_index: dict[str, Injury] = field(default_factory=dict)

    def team(self, code: str) -> Team | None:
        return next((t for t in self.teams if t.code == code), None)

    def roster(self, team_code: str) -> list[Player]:
        return [p for p in self.players if p.team_code == team_code]

    def injury_for(self, player: Player) -> Injury | None:
        return self._injury_index.get(player.code)

    def stats_for(self, player: Player) -> PlayerStats | None:
        return self.stats.get(player.code)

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


def _choose_stats_season(games: Iterable[Game]) -> str:
    """Use the current season once it has produced a usable sample."""
    played = sum(1 for g in games if g.played)
    if played >= BASELINE_SWITCH_GAMES * len({g.home_code for g in games}) / 2:
        return config.CURRENT_SEASON
    return config.BASELINE_SEASON


def _points_conceded(games: Iterable[Game]) -> dict[str, float]:
    """Average points allowed per completed game, per club."""
    conceded: dict[str, list[int]] = defaultdict(list)
    for game in games:
        if not game.played or not (game.home_score or game.away_score):
            continue
        conceded[game.home_code].append(game.away_score)
        conceded[game.away_code].append(game.home_score)
    return {code: sum(v) / len(v) for code, v in conceded.items() if v}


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
        player = best_match(injury.player_name, candidates, key=lambda p: p.name)
        if player is None:
            unmatched += 1
            log.debug("no roster match for %s (%s)", injury.player_name, injury.team_code)
            continue
        index[player.code] = injury
    if unmatched:
        log.info("%d injury rows had no roster match", unmatched)
    return index


def load(
    *,
    season: str = config.CURRENT_SEASON,
    with_injuries: bool = True,
    with_preseason: bool = True,
    ttl: int | None = None,
) -> LeagueState:
    """Fetch and assemble the full league state."""
    teams = api.get_teams(season)
    players = overrides.supplement(overrides.apply(api.get_players(season)))
    games = api.get_games(season)
    log.info("%d teams, %d players, %d games", len(teams), len(players), len(games))

    stats_season = _choose_stats_season(games)
    stats_rows = api.get_player_stats(stats_season)
    if not stats_rows and stats_season != config.BASELINE_SEASON:
        stats_season = config.BASELINE_SEASON
        stats_rows = api.get_player_stats(stats_season)
    stats = {row.player_code: row for row in stats_rows if row.player_code}
    log.info("baseline stats from %s (%d players)", stats_season, len(stats))

    baseline_games = api.get_games(config.BASELINE_SEASON)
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

    injuries = scrape.fetch_injuries(teams, ttl=ttl) if with_injuries else []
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
        _injury_index=_index_injuries(injuries, players),
    )


def project_game(state: LeagueState, game: Game) -> list[Projection]:
    """Project every player on both sides of one game."""
    projections: list[Projection] = []
    for team_code in (game.home_code, game.away_code):
        win = ratings.win_probability(
            state.elo, game.home_code, game.away_code,
            for_team=team_code, form=state.form,
        )
        for player in state.roster(team_code):
            projections.append(
                fantasy.build_projection(
                    player,
                    state.stats_for(player),
                    state.injury_for(player),
                    game,
                    win_probability=win,
                    defence=state.defence,
                    preseason=state.preseason_for(player),
                )
            )
    projections.sort(key=lambda p: p.projected_pir, reverse=True)
    return projections


def project_round(state: LeagueState, round_number: int | None = None) -> list[Projection]:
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
        projections.extend(project_game(state, game))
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
