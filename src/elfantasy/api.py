"""Client for the official EuroLeague competition API.

Base URL is ``https://api-live.euroleague.net``. No key is required for the
endpoints used here. Two generations are in play: ``/v2`` serves clubs, people
and games, ``/v3`` serves the aggregated statistics tables.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Iterable, Iterator

from . import config
from .http import get_json
from .models import Coach, Game, Player, PlayerStats, Team, Venue

log = logging.getLogger(__name__)

_POSITIONS = {1: "Guard", 2: "Forward", 3: "Center"}


def _v2(season: str, path: str) -> str:
    return (
        f"{config.API_BASE}/v2/competitions/{config.COMPETITION}"
        f"/seasons/{season}/{path}"
    )


def _v3_stats(kind: str, endpoint: str) -> str:
    return (
        f"{config.API_BASE}/v3/competitions/{config.COMPETITION}"
        f"/statistics/{kind}/{endpoint}"
    )


def _paged(
    url: str, params: dict[str, Any] | None = None, *, ttl: int | None = None, fresh: bool = False,
    max_pages: int | None = None,
) -> Iterator[dict]:
    """Yield every row of a paginated ``{"total": n, "data": [...]}`` response.

    ``fresh`` reads every page from the network (:func:`.http.get_text`). With ``max_pages``, a
    response that needs more pages than that raises instead of asking for them.
    """
    params = dict(params or {})
    params.setdefault("limit", 500)
    offset = pages = 0
    while True:
        if max_pages is not None and pages == max_pages:
            raise RuntimeError(f"{url} needs more than {max_pages} pages")
        params["offset"] = offset
        payload = get_json(url, params, ttl=ttl, fresh=fresh)
        pages += 1
        rows = payload.get("data") or []
        yield from rows
        offset += len(rows)
        if not rows or offset >= payload.get("total", 0):
            return


def _parse_date(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def get_teams(season: str = config.CURRENT_SEASON, *, fresh: bool = False) -> list[Team]:
    """All clubs competing in ``season``, each with its crest and home venue (``fresh`` as in
    :func:`_paged`, for the clubs and the fixture list the venues come from)."""
    venues = _home_venues(_paged(_v2(season, "games"), fresh=fresh))
    return [
        Team(
            code=row["code"],
            name=row["name"],
            alias=row.get("editorialName") or row.get("abbreviatedName") or row["name"],
            country=(row.get("country") or {}).get("name", ""),
            crest=(row.get("images") or {}).get("crest") or None,
            venue=venues.get(row["code"]),
            city=row.get("city") or None,
            venue_code=row.get("venueCode") or None,
            website=row.get("website") or None,
        )
        for row in _paged(_v2(season, "clubs"), fresh=fresh)
    ]


def _home_venues(games: Iterable[dict]) -> dict[str, Venue | None]:
    """Each club's home venue: that of its latest home game played, else its first one scheduled.

    The clubs feed carries a ``venueCode`` of its own, but for most clubs it
    matches no venue the schedule uses (``ASF`` against ``ASF6``), and some name
    an arena the club does not play in this season, so the schedule decides.
    """
    home: dict[str, list[dict]] = {}
    for row in games:
        code = ((row.get("local") or {}).get("club") or {}).get("code")
        if code:
            home.setdefault(code, []).append(row)

    undated = datetime.max.replace(tzinfo=timezone.utc)
    venues: dict[str, Venue | None] = {}
    for code, rows in home.items():
        rows.sort(key=lambda r: (_parse_date(r.get("utcDate")) or undated, r.get("gameCode", 0)))
        played = [r for r in rows if r.get("played")]
        chosen = played[-1] if played else rows[0]
        venue = chosen.get("venue") or {}
        venues[code] = (
            Venue(name=venue["name"], capacity=venue.get("capacity") or None)
            if venue.get("name")
            else None
        )
    return venues


def get_players(season: str = config.CURRENT_SEASON, *, fresh: bool = False) -> list[Player]:
    """Every rostered player in ``season`` (``fresh`` as in :func:`_paged`).

    The ``people`` endpoint also returns coaches and staff, which are filtered
    out here. Rosters fill up through the summer, so early-season calls will
    legitimately return short squads for some clubs.
    """
    rows: list[tuple[str, Player]] = []
    for row in _paged(_v2(season, "people"), fresh=fresh):
        if row.get("typeName") != "Player":
            continue
        person = row.get("person") or {}
        club = row.get("club") or {}
        if not club.get("code"):
            continue
        birth = _parse_date(person.get("birthDate"))
        country = person.get("country") or {}
        rows.append((
            row.get("startDate") or "",
            Player(
                code=person.get("code", ""),
                name=person.get("name", ""),
                team_code=club["code"],
                position=row.get("positionName")
                or _POSITIONS.get(row.get("position"), "")
                or "",
                dorsal=row.get("dorsal") or "",
                height=person.get("height"),
                age=_age_from(person.get("birthDate")),
                active=bool(row.get("active", True)),
                end_date=end.date() if (end := _parse_date(row.get("endDate"))) else None,
                start_date=begun.date() if (begun := _parse_date(row.get("startDate"))) else None,
                # The feed sends weight 0 for people it has no weight for.
                weight=person.get("weight") or None,
                birth_date=birth.date() if birth else None,
                country_code=country.get("code") or None,
                country_name=country.get("name") or None,
                # The head shot is on the roster entry; the person's own images are usually empty.
                photo=(row.get("images") or {}).get("headshot") or None,
            ),
        ))
    return _dedupe(rows)


def get_coaches(season: str = config.CURRENT_SEASON) -> list[Coach]:
    """Every head coach registered with a club in ``season``, in the people feed's order.

    The feed calls a head coach ``Coach``; assistants (``Assitant coach``, so spelt) and other
    staff are left out. A coach who left during the season is still listed, as not active.
    """
    return [
        Coach(
            code=(row.get("person") or {}).get("code", ""),
            name=(row.get("person") or {}).get("name", ""),
            team_code=(row.get("club") or {})["code"],
            start=row.get("startDate") or "",
        )
        for row in _paged(_v2(season, "people"))
        if row.get("typeName") == "Coach" and (row.get("club") or {}).get("code")
    ]


def _dedupe(rows: list[tuple[str, Player]]) -> list[Player]:
    """Keep one club per player.

    A transfer inside the same season leaves the player on both rosters: the old
    entry closed and flagged ``active: false``, the new one open. Preferring the
    active entry, then the most recent start date, keeps the club the player
    will actually suit up for.
    """
    best: dict[str, tuple[bool, str, Player]] = {}
    for start, player in rows:
        key = player.code or f"{player.name}|{player.team_code}"
        candidate = (player.active, start, player)
        current = best.get(key)
        if current is None or candidate[:2] > current[:2]:
            best[key] = candidate
    return [entry[2] for entry in best.values()]


def _age_from(birth: str | None) -> int | None:
    parsed = _parse_date(birth)
    if parsed is None:
        return None
    today = datetime.now()
    return today.year - parsed.year - ((today.month, today.day) < (parsed.month, parsed.day))


def club_names(season: str, *, ttl: int | None = None) -> dict[str, str]:
    """League club code to club name, for every club in ``season``'s club list."""
    return {row["code"]: row["name"] for row in _paged(_v2(season, "clubs"), ttl=ttl) if row.get("code")}


def _referees(row: dict) -> tuple[str, ...]:
    """The named referees of a game row, ``referee1`` to ``referee4`` in that order."""
    found = ((row.get(f"referee{n}") or {}).get("name") for n in range(1, 5))
    return tuple(name.strip() for name in found if name and name.strip())


def _periods(side: dict) -> tuple[int, ...] | None:
    """A side's points per quarter, then per extra period in number order (``extraPeriods`` is
    keyed by the period's number as text); ``None`` when the feed gives no partials."""
    partials = side.get("partials")
    if not isinstance(partials, dict):
        return None
    extra = partials.get("extraPeriods") or {}
    quarters = [partials.get(f"partials{n}") or 0 for n in range(1, 5)]
    return tuple([*quarters, *(extra[k] or 0 for k in sorted(extra, key=int))])


def get_games(
    season: str = config.CURRENT_SEASON, *, ttl: int | None = None, fresh: bool = False, max_pages: int | None = None
) -> list[Game]:
    """Full schedule for ``season``, played and unplayed (``fresh`` and ``max_pages`` as in :func:`_paged`)."""
    games: list[Game] = []
    for row in _paged(_v2(season, "games"), ttl=ttl, fresh=fresh, max_pages=max_pages):
        home, away = row.get("local") or {}, row.get("road") or {}
        home_club, away_club = home.get("club") or {}, away.get("club") or {}
        if not home_club.get("code") or not away_club.get("code"):
            continue
        games.append(
            Game(
                game_code=row.get("gameCode", 0),
                season=season,
                round_number=row.get("round", 0),
                phase=(row.get("phaseType") or {}).get("code", ""),
                date=_parse_date(row.get("utcDate")),
                home_code=home_club["code"],
                away_code=away_club["code"],
                played=bool(row.get("played")),
                home_score=home.get("score") or 0,
                away_score=away.get("score") or 0,
                home_standings_score=home.get("standingsScore") or 0,
                away_standings_score=away.get("standingsScore") or 0,
                venue_code=(row.get("venue") or {}).get("code") or None,
                venue_name=(row.get("venue") or {}).get("name") or None,
                venue_capacity=(row.get("venue") or {}).get("capacity") or None,
                venue_address=((row.get("venue") or {}).get("address") or "").strip() or None,
                neutral_venue=bool(row.get("isNeutralVenue")),
                hour_confirmed=row.get("confirmedHour") is not False,
                scores_known=home.get("score") is not None and away.get("score") is not None,
                referees=_referees(row),
                home_periods=_periods(home),
                away_periods=_periods(away),
            )
        )
    games.sort(key=lambda g: (g.date or datetime.max, g.game_code))
    return games


def get_player_stats(
    season: str = config.BASELINE_SEASON,
    *,
    phase_type_code: str | None = None,
) -> list[PlayerStats]:
    """Per-game player statistics for ``season``.

    Season totals are requested rather than the API's own ``perGame`` mode and
    divided here, because ``perGame`` silently drops players below a
    qualification threshold — 208 of 335 players in 2025-26, including regulars
    who missed time through injury. Those are exactly the players a fantasy
    manager needs a baseline for.

    Returns an empty list when the season has not produced any games yet, which
    is the expected result for a season that has not tipped off.
    """
    params: dict[str, Any] = {
        "SeasonMode": "Single",
        "SeasonCode": season,
        "statisticMode": "accumulated",
        "limit": 500,
    }
    if phase_type_code:
        params["phaseTypeCode"] = phase_type_code

    payload = get_json(_v3_stats("players", "traditional"), params)
    rows = payload.get("players") or []
    if payload.get("total", 0) > len(rows):
        params["limit"] = payload["total"] + 1
        rows = get_json(_v3_stats("players", "traditional"), params).get("players") or []

    stats: list[PlayerStats] = []
    for row in rows:
        player = row.get("player") or {}
        team = player.get("team") or {}
        games = row.get("gamesPlayed", 0.0) or 0.0

        def per_game(key: str) -> float:
            return (row.get(key, 0.0) or 0.0) / games if games else 0.0

        stats.append(
            PlayerStats(
                player_code=player.get("code", ""),
                player_name=player.get("name", ""),
                team_code=team.get("code", ""),
                season=season,
                games_played=games,
                games_started=row.get("gamesStarted", 0.0),
                minutes=per_game("minutesPlayed"),
                points=per_game("pointsScored"),
                rebounds=per_game("totalRebounds"),
                assists=per_game("assists"),
                steals=per_game("steals"),
                turnovers=per_game("turnovers"),
                blocks=per_game("blocks"),
                fouls_drawn=per_game("foulsDrawn"),
                fouls_committed=per_game("foulsCommited"),
                pir=per_game("pir"),
            )
        )
    return stats


def get_team_stats(season: str = config.BASELINE_SEASON) -> list[dict]:
    """Aggregated per-game team statistics, used for pace and defence context."""
    params = {
        "SeasonMode": "Single",
        "SeasonCode": season,
        "statisticMode": "perGame",
        "limit": 100,
    }
    payload = get_json(_v3_stats("teams", "traditional"), params)
    return payload.get("teams") or payload.get("data") or []
