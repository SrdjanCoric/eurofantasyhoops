"""Command line interface."""

from __future__ import annotations

import argparse
import logging
import sys

from rich import box
from rich.console import Console
from rich.table import Table

from . import analyze, config, export, fantasy
from .models import InjuryStatus

console = Console()


def _state(args: argparse.Namespace, **overrides) -> analyze.LeagueState:
    ttl = 0 if getattr(args, "no_cache", False) else None
    if getattr(args, "no_preseason", False):
        overrides["with_preseason"] = False
    return analyze.load(season=args.season, ttl=ttl, **overrides)


def cmd_teams(args: argparse.Namespace) -> int:
    state = _state(args, with_injuries=False, with_preseason=False)
    table = Table(title=f"EuroLeague {state.season} clubs")
    for column in ("Code", "Club", "Country", "Roster", "Elo"):
        table.add_column(column)
    for team in sorted(state.teams, key=lambda t: -state.elo.get(t.code, 0)):
        table.add_row(
            team.code,
            team.name,
            team.country,
            str(len(state.roster(team.code))),
            f"{state.elo.get(team.code, 0):.0f}",
        )
    console.print(table)
    return 0


def cmd_injuries(args: argparse.Namespace) -> int:
    state = _state(args, with_preseason=False)
    table = Table(title="EuroLeague injury report (BasketNews, updated daily)")
    for column in ("Club", "Player", "Status", "Round", "Note", "Roster match"):
        table.add_column(column)
    styles = {
        InjuryStatus.OUT: "red",
        InjuryStatus.DOUBTFUL: "yellow",
        InjuryStatus.EXPECTED: "green",
    }
    rows = analyze.injury_report(state)
    for team, injury, player in rows:
        if args.team and injury.team_code != args.team.upper():
            continue
        table.add_row(
            team.alias if team else injury.team_code,
            injury.player_name,
            f"[{styles.get(injury.status, 'white')}]{injury.status.value}[/]",
            injury.round_label,
            injury.note,
            "yes" if player else "—",
        )
    console.print(table)
    console.print(f"[dim]{len(rows)} rows[/dim]")
    return 0


def cmd_preseason(args: argparse.Namespace) -> int:
    state = _state(args, with_injuries=False)
    table = Table(title="Preseason results (team level; per-player lines are not published)")
    for column in ("Club", "Record", "Win rate", "Games"):
        table.add_column(column)
    by_team: dict[str, list] = {}
    for game in state.preseason:
        by_team.setdefault(game.team_code, []).append(game)
    for code, games in sorted(by_team.items(), key=lambda kv: -state.form.get(kv[0], 0)):
        decided = [g for g in games if g.won is not None]
        wins = sum(1 for g in decided if g.won)
        team = state.team(code)
        table.add_row(
            team.alias if team else code,
            f"{wins}-{len(decided) - wins}",
            f"{state.form.get(code, 0):.0%}" if decided else "—",
            ", ".join(
                f"{g.opponent} {g.team_score}-{g.opponent_score}"
                if g.team_score is not None
                else f"{g.opponent} ({'cancelled' if g.cancelled else 'scheduled'})"
                for g in games
            ),
        )
    console.print(table)
    return 0


def cmd_schedule(args: argparse.Namespace) -> int:
    from . import ratings as ratings_module

    state = _state(args, with_injuries=False)
    table = Table(title=f"Next {args.limit} games with win probability")
    for column in ("Round", "Date", "Home", "Away", "Home win %"):
        table.add_column(column)
    for game in state.upcoming(limit=args.limit):
        if args.team and args.team.upper() not in (game.home_code, game.away_code):
            continue
        probability = ratings_module.win_probability(
            state.elo, game.home_code, game.away_code, form=state.form
        )
        table.add_row(
            str(game.round_number),
            game.date.strftime("%Y-%m-%d %H:%M") if game.date else "TBD",
            game.home_code,
            game.away_code,
            f"{probability:.0%}",
        )
    console.print(table)
    return 0


def cmd_project(args: argparse.Namespace) -> int:
    state = _state(args)
    projections = analyze.project_round(state, args.round)
    if not projections:
        console.print("[yellow]No upcoming fixtures to project.[/yellow]")
        return 1

    if args.team:
        projections = [p for p in projections if p.player.team_code == args.team.upper()]

    round_label = projections[0].game.round_number if projections else args.round
    table = Table(
        title=f"Projected PIR — round {round_label} "
        f"({state.stats_season} blended with {state.season} games"
        f"{'; preseason for newcomers' if state.with_preseason else ''})"
    )
    for column in ("Player", "Club", "Opp", "H/A", "Min", "PIR/min", "Proj PIR", "Win %", "Status"):
        table.add_column(column)

    for projection in projections[: args.top]:
        table.add_row(
            projection.player.name,
            projection.player.team_code,
            projection.opponent_code,
            "H" if projection.is_home else "A",
            f"{projection.projected_minutes:.1f}",
            f"{projection.drivers['pir_per_minute']:.3f}",
            f"[bold]{projection.projected_pir:.2f}[/bold]",
            f"{projection.win_probability:.0%}",
            projection.status.value,
        )
    console.print(table)

    if args.explain:
        console.print()
        for projection in projections[: args.top]:
            console.print(f"[bold]{projection.player.name}[/bold]: {fantasy.explain(projection)}")
            for note in projection.notes:
                console.print(f"  [dim]· {note}[/dim]")
    return 0


def cmd_player(args: argparse.Namespace) -> int:
    from .names import best_match

    state = _state(args)
    player = best_match(args.name, state.players, key=lambda p: p.name, threshold=0.5)
    if player is None:
        console.print(f"[red]No player matching {args.name!r}.[/red]")
        return 1

    stats = state.stats_for(player)
    injury = state.injury_for(player)
    game = state.next_game_for(player.team_code)

    console.print(f"[bold]{player.name}[/bold]  {player.team_code}  {player.position}  #{player.dorsal}")
    if stats:
        console.print(
            f"{state.stats_season}: {stats.games_played:.0f} games, "
            f"{stats.minutes:.1f} min, {stats.points:.1f} pts, {stats.rebounds:.1f} reb, "
            f"{stats.assists:.1f} ast, PIR {stats.pir:.1f} ({stats.pir_per_minute:.3f}/min)"
        )
    else:
        console.print("[yellow]No EuroLeague baseline statistics.[/yellow]")
    current = state.current_for(player)
    if current:
        console.print(
            f"{state.season}: {current.games_played:.0f} games, "
            f"{current.minutes:.1f} min, PIR {current.pir:.1f} ({current.pir_per_minute:.3f}/min)"
        )
    if injury:
        console.print(f"Injury: [bold]{injury.status.value}[/bold] — {injury.note or 'no detail'} ({injury.round_label})")
    else:
        console.print("Injury: not listed")

    if game:
        projections = [p for p in analyze.project_game(state, game) if p.player.code == player.code]
        if projections:
            projection = projections[0]
            console.print(
                f"Next: {'vs' if projection.is_home else '@'} {projection.opponent_code} "
                f"(round {game.round_number}) — projected PIR "
                f"[bold]{projection.projected_pir:.2f}[/bold], win {projection.win_probability:.0%}"
            )
            console.print(f"[dim]{fantasy.explain(projection)}[/dim]")
            for note in projection.notes:
                console.print(f"[dim]· {note}[/dim]")
    return 0


def cmd_onoff(args: argparse.Namespace) -> int:
    from . import onoff, playbyplay
    from .names import best_match
    from .site_data import display_name

    state = _state(args, with_injuries=False, with_preseason=False, read_only=True)
    player = best_match(args.name, state.players, key=lambda p: p.name, threshold=0.5)
    if player is None:
        console.print(f"[red]No player matching {args.name!r}.[/red]")
        return 1

    club = player.team_code
    played = {line.game_code for line in state.gamelog
              if line.player_code == player.code and line.team_code == club and line.minutes > 0}
    games = playbyplay.fetch(
        args.season, [g for g in state.games if g.game_code in played], state.gamelog,
        ttl=0 if args.no_cache else None,
    )
    names = {p.code: display_name(p.name) for p in state.roster(club) if p.code != player.code}
    result = onoff.on_off(player.code, club, names, games, state.gamelog)

    if result.teammates:
        table = Table(
            title=f"{display_name(player.name)} with and without each teammate ({club}, {args.season})",
            caption="Per 40 minutes. With: both on the court. Without: he is on, the teammate is not.",
            box=box.SIMPLE_HEAD, collapse_padding=True,
        )
        table.add_column("Teammate", no_wrap=True)
        for column in ("Min\nwith", "Pts\nwith", "Reb\nwith", "Ast\nwith", "PIR\nwith",
                       "Min\nwithout", "Pts\nwithout", "Reb\nwithout", "Ast\nwithout", "PIR\nwithout",
                       "PIR\nchange"):
            table.add_column(column, justify="right", no_wrap=True)
        for row in result.teammates:
            sides = [f"{value:.1f}" for side in (row.together, row.without)
                     for value in (side.points, side.rebounds, side.assists, side.pir)]
            table.add_row(names[row.player_code], f"{row.minutes_together:.0f}", *sides[:4],
                          f"{row.minutes_without:.0f}", *sides[4:], f"{row.pir_change:+.1f}")
        # Wider than the screen rather than cut: rich would shorten names and numbers to "…".
        screen = console.width
        console.width = max(screen, console.measure(table, options=console.options.update_width(1000)).maximum)
        try:
            console.print(table)
        finally:
            console.width = screen
    else:
        console.print("No teammate with at least 40 minutes on both sides yet.")

    left_out = ", ".join(f"game {game.game_code} ({game.reason})" for game in result.games_excluded)
    used = f"{result.games_used} game{'' if result.games_used == 1 else 's'} used"
    console.print(f"{used}, {len(result.games_excluded)} left out{': ' + left_out if left_out else ''}.",
                  soft_wrap=True)
    return 0


def cmd_domestic(args: argparse.Namespace) -> int:
    from . import domestic

    state = _state(args, with_injuries=False, with_preseason=False, read_only=True)
    try:
        reports = domestic.read(state.teams, state.players, ttl=0 if args.no_cache else None)
    except domestic.MissingClub as error:
        console.print(f"[red]{error}[/red]", soft_wrap=True)
        return 1

    table = Table(title=f"Domestic league games ({args.season} clubs)", box=box.SIMPLE_HEAD)
    table.add_column("Club", no_wrap=True)
    table.add_column("League", no_wrap=True)
    for column in ("Read", "Rejected", "Unmatched", "Ambiguous"):
        table.add_column(column, justify="right")
    table.add_column("Latest game read", no_wrap=True)
    for code in sorted(reports):
        report = reports[code]
        if not report.covered:
            table.add_row(code, "no domestic data", "", "", "", "", "")
            continue
        latest = max(report.games, key=lambda game: game.start, default=None)
        table.add_row(
            code, report.league, str(len(report.games)), str(len(report.rejected)),
            str(sum(game.unmatched for game in report.games)),
            str(sum(game.ambiguous for game in report.games)),
            f"{latest.start:%Y-%m-%d} v {latest.opponent}" if latest else "",
        )
    # Wider than the screen rather than cut: rich would shorten headings and names to "…".
    screen = console.width
    console.width = max(screen, console.measure(table, options=console.options.update_width(1000)).maximum)
    try:
        console.print(table)
    finally:
        console.width = screen

    rejected = [(code, game) for code in sorted(reports) for game in reports[code].rejected]
    if rejected:
        console.print("Rejected games")
        for code, game in rejected:
            console.print(f"{code}  matchday {game.matchday}, {game.start:%Y-%m-%d} v {game.opponent}: "
                          f"{game.reason}", soft_wrap=True)
    return 0


def cmd_export(args: argparse.Namespace) -> int:
    from pathlib import Path

    state = _state(args)
    path = export.write(state, Path(args.out))
    payload = export.snapshot(state)
    players = sum(len(c["players"]) for c in payload["clubs"])
    unavailable = sum(
        1
        for club in payload["clubs"]
        for player in club["players"]
        if player["status"] != "available"
    )
    console.print(
        f"Wrote [bold]{path}[/bold] — {len(payload['clubs'])} clubs, "
        f"{players} players, {unavailable} unavailable"
    )
    return 0


def cmd_report(args: argparse.Namespace) -> int:
    from pathlib import Path

    from . import projection_log

    state = _state(args)
    path = export.write_report(state, Path(args.out))
    console.print(f"Wrote [bold]{path}[/bold] — open it in a browser")
    for saved in projection_log.record(analyze.project_round(state, with_preseason=False)):
        console.print(f"Saved this round's projections to [bold]{saved}[/bold]")
    return 0


def cmd_form(args: argparse.Namespace) -> int:
    state = _state(args)
    lines = [
        line for line in state.preseason_stats.values() if line.games >= args.min_games
    ]
    if not lines:
        console.print("[yellow]No readable preseason box scores yet.[/yellow]")
        return 1
    if args.team:
        lines = [line for line in lines if line.team_code == args.team.upper()]

    by_code = {p.code: p for p in state.players}
    if args.position:
        # Match on the first letter so "g", "guard" and "guards" all work, and
        # against every position the player is listed at — a shooting guard who
        # plays small forward belongs in both lists.
        wanted = args.position[0].upper()
        lines = [
            line
            for line in lines
            if (player := by_code.get(line.player_code))
            and any(p[:1].upper() == wanted for p in player.positions)
        ]

    lines.sort(key=lambda line: -(line.pir_per_minute if args.by_minute else line.pir))
    table = Table(title="Preseason form — minutes and PIR from friendlies")
    for column in ("Player", "Club", "Pos", "G", "Min", "PIR", "PIR/min", "Status"):
        table.add_column(column)

    for line in lines[: args.top]:
        player = by_code.get(line.player_code)
        injury = state.injury_for(player) if player else None
        table.add_row(
            line.player_name,
            line.team_code,
            "/".join(p[:1] for p in player.positions) if player else "",
            str(line.games),
            f"{line.minutes:.1f}",
            f"[bold]{line.pir:.1f}[/bold]",
            f"{line.pir_per_minute:.3f}",
            injury.status.value if injury else "available",
        )
    console.print(table)

    read = sum(len(c.read) for c in state.preseason_coverage.values())
    total = sum(c.total for c in state.preseason_coverage.values())
    blind = sorted(
        code for code, c in state.preseason_coverage.items() if not c.read
    )
    console.print(f"[dim]{read} of {total} preseason box scores were readable.[/dim]")
    if blind:
        console.print(f"[dim]No PIR yet for: {', '.join(blind)}[/dim]")
    return 0


def cmd_audit(args: argparse.Namespace) -> int:
    """Cross-check every box score that was read against independent signals."""
    from . import boxscores, collected, preseason as preseason_module
    from .names import best_match

    state = _state(args)
    by_team: dict[str, list] = {}
    for player in state.players:
        by_team.setdefault(player.team_code, []).append(player)

    table = Table(title="Box score audit")
    for column in ("Club", "Opponent", "Reported", "Box", "Minutes", "Matched", "Source", "Verdict"):
        table.add_column(column)

    # Both kinds of box score face the same checks: the ones a parser reads
    # live, and the ones transcribed by hand into data/preseason/. A transcript
    # is the more fallible of the two, so it is audited the same way.
    transcribed = collected.load()
    rows: list[tuple[str, str, int | None, list, str]] = []
    for game in state.preseason:
        if game.team_score is None or game.cancelled:
            continue
        if not boxscores.supported(game.stats_url):
            continue
        box = boxscores.fetch(game.stats_url)
        side = preseason_module._our_side(box, by_team.get(game.team_code, [])) if box else None
        if side is not None:
            rows.append((game.team_code, game.opponent, game.team_score, side, box.source))
    for club, entries in sorted(transcribed.items()):
        for entry in entries:
            rows.append((club, entry.opponent, entry.score, entry.lines, entry.path.name))

    problems = 0
    for team_code, opponent, reported, side, source in rows:
        minutes = sum(line.minutes for line in side)
        points = sum(line.points for line in side)
        matched = sum(
            1
            for line in side
            if best_match(
                line.name, by_team.get(team_code, []), key=lambda p: p.name,
                on_unique_part=True,
            )
        )
        objection = preseason_module.check(side, reported)
        if objection:
            problems += 1
        table.add_row(
            team_code,
            opponent[:26],
            str(reported) if reported is not None else "—",
            f"{points:.0f}" if points else "—",
            f"{minutes:.0f}",
            f"{matched}/{len(side)}",
            source,
            "[red]rejected[/red]" if objection else "[green]ok[/green]",
        )

    console.print(table)
    console.print(
        "[dim]Reported is the score on the fixture list; Box is the points in the box score. "
        "Where both exist they must agree.[/dim]"
    )
    return 1 if problems else 0


def cmd_matchup(args: argparse.Namespace) -> int:
    """Preview a round position by position, saying where each club is stronger."""
    from . import matchups

    state = _state(args)
    previews = matchups.round_preview(state, args.round)
    if args.team:
        code = args.team.upper()
        previews = [p for p in previews if code in (p.home, p.away)]
    if not previews:
        console.print("[yellow]No fixtures found for that round.[/yellow]")
        return 1

    for view in previews:
        chance = view.win_probability * 100
        console.print(
            f"\n[bold]{view.home_name}[/bold] (home) vs [bold]{view.away_name}[/bold]"
            f"  ·  round {view.game.round_number}"
            f"  ·  {view.game.date:%a %d %b %H:%M}" if view.game.date else ""
        )
        console.print(f"[dim]{view.home} win probability {chance:.0f}%[/dim]")

        table = Table(show_header=True, header_style="bold")
        table.add_column("Position")
        table.add_column(view.home, overflow="fold")
        table.add_column("PIR", justify="right")
        table.add_column(view.away, overflow="fold")
        table.add_column("PIR", justify="right")
        table.add_column("Edge")

        for spot in view.positions:
            depth = matchups.DEPTH[spot.position]
            for rank in range(depth):
                home = spot.home[rank] if rank < len(spot.home) else None
                away = spot.away[rank] if rank < len(spot.away) else None
                edge = ""
                if rank == 0:
                    if spot.edge == "home":
                        edge = f"[green]{view.home} +{spot.gap:.1f}[/green]"
                    elif spot.edge == "away":
                        edge = f"[green]{view.away} +{spot.gap:.1f}[/green]"
                    elif not spot.complete:
                        edge = "[dim]not enough form[/dim]"
                    else:
                        edge = "[dim]level[/dim]"
                table.add_row(
                    spot.position if rank == 0 else "",
                    _matchup_name(home),
                    f"{home.pir:.1f}" if home and home.games else "–",
                    _matchup_name(away),
                    f"{away.pir:.1f}" if away and away.games else "–",
                    edge,
                )
        console.print(table)

        if view.dominators:
            for player in view.dominators:
                console.print(
                    f"  [bold green]{player.name}[/bold green] ({player.club}, "
                    f"{player.position}) — nobody opposite him is close"
                )
    return 0


def _matchup_name(form) -> str:
    """A player's name, marked when he will not be on the floor."""
    if form is None:
        return "[dim]–[/dim]"
    if not form.available:
        return f"[red]{form.name} ({form.status})[/red]"
    if not form.games:
        return f"[dim]{form.name} (no data)[/dim]"
    return form.name


def cmd_missing(args: argparse.Namespace) -> int:
    """List the played fixtures still without a per-player box score.

    This is the worklist for collecting new games: every row is a fixture whose
    numbers nobody has, with whatever link the tracker offers. Games already in
    ``data/preseason/`` do not appear, so a rerun after a new round of
    friendlies shows only what actually changed.
    """
    from . import boxscores, collected, preseason as preseason_module

    state = _state(args)
    transcribed = collected.load()

    table = Table(title="Preseason games still uncovered")
    for column in ("Club", "Date", "Opponent", "Score", "Link"):
        table.add_column(column, overflow="fold")

    rows = 0
    for game in state.preseason:
        if game.cancelled or game.team_score is None:
            continue
        if args.team and game.team_code != args.team.upper():
            continue
        if game.stats_url and boxscores.supported(game.stats_url):
            continue
        if preseason_module._collected_for(game, transcribed.get(game.team_code, [])):
            continue
        rows += 1
        table.add_row(
            game.team_code,
            collected.parse_date(game.date_label) or game.date_label,
            game.opponent[:30],
            f"{game.team_score}-{game.opponent_score}",
            game.stats_url or "[dim]none[/dim]",
        )

    console.print(table)
    console.print(
        f"[dim]{rows} fixtures without per-player numbers. "
        "See data/preseason/SCHEMA.md to add one, and sources-<CLUB>.json for "
        "where that club's box scores have been found before.[/dim]"
    )
    return 0


def cmd_prices(args: argparse.Namespace) -> int:
    """Pull the fantasy game's current prices into the data file."""
    from . import prices

    try:
        changes = prices.refresh()
    except (prices.MissingToken, prices.TokenRefused) as error:
        console.print(str(error), style="red", markup=False, soft_wrap=True)
        return 1
    console.print(f"Updated [bold]{len(changes)}[/bold] prices")
    movers = sorted(
        (c for c in changes if c.old is not None),
        key=lambda c: abs(c.new - c.old),
        reverse=True,
    )
    for change in movers[: args.top]:
        console.print(
            f"  {change.name:28} {change.club}  {change.old:5.1f} -> {change.new:5.1f}"
            f"  ({change.new - change.old:+.1f})"
        )
    return 0


def cmd_round_points(args: argparse.Namespace) -> int:
    """Write the fantasy game's own points per round to the committed data file."""
    from . import fantasy_join, prices

    ids = fantasy_join.round_point_ids()
    count = prices.write_round_points(ids, cached_only=args.cached_only)
    players = len(prices.committed_round_scores())
    console.print(f"Wrote {players} players, {count} player-rounds to {prices.ROUND_POINTS.name}", soft_wrap=True)
    return 0


def cmd_identity_check(args: argparse.Namespace) -> int:
    """Say loudly when a league or fantasy player is missing from the identity file."""
    from . import identity

    try:
        doc, snapshot, clubs = identity.load_inputs()
    except identity.FileProblem as error:
        console.print(f"[red]{error}[/red]", soft_wrap=True)
        return 1
    try:
        league = identity.league_players(args.season, ttl=0 if args.no_cache else None)
    except (RuntimeError, OSError, ValueError) as error:
        console.print(f"[red]The league data could not be read: {error}[/red]", soft_wrap=True)
        return 1

    from . import fantasy_join, overrides

    if args.write:
        links = fantasy_join.auto_link(doc, snapshot, clubs, league, set())
        identity.IDENTITY.write_text(identity.dump(links.doc), encoding="utf-8")
        doc = links.doc
        console.print(f"Wrote {len(links.added)} new or linked entries to {identity.IDENTITY.name}", soft_wrap=True)
        for entry in links.added:
            console.print(f"  {entry['code']} · {entry['name']} · fantasy id {entry['fantasy_id']} · {entry['slug']}",
                          soft_wrap=True, markup=False)
    problems = identity.check(doc, snapshot, clubs, league, identity.known_fantasy_ids(),
                              overrides.fantasy().get("players", []))
    if not problems:
        console.print(identity.summary(doc), soft_wrap=True)
        return 0
    groups: dict[str, list[str]] = {}
    for problem in problems:
        groups.setdefault(problem.kind, []).append(problem.detail)
    for kind, details in groups.items():
        console.print(f"[bold red]{kind}[/bold red] ({len(details)})", soft_wrap=True)
        for detail in details:
            console.print(f"  {detail}", soft_wrap=True, markup=False)
    console.print(f"{len(problems)} problems", soft_wrap=True)
    return 1


#: The parts ``site-data --refresh`` can download fresh.
REFRESH_PARTS = ("injuries", "stats")


def _refresh_parts(text: str) -> frozenset[str]:
    """A ``--refresh`` value: a comma-separated list of :data:`REFRESH_PARTS`."""
    parts = text.split(",")
    for part in parts:
        if part not in REFRESH_PARTS:
            raise argparse.ArgumentTypeError(
                f"unknown part {part!r}; the parts are: {', '.join(REFRESH_PARTS)}, separated by commas")
    return frozenset(parts)


def cmd_site_data(args: argparse.Namespace) -> int:
    """Write the data files the public site is built from; changes no tracked file. Ends, also
    after a failure, with the ``network:`` line on the error output (:data:`http.counts`).

    With ``--refresh``, the parts it names are downloaded fresh and every other read is answered
    from a kept copy however old."""
    from contextlib import nullcontext

    from . import http

    http.reset_counts()
    try:
        with http.kept_however_old() if args.refresh else nullcontext():
            return _site_data(args)
    finally:
        print(http.counts.line(), file=sys.stderr)


def _site_data(args: argparse.Namespace) -> int:
    import dataclasses
    from datetime import date, datetime, timezone
    from pathlib import Path

    from . import (accuracy, box_scores, domestic, earlier_seasons, identity, injury_list, latest_video, news_feed,
                   news_images, onoff_files, overrides, playbyplay, shot_map, shots, site_data, site_images)

    try:
        images = site_images.enabled()
    except site_images.SettingError as error:
        print(error, file=sys.stderr)
        return 1
    identity_doc, club_table = identity.load_identity(), site_data.load_club_table()
    try:
        # Strict: a box score still unreadable after the retries (the league feed's rate limit on an
        # empty cache) stops the export, so a thinner one is never written; with stats refreshed,
        # that game is named as a problem game instead and the others go on.
        state = _state(args, with_injuries=False, with_preseason=False, read_only=True, strict=True,
                       fresh="stats" in (args.refresh or ()), check_points=True)
    except (RuntimeError, OSError, ValueError) as error:
        console.print(f"[red]The league data could not be read: {error}[/red]", soft_wrap=True)
        return 1
    state, links = site_data.with_new_links(state, identity_doc, club_table, ttl=0 if args.no_cache else None)
    identity_doc = links.doc
    try:
        earlier = earlier_seasons.load()
    except earlier_seasons.ScheduleUnreadable as error:
        console.print(f"[red]{error}[/red]", soft_wrap=True)
        return 1
    refresh = args.refresh or frozenset()
    stats = "stats" in refresh
    injuries = injury_list.load_inputs(
        overrides.INJURIES, overrides.GAME_INJURIES,
        ttl=0 if args.no_cache else None, today=date.today(), fresh="injuries" in refresh,
    )
    state, identity_doc = site_data.with_injured_fantasy_only(state, identity_doc, club_table, injuries)
    season_shots = shots.fetch(state.season, state.games, ttl=0 if args.no_cache else None, fresh=stats)
    rebuilt = playbyplay.fetch(state.season, state.games, state.gamelog, ttl=0 if args.no_cache else None,
                               fresh=stats)
    try:
        leagues = domestic.read(state.teams, state.players, ttl=0 if args.no_cache else None, fresh=stats)
    except domestic.MissingClub as error:
        console.print(f"[red]{error}[/red]", soft_wrap=True)
        console.print("[red]Nothing written[/red]", soft_wrap=True)
        return 1
    previous_news, no_previous = news_feed.read_previous(args.previous_news)
    if previous_news is None:
        console.print(f"News feed: started a new baseline ({no_previous})", soft_wrap=True, markup=False)
    now = datetime.now(timezone.utc)
    try:
        def build(league_state, say) -> dict:
            return site_data.build(
                league_state, identity_doc, club_table, now=now, injuries=injuries, earlier=earlier,
                shots=season_shots, rebuilt=rebuilt, domestic=leagues, say=say,
            )

        def rebuild(lines) -> dict:
            return build(dataclasses.replace(state, gamelog=lines), lambda line: None)

        files = build(state, lambda line: console.print(line, soft_wrap=True, markup=False))
        site_data.check(files)
        found = site_data.injury_readings(state, injuries, site_data.left_on(state, now.date()))
        sources, exceptions = accuracy.sources(state, now.date(), found, identity_doc), accuracy.load_exceptions()
        warnings = accuracy.run(files, sources, exceptions, rebuild=rebuild)
        # Built from the list as the checks left it, so its statuses are the ones injuries.json shows.
        files[news_feed.FILE] = news_feed.build(previous_news, files["players.json"], files["injuries.json"], now,
                                                   files["clubs.json"])
        warnings += accuracy.run(files, sources, exceptions, checks=(accuracy.news_items,))
        warnings = [*links.warnings, *warnings]
        files[accuracy.WARNINGS_FILE] = {"warnings": warnings}
        # A repair must leave every file in its schema; one that does not is refused like any other.
        site_data.check(files)
    except site_data.Refusal as refusal:
        for problem in refusal.problems:
            console.print(problem, soft_wrap=True, markup=False)
        console.print(f"[red]Nothing written: {len(refusal.problems)} problems[/red]", soft_wrap=True)
        return 1
    for warning in warnings:
        console.print(f"Accuracy warning · {warning['check']} · {warning['item']}: shown {warning['shown']!r}, "
                      f"expected {warning['expected']!r}", soft_wrap=True, markup=False)
    console.print(f"News feed: {len(news_feed.new_items(files[news_feed.FILE]))} new items", soft_wrap=True)
    for row in injury_list.report_lines(files["injuries.json"]):
        console.print(row, soft_wrap=True, markup=False)
    for problem in state.box_problems:
        console.print(f"Box score problem · {state.season}-{problem.game_code} · {problem.reason}",
                      soft_wrap=True, markup=False)
    if "injuries" in refresh and not injury_list.press_read(files["injuries.json"]):
        console.print("[red]Nothing written: no injury press source could be read[/red]", soft_wrap=True)
        return 1
    out = Path(args.out)
    if images:
        saved, failed = site_images.save(files, state, out, lambda line: print(line, file=sys.stderr))
        drawn, not_drawn = news_images.save(files, out, lambda line: print(line, file=sys.stderr))
    files[latest_video.FILE], video_line = latest_video.build(out, args.previous_video, images=images)
    console.print(video_line, soft_wrap=True, markup=False)
    site_data.write(files, out)
    per_player = [name for name in files if name.startswith(site_data.PLAYER_FOLDER)]
    per_game = [name for name in files if name.startswith(box_scores.FOLDER)]
    per_shots = [name for name in files if name.startswith(shot_map.FOLDER)]
    per_onoff = [name for name in files if name.startswith(onoff_files.FOLDER)]
    shared = [name for name in files if name not in {*per_player, *per_game, *per_shots, *per_onoff}]
    console.print(
        f"Wrote {', '.join(shared)} and {len(per_player)} player files, {len(per_shots)} shot files, "
        f"{len(per_onoff)} on/off files and "
        f"{len(per_game)} box scores "
        f"to [bold]{out}[/bold] — "
        f"{len(files['clubs.json']['clubs'])} clubs, "
        f"{len(files['players.json']['players'])} players, {len(files['games.json']['games'])} games",
        soft_wrap=True,
    )
    if images:
        console.print(f"Images: {saved} saved, {failed} failed", soft_wrap=True)
        console.print(f"News images: {drawn} drawn, {not_drawn} failed", soft_wrap=True)
    return 0


def cmd_due(args: argparse.Namespace) -> int:
    """Print which refreshes are due as one JSON object; exit 1, with no decision, when the fixture
    list cannot be read. Reads no token."""
    import json
    from datetime import datetime, timezone

    from . import api, due

    now = args.now or datetime.now(timezone.utc).replace(microsecond=0)
    try:
        games = api.get_games(args.season, fresh=True, max_pages=due.FIXTURE_PAGES)
    except (RuntimeError, ValueError) as error:
        print(f"The fixture list could not be read: {error}", file=sys.stderr)
        return 1
    print(json.dumps(due.decide(now, due.fixtures(games), due.read_status(args.status)), ensure_ascii=False))
    return 0


def cmd_injury_changes(args: argparse.Namespace) -> int:
    """Print whether the injury list built into ``--built`` differs from the live one, as one JSON
    object; exits 0 either way."""
    import json
    from pathlib import Path

    from . import injury_changes

    print(json.dumps(injury_changes.verdict(Path(args.built), args.live), ensure_ascii=False))
    return 0


def cmd_translate_phrases(args: argparse.Namespace) -> int:
    """Translate the injury wording the site shows as written and write the approved versions into
    the site data; a failed or skipped translation leaves the wording as written and exits 0."""
    from pathlib import Path

    from . import phrase_translation

    phrase_translation.run(Path(args.site_data), Path(args.saved),
                           translate=phrase_translation.claude, review=phrase_translation.claude)
    return 0


def _utc_time(text: str):
    """A ``--now`` value: an ISO time, read as UTC when it names no offset."""
    from datetime import datetime, timezone

    try:
        moment = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError as error:
        raise argparse.ArgumentTypeError(f"not a time: {text!r}") from error
    return moment.replace(tzinfo=timezone.utc) if moment.tzinfo is None else moment.astimezone(timezone.utc)


def cmd_earlier_seasons(args: argparse.Namespace) -> int:
    """Load the earlier seasons' box scores (filling the cache) and count what was read."""
    from . import earlier_seasons

    try:
        seasons = earlier_seasons.load()
    except earlier_seasons.ScheduleUnreadable as error:
        console.print(f"[red]{error}[/red]", soft_wrap=True)
        return 1
    if not seasons:
        console.print("no earlier seasons", soft_wrap=True)
        return 0
    table = Table(title="Earlier seasons: games, and box scores read and missing")
    for heading in ("Season", "Games", "Played", "Read", "Missing", "Player lines"):
        table.add_column(heading, justify="left" if heading == "Season" else "right")
    for season in seasons:
        played = sum(game.played for game in season.games)
        table.add_row(
            season.season, str(len(season.games)), str(played),
            str(played - len(season.missing)), str(len(season.missing)), str(len(season.lines)),
        )
    console.print(table)
    return 0


def build_parser() -> argparse.ArgumentParser:
    from .due import STATUS_ADDRESS
    from .injury_changes import LIVE_ADDRESS as INJURIES_ADDRESS

    parser = argparse.ArgumentParser(prog="elfantasy", description=__doc__)
    parser.add_argument("--season", default=config.CURRENT_SEASON)
    parser.add_argument("--no-cache", action="store_true", help="bypass the disk cache")
    parser.add_argument(
        "--no-preseason",
        action="store_true",
        help="ignore preseason friendlies; use EuroLeague games only",
    )
    parser.add_argument("-v", "--verbose", action="store_true")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("teams", help="clubs, roster sizes and Elo ratings")
    p.set_defaults(func=cmd_teams)

    p = sub.add_parser("injuries", help="current injury report")
    p.add_argument("--team", help="filter by club code, e.g. PAR")
    p.set_defaults(func=cmd_injuries)

    p = sub.add_parser("preseason", help="preseason results and form")
    p.set_defaults(func=cmd_preseason)

    p = sub.add_parser("schedule", help="upcoming fixtures with win probability")
    p.add_argument("--limit", type=int, default=20)
    p.add_argument("--team")
    p.set_defaults(func=cmd_schedule)

    p = sub.add_parser("project", help="projected fantasy PIR for a round")
    p.add_argument("--round", type=int, help="round number (default: next)")
    p.add_argument("--team")
    p.add_argument("--top", type=int, default=25)
    p.add_argument("--explain", action="store_true")
    p.set_defaults(func=cmd_project)

    p = sub.add_parser("form", help="preseason minutes and PIR per player")
    p.add_argument("--team")
    p.add_argument("--top", type=int, default=25)
    p.add_argument("--min-games", type=int, default=1)
    p.add_argument(
        "--position",
        choices=["guard", "forward", "center", "g", "f", "c"],
        help="only one position",
    )
    p.add_argument("--by-minute", action="store_true", help="rank by PIR per minute")
    p.set_defaults(func=cmd_form)

    p = sub.add_parser("audit", help="cross-check the box scores that were read")
    p.set_defaults(func=cmd_audit)

    p = sub.add_parser("matchup", help="a round previewed position by position")
    p.add_argument("--round", type=int, help="round number (default: next)")
    p.add_argument("--team")
    p.set_defaults(func=cmd_matchup)

    p = sub.add_parser("missing", help="played fixtures still without a box score")
    p.add_argument("--team")
    p.set_defaults(func=cmd_missing)

    p = sub.add_parser("export", help="write a JSON snapshot for the web report")
    p.add_argument("--out", default="report-data.json")
    p.set_defaults(func=cmd_export)

    p = sub.add_parser("report", help="render the standalone HTML report")
    p.add_argument("--out", default="report.html")
    p.set_defaults(func=cmd_report)

    p = sub.add_parser("prices", help="refresh fantasy prices from the game (needs a token)")
    p.add_argument("--top", type=int, default=15, help="biggest movers to list")
    p.set_defaults(func=cmd_prices)

    p = sub.add_parser("round-points", help="write the game's own points per round to data/ "
                       "(cached answers, then the game when a token is set)")
    p.add_argument("--cached-only", action="store_true",
                   help="use only the cached answers: never read the token or ask the game")
    p.set_defaults(func=cmd_round_points)

    p = sub.add_parser("identity-check", help="check the player identity file (changes no file without --write)")
    p.add_argument("--write", action="store_true",
                   help="first write the links the site export makes by itself into data/player-identity.json")
    p.set_defaults(func=cmd_identity_check)

    p = sub.add_parser("site-data", help="write the public site's data files (changes no tracked file)")
    p.add_argument("--out", required=True, help="folder to write into; created when missing")
    p.add_argument("--previous-news", help="the news.json the site published last time: a local path or an https "
                   "address; without it the news feed starts a new baseline")
    p.add_argument("--previous-video", help="the latest-video.json the site published last time: a local path or "
                   "an https address; its video is kept when YouTube gives no newest video this build")
    p.add_argument("--refresh", type=_refresh_parts, metavar="PARTS",
                   help="download these parts fresh and answer every other read from kept copies however "
                   f"old; comma-separated, of: {', '.join(REFRESH_PARTS)}. With injuries, exits 1 and "
                   "writes nothing when no injury press page could be read; with stats, when the fixture "
                   "list, the clubs or the rosters could not be read")
    p.set_defaults(func=cmd_site_data)

    p = sub.add_parser("due", help="decide which refreshes are due: the hourly check (needs no token)")
    p.add_argument("--status", default=STATUS_ADDRESS,
                   help="the live site's status.json: an https address or a local path")
    p.add_argument("--now", type=_utc_time, help="the moment to decide for, UTC (default: now; for dry runs)")
    p.set_defaults(func=cmd_due)

    p = sub.add_parser("injury-changes", help="compare a freshly built injury list with the live one: the "
                       "hourly injury check (needs no token)")
    p.add_argument("--built", required=True, help="the folder `site-data --out` wrote")
    p.add_argument("--live", default=INJURIES_ADDRESS,
                   help="the live site's injuries.json: an https address or a local path")
    p.set_defaults(func=cmd_injury_changes)

    p = sub.add_parser("translate-phrases", help="translate the injury wording shown as written with Claude Code "
                       "(needs CLAUDE_CODE_OAUTH_TOKEN; changes no tracked file)")
    p.add_argument("--site-data", required=True, help="the folder `site-data --out` wrote; its "
                   "injury-phrases.json is written again")
    p.add_argument("--saved", required=True, help="the saved phrase list kept between runs; created when missing")
    p.set_defaults(func=cmd_translate_phrases)

    p = sub.add_parser(
        "earlier-seasons", help="load earlier seasons' box scores into the cache (changes no tracked file)"
    )
    p.set_defaults(func=cmd_earlier_seasons)

    p = sub.add_parser("player", help="one player's baseline, status and projection")
    p.add_argument("name")
    p.set_defaults(func=cmd_player)

    p = sub.add_parser("onoff", help="one player's numbers with and without each teammate")
    p.add_argument("name")
    p.set_defaults(func=cmd_onoff)

    p = sub.add_parser(
        "domestic", help="each club's Liga ACB regular-season games read; changes no tracked file"
    )
    p.set_defaults(func=cmd_domestic)

    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    logging.basicConfig(
        level=logging.INFO if args.verbose else logging.WARNING,
        format="%(levelname)s %(name)s: %(message)s",
    )
    from . import http, identity

    try:
        http.any_age()
    except http.SettingError as error:
        print(error, file=sys.stderr)
        return 1
    try:
        return args.func(args)
    except identity.FileProblem as error:
        console.print(f"[red]{error}[/red]", soft_wrap=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
