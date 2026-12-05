"""``head-to-head.json``: the match page's "Head to head" tab, once per pair of this season's clubs.

A meeting is a played game between the two clubs in the loaded seasons: the current season and the
earlier seasons of :mod:`.earlier_seasons`, every phase. A club is the same across seasons by its
league code. The tab is the same on every match page of a pair, so it is written once per pair.

A club's player rows are the players on its current roster (active on the league's roster this
season, as on the club page) who played (minutes above 0) against the other club, for any club.
Averages are exported unrounded.
"""

from __future__ import annotations

import itertools
from collections import defaultdict
from datetime import datetime
from typing import Callable, Iterable, Mapping

from .club_pages import _when, game_id
from .earlier_seasons import EarlierSeason
from .gamelog import Line
from .match_pages import PHASES
from .models import Game, Player
from .round_preview import _name_key


def _stage(game: Game) -> str:
    return f"R{game.round_number}" if game.phase == "RS" else PHASES.get(game.phase, game.phase)


def _meeting(game: Game, label: Callable[[str], str], utc: Callable[[datetime], str]) -> dict:
    return {
        "id": game_id(game),
        "season": game.season,
        "season_label": label(game.season),
        "game_code": game.game_code,
        "date": utc(game.date) if game.date else None,
        "round": game.round_number,
        "phase": game.phase,
        "stage": _stage(game),
        "home": game.home_code,
        "away": game.away_code,
        "home_score": game.home_score,
        "away_score": game.away_score,
    }


def _rows(roster: list[str], lines: Mapping[str, Mapping[str, list[Line]]], other: str,
          names: Mapping[str, str]) -> list[dict]:
    rows = []
    for code in roster:
        theirs = lines.get(code, {}).get(other, [])
        if theirs:
            rows.append({
                "player": code,
                "games": len(theirs),
                "pir": sum(l.pir for l in theirs) / len(theirs),
                "fantasy_points": sum(l.game_points for l in theirs) / len(theirs),
            })
    rows.sort(key=lambda r: (-r["games"], -r["pir"], _name_key(names[r["player"]])))
    return rows


def _side(club: str, meetings: list[Game], players: list[dict]) -> dict:
    scores = [(g.home_score, g.away_score) if g.home_code == club else (g.away_score, g.home_score) for g in meetings]
    count = len(scores)
    return {
        "club": club,
        "wins": sum(ours > theirs for ours, theirs in scores),
        "average_points": sum(ours for ours, _ in scores) / count if count else None,
        "average_margin": sum(ours - theirs for ours, theirs in scores) / count if count else None,
        "players": players,
    }


def build(clubs: Iterable[str], season: str, games: list[Game], lines: list[Line], earlier: list[EarlierSeason],
          players: Iterable[Player], names: Mapping[str, str], *, label: Callable[[str], str],
          utc: Callable[[datetime], str]) -> dict:
    """The file's content. ``clubs`` are the codes of ``clubs.json``; ``season``, ``games`` and
    ``lines`` the current season's code, games and box-score lines; ``earlier`` the earlier seasons,
    oldest first. ``players`` are the league feed's players (their roster), ``names`` each player's
    display name by code (``players.json``). ``label`` writes a season code as the site shows it and
    ``utc`` writes a tip-off as UTC text."""
    played = [g for g in games if g.played and g.scores_known]
    played += [g for loaded in earlier for g in loaded.games if g.played and g.scores_known]
    by_pair: dict[frozenset, list[Game]] = defaultdict(list)
    for game in played:
        by_pair[frozenset((game.home_code, game.away_code))].append(game)

    # Player code -> opponent -> his lines with minutes against it.
    against: dict[str, dict[str, list[Line]]] = defaultdict(lambda: defaultdict(list))
    for line in [*(l for loaded in earlier for l in loaded.lines), *lines]:
        if line.played:
            against[line.player_code][line.opponent].append(line)
    roster: dict[str, list[str]] = defaultdict(list)
    for p in players:
        if p.active and p.code in names:
            roster[p.team_code].append(p.code)

    pairs = {}
    for a, b in itertools.combinations(sorted(clubs), 2):
        meetings = sorted(by_pair.get(frozenset((a, b)), []), key=lambda g: (g.season, *_when(g)), reverse=True)
        pairs[f"{a}-{b}"] = {
            "games": len(meetings),
            "clubs": [_side(club, meetings, _rows(roster[club], against, other, names))
                      for club, other in ((a, b), (b, a))],
            "meetings": [_meeting(g, label, utc) for g in meetings],
        }
    first = earlier[0].season if earlier else season
    return {
        "first_season": first,
        "first_season_label": label(first),
        "last_season": season,
        "last_season_label": label(season),
        "pairs": pairs,
    }
