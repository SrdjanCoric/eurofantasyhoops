"""Command line interface."""

from __future__ import annotations

import argparse
import logging
import sys

from rich.console import Console
from rich.table import Table

from . import analyze, config, export, fantasy
from .models import InjuryStatus

console = Console()


def _state(args: argparse.Namespace, **overrides) -> analyze.LeagueState:
    ttl = 0 if getattr(args, "no_cache", False) else None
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
        f"(baseline: {state.stats_season})"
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

    state = _state(args)
    path = export.write_report(state, Path(args.out))
    console.print(f"Wrote [bold]{path}[/bold] — open it in a browser")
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

    lines.sort(key=lambda line: -(line.pir_per_minute if args.by_minute else line.pir))
    table = Table(title="Preseason form — minutes and PIR from friendlies")
    for column in ("Player", "Club", "G", "Min", "PIR", "PIR/min", "Status"):
        table.add_column(column)

    by_code = {p.code: p for p in state.players}
    for line in lines[: args.top]:
        player = by_code.get(line.player_code)
        injury = state.injury_for(player) if player else None
        table.add_row(
            line.player_name,
            line.team_code,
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
    from . import boxscores, preseason as preseason_module

    state = _state(args)
    by_team: dict[str, list] = {}
    for player in state.players:
        by_team.setdefault(player.team_code, []).append(player)

    table = Table(title="Box score audit")
    for column in ("Club", "Opponent", "Reported", "Box", "Minutes", "Matched", "Source", "Verdict"):
        table.add_column(column)

    problems = 0
    for game in state.preseason:
        if game.team_score is None or game.cancelled:
            continue
        if not boxscores.supported(game.stats_url):
            continue
        box = boxscores.fetch(game.stats_url)
        side = preseason_module._our_side(box, by_team.get(game.team_code, [])) if box else None
        if side is None:
            continue

        minutes = sum(line.minutes for line in side)
        points = sum(line.points for line in side)
        matched = sum(
            1
            for line in side
            if __import__("elfantasy.names", fromlist=["best_match"]).best_match(
                line.name, by_team.get(game.team_code, []), key=lambda p: p.name,
                on_unique_part=True,
            )
        )
        objection = preseason_module.check(side, game.team_score)
        if objection:
            problems += 1
        table.add_row(
            game.team_code,
            game.opponent[:26],
            str(game.team_score),
            f"{points:.0f}" if points else "—",
            f"{minutes:.0f}",
            f"{matched}/{len(side)}",
            box.source,
            "[red]rejected[/red]" if objection else "[green]ok[/green]",
        )

    console.print(table)
    console.print(
        "[dim]Reported is the score on the fixture list; Box is the points in the box score. "
        "Where both exist they must agree.[/dim]"
    )
    return 1 if problems else 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="elfantasy", description=__doc__)
    parser.add_argument("--season", default=config.CURRENT_SEASON)
    parser.add_argument("--no-cache", action="store_true", help="bypass the disk cache")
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
    p.add_argument("--by-minute", action="store_true", help="rank by PIR per minute")
    p.set_defaults(func=cmd_form)

    p = sub.add_parser("audit", help="cross-check the box scores that were read")
    p.set_defaults(func=cmd_audit)

    p = sub.add_parser("export", help="write a JSON snapshot for the web report")
    p.add_argument("--out", default="report-data.json")
    p.set_defaults(func=cmd_export)

    p = sub.add_parser("report", help="render the standalone HTML report")
    p.add_argument("--out", default="report.html")
    p.set_defaults(func=cmd_report)

    p = sub.add_parser("player", help="one player's baseline, status and projection")
    p.add_argument("name")
    p.set_defaults(func=cmd_player)

    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    logging.basicConfig(
        level=logging.INFO if args.verbose else logging.WARNING,
        format="%(levelname)s %(name)s: %(message)s",
    )
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
