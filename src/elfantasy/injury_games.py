"""The teammate picker's injury count: how many of his club's games a player missed injured.

One rule. A club game he missed while on its roster counts when a source line puts it inside an
injury absence:

- a round the line names for an injury: the round a recorded note was written for, a round it
  follows with an injury reason in brackets ("DNP in Round 14 (back)"), and every round of a range
  it names that way ("DNP in Rounds 8-15 (undisclosed injury)");
- the span from a dated injury to his return. The injury is dated by a month.day date the line
  gives it ("Out indefinitely after suffering a left hamstring injury in a domestic league game
  (11.01)"), or by the round it says he was hurt in ("injury in Round 1"); his return is his next
  game with minutes, or the day a line says he played ("Played in the domestic league (10.11)").
  While the sources say he is still out injured, his return has not come: the games he has missed
  since his last game all count from the first one a line puts inside the injury. A round inside
  the span that a line gives another reason ("DNP in Rounds 9-15 (coach's decision)") is that
  reason's.

A line names an injury with a body part or a word such as "discomfort", "pain", "strain", "injury"
or "knock" ("undisclosed injury" too); a coach's decision, rest, personal reasons, a suspension,
national team duties or "not in squad" are not injuries, and neither is "undisclosed" alone.

The lines are the notes ``data/absences.json`` recorded for the rounds he missed, each with its
round, and what the injury sources say about him now.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from typing import Iterable

from .analyze import LEAGUE_TIME
from .injury_list import _REPORT_DAY, _ROUND_REASON, _ROUNDS, _parts, latest_reason
from .models import Game

_INJURY = re.compile(
    r"injur|discomfort|pain|strain|sprain|knock|sore|fractur|\btear|\btorn|bruis|contusion|tendin|tendon"
    r"|ligament|meniscus|surg|concuss|ruptur|spasm|\bleg\b|adductor|plantar"
    r"|illness|\bill\b|\bflu\b|virus|sick|fever",
    re.I,
)
_NOT_INJURY = re.compile(
    r"coach|\brest\b(?!\s+of)|personal|suspen|not\s+in\s+(?:the\s+)?squad|national\s+team\s+dut|team's\s+decision",
    re.I,
)
#: "Played in the domestic league (10.11)": the day he played, so his absence had ended.
_PLAYED_ON = re.compile(r"(?<!not )\bplayed\b[^.()]*?\((\d{1,2})\.(\d{1,2})\)", re.I)
#: "after injury in Round 1", "hard hit to his knee in Round 8": what the clause before a single
#: round says happened in it.
_IN_ROUND = re.compile(r"([^.,;()]*?)\bin\s+round\s+(\d+)\b(?!\s*[-–]\s*\d)", re.I)
#: A date that dates no injury: a game he missed or played, or his return.
_NOT_AN_INJURY_DAY = re.compile(r"\bDNP\b|(?<!not )\bplayed\b|be\s+back|return|rejoin", re.I)
#: Where the clause a date belongs to starts.
_CLAUSE = re.compile(r"\.\s|[,;]\s")


@dataclass(frozen=True)
class Said:
    """One source line about a player: a note recorded for the round he missed (``round``), or
    what a source says about him now (``round`` ``None``)."""

    text: str
    round: int | None = None


def is_injury(text: str) -> bool:
    """Whether ``text`` names an injury or an illness and no reason that is neither."""
    return bool(_parts(text) or _INJURY.search(text)) and not _NOT_INJURY.search(text)


def _named(text: str) -> list[int]:
    return [int(n) for found in _ROUNDS.finditer(text) for n in found.groups() if n]


def _spans(text: str) -> Iterable[tuple[int, int, str]]:
    """(first, last, bracket) of each round span the text follows with a bracket."""
    for found in _ROUND_REASON.finditer(text):
        first = int(found.group(1))
        yield first, int(found.group(2)) if found.group(2) else first, found.group(3).strip()


def _own(text: str, round_number: int) -> str | None:
    """The bracket a line attaches to a round span holding ``round_number``, or ``None``."""
    return next((reason for first, last, reason in _spans(text) if first <= round_number <= last), None)


def _date(month: str, number: str, season_year: int) -> date | None:
    """A month.day date: from July on in ``season_year``, the rest in the year after."""
    try:
        return date(season_year if int(month) >= 7 else season_year + 1, int(month), int(number))
    except ValueError:
        return None


def _injury_days(text: str, season_year: int) -> list[date]:
    """The month.day dates ``text`` gives an injury: not those of a clause about a game he missed or
    played or about his return ("DNP in the domestic league (11.15)")."""
    found = []
    for match in _REPORT_DAY.finditer(text):
        clause = _CLAUSE.split(text[: match.start()])[-1]
        if not _NOT_AN_INJURY_DAY.search(clause) and (day := _date(*match.groups(), season_year)):
            found.append(day)
    return found


def _hurt_in(text: str) -> list[int]:
    """The rounds ``text`` says he was hurt in ("Suffered left wrist fracture in Round 1")."""
    return [int(n) for before, n in _IN_ROUND.findall(text) if not re.search(r"\bDNP\s*$", before) and is_injury(before)]


def _day(game: Game) -> date | None:
    return game.date.astimezone(LEAGUE_TIME).date() if game.date else None


def _about_later_games(said: Said, day: date | None, season_year: int) -> bool:
    """A recorded note that names no round up to its own and whose dates all fall after its game
    was written about later games ("DNP in Round 15 (thumb injury), underwent surgery 12.03",
    recorded for a game of 29 Oct)."""
    if said.round is None or day is None or any(n <= said.round for n in _named(said.text)):
        return False
    dates = [d for month, number in _REPORT_DAY.findall(said.text) if (d := _date(month, number, season_year))]
    return bool(dates) and min(dates) > day


def _other_reason(line: Said) -> bool:
    """Whether a recorded note gives its own round a reason that is not an injury: the bracket it
    attaches to that round ("Ruled out for Round 12 (coach's decision)"), else its words without the
    brackets of other rounds ("Personal reasons")."""
    assert line.round is not None
    own = _own(line.text, line.round)
    if own is not None:
        return not is_injury(own)
    return bool(_NOT_INJURY.search(latest_reason(line.text, line.round)))


def count(said: list[Said], games: list[Game], *, on_court: set[int], lined: set[int],
          joined: date | None, season_year: int) -> int:
    """How many of ``games`` (the club's played games, in the order played) the player missed
    injured while on its roster, by the rule above.

    ``on_court`` are the codes of the games he played with minutes; ``lined`` those he has a
    box-score line for the club in; ``joined`` the day his registration with the club starts, when
    the league gives one. He is on the roster from the earlier of that day and his first line.
    """
    if not games:
        return 0
    # What the sources say now is one line: one source can date the absence ("Out for up to three
    # months (11.06)") and another name the injury ("Right thigh tendon tear").
    now = [line.text for line in said if line.round is None]
    said = [line for line in said if line.round is not None] + ([Said(". ".join(now))] if now else [])
    of_round: dict[int, list[int]] = {}
    for i, g in enumerate(games):
        of_round.setdefault(g.round_number, []).append(i)
    days = [_day(g) for g in games]
    played = [g.game_code in on_court for g in games]
    starts = [i for i, g in enumerate(games) if g.game_code in lined]
    if joined is not None:
        starts += [i for i, day in enumerate(days) if day is not None and day >= joined][:1]
    if not starts:
        return 0
    roster = min(starts)
    last_round = games[-1].round_number
    returns = sorted({d for line in said for m, n in _PLAYED_ON.findall(line.text) if (d := _date(m, n, season_year))})

    def first_from(day: date) -> int | None:
        return next((i for i, d in enumerate(days) if d is not None and d >= day), None)

    def back_after(start: int) -> int:
        """His return: his next game with minutes, or the first game after a day a line says he
        played."""
        back = next((i for i in range(start + 1, len(games)) if played[i]), len(games))
        start_day = days[start]
        day = next((d for d in returns if start_day is not None and d >= start_day), None)
        if day is not None:
            back = min(back, next((i for i in range(start + 1, len(games)) if days[i] and days[i] > day), len(games)))
        return back

    named: set[int] = set()     # games a line names for an injury
    spanned: set[int] = set()   # games from a dated injury to his return
    other: set[int] = set()     # games a line gives another reason
    out_now = False             # what the sources say now names an injury: he is still out with it
    for line in said:
        for first, last, reason in _spans(line.text):
            (named if is_injury(reason) else other).update(
                i for r in range(first, last + 1) for i in of_round.get(r, ()))
        if line.round is not None and _other_reason(line):
            other.update(of_round.get(line.round, ()))
        own = _own(line.text, line.round) if line.round is not None else None
        text = line.text if line.round is not None else latest_reason(line.text, last_round)
        if not is_injury(own if own is not None else text):
            continue
        out_now = out_now or line.round is None
        if line.round is not None:
            anchor = of_round[line.round][0] if line.round in of_round else None
            if anchor is not None and _about_later_games(line, days[anchor], season_year):
                continue
            # The note was written for its round's games, unless it says he played before them
            # ("Played in the domestic league (10.11) after a DNP in Round 4").
            since = [d for m, n in _PLAYED_ON.findall(line.text) if (d := _date(m, n, season_year))]
            named.update(i for i in of_round.get(line.round, ()) if not any(days[i] and d < days[i] for d in since))
        begins = [of_round[r][0] for r in _hurt_in(line.text)
                  if r in of_round and (line.round is None or r <= line.round)]
        begins += [i for d in _injury_days(line.text, season_year) if (i := first_from(d)) is not None]
        if begins:
            start = min(begins)
            spanned.update(range(start, back_after(start)))
    if out_now:
        # He is still out: the games he has missed since his last game are one absence, from its
        # first game a line puts inside an injury.
        run = len(games)
        while run > 0 and not played[run - 1]:
            run -= 1
        start = next((i for i in range(run, len(games)) if i in named or i in spanned), None)
        if start is not None:
            spanned.update(range(start, len(games)))
    return sum(1 for i in named | (spanned - other) if i >= roster and not played[i])
