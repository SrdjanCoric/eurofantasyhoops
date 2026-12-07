"""Refresh fantasy prices from the EuroLeague Fantasy Challenge.

Prices move after every round, so ``data/fantasy-positions.json`` goes stale a
day after it is written. The game's table endpoint needs a signed-in token; it
is read from ``ELFANTASY_DUNKEST_TOKEN`` or from ``dunkest-token`` in the cache
directory, never from the repository. Only prices and the game's points so far
are updated here — positions and the hand-pinned name matches in the file are
left as they are.

The game's points are PIR, plus a tenth of its size when the player's team
won: 33 PIR in a win scores 36.3, -2 scores -1.8. Coaches score only the
result (+10 or +20 for a win by up to 10 or 20, -5 or -10 for a loss).
"""

from __future__ import annotations

import json
import logging
import os
import time
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Callable, Iterable

import requests

from . import config, http, overrides
from .http import session

log = logging.getLogger(__name__)

#: Seconds to wait before each retry when the game says too many requests.
#: Paging the table quickly trips its limit around the sixth page.
BACKOFF = (10, 30, 60)

TABLE_URL = "https://fantaking-api.dunkest.com/api/v1/competitions/{competition}/stats/players/table"
#: The game's price list for one round ("matchday"). The table above keeps
#: showing the round just played; this list moves to the next round's prices
#: as soon as the game sets them.
MATCHDAY_URL = "https://fantaking-api.dunkest.com/api/v1/players-lists/{competition}/matchdays/{matchday}/players"
#: One player's points in every round the game has scored so far ("matchday" N is round N).
TREND_URL = "https://fantaking-api.dunkest.com/api/v1/players/{player}/trend"
#: The game's id for the EuroLeague, which the trend endpoint asks for.
TREND_LEAGUE = 10
#: The game's id for Round 1 of competition 49; later rounds count up from it.
FIRST_MATCHDAY = 1528
TOKEN_FILE = config.CACHE_DIR / "dunkest-token"
HISTORY = overrides._DATA / "price-history.json"
#: The newest round list that covers every club, kept so the identity check
#: can run without a token.
ROUND_PLAYERS = overrides._DATA / "fantasy-round-players.json"
#: The game's own points per round for every player it has scored, written from the cache by
#: ``elfantasy round-points`` so a build with no token and no cache (the deploy) still has them.
ROUND_POINTS = overrides._DATA / "fantasy-round-points.json"


class MissingToken(RuntimeError):
    """No signed-in token was found."""


class TokenRefused(RuntimeError):
    """The game answered the token with "not authorised" or "forbidden"."""


#: HTTP statuses with which the game refuses a token.
REFUSED = (401, 403)


@dataclass(frozen=True)
class Row:
    id: int
    name: str
    club: str
    price: float
    #: The game's own fantasy points per game so far (its ``fpt`` column).
    points: float | None = None
    position: str = ""
    #: Share of the game's teams that have him, in percent (its ``popularity``).
    owned: float | None = None


@dataclass(frozen=True)
class Change:
    name: str
    club: str
    old: float | None
    new: float


def token() -> str:
    value = os.environ.get("ELFANTASY_DUNKEST_TOKEN", "").strip()
    if not value and TOKEN_FILE.exists():
        value = TOKEN_FILE.read_text(encoding="utf-8").strip()
    if not value:
        raise MissingToken(
            "The fantasy-game token is missing. Add it as the GitHub secret ELFANTASY_DUNKEST_TOKEN"
            f" (on this machine: set ELFANTASY_DUNKEST_TOKEN or write it to {TOKEN_FILE})."
        )
    return value.removeprefix("Bearer ").strip()


def fetch(competition: int, bearer: str) -> list[Row]:
    """Every row of the game's player table, across all pages."""
    url = TABLE_URL.format(competition=competition)
    headers = {"Authorization": f"Bearer {bearer}", "Accept": "application/json"}
    rows: list[Row] = []
    page = 1
    while True:
        payload = _get(url, {"page": page}, headers)
        columns = payload["data"]["columns"]
        at = {
            name: columns.index(name)
            for name in ("name", "team", "quotation", "fpt", "position")
        }
        for entry in payload["data"]["players"]:
            row = entry["row"]
            rows.append(
                Row(
                    id=int(entry["id"]),
                    name=row[at["name"]],
                    club=row[at["team"]],
                    price=float(row[at["quotation"]]),
                    points=_number(row[at["fpt"]]),
                    position=row[at["position"]],
                )
            )
        if page >= payload.get("meta", {}).get("last_page", page):
            return rows
        page += 1


def _get(url: str, params: dict, headers: dict, *, sleep=time.sleep) -> dict:
    """One page, waiting and retrying while the game answers 429."""
    for wait in (*BACKOFF, None):
        response = session().get(url, params=params, headers=headers, timeout=config.REQUEST_TIMEOUT)
        if response.status_code != 429 or wait is None:
            response.raise_for_status()
            return response.json()
        retry_after = response.headers.get("Retry-After", "")
        sleep(int(retry_after) if retry_after.isdigit() else wait)
    raise AssertionError("unreachable")


def round_scores(payload: dict) -> dict[int, float]:
    """Round -> the game's own points, from one trend response of the game."""
    trend = (payload.get("data") or {}).get("trend") or []
    return {
        int(e["matchday"]["number"]): float(e["fantasy_pts"])
        for e in trend
        if e.get("fantasy_pts") is not None and (e.get("matchday") or {}).get("number") is not None
    }


def player_round_scores(
    ids: Iterable[int], *, ttl: int | None = None, bearer: Callable[[], str] = token
) -> dict[int, dict[int, float]]:
    """Fantasy id -> round -> the game's own points, read from each player's trend.

    Each response is kept in the disk cache like the league's, for ``ttl`` seconds. The token is
    sent as a header only, never written or logged. Without a token, or once a request fails, the
    game is not asked again in this run: a cached copy of any age is used. Under whatever the game
    or the cache gives, the committed copy (:data:`ROUND_POINTS`) fills the rounds it lacks; a
    player found in none of them is left out, so his lines keep the box-score rule.
    """
    ttl = config.CACHE_TTL if ttl is None else ttl
    headers: dict | None = None
    asking = True
    saved = committed_round_scores()
    out: dict[int, dict[int, float]] = {}
    for player in ids:
        url, params = TREND_URL.format(player=player), {"league": TREND_LEAGUE}
        path = http._cache_path(url, params, ".json")
        text = http._read_cache(path, ttl)
        if text is None and asking:
            try:
                if headers is None:
                    headers = {"Authorization": f"Bearer {bearer()}", "Accept": "application/json"}
                text = json.dumps(_get(url, params, headers))
                http._write_cache(path, text)
            except (MissingToken, requests.RequestException, ValueError) as exc:
                asking = False
                log.warning("the fantasy game's round scores could not be read (%s); "
                            "cached copies and %s are used; other lines follow the box score",
                            type(exc).__name__, ROUND_POINTS.name)
        if text is None and path.exists():
            text = http.read_kept(path)
        rounds = dict(saved.get(player, {}))
        if text is not None:
            rounds.update(round_scores(json.loads(text)))
        if rounds:
            out[player] = dict(sorted(rounds.items()))
    return out


def committed_round_scores(path: Path | None = None) -> dict[int, dict[int, float]]:
    """Fantasy id -> round -> the game's points, from the committed copy; none when it is absent."""
    path = path or ROUND_POINTS
    if not path.exists():
        return {}
    doc = json.loads(path.read_text(encoding="utf-8"))
    return {
        int(p["id"]): {int(number): float(points) for number, points in p["rounds"].items()}
        for p in doc["players"]
    }


def round_points_text(scores: dict[int, dict[int, float]], *, written: str) -> str:
    """The committed copy's text: one player per line in id order, rounds in order, so a refresh
    changes only the lines that moved. A player with no round is left out."""
    rows = ",\n".join(
        "  " + json.dumps({"id": player, "rounds": {str(n): float(scores[player][n]) for n in sorted(scores[player])}})
        for player in sorted(scores) if scores[player]
    )
    return "{\n" f' "written": {json.dumps(written)},\n' f' "players": [\n{rows}\n ]\n' "}\n"


def write_round_points(
    ids: Iterable[int], *, cached_only: bool = False, path: Path | None = None, written: str | None = None
) -> int:
    """Write the committed copy of the game's round points for ``ids``; the player-rounds written.

    Read as :func:`player_round_scores` reads them: the cache, then the game when a token is set.
    ``cached_only`` never reads the token or asks the game: every cached answer, of any age, is used.
    Players with no answer keep what the committed copy already held.
    """
    def no_token() -> str:
        raise MissingToken("cached answers only")

    scores = player_round_scores(ids, bearer=no_token if cached_only else token)
    (path or ROUND_POINTS).write_text(
        round_points_text(scores, written=written or date.today().isoformat()), encoding="utf-8")
    return sum(len(rounds) for rounds in scores.values())


def matchday_prices(competition: int, matchday: int, bearer: str) -> dict[int, float]:
    """Player id -> price for one round, or empty when the round is not open."""
    return {int(r["id"]): float(r["quotation"]) for r in matchday_rows(competition, matchday, bearer)}


def matchday_rows(competition: int, matchday: int, bearer: str) -> list[dict]:
    """Every row of one round's list, or none when the round is not open.

    Read as a single page: paging this list while it is sorted on price
    repeats some tied rows and drops others.
    """
    headers = {"Authorization": f"Bearer {bearer}", "Accept": "application/json"}
    response = session().get(
        MATCHDAY_URL.format(competition=competition, matchday=matchday),
        params={"per_page": 1000, "page": 1},
        headers=headers,
        timeout=config.REQUEST_TIMEOUT,
    )
    response.raise_for_status()
    payload = response.json()
    rows = payload.get("data") or []
    ids = [int(r["id"]) for r in rows]
    total = (payload.get("meta") or {}).get("total", len(rows))
    if len(set(ids)) != len(ids) or len(ids) != total:
        raise RuntimeError(f"matchday {matchday}: {len(set(ids))} distinct rows of {total}")
    return rows


def priced_rounds(competition: int, bearer: str) -> list[tuple[int, list[dict]]]:
    """Every round the game has priced, oldest first, with its rows."""
    found: list[tuple[int, list[dict]]] = []
    for number in range(1, 60):
        rows = matchday_rows(competition, FIRST_MATCHDAY + number - 1, bearer)
        if not rows:
            break
        found.append((number, rows))
    return found


def _club(row: dict) -> str:
    return (row.get("team") or {}).get("abbreviation", "")


def covering_every_club(rounds: list[tuple[int, list[dict]]]) -> tuple[int, list[dict]]:
    """The newest round whose list has every club any round lists.

    A new round's list leaves out the clubs still to play the current round.
    """
    every = {_club(r) for _, rows in rounds for r in rows}
    for number, rows in reversed(rounds):
        if {_club(r) for r in rows} == every:
            return number, rows
    return 0, []


def round_snapshot(number: int, rows: list[dict], *, fetched: str | None = None) -> dict:
    """The round list's players, reduced to what the identity file is built from."""
    players = [
        {
            "id": int(r["id"]),
            "first_name": r["first_name"],
            "last_name": r["last_name"],
            "club": _club(r),
            "jersey": None if r.get("jersey") is None else str(r["jersey"]),
            "position": (r.get("position") or {}).get("name", ""),
        }
        for r in rows
        if (r.get("position") or {}).get("name") != "Head Coach"
    ]
    players.sort(key=lambda r: r["id"])
    return {"fetched": fetched or date.today().isoformat(), "round": number, "players": players}


def _snapshot_text(snapshot: dict) -> str:
    """The snapshot as JSON with one player per line, so a change reads cleanly in a diff."""
    rows = ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in snapshot["players"])
    return (
        "{\n"
        f' "fetched": {json.dumps(snapshot["fetched"])},\n'
        f' "round": {snapshot["round"]},\n'
        f' "players": [\n{rows}\n ]\n'
        "}\n"
    )


def game_injuries(number: int, rows: list[dict], clubs: dict[str, str]) -> dict:
    """The game's own injury flags for the round: out, or a chance of playing."""
    flagged = []
    for r in rows:
        chance = r.get("probability_of_playing")
        if not r.get("is_injured") and chance in (None, 1, 100):
            continue
        chance = 0.0 if r.get("is_injured") else float(chance)
        if chance > 1:
            chance /= 100
        club = (r.get("team") or {}).get("abbreviation", "")
        flagged.append({
            "player": f"{r.get('first_name', '')} {r.get('last_name', '')}".strip(),
            "club": clubs.get(club, club),
            "chance": chance,
        })
    return {"round": number, "fetched": date.today().isoformat(), "players": flagged}


def merge_flags(latest: dict, previous: dict, pending: set[str]) -> dict:
    """The flags for each club's next game.

    The game opens the next round's list as soon as the first turn of a
    round is over, with its injury flags cleared. A club still to play the
    current round keeps that round's flags; the others take the new list's.
    """
    players = [p for p in latest["players"] if p["club"] not in pending]
    players += [p for p in previous["players"] if p["club"] in pending]
    return {**latest, "players": players}


def _still_to_play(number: int) -> set[str]:
    """Clubs with a game of round ``number`` not yet played."""
    if number < 1:
        return set()
    from . import api

    clubs: set[str] = set()
    for game in api.get_games(config.CURRENT_SEASON):
        if game.round_number == number and not game.played:
            clubs |= {game.home_code, game.away_code}
    return clubs


def _number(raw: str) -> float | None:
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def _club_codes(data: dict, rows: list[Row]) -> dict[str, str]:
    """The game's club codes in terms of ours (``PAO`` is ``PAN``).

    Learned from the file itself: every row whose name is unique on both sides
    votes for the pairing of its two clubs.
    """
    votes: dict[str, Counter] = defaultdict(Counter)
    ours = Counter(p.get("fantasy_name") for p in data.get("players", []))
    theirs = Counter(r.name for r in rows)
    by_name = {r.name: r for r in rows}
    for entry in data.get("players", []):
        name = entry.get("fantasy_name")
        if name and ours[name] == 1 and theirs[name] == 1:
            votes[by_name[name].club][entry["club"]] += 1
    for entry in data.get("unmatched", []):
        if entry.get("club") and entry.get("our_club"):
            votes[entry["club"]][entry["our_club"]] += 1
    return {theirs_: counter.most_common(1)[0][0] for theirs_, counter in votes.items()}


def apply(data: dict, rows: list[Row], *, fetched: str | None = None) -> list[Change]:
    """Write the game's current prices into ``data``; return what moved."""
    clubs = _club_codes(data, rows)
    by_name_club = {(r.name, clubs.get(r.club, r.club)): r for r in rows}
    by_id = {r.id: r for r in rows}
    changes: list[Change] = []
    used: set[int] = set()

    players = data.get("players", [])
    found = {
        index: by_name_club.get((entry.get("fantasy_name"), entry.get("club")))
        for index, entry in enumerate(players)
    }
    taken = {row.id for row in found.values() if row is not None}
    by_name: dict[str, list[Row]] = defaultdict(list)
    for r in rows:
        if r.id not in taken:
            by_name[r.name].append(r)
    for index, entry in enumerate(players):
        if found[index] is None:
            # A player who changed clubs mid-season: the game lists him at
            # the new club, so the name and club no longer match together.
            # Follow him when only one free row carries his name.
            moved = by_name.get(entry.get("fantasy_name"), [])
            if len(moved) == 1:
                found[index] = moved[0]
                entry["club"] = clubs.get(moved[0].club, moved[0].club)
                taken.add(moved[0].id)
                by_name.pop(entry.get("fantasy_name"))

    for index, entry in enumerate(players):
        row = found[index]
        if row is None:
            continue
        used.add(row.id)
        entry["points"] = row.points
        entry["owned"] = row.owned
        # The game's own id, which is what the price history is keyed by.
        entry["id"] = row.id
        old = entry.get("price")
        if old != row.price:
            changes.append(Change(entry["player"], entry["club"], old, row.price))
            entry["price"] = row.price

    for entry in data.get("unmatched", []):
        row = by_id.get(entry.get("id"))
        if row is None:
            continue
        used.add(row.id)
        entry["points"] = row.points
        entry["owned"] = row.owned
        # The game reuses a row when a club changes coach (Milan's Poeta
        # became Banchi under the same id), so the name follows the row.
        entry["name"] = row.name
        old = float(entry["price"]) if entry.get("price") is not None else None
        if old != row.price:
            changes.append(Change(entry.get("player") or entry["name"], entry["our_club"], old, row.price))
            # The file has always carried these as the game wrote them.
            entry["price"] = f"{row.price:g}" if isinstance(entry.get("price"), str) else row.price

    # Players the game has added since the file was built. They go in as
    # unmatched rows; a signing gets his price and points once his fantasy id
    # is pinned in player-identity.json, and is a warning on every load until then.
    for row in rows:
        if row.id in used:
            continue
        data.setdefault("unmatched", []).append({
            "id": row.id,
            "name": row.name,
            "club": row.club,
            "position": row.position,
            "price": row.price,
            "our_club": clubs.get(row.club, row.club),
            "candidates": [],
            "points": row.points,
            "owned": row.owned,
        })
        changes.append(Change(row.name, clubs.get(row.club, row.club), None, row.price))

    data["fetched"] = fetched or date.today().isoformat()
    return changes


def with_round_prices(
    rows: list[Row], prices_: dict[int, float], owned: dict[int, float] | None = None
) -> list[Row]:
    """The table's rows, priced for the newest round where the game has one.

    ``owned`` is the round list's share of teams that have each player; the
    table itself does not carry it.
    """
    owned = owned or {}
    return [
        Row(r.id, r.name, r.club, prices_.get(r.id, r.price), r.points, r.position, owned.get(r.id, r.owned))
        for r in rows
    ]


def ownership(rows: list[dict]) -> dict[int, float]:
    """Player id -> percent of the game's teams that have him, from a round list."""
    return {
        int(r["id"]): round(float(r["popularity"]) * 100, 1)
        for r in rows
        if r.get("popularity") is not None
    }


def record(number: int, prices_: dict[int, float], path: Path | None = None) -> None:
    """Keep each round's prices, so price changes can be shown later."""
    path = path or HISTORY
    history = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    history[str(number)] = {str(k): v for k, v in sorted(prices_.items())}
    path.write_text(json.dumps(history, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def refresh(path: Path | None = None) -> list[Change]:
    """Fetch the newest round's prices and rewrite the fantasy file in place.

    Also saves the newest round list that covers every club as
    ``data/fantasy-round-players.json``, the fantasy side of the identity file.
    """
    path = path or overrides.FANTASY
    data = json.loads(path.read_text(encoding="utf-8"))
    competition = int(data.get("competition", 49))
    bearer = token()
    try:
        rows = fetch(competition, bearer)
        rounds = priced_rounds(competition, bearer)
        number, round_rows = rounds[-1] if rounds else (0, [])
        if round_rows:
            ROUND_PLAYERS.write_text(_snapshot_text(round_snapshot(*covering_every_club(rounds))), encoding="utf-8")
            round_prices = {int(r["id"]): float(r["quotation"]) for r in round_rows}
            rows = with_round_prices(rows, round_prices, ownership(round_rows))
            record(number, round_prices)
            data["round"] = number
            clubs = _club_codes(data, rows)
            flags = game_injuries(number, round_rows, clubs)
            pending = _still_to_play(number - 1)
            if pending:
                previous = matchday_rows(competition, FIRST_MATCHDAY + number - 2, bearer)
                flags = merge_flags(flags, game_injuries(number - 1, previous, clubs), pending)
            overrides.GAME_INJURIES.write_text(
                json.dumps(flags, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
            )
    except requests.HTTPError as error:
        if error.response is not None and error.response.status_code in REFUSED:
            raise TokenRefused(
                "The fantasy game refused the token. It has probably expired. Paste a fresh one into the"
                f" GitHub secret ELFANTASY_DUNKEST_TOKEN (on this machine: into {TOKEN_FILE})."
            ) from None
        raise
    changes = apply(data, rows)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    return changes
