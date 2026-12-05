"""``difficulty.json``: how hard each club's unplayed games are, by team and by position.

Both difficulties run from 1 (easiest) to 5 (hardest) and both are our own rules. Team difficulty
is the opponent's strength with the venue, cut into league fifths. Per-position difficulty is the
fantasy points a regular player at that position can expect against the opponent with the venue,
cut into fifths of every club's next five games. Every number is exported unrounded.
"""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Mapping

from . import config, ratings
from .gamelog import Line

#: Rating points worth one point on the scoreboard (ours).
RATING_PER_POINT = 29.0
#: Fewest minutes for a line to count as a regular's.
REGULAR_MINUTES = 10.0
#: How many of each club's next games make up the per-position reference set.
NEXT_GAMES = 5
POSITIONS = ("G", "F", "C")


def _order(game: dict) -> tuple:
    return (game["round"], game["date"] is None, game["date"] or "", game["game_code"])


def _fifth(value: float, reference: list[float]) -> int | None:
    """0 to 4: which fifth of ``reference`` holds ``value``, counting only values strictly lower."""
    if not reference:
        return None
    lower = sum(1 for other in reference if other < value)
    return min(4, 5 * lower // len(reference))


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def _rating(elo: Mapping[str, float], club: str) -> float:
    return elo.get(club, config.ELO_START)


def _team(elo: Mapping[str, float], reference: list[float], game: dict, club: str) -> dict:
    chance = ratings.win_probability(elo, game["home"], game["away"])
    margin = 400.0 * math.log10(chance / (1.0 - chance)) / RATING_PER_POINT
    home = club == game["home"]
    opponent = game["away"] if home else game["home"]
    hardness = _rating(elo, opponent) + (0.0 if home else config.ELO_HOME_ADVANTAGE)
    return {
        "level": 1 + _fifth(hardness, reference),
        "win_chance": chance if home else 1.0 - chance,
        # The away margin is the home one negated, so the two sides mirror exactly.
        "expected_margin": margin if home else -margin,
    }


class _Positions:
    """Conceded points and home boost per position, from this season's regular lines."""

    def __init__(self, lines: list[Line], players: list[dict]) -> None:
        letter = {p["code"]: p["position"][0] for p in players if p["position"]}
        against: dict[tuple[str, str], list[float]] = defaultdict(list)
        venue: dict[tuple[str, bool], list[float]] = defaultdict(list)
        for line in lines:
            position = letter.get(line.player_code)
            if position is None or line.minutes < REGULAR_MINUTES:
                continue
            against[line.opponent, position].append(line.game_points)
            venue[position, line.home].append(line.game_points)
        self.conceded = {key: sum(v) / len(v) for key, v in against.items()}
        self.boost = {}
        for position in POSITIONS:
            home, away = _mean(venue[position, True]), _mean(venue[position, False])
            self.boost[position] = (home - away) / 2 if home is not None and away is not None else 0.0

    def ease(self, opponent: str, home: bool, position: str) -> float | None:
        conceded = self.conceded.get((opponent, position))
        if conceded is None:
            return None
        return conceded + (self.boost[position] if home else -self.boost[position])


def conceded(lines: list[Line], players: list[dict]) -> dict[tuple[str, str], float]:
    """The fantasy points a regular player of each position scores against each club on average,
    keyed by (club, position letter): the ``conceded`` number of this file's fixtures."""
    return _Positions(lines, players).conceded


def _fixture(elo: Mapping[str, float], reference: list[float], game: dict, club: str) -> dict:
    home = club == game["home"]
    return {
        "game_code": game["game_code"],
        "round": game["round"],
        "date": game["date"],
        "opponent": game["away"] if home else game["home"],
        "home": home,
        "team": _team(elo, reference, game, club),
        "positions": {},
    }


def _level_positions(fixtures: dict[str, list[dict]], found: _Positions) -> None:
    ease = {
        (club, i, p): found.ease(f["opponent"], f["home"], p)
        for club, listed in fixtures.items()
        for i, f in enumerate(listed)
        for p in POSITIONS
    }
    reference = [e for (_, i, _), e in ease.items() if i < NEXT_GAMES and e is not None]
    for club, listed in fixtures.items():
        for i, f in enumerate(listed):
            for p in POSITIONS:
                value = ease[club, i, p]
                fifth = _fifth(value, reference) if value is not None else None
                f["positions"][p] = {
                    "level": None if fifth is None else 5 - fifth,
                    "conceded": found.conceded.get((f["opponent"], p)),
                }


def build(games: list[dict], lines: list[Line], players: list[dict], elo: Mapping[str, float],
          clubs: list[str]) -> dict:
    """The file: every club in ``clubs``, A to Z, with its unplayed games from ``games``.

    ``games`` and ``players`` are rows as ``games.json`` and ``players.json`` hold them, ``lines``
    this season's box-score lines and ``elo`` the current ratings.
    """
    unplayed = sorted((g for g in games if not g["played"]), key=_order)
    reference = [_rating(elo, c) + venue for c in clubs for venue in (0.0, config.ELO_HOME_ADVANTAGE)]
    fixtures = {
        club: [_fixture(elo, reference, g, club) for g in unplayed if club in (g["home"], g["away"])]
        for club in sorted(clubs)
    }
    _level_positions(fixtures, _Positions(lines, players))
    return {"clubs": fixtures}
