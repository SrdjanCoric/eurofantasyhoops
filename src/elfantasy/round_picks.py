"""``member/round-picks.json``: the round preview page's three pick lists, our own rules.

The preview round and its games are the round preview's (:func:`.site_status.preview_games`): the
round in progress with only its games still to play, or between rounds the next round. Who can be
picked: a player of a club with one of those games, with a position, who has played at least 5
games this season and at least 3 of his club's last 5 games, and whom the injury list does not
have as Out or Not in squad. Each list then ranks the values
other files hold: his own difficulty from ``player-difficulty.json``, the opponent's figure against
his position from ``defence-vs-position.json``, and his recent fantasy points per credit in games
whose team difficulty in ``difficulty.json`` is 3 or lower.

The picks are a file of their own under ``member/`` so the lock keeps them out of the public files.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Callable, Mapping

from . import ranking, site_status
from .defence_vs_position import FIELDS
from .gamelog import Line
from .round_preview import one_decimal
from .site_status import _name_key

#: Where the file sits in the export.
FILE = "member/round-picks.json"
#: Places each list shows (more when players are level with the last).
TOP = 3
#: Games he must have played this season.
MIN_GAMES = 5
#: Of his club's last :data:`CLUB_GAMES` played games, how many he must have played in.
MIN_RECENT = 3
CLUB_GAMES = 5
#: Games his recent fantasy points are averaged over, for list 3.
RECENT_GAMES = 5
#: The hardest team difficulty list 3 takes: "no harder than average".
MAX_LEVEL = 3
#: Injury statuses that keep a player out of every list.
LEFT_OUT = ("out", "not_in_squad")


def _two_decimals(value: float) -> float:
    return float(Decimal(repr(value)).quantize(Decimal("0.01"), ROUND_HALF_UP)) + 0.0


@dataclass(frozen=True)
class _Candidate:
    code: str
    club: str
    position: str
    game_code: int
    opponent: str
    home: bool
    #: Fantasy points per game over the season, for ties.
    average: float
    #: Fantasy points per game over his last five games played.
    recent: float
    name: str

    def row(self, **values) -> dict:
        return {
            "player_code": self.code,
            "club": self.club,
            "opponent": self.opponent,
            "home": self.home,
            "position": self.position,
            **values,
        }


def _by_tipoff(games: list[dict]) -> Callable[[int], tuple]:
    dates = {g["game_code"]: g["date"] for g in games}
    return lambda code: (dates.get(code) is None, dates.get(code) or "", code)


def _club_last(games: list[dict], count: int) -> dict[str, set[int]]:
    """Each club's last ``count`` played games, as game codes: by tip-off, then game code."""
    when = _by_tipoff(games)
    played: dict[str, list[int]] = {}
    for g in sorted((g for g in games if g["played"]), key=lambda g: when(g["game_code"])):
        for club in (g["home"], g["away"]):
            played.setdefault(club, []).append(g["game_code"])
    return {club: set(codes[-count:]) for club, codes in played.items()}


def _candidates(games: list[dict], lines: list[Line], players: list[dict], injuries: dict,
                of_round: list[dict]) -> list[_Candidate]:
    fixtures: dict[str, tuple[int, str, bool]] = {}
    for g in of_round:
        fixtures.setdefault(g["home"], (g["game_code"], g["away"], True))
        fixtures.setdefault(g["away"], (g["game_code"], g["home"], False))
    when = _by_tipoff(games)
    season: dict[str, list[Line]] = {}
    for line in sorted((l for l in lines if l.played), key=lambda l: when(l.game_code)):
        season.setdefault(line.player_code, []).append(line)
    club_last = _club_last(games, CLUB_GAMES)
    left_out = {e["player_code"] for e in injuries["entries"] if e["status"] in LEFT_OUT}

    found = []
    for p in players:
        played = season.get(p["code"], [])
        fixture = fixtures.get(p["club"])
        if (fixture is None or p["left_club_on"] or not p["position"] or p["code"] in left_out
                or len(played) < MIN_GAMES):
            continue
        last = club_last.get(p["club"], set())
        if sum(1 for l in played if l.game_code in last) < MIN_RECENT:
            continue
        points = [l.game_points for l in played]
        recent = points[-RECENT_GAMES:]
        game_code, opponent, home = fixture
        found.append(_Candidate(
            code=p["code"], club=p["club"], position=p["position"][0], game_code=game_code,
            opponent=opponent, home=home, average=sum(points) / len(points),
            recent=sum(recent) / len(recent), name=_name_key(p["name"]),
        ))
    return found


def _difficulty(found: list[_Candidate], fixtures: dict) -> list[dict]:
    own = {p["code"]: p["fixtures"] for p in fixtures["players"]}
    rows = []
    for c in found:
        fixture = next((f for f in own.get(c.code, []) if f["game_code"] == c.game_code), None)
        if fixture is None or fixture["level"] is None:
            continue
        rows.append(((fixture["pct"], c.average), c.name, c.row(level=fixture["level"], pct=fixture["pct"])))
    return _top(rows)


def _defence(found: list[_Candidate], defence: dict) -> list[dict]:
    clubs = {c["club"]: c for c in defence["clubs"]}
    rows = []
    for c in found:
        against = clubs.get(c.opponent, {}).get(FIELDS[c.position])
        if against is None or against["rank"] is None:
            continue
        shown = c.row(value=one_decimal(against["value"]), rank=against["rank"])
        rows.append(((-against["rank"], c.average), c.name, shown))
    return _top(rows)


def _value(found: list[_Candidate], prices: Mapping[str, float | None], difficulty: dict) -> list[dict]:
    rows = []
    for c in found:
        price = prices.get(c.code)
        fixture = next((f for f in difficulty["clubs"].get(c.club, []) if f["game_code"] == c.game_code), None)
        if price is None or price <= 0 or fixture is None or fixture["team"]["level"] > MAX_LEVEL:
            continue
        # Ranked on the exact value; the row shows it at two decimals.
        shown = c.row(value=_two_decimals(c.recent / price), price=one_decimal(price))
        rows.append(((c.recent / price, -price), c.name, shown))
    return _top(rows)


def _top(rows: list[tuple[tuple[float, float], str, dict]]) -> list[dict]:
    """The rows ranked on their two figures, best first, by the site's ranking rule: the
    :data:`TOP` best places and every row exactly level on both figures with the last of them;
    level rows go by display name."""
    return [row for _, (_, _, row) in ranking.ranked(rows, lambda r: r[0], top=TOP, then=lambda r: (r[1],))]


def build(games: list[dict], lines: list[Line], players: list[dict], prices: Mapping[str, float | None],
          injuries: dict, difficulty: dict, player_difficulty: dict, defence: dict) -> dict:
    """The file's content.

    ``games`` and ``players`` are rows as ``games.json`` and ``players.json`` hold them, ``lines``
    this season's box-score lines, ``prices`` each league player code's current price (``None``
    where the fantasy game has none), and ``injuries``, ``difficulty``, ``player_difficulty`` and
    ``defence`` the contents of ``injuries.json``, ``difficulty.json``, ``player-difficulty.json``
    and ``defence-vs-position.json``.
    """
    rnd, of_round = site_status.preview_games(games, site_status.with_stats(games, lines))
    found = _candidates(games, lines, players, injuries, of_round)
    return {
        "round": rnd,
        "difficulty": _difficulty(found, player_difficulty),
        "defence": _defence(found, defence),
        "value": _value(found, prices, difficulty),
    }
