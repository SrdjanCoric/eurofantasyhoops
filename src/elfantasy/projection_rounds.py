"""``member/projections.json``: projected fantasy points for the next three rounds.

Round N is the round the existing next-game projection targets (:func:`.analyze.project_round`);
the file covers N, N+1 and N+2 where the schedule has them. Each number is that projection
(:func:`.fantasy.build_projection`, this season's form, no preseason) fed the club's game of the
round, plus the win bonus weighted by the win chance. Minutes and PIR per minute come from games
already played, so a later round differs only through its win chance and the injury rules.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from typing import Iterable
from zoneinfo import ZoneInfo

from . import analyze, fantasy, injury_list, overrides, scrape
from .analyze import LeagueState
from .gamelog import Line
from .models import Game, InjuryStatus, Player

FILE = "member/projections.json"
#: The fantasy game's bonus in a win: a tenth of the PIR's size.
WIN_BONUS = 0.10
#: Statuses the file names; every other one, or none, is ``available``.
_NAMED = (InjuryStatus.EXPECTED, InjuryStatus.DOUBTFUL, InjuryStatus.OUT)
#: Words that make a round label open-ended, compared without capitals; the whole list.
OPEN_ENDED = ("indefinite", "long-term", "several weeks", "season")
#: Game days and return dates are compared in Central European time.
CET = ZoneInfo("Europe/Berlin")


def loaded_injuries(state: LeagueState, inputs: injury_list.Inputs) -> LeagueState:
    """``state`` with the projection's own injury merge applied to the sources this build read.

    ``site-data`` loads the state with injuries off; this is what ``analyze.load`` with injuries
    gives, from the BasketNews page, the manual file and the flags file in ``inputs``. A source
    that could not be read adds nothing.
    """
    scraped = [] if isinstance(inputs.report, str) else scrape.parse_injuries(inputs.report[0], state.teams)
    manual = [] if isinstance(inputs.manual, str) else overrides.manual_injuries(inputs.manual, inputs.today)
    try:
        flags = [] if isinstance(inputs.flags, str) else overrides.flag_injuries(inputs.flags)
    except (KeyError, TypeError, ValueError):
        # injury_list reports a broken flags file as not read; the projections then do without it.
        flags = []
    return analyze.with_injuries(state, scraped, manual, flags)


def fantasy_points(pir: float, win_chance: float) -> float:
    """Projected PIR plus the win bonus weighted by the chance of winning, to one decimal."""
    return round(pir + WIN_BONUS * win_chance * abs(pir), 1) + 0.0  # + 0.0 turns -0.0 into 0.0


def covered_rounds(state: LeagueState, now: datetime) -> list[int]:
    """N, N+1 and N+2, keeping only rounds the schedule has; empty when nothing is left to play."""
    upcoming = state.upcoming(now=now)
    if not upcoming:
        return []
    first = upcoming[0].round_number
    scheduled = {g.round_number for g in state.games}
    return [r for r in range(first, first + 3) if r in scheduled]


def _club_game(games: Iterable[Game], club: str, rnd: int) -> Game | None:
    """The club's game in round ``rnd``; with two, the earlier by date."""
    own = [g for g in games if g.round_number == rnd and club in (g.home_code, g.away_code)]
    own.sort(key=lambda g: (g.date is None, g.date or datetime.min, g.game_code))
    return own[0] if own else None


def _game_day(game: Game) -> date:
    moment = game.date if game.date.tzinfo else game.date.replace(tzinfo=timezone.utc)
    return moment.astimezone(CET).date()


def out_reason(back: dict | None, label: str, rnd: int, first: int, game: Game) -> str | None:
    """Why a player Out in the loaded state has no number in round ``rnd``, or ``None`` when he has one.

    ``back`` is the ``expected_return`` of his merged injury-list entry when that entry says Out,
    ``label`` the loaded state's round label and ``first`` round N, which he always misses.
    """
    if rnd == first:
        return "out"
    if back and back["season_over"]:
        return "out"
    if back and back["date"]:
        if game.date is None:
            return "unknown"
        return "out" if _game_day(game) < date.fromisoformat(back["date"]) else None
    if back and back["round"] is not None:
        return "out" if rnd < back["round"] else None
    lowered = label.lower()
    if any(word in lowered for word in OPEN_ENDED):
        return "out"
    numbers = re.findall(r"\d+", lowered)
    if "round" in lowered and numbers:
        return "out" if rnd <= max(int(n) for n in numbers) else "unknown"
    return "unknown"


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def _status(state: LeagueState, player: Player) -> str:
    injury = state.injury_for(player)
    return injury.status.value if injury and injury.status in _NAMED else "available"


def build(
    state: LeagueState,
    *,
    now: datetime,
    injury_entries: list[dict],
    difficulty_doc: dict,
    player_difficulty_doc: dict,
    played: dict[str, list[Line]],
    codes: set[str],
) -> dict:
    """The file for every rostered player whose code is in ``codes`` (the ``players.json`` codes).

    ``injury_entries`` are the entries of ``injuries.json``, ``difficulty_doc`` and
    ``player_difficulty_doc`` the content of ``difficulty.json`` and ``player-difficulty.json``,
    and ``played`` each player's games played this season, oldest first.
    """
    rounds = covered_rounds(state, now)
    roster = {p.code: p for p in state.players if p.code in codes}
    wins = {
        (club, f["game_code"]): f["team"]["win_chance"]
        for club, fixtures in difficulty_doc["clubs"].items()
        for f in fixtures
    }
    levels = {
        (p["code"], f["game_code"]): f["level"]
        for p in player_difficulty_doc["players"]
        for f in p["fixtures"]
    }
    returns = {
        e["player_code"]: e["expected_return"]
        for e in injury_entries
        if e["status"] == "out" and e["expected_return"]
    }
    # Why each player Out in the loaded state misses a round, for every rostered player: a newly
    # Out regular gives his position mates extra minutes only in the rounds he misses.
    missing: dict[tuple[str, int], str] = {}
    for p in state.players:
        injury = state.injury_for(p)
        for rnd in rounds:
            game = _club_game(state.games, p.team_code, rnd)
            if injury and injury.status is InjuryStatus.OUT and game and not game.played:
                reason = out_reason(returns.get(p.code), injury.round_label, rnd, rounds[0], game)
                if reason:
                    missing[(p.code, rnd)] = reason
    extra = {
        (club, rnd): analyze._teammate_out_minutes(
            state, club, None if rnd == rounds[0] else lambda p, rnd=rnd: missing.get((p.code, rnd)) == "out")
        for club in {p.team_code for p in roster.values()}
        for rnd in rounds
    }

    out = []
    for code in sorted(roster):
        player = roster[code]
        club = player.team_code
        entries = []
        for rnd in rounds:
            game = _club_game(state.games, club, rnd)
            if game is None:
                entries.append(_entry(rnd, None, None, None, None, None, "no_game"))
                continue
            opponent, home = game.opponent_of(club), game.is_home_for(club)
            level = levels.get((code, game.game_code))
            if game.played:
                entries.append(_entry(rnd, opponent, home, level, None, None, "played"))
                continue
            if (code, rnd) in missing:
                entries.append(_entry(rnd, opponent, home, level, None, None, missing[(code, rnd)]))
                continue
            # Doubtful and Expected describe the next game only; a player back from Out plays as available.
            injury = state.injury_for(player) if rnd == rounds[0] else None
            win = wins[(club, game.game_code)]
            projection = fantasy.build_projection(
                player, state.stats_for(player), injury, game, win_probability=win, defence=state.defence,
                current=state.current_for(player), club_games=state.club_games(club),
                season=state.season_form(player), extra_minutes=extra[(club, rnd)].get(code, 0.0),
            )
            entries.append(_entry(rnd, opponent, home, level, fantasy_points(projection.projected_pir, win),
                                  projection.projected_minutes, None))
        numbers = [e["points"] for e in entries if e["points"] is not None]
        recent = played.get(code, [])[-5:]
        out.append({
            "code": code,
            "status": _status(state, player),
            "last5_points": _mean([line.game_points for line in recent]),
            "last5_minutes": _mean([line.minutes for line in recent]),
            "total": round(sum(numbers), 1) + 0.0 if numbers else None,
            "rounds_with_number": len(numbers),
            "rounds": entries,
        })
    return {"season": state.season, "rounds": rounds, "players": out}


def _entry(rnd: int, opponent: str | None, home: bool | None, level: int | None, points: float | None,
           minutes: float | None, reason: str | None) -> dict:
    return {"round": rnd, "opponent": opponent, "home": home, "difficulty": level, "points": points,
            "minutes": minutes, "reason": reason}
