"""``all-players.json``: one row per player who has played this season, with his season numbers.

A player is one league code, so a player who changed clubs has one row over all his games, at the
club ``players.json`` gives him. His games are the ones he was on court in, oldest to newest by
tip-off and then game code. Every number is exported unrounded; the site only rounds, formats and
sorts. Credits and ownership come from the fantasy join; a missing price is ``null``, never 0.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Iterable

from . import fantasy_analysis, player_cards, tags_and_roles
from .fantasy_join import FantasyValues
from .gamelog import Line, TeamTotal
from .site_status import _name_key

#: Injury statuses the table shows; every other status shows nothing.
SHOWN_STATUSES = ("out", "doubtful")


def _share(part: float, whole: float, scale: float = 100.0) -> float | None:
    """``scale × part ÷ whole``, or None when nothing was tried: no attempt has no percentage."""
    return scale * part / whole if whole else None


def _mean(values: list[float]) -> float:
    return sum(values) / len(values)


def _next_tipoffs(games: list[dict]) -> dict[str, str]:
    """Each club's earliest tip-off among its unplayed games that have one."""
    found: dict[str, str] = {}
    for g in games:
        if g["played"] or g["date"] is None:
            continue
        for club in (g["home"], g["away"]):
            if club not in found or g["date"] < found[club]:
                found[club] = g["date"]
    return found


def _row(player: dict, played: list[Line], values: FantasyValues, next_tipoff: str | None,
         status: str | None, usage: float | None, club_last3: set[int]) -> dict:
    count = len(played)
    total = lambda number: sum(number(l) for l in played)
    per_game = lambda number: total(number) / count
    fantasy = [l.game_points for l in played]
    fantasy_points = _mean(fantasy)
    two_made, two_tried = total(lambda l: l.two_points_made), total(lambda l: l.two_points_attempted)
    three_made, three_tried = total(lambda l: l.three_points_made), total(lambda l: l.three_points_attempted)
    ft_made, ft_tried = total(lambda l: l.free_throws_made), total(lambda l: l.free_throws_attempted)
    shots = two_tried + three_tried
    price = values.price
    position = player["position"][0] if player["position"] else None
    minutes = per_game(lambda l: l.minutes)
    season_minutes = total(lambda l: l.minutes)
    last5 = _mean(fantasy[-5:])
    per30 = lambda number: per_game(number) / minutes * 30
    pir = per_game(lambda l: l.pir)
    consistency = player_cards.pir_consistency(played, pir)
    role = tags_and_roles.role(
        games=count, minutes=minutes, pts30=per30(lambda l: l.points), ast30=per30(lambda l: l.assists),
        reb30=per30(lambda l: l.rebounds), three_share=three_tried / shots if shots else 0.0,
        usage_pct=usage, position=position,
    )
    return {
        "code": player["code"],
        "position": position,
        "club": player["club"],
        "fantasy_id": player["fantasy_id"],
        "credits": price,
        "ownership_pct": values.owned,
        "games": count,
        "fantasy_points": fantasy_points,
        "last3": _mean(fantasy[-3:]),
        "last5": last5,
        "points_per_credit": fantasy_points / price if price else None,
        "last5_per_credit": last5 / price if price else None,
        "fantasy_points_per_30": (
            None if tags_and_roles.small_sample(count) or not season_minutes else sum(fantasy) / season_minutes * 30
        ),
        "minutes": minutes,
        "pir": pir,
        "points": per_game(lambda l: l.points),
        "rebounds": per_game(lambda l: l.rebounds),
        "off_rebounds": per_game(lambda l: l.offensive_rebounds),
        "def_rebounds": per_game(lambda l: l.defensive_rebounds),
        "assists": per_game(lambda l: l.assists),
        "steals": per_game(lambda l: l.steals),
        "blocks": per_game(lambda l: l.blocks),
        "turnovers": per_game(lambda l: l.turnovers),
        "fouls": per_game(lambda l: l.fouls_committed),
        "fouls_drawn": per_game(lambda l: l.fouls_drawn),
        "points_per_shot": _share(2 * two_made + 3 * three_made, shots, scale=1.0),
        "two_made": two_made / count,
        "two_attempted": two_tried / count,
        "two_pct": _share(two_made, two_tried),
        "three_made": three_made / count,
        "three_attempted": three_tried / count,
        "three_pct": _share(three_made, three_tried),
        "ft_made": ft_made / count,
        "ft_attempted": ft_tried / count,
        "ft_pct": _share(ft_made, ft_tried),
        "true_shooting_pct": _share(total(lambda l: l.points), 2 * (shots + 0.44 * ft_tried)),
        "effective_fg_pct": _share(two_made + 1.5 * three_made, shots),
        "next_tipoff": next_tipoff,
        "status": status,
        "consistency": tags_and_roles.consistency(fantasy),
        "small_sample": tags_and_roles.small_sample(count),
        "role": role,
        "usage_pct": usage,
        **fantasy_analysis.recent(played, club_last3),
        "ceiling": fantasy_analysis.ceiling(fantasy),
        **fantasy_analysis.value(fantasy, price),
        "min_pir": consistency["min_pir"],
        "max_pir": consistency["max_pir"],
        "pir_spread": consistency["spread"],
        "above_average_pct": consistency["above_average_pct"],
    }


def played_games(lines: list[Line], players: list[dict], games: list[dict]) -> dict[str, list[Line]]:
    """Each ``players.json`` player's games played this season, oldest to newest by tip-off and then
    game code; a player with no game played has no entry. ``games`` is the list of ``games.json``.
    """
    known = {p["code"] for p in players}
    tipoffs = {g["game_code"]: g["date"] for g in games}
    season: dict[str, list[Line]] = defaultdict(list)
    for line in lines:
        if line.played and line.player_code in known:
            season[line.player_code].append(line)

    def when(line: Line) -> tuple:
        date = tipoffs.get(line.game_code)
        return (date is None, date or "", line.game_code)

    return {code: sorted(played, key=when) for code, played in season.items()}


def build(lines: list[Line], players: list[dict], games: list[dict], fantasy: dict[str, FantasyValues],
          injuries: dict, team_totals: Iterable[TeamTotal]) -> dict:
    """The content of ``all-players.json``.

    ``players``, ``games`` and ``injuries`` are the content of ``players.json`` (its list),
    ``games.json`` (its list) and ``injuries.json``; ``fantasy`` maps a league player code to his
    fantasy values, as :func:`.fantasy_join.join` gives them; ``team_totals`` are the clubs'
    official totals of each game, which usage divides by.
    """
    known = {p["code"]: p for p in players}
    next_tipoff = _next_tipoffs(games)
    clubs = tags_and_roles.club_games(lines, team_totals)
    status = {e["player_code"]: e["status"] for e in injuries["entries"] if e["status"] in SHOWN_STATUSES}
    last3 = fantasy_analysis.club_last_three(games)

    rows = []
    for code, played in played_games(lines, players, games).items():
        player = known[code]
        rows.append(_row(
            player, played, fantasy.get(code, FantasyValues()),
            None if player.get("left_club_on") else next_tipoff.get(player["club"]), status.get(code), tags_and_roles.usage_pct(played, clubs),
            last3.get(player["club"], set()),
        ))
    rows.sort(key=lambda r: (-r["fantasy_points"], _name_key(known[r["code"]]["name"]), r["code"]))
    return {"players": rows}
