"""``elfantasy due``: the hourly check that decides which refresh is due.

It compares the league's fixture list, read fresh, with what the live site already has, the four
refresh fields of ``/status.json`` (:func:`.site_status.refresh_fields`), and decides for each of
``injuries``, ``stats`` and ``credits`` whether a refresh is due, with one plain sentence why. It
keeps no record of its own: a refresh whose upload failed leaves the live status as it was, so the
next check finds the same thing due. It runs nothing and needs no token. It also says whether the
injury check is due this hour: the workflow then builds the injury list and starts the injury
refresh only when the list changed (:mod:`.injury_changes`).

Every time is UTC except the injury check's hours, which are Belgrade time. A game with no tip-off
time is left out of every rule until the league sets one.
"""

from __future__ import annotations

import json
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import requests
from jsonschema import Draft202012Validator

from . import http
from .models import Game

#: Where the live site serves its status file.
STATUS_ADDRESS = "https://eurofantasyhoops.com/status.json"
#: The fixture list may take at most this many requests (its pages).
FIXTURE_PAGES = 2
#: Seconds to wait for the status file.
TIMEOUT = 20
#: The fields of ``status.json`` the check reads; anything else in the file is ignored.
FIELDS = ("built_at", "injuries_updated_at", "games_with_stats", "price_round")
#: UTC hours at which a part due for more than a day is still tried.
QUIET_HOURS = frozenset({0, 6, 12, 18})

DAILY_FROM, DAILY_UNTIL = time(6, 0), time(9, 0)
BEFORE_6H, BEFORE_2H = timedelta(hours=6, minutes=30), timedelta(hours=2, minutes=30)
#: A game not marked played this long after tip-off stops holding up its game day.
FINAL_AFTER = timedelta(hours=4)
#: A game tipping off later than this after its round's first tip-off is postponed: outside the round window.
ROUND_WINDOW = timedelta(days=4)
#: A part due for longer than this is tried only at the quiet hours.
HOURLY_FOR = timedelta(hours=24)
#: The injury check's clock: every hour from 10 to 22 on a game day, the even hours on other days.
BELGRADE = ZoneInfo("Europe/Belgrade")
CHECK_FROM, CHECK_UNTIL = 10, 22


@dataclass(frozen=True)
class Fixture:
    id: str
    round: int
    tipoff: datetime | None
    played: bool


@dataclass(frozen=True)
class SiteStatus:
    """What the live site already has; all empty, with ``problem`` saying why, when unreadable."""

    injuries_updated_at: datetime | None = None
    games_with_stats: frozenset[str] = frozenset()
    price_round: int | None = None
    problem: str | None = None


def fixtures(games: list[Game]) -> list[Fixture]:
    """The fixture list's games as the check sees them, ids as in ``games.json``."""
    return [Fixture(f"{g.season}-{g.game_code}", g.round_number, g.date, g.played) for g in games]


# --- Reading the site status ----------------------------------------------------------------


def _schema() -> dict:
    """The four fields' part of ``status.schema.json``, the one description of their shape."""
    from .site_data import SCHEMAS

    full = json.loads((SCHEMAS / "status.schema.json").read_text(encoding="utf-8"))
    return {
        "type": "object",
        "required": list(FIELDS),
        "properties": {name: full["properties"][name] for name in FIELDS},
    }


def _moment(text: str) -> datetime:
    return datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def parse_status(text: str) -> SiteStatus:
    """The four fields of a status file's text, or an empty status saying why it is not valid."""
    try:
        doc = json.loads(text)
    except ValueError as error:
        return SiteStatus(problem=f"it is not valid JSON: {error}")
    problem = next(Draft202012Validator(_schema()).iter_errors(doc), None)
    if problem is not None:
        return SiteStatus(problem=f"it does not match the status schema at {problem.json_path}: {problem.message}")
    updated = doc["injuries_updated_at"]
    return SiteStatus(
        injuries_updated_at=None if updated is None else _moment(updated),
        games_with_stats=frozenset(doc["games_with_stats"]),
        price_round=doc["price_round"],
    )


def read_status(where: str) -> SiteStatus:
    """The status file at an https address (fetched once, never kept) or a local path; never raises."""
    if where.startswith("https://"):
        try:
            response = http.session().get(where, timeout=TIMEOUT)
            response.raise_for_status()
        except requests.RequestException as error:
            return SiteStatus(problem=f"{where} could not be fetched: {error}")
        text = response.text
    else:
        try:
            text = Path(where).read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as error:
            return SiteStatus(problem=f"{where} could not be read: {error}")
    return parse_status(text)


# --- The decision ---------------------------------------------------------------------------


def _stamp(moment: datetime | None) -> str:
    return "never" if moment is None else moment.strftime("%Y-%m-%d %H:%M UTC")


def _quiet(now: datetime, since: datetime) -> bool:
    """Whether a part due since ``since`` waits for the next quiet hour."""
    return now - since > HOURLY_FOR and now.hour not in QUIET_HOURS


def _first_tipoffs(games: list[Fixture]) -> dict[int, datetime]:
    firsts: dict[int, datetime] = {}
    for game in games:
        if game.round not in firsts or game.tipoff < firsts[game.round]:
            firsts[game.round] = game.tipoff
    return firsts


def _injuries(now: datetime, games: list[Fixture], status: SiteStatus) -> tuple[bool, str | None, str]:
    updated = status.injuries_updated_at
    ahead = sorted((first, rnd) for rnd, first in _first_tipoffs(games).items() if first > now)
    slots: list[tuple[str, datetime, bool, str]] = []
    today_6 = datetime.combine(now.date(), DAILY_FROM, timezone.utc)
    slots.append(("daily", today_6, DAILY_FROM <= now.time() < DAILY_UNTIL, "the daily slot (06:00 to 08:59 UTC)"))
    if ahead:
        start, rnd = ahead[0]
        when = f"round {rnd} starts at {_stamp(start)}"
        slots.append(("before-6h", start - BEFORE_6H, start - BEFORE_6H <= now < start - BEFORE_2H,
                      f"the slot about 6 hours before, as {when}"))
        slots.append(("before-2h", start - BEFORE_2H, start - BEFORE_2H <= now < start,
                      f"the slot about 2 hours before, as {when}"))
    open_slots = [slot for slot in slots if slot[2]]
    for name, opens, _, words in open_slots:
        if updated is None or updated < opens:
            return True, name, f"Injuries are due in {words}: last updated {_stamp(updated)}."
    if open_slots:
        return False, None, f"Injuries are not due: {open_slots[0][3]} is open but they were updated at {_stamp(updated)}."
    if not ahead:
        return False, None, "Injuries are not due: the daily slot is closed and no round is ahead."
    start, rnd = ahead[0]
    return False, None, (f"Injuries are not due: the daily slot is closed and round {rnd} starts at "
                         f"{_stamp(start)}, so its slots open at {_stamp(start - BEFORE_6H)} and "
                         f"{_stamp(start - BEFORE_2H)}.")


def _stats(now: datetime, games: list[Fixture], status: SiteStatus) -> tuple[bool, list[str], str]:
    days: dict[date, list[Fixture]] = defaultdict(list)
    for game in games:
        days[game.tipoff.date()].append(game)
    complete = {
        day for day, of_day in days.items()
        if all(g.played or now - g.tipoff > FINAL_AFTER for g in of_day)
    }
    missing = [g for g in games if g.played and g.id not in status.games_with_stats]
    waiting = sorted((g for g in missing if g.tipoff.date() in complete), key=lambda g: (g.tipoff, g.id))
    if not waiting:
        if missing:
            return False, [], (f"Stats are not due: {len(missing)} played games have no stats on the site yet, "
                               "but their game day is not complete.")
        return False, [], "Stats are not due: every played game already has its stats on the site."
    since = waiting[0].tipoff + FINAL_AFTER
    if _quiet(now, since):
        return False, [], (f"Stats are not due this hour: {len(waiting)} games have waited since "
                           f"{_stamp(since)}, more than 24 hours, so they are tried at 00, 06, 12 and 18 UTC.")
    return True, [g.id for g in waiting], (f"Stats are due: {len(waiting)} played games of complete game days "
                                           "have no stats on the site.")


def _credits(now: datetime, games: list[Fixture], status: SiteStatus) -> tuple[bool, int | None, str]:
    firsts = _first_tipoffs(games)
    windows = {
        rnd: [g for g in games if g.round == rnd and g.tipoff <= first + ROUND_WINDOW]
        for rnd, first in firsts.items()
    }
    played = [rnd for rnd, window in windows.items() if all(g.played for g in window)]
    if not played:
        return False, None, "Credits are not due: no round has been fully played yet."
    last = max(played)
    following = last + 1
    if following not in firsts:
        return False, None, f"Credits are not due: round {last} is the last round in the fixture list."
    if status.price_round is not None and status.price_round >= following:
        return False, None, f"Credits are not due: the site already has the prices for round {following}."
    since = max(g.tipoff for g in windows[last]) + FINAL_AFTER
    if _quiet(now, since):
        return False, None, (f"Credits are not due this hour: the prices for round {following} have been due since "
                             f"{_stamp(since)}, more than 24 hours, so they are tried at 00, 06, 12 and 18 UTC.")
    return True, following, (f"Credits are due: round {last} is fully played and the site has no prices for "
                             f"round {following} yet.")


def _injury_check(now: datetime, games: list[Fixture], injuries_due: bool) -> tuple[bool, str]:
    if injuries_due:
        return False, "No injury check: a full injury refresh is due this hour."
    local = now.astimezone(BELGRADE)
    game_day = any(g.tipoff.astimezone(BELGRADE).date() == local.date() for g in games)
    rhythm = "every hour" if game_day else "every 2 hours"
    words = (f"it is {local:%H:%M} Belgrade time on {'a game day' if game_day else 'a day with no game'}, "
             f"and the checks run {rhythm} from {CHECK_FROM}:00 to {CHECK_UNTIL}:00.")
    if CHECK_FROM <= local.hour <= CHECK_UNTIL and (game_day or local.hour % 2 == 0):
        return True, f"An injury check is due: {words}"
    return False, f"No injury check this hour: {words}"


def _with_problem(reason: str, problem: str | None) -> str:
    if problem is None:
        return reason
    return f"{reason[:-1]}; the site status could not be read ({problem}), so it counts as empty."


def decide(now: datetime, games: list[Fixture], status: SiteStatus) -> dict:
    """The decision as the command prints it: ``now`` and, per part, whether it is due and why; the
    injury check is never due while a full injury refresh is."""
    dated = [g for g in games if g.tipoff is not None]
    injuries_due, slot, injuries_why = _injuries(now, dated, status)
    stats_due, listed, stats_why = _stats(now, dated, status)
    credits_due, rnd, credits_why = _credits(now, dated, status)
    check_due, check_why = _injury_check(now, dated, injuries_due)
    return {
        "now": now.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "injuries": {"due": injuries_due, "slot": slot, "reason": _with_problem(injuries_why, status.problem)},
        "stats": {"due": stats_due, "games": listed, "reason": _with_problem(stats_why, status.problem)},
        "credits": {"due": credits_due, "round": rnd, "reason": _with_problem(credits_why, status.problem)},
        "injury_check": {"due": check_due, "reason": check_why},
    }
