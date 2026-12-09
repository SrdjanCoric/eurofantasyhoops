"""The site's injury list: one entry per player, merged from every source the package reads.

Each source makes at most one **claim** per player: one of the six site statuses, or ``fit``
("this source says he can play"). Claims are matched to players, limited to the rounds they
cover, merged by source rank, and given a short note built from facts, never copied from a
source's sentence. The rules are fixed in the README section "The site's injury list".

The projections keep their own, separate merge in :mod:`elfantasy.analyze`.
"""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass, field, replace
from datetime import date, datetime, time, timezone
from pathlib import Path
from typing import Iterable, Mapping

from . import basketballsphere, config, http
from . import injury_returns as returns
from .analyze import LEAGUE_TIME
from .models import Game, Player, Team
from .scrape import ReportRow, match_team, report_date, report_rows

STATUSES = ("out", "doubtful", "gtd", "expected", "not_in_squad", "unknown")
FIT = "fit"
#: Most serious first; decides between claims of one rank whose times are equal or unknown.
SERIOUSNESS = ("out", "doubtful", "not_in_squad", "gtd", "unknown", "expected", FIT)

#: Placeholder players the package makes for fantasy rows the league feed does not list.
_PLACEHOLDER = "FG-"

#: (league code, league spelling ``SURNAME, FIRST NAMES``, club) of every player in players.json.
Person = tuple[str, str, str]


@dataclass(frozen=True)
class Source:
    """What a source brings: its name and page, its rank (lower is trusted more) and its value table.

    ``outcomes`` maps the source's own values, compared without capitals or surrounding spaces,
    to the seven outcomes; a value it does not list is Unknown.
    """

    name: str
    rank: int
    kind: str
    url: str | None
    outcomes: Mapping[str, str] = field(default_factory=dict)


MANUAL = Source("Manual", 1, "report", None, {
    "out": "out", "doubtful": "doubtful", "gtd": "gtd", "expected": "expected",
    "unknown": "unknown", "available": FIT,
})
BASKETNEWS = Source("BasketNews", 2, "report", config.BASKETNEWS_INJURY_URL, {
    "out": "out", "doubtful": "doubtful", "questionable": "gtd", "game-time": "gtd", "uncertain": "unknown",
    "expected": "expected", "probable": "expected", "available": FIT, "ready": FIT,
})
BASKETBALLSPHERE = Source("Basketballsphere", 2, "report", config.BASKETBALLSPHERE_INJURY_URL, {
    "out": "out", "doubtful": "doubtful", "day to day": "gtd", "cleared": FIT,
})
#: The press pages a build downloads, by name.
PRESS_NAMES = frozenset({BASKETNEWS.name, BASKETBALLSPHERE.name})
FANTASY = Source("Fantasy game", 3, "fantasy_game", config.FANTASY_GAME_URL)
SQUAD = Source("Squad rule", 4, "squad_rule", None)


@dataclass(frozen=True)
class Return:
    """When a source says a player is expected back, only as far as the source itself says it.

    ``round`` and ``date`` are the earliest return, ``round_to`` and ``date_to`` the latest when the
    source gives a range ("Round 19-21", "2-3 weeks from 26 Nov", "late January"); ``at_least``
    marks an earliest return with no latest ("at least until Round 21", "not before February").
    A length is turned into dates only from a day the source gives (``since``); ``length`` and
    ``period`` keep our wording of what was said, for the note.
    """

    round: int | None = None
    date: date | None = None
    season_over: bool = False
    #: The earliest return is a date, with no round, after the club's last scheduled game. ``build``
    #: sets it for every source by the injury page's Return rule.
    after_last_game: bool = False
    round_to: int | None = None
    date_to: date | None = None
    at_least: bool = False
    #: A month or part of one, as "late January 2027" or "mid-February to mid-March 2027".
    period: str | None = None
    #: A length of absence, as "2–3 weeks", "about 5 months" or "several months".
    length: str | None = None
    #: The day the source counts ``length`` from (the day it dates the injury or the news).
    since: date | None = None

    def counted(self) -> bool:
        """True when it gives a round or a date to count rounds from, or says the season is over."""
        return self.season_over or any(
            v is not None for v in (self.round, self.date, self.round_to, self.date_to)
        )


@dataclass(frozen=True)
class Row:
    """One player row of a report source, in the source's own terms.

    ``text`` is free text the fact rules read (BasketNews' comment and round label); a source
    that has fields of its own gives ``injury_type``, ``expected_return`` and ``updated`` instead.
    ``name``, ``url`` and ``note`` are set only by the manual file, whose entries carry their own.
    """

    player: str
    club: str
    value: str
    round_label: str = ""
    text: str = ""
    injury_type: str | None = None
    expected_return: Return | None = None
    updated: datetime | None = None
    name: str | None = None
    url: str | None = None
    note: str | None = None
    #: The source wrote something about the player (a comment, an injury cell), whether or not a
    #: rule could read a reason from it.
    commented: bool = False
    #: The source's own words about the player (a comment, an injury cell), for the teammate
    #: picker's injury count.
    said: str = ""
    #: The source's words ``expected_return`` was read from; empty when it gives none.
    return_said: str = ""


@dataclass(frozen=True)
class Claim:
    """One source's word on one player.

    ``rounds`` is the rounds the claim names; empty when it names none, which means the club's
    next round unless ``open_ended``.
    """

    player_code: str
    club: str
    outcome: str
    rank: int
    kind: str
    name: str
    url: str | None
    updated: datetime | None
    rounds: tuple[int, ...] = ()
    open_ended: bool = False
    reason: str = "none"
    injury_type: str | None = None
    type_from_field: bool = False
    expected_return: Return | None = None
    note: str | None = None
    #: The round of the club's last played game, for a squad-rule claim.
    squad_round: int | None = None
    #: The source wrote something about the player; "No details given" would be untrue.
    commented: bool = False
    #: The source's own words, as :attr:`Row.said`.
    said: str = ""
    #: The source's words ``reason`` and ``injury_type`` were read from, and ``expected_return``;
    #: empty when there are none. The accuracy check drops a fact with no words behind it.
    reason_said: str = ""
    return_said: str = ""


@dataclass
class Reading:
    """What one source gave this build, and the row it gets in the per-source report."""

    source: Source
    read: bool
    reason: str | None = None
    rows_read: int = 0
    rows_skipped: int = 0
    updated: datetime | None = None
    claims: list[Claim] = field(default_factory=list)
    #: One line per name that matched nobody or more than one player.
    unmatched: list[str] = field(default_factory=list)


def unread(source: Source, reason: str) -> Reading:
    return Reading(source, read=False, reason=reason)


# --- Names --------------------------------------------------------------------------

_SUFFIXES = {"jr", "sr", "ii", "iii", "iv"}


def _words(name: str) -> frozenset[str]:
    decomposed = unicodedata.normalize("NFKD", name)
    plain = "".join(c for c in decomposed if not unicodedata.combining(c)).lower()
    plain = re.sub(r"['’]", "", plain)
    return frozenset(w for w in re.findall(r"[a-z0-9]+", plain) if len(w) > 1 and w not in _SUFFIXES)


def _fits(name: str, club: str, people: Iterable[Person]) -> list[str]:
    """The codes the first name rule that fits anyone at ``club`` fits."""
    wanted = _words(name)
    at_club = [(code, spelling) for code, spelling, where in people if where == club]
    rules = (
        lambda spelling: _words(spelling) == wanted,
        lambda spelling: bool(surname := _words(spelling.split(",")[0])) and surname <= wanted,
    )
    for rule in rules:
        hits = [code for code, spelling in at_club if rule(spelling)]
        if hits:
            return hits
    return []


def match(name: str, club: str, people: Iterable[Person]) -> str | None:
    """The code of the one player at ``club`` a source's ``name`` means, or ``None``.

    First rule: the same name parts, in any order. Second: every word of his surname (the league
    spelling before the comma) is in the name. The first rule that fits exactly one player wins;
    a rule that fits two or more ends the matching with no player.
    """
    hits = _fits(name, club, people)
    return hits[0] if len(hits) == 1 else None


def _matched(source: str, name: str, club: str, people: list[Person], reading: Reading) -> str | None:
    """``match``, counting and recording a name that matches nobody or more than one player."""
    hits = _fits(name, club, people)
    if len(hits) == 1:
        return hits[0]
    reading.rows_skipped += 1
    reading.unmatched.append(f"{source}: {name} ({club}) matches {'more than one player' if hits else 'no player'}")
    return None


# --- Facts from free text -----------------------------------------------------------

_BODY_PARTS = {
    word: word.capitalize()
    for word in (
        "ankle knee foot toe heel achilles calf shin hamstring thigh quadriceps groin hip back rib "
        "abdominal oblique shoulder elbow wrist hand finger thumb neck head nose eye jaw"
    ).split()
}
_BODY_PARTS.update({"quad": "Quadriceps", "ribs": "Rib"})
# "back" is a body part only beside an injury word, or alone in brackets as BasketNews gives a
# reason ("DNP in Round 14 (back)"); "expected to be back on Monday" means return.
_BACK_INJURY = re.compile(
    r"\b(?:back\s+(?:injury|pain|spasms?|soreness|problems?|issues?|discomfort|tightness)|lower\s+back)\b"
    r"|\(\s*back\s*\)"
)
_ILLNESS = {"illness", "ill", "flu", "virus", "sick", "fever"}
#: Words that name an injury without a body part: "tendonitis", "undisclosed injury", "bone bruise".
_INJURY_WORD = re.compile(
    r"injur|sprain|strain|fractur|surg|concuss|sore|pain|\btear|\btorn|ligament|\bacl\b|\bmcl\b|meniscus"
    r"|ruptur|bruis|contusion|tendin|tendon", re.I,
)
_BRACKETS = re.compile(r"\(([^()]*)\)")
#: The common non-medical reasons read from the source's words, first match wins: family before
#: personal ("personal family matters"); "rest" never in "rest of the season".
_COMMON_REASONS = (
    ("suspension", re.compile(r"\bsuspen(?:ded|sions?)\b", re.I)),
    ("family", re.compile(r"\bfamily\b", re.I)),
    ("personal", re.compile(r"\bpersonal\b", re.I)),
    ("rest", re.compile(r"\brest(?:ed|ing)?\b(?!\s+of\b)", re.I)),
)
#: The reasons with no injury, each its own sentence on the site ("Personal reasons.").
KNOWN_REASONS = ("illness", "coach", *(reason for reason, _ in _COMMON_REASONS))


def _parts(text: str) -> set[str]:
    lowered = text.lower()
    words = set(re.findall(r"[a-z]+", lowered))
    if not _BACK_INJURY.search(lowered):
        words.discard("back")
    return {_BODY_PARTS[w] for w in words if w in _BODY_PARTS}


def text_facts(text: str) -> tuple[str, str | None]:
    """(reason, injury type) read from free text by the fixed word rules, nothing else.

    One body part found: an injury of that part. Two or more different ones: the one the first
    bracket names, as BasketNews puts the reason a player missed a game in brackets ("DNP in Round
    15 (right hamstring tendinosis), also dealing with recurring knee problems"); otherwise no
    reason at all. No body part: illness, a coach's decision, a suspension, family or personal
    reasons, rest, or an injury of no named part.
    """
    parts = _parts(text)
    if len(parts) == 1:
        return "injury", parts.pop()
    if parts:
        first = _BRACKETS.search(text)
        named = _parts(f"({first.group(1)})") if first else set()
        return ("injury", named.pop()) if len(named) == 1 else ("none", None)
    words = set(re.findall(r"[a-z]+", text.lower()))
    if words & _ILLNESS:
        return "illness", None
    if "coach" in words:
        return "coach", None
    for reason, found in _COMMON_REASONS:
        if found.search(text):
            return reason, None
    if _INJURY_WORD.search(text):
        return "injury", None
    return "none", None


#: Injuries a comment can name without a body part, each with our label for it, first match wins.
_NAMED_INJURIES = (
    (re.compile(r"\btorn\s+acl\b|\bacl\s+(?:tear|rupture)", re.I), "Torn ACL"),
    (re.compile(r"\bmeniscus\b", re.I), "Meniscus injury"),
    (re.compile(r"\bbone\s+bruise\b", re.I), "Bone bruise"),
    (re.compile(r"\brehab\w*\s+after\s+surgery\b", re.I), "Rehab after surgery"),
    (re.compile(r"\btend[io]nitis\b", re.I), "Tendinitis"),
)


def injury_name(text: str) -> str | None:
    """Our label for the injury ``text`` names without a body part ("torn ACL", "meniscus"), shown
    in place of the bare "Injury"; ``None`` when it names none of :data:`_NAMED_INJURIES`."""
    return next((label for found, label in _NAMED_INJURIES if found.search(text)), None)


_ROUND_REASON = re.compile(r"rounds?\s*(\d+)(?:\s*[-–]\s*(\d+))?(\s*\([^()]*\))", re.I)


def latest_reason(comment: str, played: int | None = None) -> str:
    """``comment`` without the bracketed reasons it attaches to rounds before the latest absence:
    the later of the latest round it names and ``played``, the club's last played round. In
    "travelling with the team for Round 15 following DNP in Round 14 (national team duties) and in
    Rounds 8-13 (coach's decision)", and in "Not included in 12-man roster after DNP in Rounds 1-14
    (coach's decision)" with round 15 played, every reason belongs to earlier rounds and the source
    gives none for the latest absence. A bracket that follows no round is kept.
    """
    named = [int(n) for found in _ROUNDS.finditer(comment) for n in found.groups() if n]
    if played is not None:
        named.append(played)
    if not named:
        return comment
    latest = max(named)

    def kept(found: re.Match) -> str:
        first = int(found.group(1))
        last = int(found.group(2)) if found.group(2) else first
        whole = found.group(0)
        return whole if first <= latest <= last else whole[: len(whole) - len(found.group(3))]

    return _ROUND_REASON.sub(kept, comment)


# --- Which rounds a claim names -----------------------------------------------------

_OPEN_ENDED = ("indefinite", "long-term", "several weeks", "season")
_ROUNDS = re.compile(r"rounds?\s*(\d+)(?:\s*[-–]\s*(\d+))?", re.I)


def cover(label: str) -> tuple[tuple[int, ...], bool]:
    """(rounds named, open-ended) for a round label: "Round 2-3" names 2 and 3."""
    if any(word in label.lower() for word in _OPEN_ENDED):
        return (), True
    found = _ROUNDS.search(label)
    if not found:
        return (), False
    first = int(found.group(1))
    last = int(found.group(2)) if found.group(2) else first
    return tuple(range(first, last + 1)), False


# --- The sources --------------------------------------------------------------------


def _midnight(day: str) -> datetime:
    return datetime.combine(date.fromisoformat(day), time(0), tzinfo=timezone.utc)


def rows_reading(source: Source, rows: list[Row], people: list[Person]) -> Reading:
    """The claims of a report source's rows: its value table, its facts, matched by name and club."""
    reading = Reading(source, read=True, rows_read=len(rows))
    for row in rows:
        code = _matched(source.name, row.player, row.club, people, reading)
        if code is None:
            continue
        if row.injury_type:
            reason, injury_type, as_written = "injury", row.injury_type, True
        else:
            reason, injury_type = text_facts(row.text)
            named = injury_name(row.text) if reason == "injury" and injury_type is None else None
            injury_type, as_written = (named, True) if named else (injury_type, False)
        rounds, open_ended = cover(row.round_label)
        reading.claims.append(Claim(
            player_code=code, club=row.club,
            outcome=source.outcomes.get(row.value.strip().lower(), "unknown"),
            rank=source.rank, kind=source.kind, name=row.name or source.name,
            url=row.url or source.url, updated=row.updated,
            rounds=rounds, open_ended=open_ended, reason=reason, injury_type=injury_type,
            type_from_field=as_written, expected_return=row.expected_return, note=row.note,
            commented=row.commented or bool(row.injury_type) or reason != "none", said=row.said,
            reason_said=row.injury_type or (row.text.strip() if reason != "none" else ""),
            return_said=row.return_said if row.expected_return else "",
        ))
    times = [c.updated for c in reading.claims if c.updated]
    reading.updated = max(times, default=None)
    return reading


_REQUIRED = ("player", "club", "status", "until", "source")
_DATES = ("until", "checked", "return_date")


def _is_day(value) -> bool:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def manual_problems(doc: dict, today: date) -> list[str]:
    """One line per broken entry of the manual file, naming it; empty when the file is sound.

    An entry whose ``until`` day has not passed must say where it was checked and when.
    """
    problems = []
    for number, entry in enumerate(doc.get("injuries", []), start=1):
        name = f"entry {number} ({entry.get('player', '?')}, {entry.get('club', '?')})"
        found = [f"{key} is missing" for key in _REQUIRED if not entry.get(key)]
        found += [
            f"{key} {entry[key]!r} is not a YYYY-MM-DD date"
            for key in _DATES if entry.get(key) and not _is_day(entry[key])
        ]
        if entry.get("status") and entry["status"] not in MANUAL.outcomes:
            found.append(f"status {entry['status']!r} is not one of {', '.join(MANUAL.outcomes)}")
        if not found and date.fromisoformat(entry["until"]) >= today:
            found += [f"an entry still in date needs {key}" for key in ("source_url", "checked") if not entry.get(key)]
        problems += [f"{name}: {problem}" for problem in found]
    return problems


def manual_reading(doc: dict, people: list[Person], today: date) -> Reading:
    """The manual file's entries; one whose ``until`` day is before today gives no claim."""
    entries = doc.get("injuries", [])
    current = [e for e in entries if date.fromisoformat(e["until"]) >= today]
    rows = [
        Row(
            player=e["player"], club=e["club"], value=e["status"], round_label=e.get("round", ""),
            injury_type=e.get("body_part") or None,
            expected_return=Return(date=date.fromisoformat(e["return_date"])) if e.get("return_date") else None,
            updated=_midnight(e["checked"]), name=e["source"], url=e["source_url"],
            note=e.get("note") or None, said=e.get("note") or "", return_said=e.get("note") or "",
        )
        for e in current
    ]
    reading = rows_reading(MANUAL, rows, people)
    reading.rows_read = len(entries)
    return reading


_SEASON_OVER = re.compile(r"\bout\s+for\s+(?:the\s+)?(?:rest\s+of\s+the\s+)?season\b|\brest\s+of\s+the\s+season\b", re.I)
_RETURN_ROUNDS = re.compile(r"\breturn\s+(?:is\s+|in\s+|for\s+)?round\s*(\d+)(?:\s*[-–]\s*(\d+))?", re.I)
_UNTIL_ROUND = re.compile(r"\b(at\s+least\s+)?until\s+round\s*(\d+)", re.I)
_UNTIL = re.compile(r"\buntil\s+", re.I)
_NOT_BEFORE = re.compile(r"\b(?:not\b[^.]*?\bbefore|no\s+earlier\s+than)\s+", re.I)
#: BasketNews dates an injury or a piece of news as month.day: "(11.26)".
_REPORT_DAY = re.compile(r"(?<![\d.])(\d{1,2})\.(\d{1,2})(?![\d.])")
#: Words that make the comment's date some other day than the injury's: one that puts the injury
#: before it ("in a national team game last week (12.02)"), so the date is when the news was
#: written; or a surgery ("Underwent knee surgery after an injury ... (12.04)"), so the date is the
#: operation's. Either way the source does not say when the absence starts.
_NOT_THE_START = re.compile(
    r"\b(?:last|past|previous)\s+(?:week|weekend|month)\b|\byesterday\b|\bago\b"
    r"|\bearlier\s+(?:this|that)\s+(?:week|month)\b"
    r"|\bsurg|\bunderw|\boperat",
    re.I,
)


def _report_days(text: str, today: date) -> set[date]:
    """The month.day dates in ``text``, each in the latest year that is not after ``today``."""
    found = set()
    for month, day in _REPORT_DAY.findall(text):
        for year in (today.year, today.year - 1):
            try:
                moment = date(year, int(month), int(day))
            except ValueError:
                break
            if moment <= today:
                found.add(moment)
                break
    return found


def report_return(comment: str, round_label: str, today: date | None) -> Return | None:
    """What a BasketNews row says about the return, by the fixed rules, or ``None``.

    In order: out for the season; a return round or range ("Estimated return is Round 19-21");
    "until Round 18" (with "at least": no latest); a month ("until the end of April", "not ...
    before February"); a length of absence, counted from the row's month.day date when it has
    exactly one ("(11.26). Out for 2-3 weeks"), else kept as a length with no date. A date the
    comment puts the injury before ("last week (12.02)", "a few days ago") is when the news was
    written, and one beside a surgery is the operation's, not when the absence starts: the length
    then stays a length with no date. ``today``
    is the day the page was read; it only places a month or a month.day in its year.
    """
    if _SEASON_OVER.search(f"{comment} {round_label}"):
        return Return(season_over=True)
    found = _RETURN_ROUNDS.search(comment)
    if found:
        first, last = int(found.group(1)), int(found.group(2)) if found.group(2) else None
        return Return(round=first, round_to=last if last not in (None, first) else None)
    found = _UNTIL_ROUND.search(comment)
    if found:
        return Return(round=int(found.group(2)), at_least=bool(found.group(1)))
    if today is not None:
        for pattern, at_least in ((_NOT_BEFORE, True), (_UNTIL, False)):
            for lead in pattern.finditer(comment):
                span = returns.window(comment[lead.end():], today, at_start=True)
                if span is None:
                    continue
                if at_least:
                    return Return(date=span.first, at_least=True, period=span.text)
                return Return(date=span.first, date_to=span.last, period=span.text)
    span = returns.length(comment)
    if span is None:
        return None
    days = _report_days(comment, today) if today is not None else set()
    if len(days) != 1 or _NOT_THE_START.search(comment):
        return Return(length=span.text())
    since = days.pop()
    first, last = returns.dates_after(since, span)
    return Return(date=first, date_to=last, length=span.text(), since=since)


def report_reading(rows: list[ReportRow], fetched: datetime | None, people: list[Person],
                   played: Mapping[str, int] | None = None, *, as_of: datetime | None = None) -> Reading:
    """BasketNews' rows, as of the page's own date ``as_of`` (:func:`.scrape.report_date`), or the
    moment the copy in use was downloaded without one. ``played`` is each club's last played round,
    the latest absence a comment can describe. The download day places a comment's month.day dates
    in their year: the page's own date can be older than its latest edit."""
    if not rows:
        return unread(BASKETNEWS, "no player rows could be read")
    today = _utc(fetched).date() if fetched else None
    stamp = _utc(as_of) if as_of else fetched

    reading = rows_reading(BASKETNEWS, [
        Row(player=r.player, club=r.club, value=r.status, round_label=r.round_label,
            text=f"{latest_reason(r.comment, (played or {}).get(r.club))} {r.round_label}", updated=stamp,
            expected_return=report_return(r.comment, r.round_label, today), commented=bool(r.comment.strip()),
            said=r.comment, return_said=f"{r.comment} {r.round_label}".strip())
        for r in rows
    ], people)
    reading.updated = stamp
    return reading


_NOT_GIVEN = {"", "-", "–", "—"}
_LABEL_LONGEST = 60


def _sphere_label(cell: str) -> str | None:
    """The "Injury" cell as a short injury type, or ``None`` when it names no body part or injury."""
    label = " ".join(cell.split())
    if label in _NOT_GIVEN or label.lower().startswith("undisclosed"):
        return None
    words = set(re.findall(r"[a-z]+", label.lower()))
    if not (words & _BODY_PARTS.keys() or _INJURY_WORD.search(label)):
        return None
    if len(label) > _LABEL_LONGEST:
        label = label[:_LABEL_LONGEST].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return label


def _sphere_rounds(
    outcome: str, back: Return | None, club: str, games: list[Game], next_round: int | None,
) -> tuple[tuple[int, ...], bool] | None:
    """(rounds, open-ended) of a Basketballsphere claim; ``None`` when an Out claim has passed.

    Only Out follows "Back for": the rounds of his club's games before its game of his return
    round, or before its first game on or after his return date, in the order the club plays them.
    Every other status covers the next round.
    """
    if outcome != "out":
        return (), False
    if back is None or next_round is None or (back.round is None and back.date is None):
        return (), True
    left = _games_left(club, games)
    if back.round is not None:
        at = next((i for i, g in enumerate(left) if g.round_number == back.round), None)
        rounds = tuple(range(next_round, back.round)) if at is None else _rounds_of(left[:at])
    else:
        at = next((i for i, g in enumerate(left) if g.date and _utc(g.date).date() >= back.date), None)
        if at is None:
            return (), True
        rounds = _rounds_of(left[:at])
    return (rounds, False) if rounds else None


def sphere_reading(
    page: basketballsphere.Page, downloaded: datetime | None, teams: list[Team], games: list[Game],
    people: list[Person],
) -> Reading:
    """Basketballsphere's rows, as of the page's "Updated" time, or its download without one.

    A row is skipped when its club is no league club, its player matches no one player there, or
    it has no player or no status cell. A player's first usable row in page order is the one used,
    so the league-wide table, read first, wins over a club table.
    """
    source = BASKETBALLSPHERE
    as_of = page.as_of or downloaded
    as_of_day = (as_of or datetime.now(timezone.utc)).date()
    upcoming = next_rounds(games)
    last_round = max((g.round_number for g in games), default=0)
    reading = Reading(source, read=True, rows_read=len(page.rows), updated=as_of)
    seen: set[str] = set()
    for row in page.rows:
        team = match_team(row.club, teams) if row.player and row.status is not None else None
        if team is None:
            reading.rows_skipped += 1
            continue
        code = _matched(source.name, row.player, team.code, people, reading)
        if code is None or code in seen:
            continue
        seen.add(code)
        label = " ".join(row.status.split()).lower()
        outcome = source.outcomes.get(label)
        if outcome is None:
            outcome = "unknown"
            reading.unmatched.append(f"{source.name}: status {row.status!r} not recognised ({row.player}, {row.club})")
        said = basketballsphere.when_back(row.back, as_of_day, durations=not row.league_wide)
        round_number, day = said.round, said.date
        first, last = (said.window.first, said.window.last) if said.window else (day, None)
        if round_number is not None and not 1 <= round_number <= last_round:
            round_number = None
        if outcome != "out":
            next_round = upcoming.get(team.code)
            if round_number is not None and next_round is not None and round_number < next_round:
                round_number = None
            if (last or first) is not None and (last or first) < as_of_day:
                first = last = None
        period = said.window.text if said.window and first else None
        length = said.length.text() if said.length else None
        back = (
            Return(round=round_number, date=first, date_to=last, period=period, length=length)
            if round_number is not None or first or length else None
        )
        covered = _sphere_rounds(outcome, back, team.code, games, upcoming.get(team.code))
        if covered is None:
            continue
        injury_type = _sphere_label(row.injury)
        reason = "none" if injury_type is None else "injury"
        if reason == "none" or _ILLNESS & set(re.findall(r"[a-z]+", injury_type.lower())):
            facts = text_facts(row.injury)[0]
            reason = facts if facts in KNOWN_REASONS else reason
        reading.claims.append(Claim(
            player_code=code, club=team.code, outcome=outcome, rank=source.rank, kind=source.kind,
            name=source.name, url=source.url, updated=as_of, rounds=covered[0], open_ended=covered[1],
            reason=reason, injury_type=injury_type,
            type_from_field=bool(injury_type), expected_return=back, commented=reason != "none",
            said=row.injury, reason_said=row.injury.strip() if reason != "none" else "",
            return_said=row.back.strip() if back is not None else "",
        ))
    return reading


def _chance_outcome(chance: float) -> str | None:
    if chance <= 0:
        return "out"
    if chance < 0.5:
        return "doubtful"
    if chance < 0.75:
        return "gtd"
    if chance < 1:
        return "expected"
    return None


#: Days the saved fantasy-game flags are used for. They are saved once a round, when the new prices
#: come out, so later in the week they are out of date (a player back from injury stayed "out").
FLAGS_FRESH_DAYS = 1


def fantasy_reading(doc: dict, people: list[Person], today: date | None = None) -> Reading:
    """The fantasy game's flags: a chance of playing below 1, for the round its file names. Not used
    (an unread source) when ``today`` is more than :data:`FLAGS_FRESH_DAYS` after the file was saved."""
    players = doc.get("players", [])
    fetched = _midnight(doc["fetched"])
    if today is not None and (today - fetched.date()).days > FLAGS_FRESH_DAYS:
        return unread(FANTASY, f"saved on {doc['fetched']}, more than {FLAGS_FRESH_DAYS} day old; not used")
    reading = Reading(FANTASY, read=True, rows_read=len(players), updated=fetched)
    for row in players:
        code = _matched(FANTASY.name, row["player"], row["club"], people, reading)
        if code is None:
            continue
        outcome = _chance_outcome(row["chance"])
        if outcome is None:
            continue
        reading.claims.append(Claim(
            player_code=code, club=row["club"], outcome=outcome, rank=FANTASY.rank, kind=FANTASY.kind,
            name=FANTASY.name, url=FANTASY.url, updated=fetched, rounds=(doc["round"],),
        ))
    return reading


def _utc(moment: datetime) -> datetime:
    return moment.replace(tzinfo=timezone.utc) if moment.tzinfo is None else moment.astimezone(timezone.utc)


def squad_reading(players: list[Player], games: list[Game], gamelog: list, people: list[Person]) -> Reading:
    """Rostered players left off their club's last box score altogether: not in squad.

    A club whose last game has no box-score lines at all is not judged: no box score was read.
    """
    played = sorted((g for g in games if g.played and g.date), key=lambda g: (_utc(g.date), g.game_code))
    reading = Reading(SQUAD, read=True, updated=_utc(played[-1].date) if played else None)
    last: dict[str, Game] = {}
    for g in played:
        last[g.home_code] = last[g.away_code] = g
    on_box: dict[int, set[str]] = {}
    for line in gamelog:
        on_box.setdefault(line.game_code, set()).add(line.player_code)
    clubs = {code: club for code, _, club in people}
    for player in players:
        g = last.get(player.team_code)
        if (
            g is None or not player.code or player.code.startswith(_PLACEHOLDER)
            or clubs.get(player.code) != player.team_code or g.game_code not in on_box
        ):
            continue
        reading.rows_read += 1
        if player.code in on_box[g.game_code]:
            continue
        reading.claims.append(Claim(
            player_code=player.code, club=player.team_code, outcome="not_in_squad", rank=SQUAD.rank,
            kind=SQUAD.kind, name="EuroLeague box score", url=f"/match/{g.season}-{g.game_code}/",
            updated=_utc(g.date), squad_round=g.round_number,
        ))
    return reading


# --- The note -----------------------------------------------------------------------


def _rounds_text(rounds: list[int]) -> str:
    """"round 16", "rounds 16–22", or, when a moved game breaks the run, each run in the order the
    club plays them: "rounds 16–22, 24 and 23"."""
    if len(rounds) == 1:
        return f"round {rounds[0]}"
    runs: list[list[int]] = []
    for r in rounds:
        if runs and r == runs[-1][-1] + 1:
            runs[-1].append(r)
        else:
            runs.append([r])
    parts = [f"{run[0]}–{run[-1]}" if len(run) > 1 else str(run[0]) for run in runs]
    return "rounds " + (parts[0] if len(parts) == 1 else f"{', '.join(parts[:-1])} and {parts[-1]}")


def _day_text(day: date, season_year: int | None) -> str:
    year = f" {day.year}" if season_year is not None and day.year != season_year else ""
    return f"{day.day} {day:%b}{year}"


def _period_sentence(period: str, at_least: bool, after: str) -> str:
    if at_least:
        return f"Not expected back before {period}{after}."
    if " to " in period:
        first, last = period.split(" to ", 1)
        return f"Expected back between {first} and {last}{after}."
    if period.startswith("end of"):
        return f"Expected back at the {period}{after}."
    return f"Expected back in {period}{after}."


def return_sentence(back: Return, season_year: int | None = None) -> str | None:
    """The note's sentence for a return: what the source said, and the dates that follow from it."""
    def day(moment: date) -> str:
        return _day_text(moment, season_year)

    after = ", after the club's last game" if back.after_last_game else ""
    if back.season_over:
        return "Out for the rest of the season."
    if back.length and back.since and (back.date or back.date_to):
        start = f"Out for {back.length} from {day(back.since)}"
        if back.date and back.date_to:
            return f"{start}: back between {day(back.date)} and {day(back.date_to)}{after}."
        if back.date:
            return f"{start}: back around {day(back.date)}{after}."
        return f"{start}: back by {day(back.date_to)}."
    if back.period:
        return _period_sentence(back.period, back.at_least, after)
    if back.round is not None and back.date is None:
        if back.at_least:
            return f"Expected back in round {back.round} at the earliest."
        if back.round_to is not None:
            return f"Expected back in rounds {back.round}–{back.round_to}."
        return f"Expected back in round {back.round}."
    if back.date:
        return f"Expected back on {day(back.date)}{after}."
    if back.length:
        return f"Out for {back.length}."
    return None


#: The first sentence of a note for each reason with no injury.
_REASON_SENTENCES = {
    "illness": "Illness.", "coach": "Coach's decision.", "personal": "Personal reasons.",
    "family": "Family reasons.", "rest": "Rest.", "suspension": "Suspension.",
}


def note(
    status: str, rounds: list[int], open_ended: bool, *, reason: str = "none",
    injury_type: str | None = None, type_from_field: bool = False,
    expected_return: Return | None = None, own_note: str | None = None,
    squad_round: int | None = None, fantasy_out: bool = False, season_year: int | None = None,
    commented: bool = False,
) -> str:
    """The entry's note, built from its facts by the fixed sentence table.

    ``commented`` is true when the deciding source wrote something about the player; Unknown then
    no longer adds "No details given", even when no rule could read a reason from it.

    ``season_year`` is the calendar year the season starts in; a return date in another year
    carries its year ("5 Jun 2027"), so it does not read as a past date in December.
    """
    parts: list[str] = []
    back = expected_return
    season_said = False
    if own_note:
        parts.append(own_note)
    else:
        if type_from_field and injury_type:
            parts.append(f"{injury_type[:1].upper()}{injury_type[1:]}.")
        elif reason == "injury" and injury_type:
            parts.append(f"{injury_type} injury.")
        elif reason == "injury":
            parts.append("Injury.")
        elif reason in _REASON_SENTENCES:
            parts.append(_REASON_SENTENCES[reason])
        r = _rounds_text(rounds)
        season_said = status == "out" and bool(back and back.season_over)
        parts.append({
            "out": (
                "Out for the rest of the season." if season_said
                else "Out with no return date." if open_ended and back is None else f"Out of {r}."
            ),
            "doubtful": f"Doubtful for {r}.",
            "gtd": f"Game-time decision for {r}.",
            "expected": f"Expected to play in {r}.",
            "unknown": f"On the injury report for {r}." + ("" if commented else " No details given."),
            "not_in_squad": f"Not in the round {squad_round} squad. No reason given.",
        }[status])
    if back and not season_said:
        sentence = return_sentence(back, season_year)
        # "Doubtful for round 16. Expected back in round 16." says the round twice: the status names it.
        repeats = not own_note and status != "not_in_squad" and len(rounds) == 1 and sentence == f"Expected back in round {rounds[0]}."
        if sentence and not repeats:
            parts.append(sentence)
    if fantasy_out:
        parts.append("The fantasy game lists him as out.")
    return " ".join(parts)


#: Our labels for injuries named without a body part (:data:`_NAMED_INJURIES`), as the site's keys.
_NAMED_KEYS = {
    "Torn ACL": "torn_acl", "Meniscus injury": "meniscus", "Bone bruise": "bone_bruise",
    "Rehab after surgery": "rehab_after_surgery", "Tendinitis": "tendinitis",
}


def _reason_parts(reason: str, injury_type: str | None, type_from_field: bool) -> dict | None:
    """The note's first sentence as parts: a body part from the fixed list or one of our injury
    labels as a key the site translates, the source's own wording as written; ``None`` for none."""
    if type_from_field and injury_type:
        label = f"{injury_type[:1].upper()}{injury_type[1:]}"
        if label in _BODY_PARTS.values():
            return {"kind": "part", "part": label.lower()}
        if label in _NAMED_KEYS:
            return {"kind": "named", "injury": _NAMED_KEYS[label]}
        return {"kind": "written", "text": label}
    if reason == "injury":
        return {"kind": "injury", "part": injury_type.lower() if injury_type else None}
    if reason in KNOWN_REASONS:
        return {"kind": reason}
    return None


def _return_parts(back: Return, season_year: int | None) -> dict:
    day = lambda moment: moment.isoformat() if moment else None  # noqa: E731
    return {
        "season_over": back.season_over,
        "after_last_game": back.after_last_game,
        "round": back.round,
        "round_to": back.round_to,
        "at_least": back.at_least,
        "date": day(back.date),
        "date_to": day(back.date_to),
        "since": day(back.since),
        "period": returns.period_parts(back.period) if back.period else None,
        "length": returns.length_parts(back.length) if back.length else None,
        "season_year": season_year,
    }


def note_parts(
    status: str, rounds: list[int], open_ended: bool, *, reason: str = "none",
    injury_type: str | None = None, type_from_field: bool = False,
    expected_return: Return | None = None, own_note: str | None = None,
    squad_round: int | None = None, fantasy_out: bool = False, season_year: int | None = None,
    commented: bool = False,
) -> dict:
    """:func:`note` as parts, so the site can write the same sentences in any language: the
    owner's own note (``written``, shown as written), the reason, the status and the rounds it
    covers, the expected return and the fantasy game's Out. Takes what :func:`note` takes."""
    return {
        "written": own_note or None,
        "reason": _reason_parts(reason, injury_type, type_from_field),
        "status": status,
        "rounds": list(rounds),
        "open_ended": open_ended,
        "squad_round": squad_round,
        "commented": commented,
        "return": _return_parts(expected_return, season_year) if expected_return else None,
        "fantasy_out": fantasy_out,
    }


# --- Merging ------------------------------------------------------------------------


def _stamp(moment: datetime | None) -> str | None:
    return _utc(moment).strftime("%Y-%m-%dT%H:%M:%SZ") if moment else None


def _games_left(club: str, games: list[Game]) -> list[Game]:
    """The club's unplayed games in the order it plays them: by tip-off, undated last. A moved game
    can put a round before a lower one."""
    undated = datetime.max.replace(tzinfo=timezone.utc)
    return sorted(
        (g for g in games if not g.played and club in (g.home_code, g.away_code)),
        key=lambda g: (_utc(g.date) if g.date else undated, g.game_code),
    )


def _rounds_of(games: list[Game]) -> tuple[int, ...]:
    return tuple(dict.fromkeys(g.round_number for g in games))


def last_played(games: list[Game]) -> dict[str, int]:
    """Each club's last played round: the round of its latest played game by tip-off."""
    rounds: dict[str, int] = {}
    for g in sorted((g for g in games if g.played and g.date), key=lambda g: (_utc(g.date), g.game_code)):
        rounds[g.home_code] = rounds[g.away_code] = g.round_number
    return rounds


def next_rounds(games: list[Game]) -> dict[str, int]:
    """Each club's next round: the round of its earliest unplayed game by tip-off."""
    undated = datetime.max.replace(tzinfo=timezone.utc)
    upcoming = sorted(
        (g for g in games if not g.played),
        key=lambda g: (_utc(g.date) if g.date else undated, g.game_code),
        reverse=True,
    )
    rounds: dict[str, int] = {}
    for g in upcoming:
        rounds[g.home_code] = rounds[g.away_code] = g.round_number
    return rounds


def _current(claim: Claim, next_round: int | None, order: tuple[int, ...] = ()) -> Claim | None:
    """The claim limited to rounds its club has not played yet, in the order the club plays them
    (``order``), or ``None`` once it has passed."""
    if next_round is None:
        return None
    if claim.open_ended or not claim.rounds:
        return replace(claim, rounds=(next_round,))
    left = tuple(r for r in order if r in claim.rounds)
    return replace(claim, rounds=left) if left else None


def _ordered(claims: list[Claim]) -> list[Claim]:
    """Best rank first; within a rank a clear status before ``unknown``, then newer facts first,
    then the more serious outcome.

    ``unknown`` means the source gave no status, so it never outranks a status another source of
    the same rank gives, however new it is. When any claim of a rank has no time, that rank is
    ordered by seriousness alone after that.
    """
    out: list[Claim] = []
    for rank in sorted({c.rank for c in claims}):
        same = [c for c in claims if c.rank == rank]
        timed = all(c.updated for c in same)
        out += sorted(same, key=lambda c: (
            c.outcome == "unknown", -_utc(c.updated).timestamp() if timed else 0, SERIOUSNESS.index(c.outcome),
        ))
    return out


def _last_days(games: list[Game]) -> dict[str, date]:
    """Each club's last game day in league time, played or not, as the injury page counts it."""
    last: dict[str, date] = {}
    for g in games:
        if g.date:
            day = _utc(g.date).astimezone(LEAGUE_TIME).date()
            for club in (g.home_code, g.away_code):
                last[club] = max(last.get(club, day), day)
    return last


def _after_last_game(back: Return, last_day: date | None) -> Return:
    """``back`` marked as after the club's last game when the injury page's Return would read
    "After last game" for it: an earliest date and no round, with no club game on or after it."""
    after = back.round is None and back.date is not None and (last_day is None or back.date > last_day)
    return replace(back, after_last_game=after)


def _return_doc(back: Return | None) -> dict | None:
    if back is None or not back.counted():
        return None
    return {
        "round": back.round,
        "round_to": back.round_to,
        "date": back.date.isoformat() if back.date else None,
        "date_to": back.date_to.isoformat() if back.date_to else None,
        "at_least": back.at_least,
        "season_over": back.season_over,
    }


def _entry(claims: list[Claim], season_year: int | None = None, last_day: date | None = None) -> dict | None:
    ordered = _ordered(claims)
    deciding = ordered[0]
    if deciding.outcome == FIT:
        return None
    fantasy = next((c for c in claims if c.kind == "fantasy_game"), None)
    # The fantasy game's Out wins over a report's doubt only when its flag is newer than the
    # report's facts: newer text on the report, which ranks higher, stands.
    upgraded = (
        deciding.kind == "report" and deciding.outcome in ("doubtful", "gtd", "unknown")
        and fantasy is not None and fantasy.outcome == "out"
        and fantasy.updated is not None and deciding.updated is not None
        and _utc(fantasy.updated) > _utc(deciding.updated)
    )
    status = "out" if upgraded else deciding.outcome
    # The injury named is the one the linked source names: the deciding claim's facts only.
    facts = deciding if deciding.reason != "none" or deciding.injury_type else None
    # Only the source the row links to: its return, never one read from another source.
    back = deciding.expected_return
    if back is not None:
        back = _after_last_game(back, last_day)
    reason = facts.reason if facts else "none"
    injury_type = facts.injury_type if facts else None
    rounds = list(deciding.rounds)
    facts_of_note = dict(
        status=status, rounds=rounds, open_ended=deciding.open_ended, reason=reason, injury_type=injury_type,
        type_from_field=bool(facts and facts.type_from_field), expected_return=back,
        own_note=deciding.note, squad_round=deciding.squad_round, fantasy_out=upgraded,
        season_year=season_year, commented=deciding.commented,
    )
    return {
        "player_code": deciding.player_code,
        "club": deciding.club,
        "status": status,
        "note": note(**facts_of_note),
        "note_parts": note_parts(**facts_of_note),
        "rounds": rounds,
        "open_ended": deciding.open_ended,
        "reason": reason,
        "injury_type": injury_type,
        "expected_return": _return_doc(back),
        "evidence": {
            "said": deciding.said.strip() or None,
            "reason": (facts.reason_said.strip() or None) if facts else None,
            "expected_return": (deciding.return_said.strip() or None) if _return_doc(back) else None,
        },
        "source": {"name": deciding.name, "url": deciding.url, "kind": deciding.kind},
        "updated": _stamp(deciding.updated),
    }


def _sort_name(name: str) -> str:
    decomposed = unicodedata.normalize("NFKD", name)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def _by_player(readings: list[Reading], games: list[Game]) -> dict[str, list[Claim]]:
    """Each player's claims still in date, by player code."""
    upcoming = next_rounds(games)
    order = {club: _rounds_of(_games_left(club, games)) for club in upcoming}
    by_player: dict[str, list[Claim]] = {}
    for reading in readings:
        for claim in reading.claims:
            current = _current(claim, upcoming.get(claim.club), order.get(claim.club, ()))
            if current:
                by_player.setdefault(current.player_code, []).append(current)
    return by_player


def said_now(readings: list[Reading], games: list[Game]) -> dict[str, list[str]]:
    """What the injury sources say now about each player they list, in their own words, by player
    code: the comments and injury cells of the claims still in date, whatever their status."""
    out: dict[str, list[str]] = {}
    for claims in _by_player(readings, games).values():
        for claim in claims:
            if claim.said.strip():
                out.setdefault(claim.player_code, []).append(claim.said)
    return out


def current_claims(readings: list[Reading], games: list[Game]) -> dict[str, list[Claim]]:
    """Each listed player's claims still in date, by player code: what his entry is merged from."""
    return _by_player(readings, games)


def _season_year(games: list[Game]) -> int | None:
    # "E2026": the season starts in 2026; dates in 2027 then carry their year.
    years = sorted({int(g.season[-4:]) for g in games if g.season[-4:].isdigit()})
    return years[0] if years else None


def reported(readings: list[Reading], games: list[Game]) -> set[str]:
    """The codes of the players whose :func:`build` entry a report source (manual file, BasketNews,
    Basketballsphere) decides: the players an injury report lists."""
    return {
        e["player_code"] for e in build(readings, games, {})["entries"] if e["source"]["kind"] == "report"
    }


def merged(claims: list[Claim], games: list[Game]) -> dict | None:
    """One player's ``injuries.json`` entry from his claims still in date, as :func:`build` makes it;
    ``None`` when they say he is fit."""
    return _entry(claims, _season_year(games), _last_days(games).get(claims[0].club))


def build(readings: list[Reading], games: list[Game], names: dict[str, str]) -> dict:
    """``injuries.json``: the per-source report and one entry per listed player."""
    by_player = _by_player(readings, games)
    season_year = _season_year(games)
    last = _last_days(games)
    entries = [
        e for e in (_entry(claims, season_year, last.get(claims[0].club)) for claims in by_player.values()) if e
    ]
    entries.sort(key=lambda e: (_sort_name(names.get(e["player_code"], "")), e["player_code"]))
    read = [r.updated for r in readings if r.read and r.updated]
    return {
        "updated_at": _stamp(max(read, key=_utc)) if read else None,
        "sources": [
            {
                "name": r.source.name,
                "rank": r.source.rank,
                "read": r.read,
                "reason": None if r.read else r.reason,
                "rows_read": r.rows_read if r.read else 0,
                "rows_skipped": r.rows_skipped if r.read else 0,
                "updated": _stamp(r.updated) if r.read else None,
            }
            for r in sorted(readings, key=lambda r: r.source.rank)
        ],
        "entries": entries,
    }


# --- One build's sources ------------------------------------------------------------


@dataclass(frozen=True)
class Inputs:
    """What a build has to read: each source's content, or the reason it could not be read."""

    manual: dict | str
    report: tuple[str, datetime | None] | str
    sphere: tuple[str, datetime | None] | str
    flags: dict | str
    today: date


def fetch_report(ttl: int | None = None, fresh: bool = False) -> tuple[str, datetime | None]:
    """The BasketNews page and when the copy in use was downloaded; ``fresh`` downloads it even when
    a fresh copy is kept (:func:`.http.get_text`).

    A failed download raises even when an old copy is cached: the site list never reuses old claims.
    """
    url = config.BASKETNEWS_INJURY_URL
    page = http.get_text(url, ttl=ttl, suffix=".html", allow_stale=False, fresh=fresh)
    return page, http.saved_at(url, suffix=".html")


def fetch_sphere(ttl: int | None = None, fresh: bool = False) -> tuple[str, datetime | None]:
    """The Basketballsphere page and when the copy in use was downloaded: one plain page request.

    As for BasketNews, a failed download raises even when an old copy is cached, and ``fresh``
    downloads it even when a fresh copy is kept. A failed request is not tried again: the site may
    be refusing us.
    """
    url = config.BASKETBALLSPHERE_INJURY_URL
    page = http.get_text(url, ttl=ttl, suffix=".html", allow_stale=False, attempts=1, fresh=fresh)
    return page, http.saved_at(url, suffix=".html")


def press_downloaded_at(inputs: Inputs, found: list[Reading]) -> datetime | None:
    """The newest download time among the press pages whose source was read in this build, or
    ``None`` when none was. A page answered from a kept copy carries that copy's download time. The
    manual file and the fantasy game's flags are not press pages and never count."""
    read = {r.source.name for r in found if r.read}
    times = [
        page[1]
        for source, page in ((BASKETNEWS, inputs.report), (BASKETBALLSPHERE, inputs.sphere))
        if source.name in read and not isinstance(page, str) and page[1] is not None
    ]
    return max(times, default=None)


def _fetched(fetch, ttl: int | None, fresh: bool) -> tuple[str, datetime | None] | str:
    try:
        return fetch(ttl, fresh=fresh)
    except Exception as error:  # noqa: BLE001 - any failure to fetch means "not read"
        return f"the page could not be fetched: {error}"


def _json(path: Path) -> dict | str:
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        return f"{path.name} could not be read: {error}"
    return doc if isinstance(doc, dict) else f"{path.name} is not a JSON object"


def load_inputs(manual: Path, flags: Path, *, ttl: int | None, today: date, fresh: bool = False) -> Inputs:
    """Read the manual file and the flags file, and download the two report pages, both from the
    network with ``fresh``; never raises."""
    report, sphere = _fetched(fetch_report, ttl, fresh), _fetched(fetch_sphere, ttl, fresh)
    doc = _json(manual)
    if isinstance(doc, dict) and (problems := manual_problems(doc, today)):
        doc = f"{manual.name} fails its check: " + "; ".join(problems)
    return Inputs(manual=doc, report=report, sphere=sphere, flags=_json(flags), today=today)


def readings(inputs: Inputs, teams: list[Team], players: list[Player], games: list[Game],
             gamelog: list, people: list[Person]) -> list[Reading]:
    """Every source's reading for this build, the unreadable ones included."""
    out = [
        unread(MANUAL, inputs.manual) if isinstance(inputs.manual, str)
        else manual_reading(inputs.manual, people, inputs.today),
        unread(BASKETNEWS, inputs.report) if isinstance(inputs.report, str)
        else report_reading(report_rows(inputs.report[0], teams), inputs.report[1], people, last_played(games),
                            as_of=report_date(inputs.report[0])),
        _sphere(inputs.sphere, teams, games, people),
    ]
    # The fantasy game's flags are a fallback for when no news site could be read: a player a news
    # site leaves off its list is fit, and old flags must not mark him out.
    if any(r.read for r in out[1:]):
        out.append(unread(FANTASY, "not used: a news site was read"))
    elif isinstance(inputs.flags, str):
        out.append(unread(FANTASY, inputs.flags))
    else:
        try:
            out.append(fantasy_reading(inputs.flags, people, inputs.today))
        except (KeyError, TypeError, ValueError) as error:
            out.append(unread(FANTASY, f"the flags file could not be read: {error!r}"))
    out.append(squad_reading(players, games, gamelog, people))
    return out


def _sphere(sphere: tuple[str, datetime | None] | str, teams: list[Team], games: list[Game],
            people: list[Person]) -> Reading:
    if isinstance(sphere, str):
        return unread(BASKETBALLSPHERE, sphere)
    try:
        page = basketballsphere.read_page(sphere[0])
    except basketballsphere.Unreadable as error:
        return unread(BASKETBALLSPHERE, str(error))
    except Exception as error:  # noqa: BLE001 - nothing on the page may fail the build
        return unread(BASKETBALLSPHERE, f"the page could not be read: {error!r}")
    try:
        return sphere_reading(page, sphere[1], teams, games, people)
    except Exception as error:  # noqa: BLE001 - nothing on the page may fail the build
        return unread(BASKETBALLSPHERE, f"the page could not be read: {error!r}")


def press_read(doc: dict) -> bool:
    """Whether ``injuries.json``'s per-source report shows at least one press page read. The manual
    file and the fantasy game's flags are not press pages and never count."""
    return any(s["read"] for s in doc["sources"] if s["name"] in PRESS_NAMES)


def report_lines(doc: dict) -> list[str]:
    """``injuries.json``'s per-source report, one line per source: read with its row counts, or
    failed with the reason."""
    return [
        f"Injury source · {s['name']} · read · {s['rows_read']} rows read, {s['rows_skipped']} rows skipped"
        if s["read"] else f"Injury source · {s['name']} · failed: {s['reason']}"
        for s in doc["sources"]
    ]


def messages(found: list[Reading]) -> list[str]:
    """The lines the command prints: each source not read, and each name that matched no one player."""
    lines = [f"{r.source.name}: not read: {r.reason}" for r in found if not r.read]
    return lines + [line for r in found for line in r.unmatched]
