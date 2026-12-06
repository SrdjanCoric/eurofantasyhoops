"""``injury-page.json``: what the injury page shows for each player on the merged injury list.

One row per entry of ``injuries.json``, in its order: which of the page's two lists he is in, his
position, price and season PIR, the resolved Return and Misses, and his next game with his own
difficulty for it (the first fixture of his ``player-difficulty.json`` entry). Numbers are
exported unrounded; the site only rounds, formats, groups and sorts.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Callable

from .analyze import LEAGUE_TIME
from .gamelog import Line
from .injury_list import next_rounds
from .models import Game
from .standings import REGULAR_SEASON

SEASON_OVER = "season_over"
AFTER_LAST_GAME = "after_last_game"
OPEN = "open"
UNKNOWN = "unknown"


def _list(entry: dict) -> str:
    known = (
        entry["source"]["kind"] == "report" or entry["reason"] != "none"
        or entry["injury_type"] is not None or entry["expected_return"] is not None
    )
    return "main" if known else "collapsed"


def _day(tipoff: str) -> date:
    return datetime.fromisoformat(tipoff.replace("Z", "+00:00")).astimezone(LEAGUE_TIME).date()


def _as_game(row: dict) -> Game:
    when = datetime.fromisoformat(row["date"].replace("Z", "+00:00")) if row["date"] else None
    return Game(game_code=row["game_code"], season=row["season"], round_number=row["round"],
                phase=row["phase"], date=when, home_code=row["home"], away_code=row["away"],
                played=row["played"])


class _Schedule:
    """Each club's games, as ``games.json`` holds them."""

    def __init__(self, games: list[dict]) -> None:
        self.games = games
        self._next_rounds = next_rounds([_as_game(g) for g in games])

    def _of(self, club: str) -> list[dict]:
        return [g for g in self.games if club in (g["home"], g["away"])]

    def next_round(self, club: str) -> int | None:
        """The club's next round by the injury list's rule; ``None`` when it has no game left."""
        return self._next_rounds.get(club)

    def first_round_from(self, club: str, day: date) -> int | None:
        """The round of the club's first game on or after ``day`` (Central European time)."""
        dated = sorted((g for g in self._of(club) if g["date"]), key=lambda g: (g["date"], g["game_code"]))
        return next((g["round"] for g in dated if _day(g["date"]) >= day), None)

    def games_before(self, club: str, round_number: int) -> int | None:
        """How many of the club's unplayed games come before its game of ``round_number``, in the
        order it plays them (by tip-off, undated last); ``None`` when it has no such game left."""
        left = sorted((g for g in self._of(club) if not g["played"]),
                      key=lambda g: (g["date"] is None, g["date"] or "", g["game_code"]))
        return next((i for i, g in enumerate(left) if g["round"] == round_number), None)

    def regular_rounds_left(self, club: str) -> int:
        return len({g["round"] for g in self._of(club) if not g["played"] and g["phase"] == REGULAR_SEASON})


def _round_of(round_number: int | None, day: str | None, club: str, schedule: _Schedule) -> int | str | None:
    """A stated round, else the round of the club's first game on or after ``day``, else ``None``;
    ``after_last_game`` when no game of the club is left on or after ``day``."""
    if round_number is not None:
        return round_number
    if day is not None:
        found = schedule.first_round_from(club, date.fromisoformat(day))
        return AFTER_LAST_GAME if found is None else found
    return None


def _return(expected: dict | None, club: str, schedule: _Schedule) -> tuple[int | str | None, int | str | None]:
    """(Return, Return to): the earliest and latest return round as the source gives them.

    The latest is ``None`` when the source gives one return (or none), ``open`` when it gives only
    an earliest ("at least until Round 21", "not before February").
    """
    if expected is None:
        return None, None
    if expected["season_over"]:
        return SEASON_OVER, None
    first = _round_of(expected["round"], expected["date"], club, schedule)
    last = _round_of(expected.get("round_to"), expected.get("date_to"), club, schedule)
    if expected.get("at_least") and first is not None and first != AFTER_LAST_GAME:
        last = OPEN
    if last == first or (first == AFTER_LAST_GAME and last is not None):
        last = None
    return first, last


def _count(back: int | str, club: str, schedule: _Schedule) -> int:
    if back in (SEASON_OVER, AFTER_LAST_GAME):
        return schedule.regular_rounds_left(club)
    upcoming = schedule.next_round(club)
    if upcoming is None:
        return 0
    # The games he misses are the club's games before his return game, in the order it plays them:
    # a moved game makes that order differ from the round numbers.
    before = schedule.games_before(club, back)
    return max(1, back - upcoming if before is None else before)


def _misses(status: str, back: tuple[int | str | None, int | str | None], club: str,
            schedule: _Schedule) -> tuple[int | str | None, int | str | None]:
    """(Misses, Misses to) for a player who is out: the fewest and the most rounds he misses."""
    if status != "out":
        return None, None
    first, last = back
    fewest = UNKNOWN if first is None else _count(first, club, schedule)
    if last is None:
        return fewest, None
    most = OPEN if last == OPEN else _count(last, club, schedule)
    return fewest, None if most == fewest else most


def build(injuries: dict, players: list[dict], games: list[dict], lines: list[Line],
          prices: dict[str, float | None], fixtures: dict, *,
          say: Callable[[str], None] = lambda line: None) -> dict:
    """The content of ``injury-page.json``.

    ``injuries``, ``players``, ``games`` and ``fixtures`` are the contents of ``injuries.json``,
    ``players.json`` (its list), ``games.json`` (its list) and ``player-difficulty.json``;
    ``lines`` are this season's box-score lines and ``prices`` maps a league player code to his
    current price. ``players.json`` holds exactly the players of the identity file, so an entry
    whose player it does not hold is left out, and ``say`` gets one line for it.
    """
    known = {p["code"]: p for p in players}
    firsts = {p["code"]: (p["fixtures"] or [None])[0] for p in fixtures["players"]}
    pir: dict[str, list[float]] = {}
    for line in lines:
        if line.played:
            pir.setdefault(line.player_code, []).append(line.pir)
    schedule = _Schedule(games)

    rows = []
    for entry in injuries["entries"]:
        code, club = entry["player_code"], entry["club"]
        player = known.get(code)
        if player is None:
            say(f"injury-page.json: player {code} ({club}) is on the injury list but not in the identity file; "
                "left off the page")
            continue
        back = _return(entry["expected_return"], club, schedule)
        misses = _misses(entry["status"], back, club, schedule)
        scores = pir.get(code)
        first = firsts.get(code)
        rows.append({
            "player_code": code,
            "list": _list(entry),
            "position": player["position"][0] if player["position"] else None,
            "credits": prices.get(code),
            "pir": sum(scores) / len(scores) if scores else None,
            "return": back[0],
            "return_to": back[1],
            "misses": misses[0],
            "misses_to": misses[1],
            "next_game": first and {k: first[k] for k in ("game_code", "opponent", "home", "level")},
        })
    return {"rows": rows}
