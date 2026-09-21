"""Snapshot the league state as JSON for the web report.

The report is a static page, so it cannot scrape or call the API itself. This
writes everything it needs — rosters, availability and preseason results — into
one file, stamped with the time it was taken.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from . import config
from .analyze import LeagueState
from .models import InjuryStatus


def snapshot(state: LeagueState) -> dict:
    """Build the report payload.

    Deliberately carries no previous-season statistics: before a ball has been
    thrown up, availability and preseason minutes and PIR are the only current
    evidence. Per-club preseason coverage travels with the data so the page can
    say which numbers are real and which games nobody published readably.
    """
    from . import overrides

    # What the fantasy game charges. A PIR is only worth what it costs, so the
    # price travels with the player and the page divides one by the other.
    price = overrides.prices(roster=state.players)

    injury_by_code = {
        code: injury for code, injury in state._injury_index.items()
    }
    matched_ids = {id(injury) for injury in injury_by_code.values()}

    clubs = []
    for team in sorted(state.teams, key=lambda t: t.name):
        preseason = [g for g in state.preseason if g.team_code == team.code]
        decided = [g for g in preseason if g.won is not None]
        roster = sorted(state.roster(team.code), key=lambda p: p.name)

        clubs.append(
            {
                "code": team.code,
                "name": team.name,
                "alias": team.alias,
                "country": team.country,
                "wins": sum(1 for g in decided if g.won),
                "losses": sum(1 for g in decided if not g.won),
                "results": [
                    {
                        "opponent": g.opponent,
                        "date": g.date_label,
                        "for": g.team_score,
                        "against": g.opponent_score,
                        "won": g.won,
                        "cancelled": g.cancelled,
                        "readable": _was_read(state, team.code, g),
                    }
                    for g in preseason
                ],
                "coverage": _coverage(state, team.code),
                "players": [
                    {
                        "name": _display_name(p.name),
                        "position": p.position,
                        "positions": list(p.positions),
                        "price": price.get(p.name),
                        "registered": p.active,
                        "dorsal": p.dorsal,
                        "age": p.age,
                        "height": p.height,
                        "status": (
                            injury_by_code[p.code].status.value
                            if p.code in injury_by_code
                            else InjuryStatus.AVAILABLE.value
                        ),
                        "note": (
                            injury_by_code[p.code].note if p.code in injury_by_code else ""
                        ),
                        "round": (
                            injury_by_code[p.code].round_label
                            if p.code in injury_by_code
                            else ""
                        ),
                        **_form(state, p),
                    }
                    for p in roster
                ],
            }
        )

    # Injuries the roster feed cannot confirm yet, kept rather than dropped:
    # several clubs had not finished registering players at snapshot time.
    unmatched = [
        {
            "name": injury.player_name,
            "club": injury.team_code,
            "status": injury.status.value,
            "note": injury.note,
            "round": injury.round_label,
        }
        for injury in state.injuries
        if id(injury) not in matched_ids
    ]

    next_game = state.upcoming(limit=1)
    return {
        "season": state.season,
        "basis": "season" if state.stats_season == config.CURRENT_SEASON else "preseason",
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "opening_tip": next_game[0].date.isoformat() if next_game and next_game[0].date else None,
        "clubs": clubs,
        "unmatched_injuries": unmatched,
        "fixtures": _fixtures(state),
    }


def _fixtures(state: LeagueState) -> list[dict]:
    """The next round, previewed position by position.

    A lineup is filled by position, so what matters before a round is not who
    is good but who is good against what he is about to face.
    """
    from . import matchups

    views = []
    for view in matchups.round_preview(state):
        views.append(
            {
                "round": view.game.round_number,
                "date": view.game.date.isoformat() if view.game.date else None,
                "home": {"code": view.home, "name": view.home_name},
                "away": {"code": view.away, "name": view.away_name},
                "home_win": round(view.win_probability, 3),
                "positions": [
                    {
                        "position": spot.position,
                        "edge": spot.edge,
                        "gap": round(spot.gap, 1),
                        "measured": spot.complete,
                        "home": _lineup(spot.home, matchups.DEPTH[spot.position]),
                        "away": _lineup(spot.away, matchups.DEPTH[spot.position]),
                    }
                    for spot in view.positions
                ],
                "dominators": [
                    {"name": _display_name(p.name), "club": p.club, "position": p.position,
                     "pir": round(p.pir, 1)}
                    for p in view.dominators
                ],
            }
        )
    return views


def _lineup(side: list, depth: int) -> list[dict]:
    """The players who will take the minutes at one position."""
    return [
        {
            "name": _display_name(player.name),
            "games": player.games,
            "minutes": round(player.minutes, 1),
            "pir": round(player.pir, 1) if player.games else None,
            "status": player.status,
            "available": player.available,
        }
        for player in side[:depth]
    ]


def _coverage(state: LeagueState, code: str) -> dict:
    report = state.preseason_coverage.get(code)
    if report is None:
        return {"read": 0, "total": 0, "missing": []}
    return {
        "read": len(report.read),
        "total": report.total,
        "missing": report.unreadable + report.unlinked,
        "rejected": report.rejected,
    }


def _form(state: LeagueState, player) -> dict:
    """Current minutes and PIR for one player.

    Before the competition starts that means friendlies; once real games are
    being played it means those instead, and the page relabels itself. Which
    basis was used travels with the numbers so the two are never mistaken for
    each other.
    """
    if state.stats_season == config.CURRENT_SEASON:
        season = state.stats.get(player.code)
        if season and season.games_played:
            return {
                "form": {
                    "basis": "season",
                    "games": int(season.games_played),
                    "minutes": round(season.minutes, 1),
                    "pir": round(season.pir, 1),
                    "pir_per_minute": round(season.pir_per_minute, 3),
                    "log": [],
                }
            }
        return {"form": None}

    line = state.preseason_stats.get(player.code)
    if line is None or not line.games:
        return {"form": None, "why": _why_no_form(state, player)}
    return {
        "form": {
            "basis": "preseason",
            "games": line.games,
            "minutes": round(line.minutes, 1),
            "pir": round(line.pir, 1),
            "pir_per_minute": round(line.pir_per_minute, 3),
            "log": [
                {
                    "opponent": entry.opponent,
                    "date": entry.date,
                    "minutes": round(entry.minutes, 1),
                    "pir": round(entry.pir, 1),
                    "source": entry.source,
                }
                for entry in line.per_game
            ],
        }
    }


def _was_read(state: LeagueState, code: str, game) -> bool:
    """Whether this fixture's box score is one the numbers came from."""
    report = state.preseason_coverage.get(code)
    if report is None:
        return False
    return f"{game.opponent} ({game.date_label})" in report.read


def _why_no_form(state: LeagueState, player) -> str:
    """Explain a blank, so a missing star does not look like a broken page.

    A player with no preseason number either did not appear in the games whose
    box scores could be read, or plays for a club none of whose games could be
    read. Those mean very different things to someone picking a team.
    """
    report = state.preseason_coverage.get(player.team_code)
    if report is None or not report.read:
        return "no readable box scores for this club yet"
    games = "game" if len(report.read) == 1 else "games"
    return f"did not appear in the {len(report.read)} {games} read"


def _display_name(name: str) -> str:
    """Turn ``SURNAME, FIRST`` into ``First Surname``."""
    if "," not in name:
        return name.title()
    surname, first = (part.strip() for part in name.split(",", 1))
    return f"{first.title()} {surname.title()}"


def write(state: LeagueState, path: Path) -> Path:
    path.write_text(json.dumps(snapshot(state), indent=2), encoding="utf-8")
    return path


TEMPLATE = Path(__file__).with_name("report_template.html")


def write_report(state: LeagueState, path: Path) -> Path:
    """Render the standalone HTML report with the snapshot embedded.

    The page cannot reach the API or the scraped sources itself, so the data is
    inlined. ``</`` is escaped so a club or player name can never close the
    script element early.
    """
    payload = json.dumps(snapshot(state), separators=(",", ":")).replace("</", "<\\/")
    path.write_text(TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", payload), encoding="utf-8")
    return path
