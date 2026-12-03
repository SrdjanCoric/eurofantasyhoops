"""Snapshot the league state as JSON for the web report.

The report is a static page, so it cannot scrape or call the API itself. This
writes everything it needs — rosters, availability, this season's numbers,
preseason results and the next round's projections — into one file, stamped
with the time it was taken. Season and preseason numbers travel side by side so
the page can switch between them without being regenerated.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from . import analyze
from .analyze import LeagueState
from .models import InjuryStatus


def snapshot(state: LeagueState) -> dict:
    """Build the report payload.

    Form is this season's games, with preseason friendlies alongside when they
    were loaded. Per-club preseason coverage travels with the data so the page
    can say which numbers are real and which games nobody published readably.
    Each player's projection for the next round comes twice — with and without
    preseason — so the page's preseason switch changes the picks too.
    """
    from . import overrides

    # What the fantasy game charges. A PIR is only worth what it costs, so the
    # price travels with the player and the page divides one by the other.
    price = overrides.prices(roster=state.players)
    # The game's own points so far: PIR with its bonus for winning.
    points = overrides.points(roster=state.players)
    # Share of the game's teams that have him, as of the last price refresh.
    owned = overrides.owned(roster=state.players)
    # His price at the start of each round, to show what each game did to it.
    price_log = overrides.price_log(roster=state.players)

    injury_by_code = {
        code: injury for code, injury in state._injury_index.items()
    }
    matched_ids = {id(injury) for injury in injury_by_code.values()}

    from . import gamelog

    last_season = gamelog.points_per_game(state.baseline_log)

    turns = analyze.round_turns(state.upcoming())
    projected = _projections(state, with_preseason=False)
    projected_pre = (
        _projections(state, with_preseason=True) if state.with_preseason else {}
    )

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
                        "points": points.get(p.name),
                        "owned": owned.get(p.name),
                        "price_log": {str(k): v for k, v in price_log.get(p.name, {}).items()},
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
                        "last_season": _last_season(last_season.get(p.code)),
                        "next": _next(
                            projected.get(p.code), projected_pre.get(p.code), turns
                        ),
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
        "baseline": state.stats_season,
        "has_season": bool(state.current),
        "has_preseason": state.with_preseason and bool(state.preseason_stats),
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "next_round": next_game[0].round_number if next_game else None,
        "next_tip": next_game[0].date.isoformat() if next_game and next_game[0].date else None,
        "clubs": clubs,
        "coaches": _coaches(overrides.fantasy()),
        "unmatched_injuries": unmatched,
        "schedule": _schedule(state),
        "allowed": _allowed(state),
        "turns": _turn_days(next_game[0].round_number, state, turns) if next_game else [],
        "results": _results(state),
        "later": _later(state),
        "fixtures": {
            "season": _fixtures(state, "season", turns, price),
            "preseason": (
                _fixtures(state, "preseason", turns, price) if state.with_preseason else []
            ),
        },
    }


def _projections(state: LeagueState, *, with_preseason: bool) -> dict:
    """The next round's projections, keyed by player code."""
    return {
        p.player.code: p
        for p in analyze.project_round(state, with_preseason=with_preseason)
    }


#: How far ahead the schedule grid looks. Transfers are capped per round, so a
#: signing has to pay off over several rounds, not just the next one.
SCHEDULE_ROUNDS = 8


def _schedule(state: LeagueState, rounds: int = SCHEDULE_ROUNDS) -> dict:
    """Every club's next few fixtures with its chance of winning each.

    Win probability is the whole difficulty measure: it already folds in the
    opponent's strength and who is at home. Preseason form is left out, as it is
    everywhere else by default.
    """
    from . import ratings

    upcoming = state.upcoming()
    if not upcoming:
        return {"rounds": [], "clubs": []}
    first = upcoming[0].round_number
    wanted = sorted({g.round_number for g in upcoming if g.round_number < first + rounds})
    window = [g for g in upcoming if g.round_number in wanted]
    turns = analyze.round_turns(window)
    split = {
        r for r in wanted
        if len({turns[g.game_code][0] for g in window if g.round_number == r and g.game_code in turns}) > 1
    }

    clubs = []
    for team in sorted(state.teams, key=lambda t: t.code):
        games = [
            {
                "round": g.round_number,
                "opponent": g.opponent_of(team.code),
                "home": g.is_home_for(team.code),
                "win": round(
                    ratings.win_probability(
                        state.elo, g.home_code, g.away_code, for_team=team.code
                    ),
                    3,
                ),
                "turn": turns[g.game_code][0] if g.round_number in split and g.game_code in turns else None,
                "date": g.date.isoformat() if g.date else None,
            }
            for g in window
            if team.code in (g.home_code, g.away_code)
        ]
        clubs.append({"code": team.code, "name": team.name, "games": games})
    return {"rounds": wanted, "clubs": clubs}


def _turn_days(round_number: int, state: LeagueState, turns: dict) -> list[dict]:
    """The game days of one round, in order."""
    days = sorted({
        turns[g.game_code]
        for g in state.upcoming()
        if g.round_number == round_number and g.game_code in turns
    })
    return [{"turn": turn, "date": day.isoformat()} for turn, day in days]


def _next(plain, with_preseason, turns: dict) -> dict | None:
    """One player's next game and projected PIR, with and without preseason."""
    if plain is None:
        return None
    return {
        "round": plain.game.round_number,
        "turn": turns.get(plain.game.game_code, (None, None))[0],
        "opponent": plain.opponent_code,
        "home": plain.is_home,
        "win": round(plain.win_probability, 3),
        "minutes": plain.projected_minutes,
        "pir": round(plain.projected_pir, 1),
        "pir_preseason": (
            round(with_preseason.projected_pir, 1) if with_preseason else None
        ),
    }


def _fixtures(state: LeagueState, basis: str, turns: dict, price: dict | None = None) -> list[dict]:
    """The next round, previewed position by position.

    A lineup is filled by position, so what matters before a round is not who
    is good but who is good against what he is about to face.
    """
    from . import matchups, overrides

    known = overrides.defenders()
    price = price or {}
    views = []
    for view in matchups.round_preview(state, basis=basis):
        views.append(
            {
                "round": view.game.round_number,
                "turn": turns.get(view.game.game_code, (None, None))[0],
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
                        "home": _lineup(spot.home, matchups.DEPTH[spot.position], known, price),
                        "away": _lineup(spot.away, matchups.DEPTH[spot.position], known, price),
                        "home_out": _missing(spot.home, price),
                        "away_out": _missing(spot.away, price),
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


def _later(state: LeagueState) -> list[dict]:
    """Every game after the next round: who plays whom, where, and the odds.

    Rosters change too much over weeks for a position-by-position preview to
    mean anything, so these carry only the pairing and the win chance.
    """
    from . import ratings

    upcoming = state.upcoming()
    if not upcoming:
        return []
    first = upcoming[0].round_number
    out = []
    for game in upcoming:
        if game.round_number <= first:
            continue
        home, away = state.team(game.home_code), state.team(game.away_code)
        out.append({
            "round": game.round_number,
            "date": game.date.isoformat() if game.date else None,
            "home": {"code": game.home_code, "name": home.name if home else game.home_code},
            "away": {"code": game.away_code, "name": away.name if away else game.away_code},
            "home_win": round(
                ratings.win_probability(state.elo, game.home_code, game.away_code,
                                        for_team=game.home_code),
                3,
            ),
        })
    return out


def _results(state: LeagueState) -> list[dict]:
    """Every finished game this season, position by position, as it was scored.

    The same layout as the next round's matchups, but with what each player
    actually got: everyone who took the floor, best fantasy score first. Players
    the roster no longer lists (released since) have no position and are left out.
    """
    from . import matchups

    position_of = {p.code: p.position for p in state.players}
    by_game: dict[int, list] = {}
    for line in state.gamelog:
        if line.played:
            by_game.setdefault(line.game_code, []).append(line)

    out = []
    finished = [g for g in state.games if g.played and g.game_code in by_game]
    for game in sorted(finished, key=lambda g: (g.round_number, g.game_code)):
        lines = by_game[game.game_code]

        def side(club: str, position: str) -> list[dict]:
            rows = [
                line for line in lines
                if line.team_code == club and position_of.get(line.player_code) == position
            ]
            rows.sort(key=lambda line: line.game_points, reverse=True)
            return [
                {
                    "name": _display_name(line.player_name),
                    "minutes": round(line.minutes, 1),
                    "pir": round(line.pir, 1),
                    "points": round(line.game_points, 1),
                    "started": line.started,
                }
                for line in rows
            ]

        home, away = state.team(game.home_code), state.team(game.away_code)
        out.append({
            "round": game.round_number,
            "date": game.date.isoformat() if game.date else None,
            "home": {"code": game.home_code, "name": home.name if home else game.home_code,
                     "score": game.home_score},
            "away": {"code": game.away_code, "name": away.name if away else game.away_code,
                     "score": game.away_score},
            "positions": [
                {
                    "position": position,
                    "home": side(game.home_code, position),
                    "away": side(game.away_code, position),
                }
                for position in matchups.POSITIONS
            ],
        })
    return out


def _coaches(fantasy: dict) -> list[dict]:
    """Every head coach the fantasy game sells, with the current price.

    The game's snapshot carries coaches as unmatched rows (no roster player is a
    coach), refreshed with every price pull; the older ``coaches`` list is the
    fallback for a club with no such row.
    """
    out: dict[str, dict] = {}
    for entry in fantasy.get("unmatched", []):
        club = entry.get("our_club") or entry.get("club")
        if entry.get("position") != "Head Coach" or not club or entry.get("price") is None:
            continue
        out[club] = {
            "name": entry["name"],
            "club": club,
            "price": float(entry["price"]),
            "owned": entry.get("owned"),
            # His price at the start of each round, keyed by round number.
            "price_log": _price_steps(entry.get("id")),
        }
    for entry in fantasy.get("coaches", []):
        club = entry.get("club")
        if club and club not in out and entry.get("price") is not None:
            out[club] = {"name": entry["name"], "club": club, "price": float(entry["price"])}
    return sorted(out.values(), key=lambda c: -c["price"])


def _price_steps(game_id: int | None) -> dict[str, float]:
    """One row of the price history: round number -> price, for the game's id."""
    from . import prices

    if game_id is None or not prices.HISTORY.exists():
        return {}
    history = json.loads(prices.HISTORY.read_text(encoding="utf-8"))
    key = str(game_id)
    return {number: row[key] for number, row in sorted(history.items(), key=lambda kv: int(kv[0])) if key in row}


def _last_season(average) -> dict | None:
    """Last season's points per game, so this season's can be read against it."""
    if average is None:
        return None
    return {"games": average.games, "points": round(average.points, 1)}


def _lineup(side: list, depth: int, known: dict | None = None, price: dict | None = None) -> list[dict]:
    """The players who will take the minutes at one position, with their cost.

    ``known`` marks the ones known as poor or as top defenders, so the player
    facing one can be read as the better or the worse pick.
    """
    from .names import normalise

    known, price = known or {}, price or {}
    return [
        {
            "name": _display_name(player.name),
            "price": price.get(player.name),
            "defence": known.get((player.club, normalise(_display_name(player.name)))),
            "games": player.games,
            "minutes": round(player.minutes, 1),
            "pir": round(player.pir, 1) if player.games else None,
            "status": player.status,
            "available": player.available,
            "note": player.note,
        }
        for player in side[:depth]
    ]


def _missing(side: list, price: dict | None = None) -> list[dict]:
    """Everyone at the position who cannot play, best form first.

    Out players sort below everyone who can play, so the lineup cuts them off;
    listed apart, a club's missing starter is still in plain view.
    """
    return [
        {
            "name": _display_name(player.name),
            "pir": round(player.pir, 1) if player.games else None,
            "price": (price or {}).get(player.name),
            "note": player.note,
        }
        for player in side
        if not player.available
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
    """Minutes and PIR for one player, this season and in preseason.

    Both bases travel with the player, each labelled, so the page can show
    either and the two are never mistaken for each other.
    """
    season = state.current_for(player)
    out: dict = {
        "season": (
            {
                "basis": "season",
                "games": int(season.games_played),
                "minutes": round(season.minutes, 1),
                "pir": round(season.pir, 1),
                "pir_per_minute": round(season.pir_per_minute, 3),
                "started": int(season.games_started),
                "log": _season_log(state, player),
            }
            if season and season.games_played
            else None
        ),
        "preseason": None,
    }
    if not state.with_preseason:
        return out

    line = state.preseason_stats.get(player.code)
    if line is None or not line.games:
        out["why"] = _why_no_form(state, player)
        return out
    out["preseason"] = {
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
    return out


def _season_log(state: LeagueState, player) -> list[dict]:
    """Every club game so far, oldest first, including the ones missed."""
    from . import gamelog

    out = []
    for entry in gamelog.recent(state.gamelog, player.code, player.team_code, state.games):
        if isinstance(entry, gamelog.Line):
            out.append({
                "round": entry.round_number,
                "opponent": entry.opponent,
                "home": entry.home,
                "won": entry.won,
                "started": entry.started,
                "minutes": round(entry.minutes, 1),
                "pir": round(entry.pir, 1),
                "points": round(entry.game_points, 1),
                "fouls_drawn": entry.fouls_drawn,
                "ft_made": entry.free_throws_made,
                "ft_attempted": entry.free_throws_attempted,
                "played": entry.played,
                "excused": state.excused.get((player.code, entry.round_number)) if not entry.played else None,
            })
        else:
            home = entry.home_code == player.team_code
            out.append({
                "round": entry.round_number,
                "opponent": entry.opponent_of(player.team_code),
                "home": home,
                "won": (entry.home_score > entry.away_score) == home,
                "started": False,
                "minutes": 0,
                "pir": 0,
                "points": 0,
                "played": False,
                "absent": True,
                "excused": state.excused.get((player.code, entry.round_number)),
                "before_joining": not any(
                    line.player_code == player.code for line in state.gamelog
                    if line.round_number <= entry.round_number
                ),
            })
    return out


def _allowed(state: LeagueState) -> dict:
    """What each club concedes to guards, forwards and centers per game."""
    from . import gamelog

    positions = {p.code: p.position for p in state.players}
    return {
        club: {
            position: {
                "pir": round(a.pir, 1),
                "points": round(a.points, 1),
                "rank": a.rank,
                "games": a.games,
            }
            for position, a in by_position.items()
        }
        for club, by_position in gamelog.allowed(state.gamelog, positions).items()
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
