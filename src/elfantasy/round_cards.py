"""``round-cards.json``: player of the round, round in numbers and highest PIR this season.

Built from the games as ``games.json`` writes them and the season's box-score lines. A player is
one league code, so a player who changed clubs counts once across both. The round's top five
follows the site's ranking rule (:mod:`.ranking`): players level on PIR share a rank, and a
player level with the fifth is listed too. The site only shows these picks; every rule is
applied here.
"""

from __future__ import annotations

from collections import defaultdict

from . import ranking
from .gamelog import Line
from .site_status import _name_key

TOP = 5
#: Games a player needs for his season average to make him the surprise of the round.
SURPRISE_MIN_GAMES = 5
#: Games a player needs for "Highest PIR this season".
SEASON_MIN_GAMES = 8


def completed_rounds(games: list[dict]) -> set[int]:
    """The rounds whose games have all been played, or that a later round has started past.

    So one postponed game does not hold the round back once the next round has a played game.
    """
    rounds: dict[int, list[bool]] = defaultdict(list)
    for g in games:
        rounds[g["round"]].append(g["played"])
    latest_played = max((r for r, played in rounds.items() if any(played)), default=None)
    return {
        r for r, played in rounds.items()
        if all(played) or (latest_played is not None and latest_played > r)
    }


def last_completed_round(games: list[dict]) -> int | None:
    """The highest of :func:`completed_rounds`."""
    return max(completed_rounds(games), default=None)


def _by_player(lines: list[Line]) -> dict[str, list[Line]]:
    out: dict[str, list[Line]] = defaultdict(list)
    for line in lines:
        if line.played:
            out[line.player_code].append(line)
    return out


def _round_order(lines: list[Line], names: dict[str, str]) -> list[Line]:
    return sorted(lines, key=lambda l: (-l.pir, -l.points, _name_key(names[l.player_code])))


def _surprise(in_round: list[Line], season: dict[str, list[Line]], names: dict[str, str]) -> dict | None:
    candidates = []
    for line in in_round:
        games = season[line.player_code]
        if len(games) < SURPRISE_MIN_GAMES:
            continue
        avg = sum(g.pir for g in games) / len(games)
        candidates.append((line.pir - avg, line, avg))
    if not candidates:
        return None
    margin, line, avg = min(candidates, key=lambda c: (-c[0], -c[1].pir, _name_key(names[c[1].player_code])))
    if margin <= 0:
        return None
    return {"player_code": line.player_code, "pir": round(line.pir), "season_avg": round(avg, 1), "delta": round(margin, 1),
            "min_games": SURPRISE_MIN_GAMES}


def _season_best(season: dict[str, list[Line]], names: dict[str, str]) -> dict | None:
    rows = [
        (code, sum(g.pir for g in games) / len(games), len(games))
        for code, games in season.items()
        if len(games) >= SEASON_MIN_GAMES
    ]
    if not rows:
        return None
    code, avg, count = min(rows, key=lambda r: (-ranking.exact(r[1]), -r[2], _name_key(names[r[0]])))
    return {"player_code": code, "pir_avg": round(avg, 1), "games": count, "min_games": SEASON_MIN_GAMES}


def build(games: list[dict], lines: list[Line], names: dict[str, str]) -> dict:
    """The content of ``round-cards.json``; ``names`` maps a league player code to his display name."""
    rnd = last_completed_round(games)
    season = _by_player(lines)
    in_round = [l for l in lines if l.played and rnd is not None and l.round_number == rnd]
    ranked = _round_order(in_round, names)
    top = [
        {
            "player_code": l.player_code,
            "rank": place,
            "pir": round(l.pir),
            "points": round(l.points),
            "rebounds": round(l.rebounds),
            "assists": round(l.assists),
        }
        for place, l in ranking.ranked(
            in_round, lambda l: l.pir, top=TOP, then=lambda l: (-l.points, _name_key(names[l.player_code])))
    ]
    return {
        "round": rnd,
        "player_of_round": {"player_code": ranked[0].player_code, "pir": round(ranked[0].pir)} if ranked else None,
        "top": top,
        "surprise": _surprise(in_round, season, names) if rnd is not None else None,
        "season_best": _season_best(season, names),
    }
