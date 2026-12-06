"""The ``career`` and ``opponents`` blocks of ``players/<slug>.json``.

The player page's cards "Career season by season" and "Against each opponent". They count every
game played (a box-score line with more than 0 minutes) in the loaded seasons: the current season
and the earlier seasons of :mod:`.earlier_seasons`, every phase. A player is the same across
seasons by his league code, a club by its league club code. Every average is a total divided by
games played and is exported unrounded.

A club in this season's ``clubs.json`` is referred to by its code alone (``club_name`` is
``None``); any other club also carries the name it had in the club list of the latest loaded
season in which it played, or its code when that list does not name it.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Callable

from .earlier_seasons import EarlierSeason
from .gamelog import Line

#: The averages of a career row, the career average and an opponent row, with the line's number.
AVERAGES = (
    ("minutes", lambda l: l.minutes),
    ("pir", lambda l: l.pir),
    ("points", lambda l: l.points),
    ("rebounds", lambda l: l.rebounds),
    ("assists", lambda l: l.assists),
)


def _averages(lines: list[Line]) -> dict:
    if not lines:
        return {key: None for key, _ in AVERAGES}
    return {key: sum(number(l) for l in lines) / len(lines) for key, number in AVERAGES}


def _former_names(earlier: list[EarlierSeason]) -> dict[str, str]:
    """Each club's name in the latest earlier season it played in; its code when that list has none."""
    names: dict[str, str] = {}
    for season in earlier:
        listed = {club.code: club.name for club in season.clubs}
        for game in season.games:
            for code in (game.home_code, game.away_code):
                names[code] = listed.get(code) or code
    return names


def _order(line: Line) -> tuple:
    return (line.round_number, line.game_code)


def _career(lines: list[tuple[str, Line]], first: str, current: str, name, label) -> dict:
    groups: dict[tuple[str, str], list[Line]] = defaultdict(list)
    for season, line in lines:
        groups[(season, line.team_code)].append(line)
    # Newest season first; in one season, the club of his latest game first.
    keys = sorted(groups, key=lambda k: (k[0], max(map(_order, groups[k]))), reverse=True)
    played = [line for _, line in lines]
    return {
        "first_season": first,
        "first_season_label": label(first),
        "seasons": len({season for season, _ in groups}),
        "clubs": len({club for _, club in groups}),
        "totals": {
            "games": len(played),
            "points": float(sum(l.points for l in played)),
            "rebounds": float(sum(l.rebounds for l in played)),
            "assists": float(sum(l.assists for l in played)),
        },
        "average": _averages(played),
        "rows": [
            {
                "season": season,
                "season_label": label(season),
                "current": season == current,
                "club": club,
                "club_name": name(club),
                "games": len(groups[(season, club)]),
                **_averages(groups[(season, club)]),
            }
            for season, club in keys
        ],
    }


def _opponents(lines: list[tuple[str, Line]], next_opponent: str | None, name, shown, label) -> dict:
    groups: dict[str, list[Line]] = defaultdict(list)
    for _, line in lines:
        groups[line.opponent].append(line)
    rows = []
    for club, theirs in groups.items():
        averages = _averages(theirs)
        rows.append({
            "club": club,
            "club_name": name(club),
            "next": club == next_opponent,
            "games": len(theirs),
            "minutes": averages["minutes"],
            "points": averages["points"],
            "rebounds": averages["rebounds"],
            "assists": averages["assists"],
            "max_pir": max(l.pir for l in theirs),
            "pir": averages["pir"],
        })
    rows.sort(key=lambda r: (not r["next"], -r["games"], -r["points"], shown(r["club"]).casefold()))
    return {
        "season_labels": [label(s) for s in sorted({season for season, _ in lines}, reverse=True)],
        "rows": rows,
    }


def build(
    players: list[dict],
    season: str,
    lines: list[Line],
    earlier: list[EarlierSeason],
    short_names: dict[str, str],
    next_opponents: dict[str, str],
    label: Callable[[str], str],
) -> dict[str, dict]:
    """Each player's two blocks, as ``code -> {"career": ..., "opponents": ...}``.

    ``players`` is the list of ``players.json``, ``season`` the current season's code and ``lines``
    its box-score lines; ``earlier`` the earlier seasons, oldest first. ``short_names`` maps each
    club of ``clubs.json`` to its short name, and ``next_opponents`` each club to the opponent of
    its next unplayed game (a club with no game left is absent); a player who has left his club
    (``left_club_on``) has no next opponent. ``label`` writes a season code as
    the site shows it (``E2026`` -> ``2026-27``).
    """
    former = _former_names(earlier)

    def name(club: str) -> str | None:
        return None if club in short_names else former.get(club, club)

    def shown(club: str) -> str:
        return short_names.get(club) or name(club) or club

    his: dict[str, list[tuple[str, Line]]] = defaultdict(list)
    for loaded in earlier:
        for line in loaded.lines:
            if line.played:
                his[line.player_code].append((loaded.season, line))
    for line in lines:
        if line.played:
            his[line.player_code].append((season, line))
    first = earlier[0].season if earlier else season
    return {
        p["code"]: {
            "career": _career(his.get(p["code"], []), first, season, name, label),
            "opponents": _opponents(his.get(p["code"], []), None if p["left_club_on"] else next_opponents.get(p["club"]),
                                    name, shown, label),
        }
        for p in players
    }
