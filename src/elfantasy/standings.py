"""``standings.json``: the league table, worked out from the season's game results.

Only played regular-season games count. The final score decides who won; the order of clubs
level on wins uses the standings score, which leaves overtime points out (EuroLeague Bylaws,
Article 19.4). Points scored and allowed per game, and their difference, count every point, overtime
included, as the match and club pages do.
Clubs level on wins and games played are ordered by Article 19.5, as written out in
:meth:`_Order.rank`; clubs still level after every step go by short name, A to Z.

The league publishes places for the full table only. The home-only and away-only tables are ranked
by win share alone: clubs exactly level on it share a place (the site's ranking rule) and are
listed by short name, with no tie-break the page does not show.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from fractions import Fraction

from .models import Game

REGULAR_SEASON = "RS"
#: Games shown as form squares.
FORM = 5


@dataclass(frozen=True)
class _Result:
    """One played game from one club's side."""

    club: str
    opponent: str
    home: bool
    won: bool
    #: Standings score: overtime left out. Used to order level clubs.
    points_for: int
    points_against: int
    #: Final score: every point, overtime included. Used for the per-game columns.
    final_for: int
    final_against: int


def _results(games: Iterable[Game]) -> list[_Result]:
    """Both sides of every played regular-season game, oldest first."""
    played = sorted(
        (g for g in games if g.played and g.phase == REGULAR_SEASON),
        key=lambda g: (g.date is None, g.date or 0, g.game_code),
    )
    out = []
    for g in played:
        home_won = g.home_score > g.away_score
        out.append(_Result(g.home_code, g.away_code, True, home_won, g.home_standings_score, g.away_standings_score,
                           g.home_score, g.away_score))
        out.append(_Result(g.away_code, g.home_code, False, not home_won, g.away_standings_score, g.home_standings_score,
                           g.away_score, g.home_score))
    return out


def _wins(results: list[_Result]) -> int:
    return sum(r.won for r in results)


def _diff(results: list[_Result]) -> int:
    return sum(r.points_for - r.points_against for r in results)


def _scored(results: list[_Result]) -> int:
    return sum(r.points_for for r in results)


def _quotients(results: list[_Result]) -> float:
    # Compared to five decimal places (Article 19.5.3).
    return round(sum(r.points_for / r.points_against for r in results), 5)


class _Order:
    """Article 19.5 for the clubs of one season."""

    def __init__(self, by_club: dict[str, list[_Result]], names: dict[str, str]) -> None:
        self.by_club = by_club
        self.names = names

    def among(self, club: str, group: Iterable[str]) -> list[_Result]:
        others = set(group) - {club}
        return [r for r in self.by_club[club] if r.opponent in others]

    def met_twice(self, a: str, b: str) -> bool:
        venues = {r.home for r in self.by_club[a] if r.opponent == b}
        return venues == {True, False}

    def overall(self) -> list[Callable[[str, list[str]], float]]:
        return [
            lambda c, g: _diff(self.by_club[c]),
            lambda c, g: _scored(self.by_club[c]),
            lambda c, g: _quotients(self.by_club[c]),
        ]

    def _steps(self, group: list[str]) -> list[Callable[[str, list[str]], float]]:
        everyone_met = all(self.met_twice(a, b) for i, a in enumerate(group) for b in group[i + 1:])
        if not everyone_met:
            return self.overall()
        head_to_head = [
            lambda c, g: _wins(self.among(c, g)),
            lambda c, g: _diff(self.among(c, g)),
        ]
        return head_to_head + self.overall()

    def rank(self, group: list[str]) -> list[str]:
        """``group`` (clubs level on wins and games) in table order.

        Each step is tried in turn. A step that splits the group only in part sends every part
        still level back to the start, where its own size and meetings choose the rule again.
        """
        if len(group) < 2:
            return list(group)
        for step in self._steps(group):
            values: dict[float, list[str]] = defaultdict(list)
            for club in group:
                values[step(club, group)].append(club)
            if len(values) == 1:
                continue
            ranked = []
            for value in sorted(values, reverse=True):
                ranked += self.rank(values[value])
            return ranked
        return sorted(group, key=lambda c: self.names[c].casefold())


def _overall_order(by_club: dict[str, list[_Result]], names: dict[str, str]) -> list[str]:
    order = _Order(by_club, names)
    groups: dict[tuple[int, int], list[str]] = defaultdict(list)
    for club in names:
        results = by_club[club]
        groups[(-_wins(results), len(results))].append(club)
    return [club for key in sorted(groups) for club in order.rank(sorted(groups[key]))]


def _venue_table(by_club: dict[str, list[_Result]], names: dict[str, str]) -> list[tuple[int, str]]:
    """Home or away table as (place, club): win share (no games counts as .000); clubs level on it
    share the place and go by short name."""

    def share(club: str) -> Fraction:
        results = by_club[club]
        return Fraction(_wins(results), len(results)) if results else Fraction(0)

    shares = {club: share(club) for club in names}
    order = sorted(names, key=lambda club: (-shares[club], names[club].casefold()))
    return [(1 + sum(1 for other in shares.values() if other > shares[club]), club) for club in order]


def _per_game(total: int, games: int) -> float | None:
    return round(total / games, 1) if games else None


def _record(results: list[_Result]) -> dict:
    wins = _wins(results)
    return {"wins": wins, "losses": len(results) - wins}


def _letter(result: _Result) -> str:
    return "W" if result.won else "L"


def _streak(results: list[_Result]) -> dict | None:
    if not results:
        return None
    latest = results[-1].won
    length = 0
    for result in reversed(results):
        if result.won != latest:
            break
        length += 1
    return {"result": _letter(results[-1]), "length": length}


def _row(club: str, position: int, results: list[_Result]) -> dict:
    return {
        "club": club,
        "position": position,
        **_record(results),
        "pct": round(_wins(results) / len(results), 3) if results else None,
        "form": [_letter(r) for r in results[-FORM:]],
    }


def _overall_row(club: str, position: int, results: list[_Result]) -> dict:
    games = len(results)
    return {
        **_row(club, position, results),
        "home_record": _record([r for r in results if r.home]),
        "away_record": _record([r for r in results if not r.home]),
        "points_for_avg": _per_game(sum(r.final_for for r in results), games),
        "points_against_avg": _per_game(sum(r.final_against for r in results), games),
        "diff_avg": _per_game(sum(r.final_for - r.final_against for r in results), games),
        "streak": _streak(results),
    }


def point_differences(games: Iterable[Game]) -> dict[str, int]:
    """Each club's season total of standings score for minus against, over the games ``build`` counts."""
    totals: dict[str, int] = defaultdict(int)
    for result in _results(games):
        totals[result.club] += result.points_for - result.points_against
    return dict(totals)


def build(games: Iterable[Game], short_names: dict[str, str]) -> dict:
    """The content of ``standings.json`` for the clubs of ``short_names`` (league code -> short name)."""
    games = list(games)
    by_club: dict[str, list[_Result]] = {club: [] for club in short_names}
    for result in _results(games):
        # A club outside ``short_names`` gets no row; the export refuses its games (site_data.check).
        if result.club in by_club:
            by_club[result.club].append(result)
    tables = {"all": [
        _overall_row(club, i, by_club[club])
        for i, club in enumerate(_overall_order(by_club, short_names), 1)
    ]}
    for venue, home in (("home", True), ("away", False)):
        at = {club: [r for r in results if r.home == home] for club, results in by_club.items()}
        tables[venue] = [_row(club, place, at[club]) for place, club in _venue_table(at, short_names)]
    rounds = [g.round_number for g in games if g.played and g.phase == REGULAR_SEASON]
    return {"after_round": max(rounds, default=None), "tables": tables}
