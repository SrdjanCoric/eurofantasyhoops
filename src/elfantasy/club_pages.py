"""``club-pages.json``: what each club page's header band and Overview tab show.

Header facts come from the league feed: city and website from the club list, the arena from the
venue of most of the club's home games this season in the league schedule, played or not, the head
coaches from the people list. The city is given only when that arena's own address names it (or
when there is no arena), since the page shows it beside the arena. The record counts
final scores with overtime. Roster rows are per-game averages over the games a player was on
court this season for this club, with the definitions of ``all-players.json``. The place is the
club's row in the all-games table of ``standings.json``; the point difference is the season total
behind that table's per-game average. Facts other files already carry (club names and country,
game dates, sides and scores, player names, standings rows, injury notes and sources) are referred
to by code and id, never copied.
"""

from __future__ import annotations

from collections import Counter
from typing import Callable, Iterable, Mapping

from . import injury_list, ranking, standings, tags_and_roles
from .gamelog import Line
from .models import Coach, Game, Player, Team
from .round_preview import STATUS_ORDER, recase, venue_city
from .site_status import MIN_GAMES, _name_key


def game_id(game: Game) -> str:
    return f"{game.season}-{game.game_code}"


def _when(game: Game) -> tuple:
    return (game.date is None, game.date.timestamp() if game.date else 0.0, game.game_code)


def _website(address: str | None) -> str | None:
    """The address when it is a web address; a page links to it, so nothing else is kept."""
    if address and address.lower().startswith(("http://", "https://")):
        return address
    return None


def _arena(club: str, games: Iterable[Game]) -> tuple[str | None, int | None, str | None]:
    """The venue of most of the club's home games this season, played or still to come (neutral
    venues left out), a tie going to the one of the latest game: a club that moves arena mid-season
    shows where it plays its season, not where it played its first games. The capacity and address
    are the ones the schedule lists for that venue."""
    home = sorted(
        (g for g in games if g.home_code == club and not g.neutral_venue and g.venue_name),
        key=_when,
    )
    if not home:
        return None, None, None
    key = lambda g: g.venue_name.casefold()
    counts = Counter(key(g) for g in home)
    latest = {key(g): (i, g) for i, g in enumerate(home)}
    chosen = max(counts, key=lambda k: (counts[k], latest[k][0]))
    game = latest[chosen][1]
    return recase(game.venue_name), game.venue_capacity or None, game.venue_address


def _coaches(club: str, coaches: Iterable[Coach], display_name: Callable[[str], str]) -> list[str]:
    seen: set[str] = set()
    names = []
    for c in sorted((c for c in coaches if c.team_code == club), key=lambda c: c.start):
        if c.code not in seen:
            seen.add(c.code)
            names.append(display_name(c.name))
    return names


def _record(club: str, games: Iterable[Game]) -> dict:
    played = [g for g in games if g.played and club in (g.home_code, g.away_code)]
    wins = sum(
        1 for g in played
        if (g.home_score > g.away_score) == (g.home_code == club)
    )
    return {
        "games": len(played),
        "wins": wins,
        "losses": len(played) - wins,
        "win_share": wins / len(played) if played else None,
    }


#: How many unplayed games the Upcoming card lists, and how many results the form card shows.
UPCOMING = 6
LAST = 10


def _fixture_order(game: Game) -> tuple:
    """The order of difficulty.json: round, then tip-off (none last in its round), then game code."""
    return (game.round_number, *_when(game))


def _upcoming(club: str, games: Iterable[Game], difficulty: dict) -> list[dict]:
    fixtures = {f["game_code"]: f for f in difficulty["clubs"].get(club, [])}
    left = sorted((g for g in games if not g.played and club in (g.home_code, g.away_code)), key=_fixture_order)
    return [
        {
            "game": game_id(g),
            "arena": recase(g.venue_name) if g.venue_name else None,
            "hour_confirmed": g.hour_confirmed,
            "level": fixtures[g.game_code]["team"]["level"] if g.game_code in fixtures else None,
        }
        for g in left[:UPCOMING]
    ]


def _last_ten(club: str, games: Iterable[Game]) -> list[str]:
    played = sorted((g for g in games if g.played and club in (g.home_code, g.away_code)), key=_when)
    return [game_id(g) for g in played[-LAST:]]


#: Roster averages: field name -> the box-score number it averages.
AVERAGES = {
    "minutes": lambda l: l.minutes,
    "pir": lambda l: l.pir,
    "points": lambda l: l.points,
    "rebounds": lambda l: l.rebounds,
    "assists": lambda l: l.assists,
    "steals": lambda l: l.steals,
    "blocks": lambda l: l.blocks,
}
LEADERS = ("pir", "points", "rebounds", "assists")


def _true_shooting(lines: list[Line]) -> float | None:
    """As ``all-players.json`` works it out: None when he tried no shot, which has no percentage."""
    points = sum(l.points for l in lines)
    tries = sum(l.two_points_attempted + l.three_points_attempted + 0.44 * l.free_throws_attempted for l in lines)
    return 100 * points / (2 * tries) if tries else None


def _row(code: str, lines: list[Line]) -> dict:
    count = len(lines)
    return {
        "player_code": code,
        "games": count,
        **{key: sum(number(l) for l in lines) / count if count else None for key, number in AVERAGES.items()},
        "true_shooting_pct": _true_shooting(lines) if count else None,
        "small_sample": tags_and_roles.small_sample(count),
        # The fantasy game's own score per game, over the same games; his last 5 are the last five
        # of them by tip-off.
        "fantasy_points": sum(l.game_points for l in lines) / count if count else None,
        "last5": sum(l.game_points for l in lines[-5:]) / len(lines[-5:]) if count else None,
    }


def _roster(club: str, players: Iterable[Player], played: Mapping[str, list[Line]],
            names: Mapping[str, str]) -> list[dict]:
    """Each active player's row over the games he played for this club only: a player who changed
    clubs shows this club's games, as the roster's heading says."""
    rows = [
        _row(p.code, [l for l in played.get(p.code, []) if l.team_code == club])
        for p in players if p.active and p.team_code == club and p.code in names
    ]
    return sorted(rows, key=lambda r: (r["pir"] is None, -(r["pir"] or 0.0), _name_key(names[r["player_code"]]), r["player_code"]))


def _leaders(roster: list[dict], club_games: int, names: Mapping[str, str]) -> dict:
    """The best average per statistic among players with enough games, by the site's ranking rule
    (:mod:`.ranking`): every player exactly level on it leads, more games first, then name.
    ``min_games`` is the games a player needs, which the card states."""
    needed = max(1, min(MIN_GAMES, club_games))
    candidates = [r for r in roster if r["games"] >= needed]
    leaders: dict = {"min_games": needed}
    for stat in LEADERS:
        first = ranking.ranked(candidates, lambda r: r[stat], top=1,
                               then=lambda r: (-r["games"], _name_key(names[r["player_code"]]), r["player_code"]))
        leaders[stat] = (
            {"player_codes": [r["player_code"] for _, r in first], "value": first[0][1][stat]} if first else None
        )
    return leaders


def place(club: str, standings_doc: dict) -> int | None:
    """The club's row in the all-games table; ``None`` with no row, or before any regular-season game,
    when that table is an A-to-Z list rather than a ranking."""
    table = standings_doc["tables"]["all"]
    if all(r["wins"] == 0 and r["losses"] == 0 for r in table):
        return None
    return next((r["position"] for r in table if r["club"] == club), None)


def _applies(entry: dict, next_round: int | None) -> dict | None:
    """Which round the entry applies to, as parts the site writes ("Rest of the season", "Expected in
    round 16", "Applies to R16")."""
    if next_round is None:
        return None
    back = entry["expected_return"]
    if back is not None and back["season_over"]:
        return {"kind": "season_over", "round": next_round}
    if entry["status"] == "expected":
        return {"kind": "expected", "round": next_round}
    return {"kind": "round", "round": next_round}


def injuries(club: str, injuries_doc: dict, next_round: int | None, names: Mapping[str, str]) -> list[dict]:
    """The club's entries of the injury list, most serious status first, then name A to Z, each with
    which round it applies to; ``next_round`` is the club's next round, ``None`` with no game
    left. A player not in ``names`` (``players.json``) is left out."""
    own = [e for e in injuries_doc["entries"] if e["club"] == club and e["player_code"] in names]
    own.sort(key=lambda e: (STATUS_ORDER.index(e["status"]), _name_key(names[e["player_code"]]), e["player_code"]))
    return [{"player_code": e["player_code"], "applies": _applies(e, next_round)} for e in own]


def _club(team: Team, games: list[Game], coaches: list[Coach], difficulty: dict,
          display_name: Callable[[str], str], players: list[Player], played: Mapping[str, list[Line]],
          names: Mapping[str, str], standings_doc: dict, differences: Mapping[str, int],
          injuries_doc: dict, next_rounds: Mapping[str, int]) -> dict:
    arena, capacity, address = _arena(team.code, games)
    # The page puts the city beside the arena, so it reads as the arena's place: the club's city
    # is shown only when the arena's own address names it (Milan's arena is in Assago).
    city = (venue_city(team.city, address) if arena else recase(team.city)) if team.city else None
    record = _record(team.code, games)
    roster = _roster(team.code, players, played, names)
    return {
        "city": city,
        "website": _website(team.website),
        "arena": arena,
        "capacity": capacity,
        "coaches": _coaches(team.code, coaches, display_name),
        "record": record,
        "place": place(team.code, standings_doc),
        "point_difference": differences.get(team.code, 0),
        "upcoming": _upcoming(team.code, games, difficulty),
        "last_ten": _last_ten(team.code, games),
        "leaders": _leaders(roster, record["games"], names),
        "injuries": injuries(team.code, injuries_doc, next_rounds.get(team.code), names),
        "roster": roster,
    }


def build(teams: list[Team], games: list[Game], coaches: list[Coach], *, difficulty: dict,
          display_name: Callable[[str], str], players: list[Player], played: Mapping[str, list[Line]],
          names: Mapping[str, str], standings_doc: dict, injuries_doc: dict) -> dict:
    """The file: every club in ``teams``, keyed by league code A to Z.

    ``games`` is the season's game list as the feed reader gives it, ``coaches`` its head coaches
    and ``difficulty`` the content of ``difficulty.json``; ``display_name`` turns a league spelling
    into the name shown. ``players`` are the feed's players (a roster row for each active one),
    ``played`` each player's games played (:func:`.all_players.played_games`) and ``names`` the
    display name of every player in ``players.json``, by code. ``standings_doc`` and ``injuries_doc``
    are the contents of ``standings.json`` and ``injuries.json``.
    """
    differences = standings.point_differences(games)
    next_rounds = injury_list.next_rounds(games)
    return {
        "clubs": {
            team.code: _club(team, games, coaches, difficulty, display_name, players, played, names,
                             standings_doc, differences, injuries_doc, next_rounds)
            for team in sorted(teams, key=lambda t: t.code)
        }
    }
