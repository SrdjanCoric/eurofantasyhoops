"""``matches.json``: what each match page shows beyond ``games.json``.

One entry per game of the season, keyed by game id in the order of ``games.json``. State, label,
arena, referees and form come from the league's game list. Team difficulty, win chance and margin
are the match difficulty model's own numbers (``difficulty.json``), only rounded here, so this page,
the round preview and the club page agree. Facts ``games.json`` already carries (clubs, tip-off,
scores) are not copied. A club's absences are its entries on the merged injury list, shown only on
its next game (the first of its fixtures in ``difficulty.json``), because the list describes now.
"""

from __future__ import annotations

from typing import Callable, Mapping

from .club_pages import _when, game_id, injuries
from .models import Game
from .round_preview import _whole_percent, one_decimal, recase

#: Phase labels by the league's phase code; the regular season shows its round instead.
PHASES = {"PI": "Play-in", "PO": "Playoffs", "FF": "Final Four"}


def state(game: Game) -> str:
    return "final" if game.played and game.scores_known else "scheduled"


def label(game: Game) -> str:
    if game.phase == "RS":
        return f"Round {game.round_number}"
    return PHASES.get(game.phase, game.phase)


#: Results the form shows at most.
FORM = 5


def _form(game: Game, club: str, games: list[Game]) -> list[str]:
    """The club's last results before ``game``'s tip-off, oldest first; with no tip-off, its last
    results of the season other than ``game``. A game with no result (unplayed, or a score missing)
    does not count, nor, before a dated game, one with no date."""
    done = [g for g in games if g.played and g.scores_known and club in (g.home_code, g.away_code) and g is not game]
    if game.date is not None:
        done = [g for g in done if g.date is not None and g.date < game.date]
    done.sort(key=_when)
    return ["W" if (g.home_score > g.away_score) == (g.home_code == club) else "L" for g in done[-FORM:]]


def _team(difficulty_doc: dict, club: str, game_code: int) -> dict | None:
    return next((f["team"] for f in difficulty_doc["clubs"].get(club, []) if f["game_code"] == game_code), None)


def _outlook(game: Game, difficulty_doc: dict) -> dict[str, tuple]:
    """(level, win chance, margin) per side. One club's numbers are rounded and the other side is
    their rest, so the chances add up to 100 and the margins mirror: the home club's when it has
    them, else the away club's."""
    home = _team(difficulty_doc, game.home_code, game.game_code)
    away = _team(difficulty_doc, game.away_code, game.game_code)
    chances = margins = (None, None)
    if home is not None:
        chance, margin = _whole_percent(home["win_chance"]), one_decimal(home["expected_margin"])
        chances, margins = (chance, 100 - chance), (margin, -margin + 0.0)
    elif away is not None:
        chance, margin = _whole_percent(away["win_chance"]), one_decimal(away["expected_margin"])
        chances, margins = (100 - chance, chance), (-margin + 0.0, margin)
    return {
        side: (team["level"] if team is not None else None, chances[i], margins[i])
        for i, (side, team) in enumerate((("home", home), ("away", away)))
    }


def _absences(game: Game, club: str, difficulty_doc: dict, injuries_doc: dict,
              names: Mapping[str, str]) -> list[dict] | None:
    fixtures = difficulty_doc["clubs"].get(club, [])
    if not fixtures or fixtures[0]["game_code"] != game.game_code:
        return None
    return injuries(club, injuries_doc, game.round_number, names)


def _periods(game: Game) -> dict | None:
    """Both clubs' points per period, when the game is final and each club's periods add up to its
    final score; otherwise ``None`` for both."""
    home, away = game.home_periods, game.away_periods
    if state(game) != "final" or home is None or away is None:
        return None
    if sum(home) != game.home_score or sum(away) != game.away_score:
        return None
    return {"home": list(home), "away": list(away)}


def _overtime(game: Game) -> bool:
    """A final game with points in an extra period for either club."""
    return state(game) == "final" and any(
        sum(periods[4:]) > 0 for periods in (game.home_periods, game.away_periods) if periods is not None)


def _side(game: Game, club: str, games: list[Game], outlook: tuple, absences: list[dict] | None) -> dict:
    level, chance, margin = outlook
    return {"form": _form(game, club, games), "level": level, "win_chance": chance, "expected_margin": margin,
            "absences": absences}


def _match(game: Game, games: list[Game], difficulty_doc: dict, injuries_doc: dict, names: Mapping[str, str],
           display_name: Callable[[str], str]) -> dict:
    outlook = _outlook(game, difficulty_doc)
    side = lambda key, club: _side(game, club, games, outlook[key],
                                   _absences(game, club, difficulty_doc, injuries_doc, names))
    return {
        "state": state(game),
        "label": label(game),
        "hour_confirmed": game.hour_confirmed,
        "arena": recase(game.venue_name) if game.venue_name else None,
        "referees": [display_name(r) for r in game.referees] or None,
        "periods": _periods(game),
        "overtime": _overtime(game),
        "home": side("home", game.home_code),
        "away": side("away", game.away_code),
    }


def build(order: list[str], games: list[Game], *, difficulty_doc: dict, injuries_doc: dict,
          names: Mapping[str, str], display_name: Callable[[str], str]) -> dict:
    """The file's content. ``order`` is the game ids as ``games.json`` lists them, ``games`` the
    season's games, ``difficulty_doc`` and ``injuries_doc`` the contents of ``difficulty.json`` and
    ``injuries.json``, ``names`` each player's display name by code (``players.json``), and
    ``display_name`` turns a league spelling into "First Last"."""
    by_id = {game_id(g): g for g in games}
    return {
        "updated_at": injuries_doc["updated_at"],
        "matches": {gid: _match(by_id[gid], games, difficulty_doc, injuries_doc, names, display_name) for gid in order},
    }
