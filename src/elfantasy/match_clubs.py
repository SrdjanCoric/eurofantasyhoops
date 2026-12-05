"""``match-clubs.json``: the per-club numbers of the match page's Comparison and Fantasy tabs.

The tabs are the same on every game of a club apart from the opponent, so each club is written
once and a match page joins its two clubs. A record counts played games with final scores, overtime
included, as the club page's record does. The defence numbers are the ``conceded`` numbers of
``difficulty.json``: the average fantasy points of a regular player (10 minutes or more) of that
position against the club. Ranks are among the clubs with a value, worked out on unrounded values;
equal values share the better rank. Wins and losses overall, points scored and allowed and their
ranks are read by the site from ``club-pages.json`` and ``team-ratings.json``, so they are not here.

A club's Fantasy rows are the players on its current roster (active on the league's roster this
season, as on the club page) who have played this season or have a price, ordered by fantasy points
over the last five games, then over the season, both highest first with none last, then name A to Z.
"""

from __future__ import annotations

from typing import Iterable, Mapping

from . import difficulty
from .club_pages import _when
from .gamelog import Line
from .models import Game, Player
from .round_preview import _name_key
from .team_ratings import _ranks

#: Results the form shows at most.
FORM = 5
#: Games a Fantasy row's recent average covers at most.
RECENT = 5


def _won(game: Game, club: str) -> bool:
    return (game.home_score > game.away_score) == (game.home_code == club)


def _side_records(codes: list[str], played: list[Game], home: bool) -> dict[str, dict | None]:
    results: dict[str, list[bool]] = {c: [] for c in codes}
    for g in played:
        club = g.home_code if home else g.away_code
        if club in results:
            results[club].append(_won(g, club))
    shares = {c: sum(r) / len(r) if r else None for c, r in results.items()}
    ranks = _ranks(shares, best_high=True)
    return {
        c: None if not r else {"wins": sum(r), "losses": len(r) - sum(r), "rank": ranks[c]}
        for c, r in results.items()
    }


def _form(club: str, played: list[Game]) -> list[str] | None:
    own = sorted((g for g in played if club in (g.home_code, g.away_code)), key=_when)
    return ["W" if _won(g, club) else "L" for g in own[-FORM:]] or None


def _defence(codes: list[str], conceded: Mapping[tuple[str, str], float]) -> dict[str, dict[str, dict]]:
    found = {c: {} for c in codes}
    for position in difficulty.POSITIONS:
        values = {c: conceded.get((c, position)) for c in codes}
        best, weakest = _ranks(values, best_high=False), _ranks(values, best_high=True)
        for c in codes:
            found[c][position] = {"conceded": values[c], "best_rank": best[c], "weakest_rank": weakest[c]}
    return found


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def _rows(club: str, roster: Iterable[Player], played: Mapping[str, list[Line]], prices: Mapping[str, float | None],
          status: Mapping[str, str], names: Mapping[str, str]) -> list[dict]:
    rows = []
    for p in roster:
        if not (p.active and p.team_code == club and p.code in names):
            continue
        points = [l.game_points for l in played.get(p.code, [])]
        price = prices.get(p.code)
        if not points and price is None:
            continue
        rows.append({
            "player": p.code,
            "price": price,
            "last5": _mean(points[-RECENT:]),
            "season": _mean(points),
            "status": status.get(p.code),
        })
    rows.sort(key=lambda r: (r["last5"] is None, -(r["last5"] or 0.0), r["season"] is None, -(r["season"] or 0.0),
                             _name_key(names[r["player"]]), r["player"]))
    return rows


def build(clubs: Iterable[str], games: list[Game], lines: list[Line], players: list[dict], *,
          roster: Iterable[Player], played: Mapping[str, list[Line]], prices: Mapping[str, float | None],
          injuries_doc: dict) -> dict:
    """The file: every club in ``clubs``, keyed by league code A to Z.

    ``games`` and ``lines`` are the season's games and box-score lines, ``players`` the list of
    ``players.json``, ``roster`` the league feed's players, ``played`` each player's games played
    (:func:`.all_players.played_games`), ``prices`` each player's price by code and ``injuries_doc``
    the content of ``injuries.json``.
    """
    codes = sorted(clubs)
    roster = list(roster)
    names = {p["code"]: p["name"] for p in players}
    done = [g for g in games if g.played]
    homes, aways = _side_records(codes, done, home=True), _side_records(codes, done, home=False)
    defence = _defence(codes, difficulty.conceded(lines, players))
    status = {e["player_code"]: e["status"] for e in injuries_doc["entries"]}
    return {
        "clubs": {
            c: {
                "home": homes[c],
                "away": aways[c],
                "form": _form(c, done),
                "defence": defence[c],
                "players": _rows(c, roster, played, prices, status, names),
            }
            for c in codes
        }
    }
