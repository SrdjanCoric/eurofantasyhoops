"""Accuracy checks on the site data: ``elfantasy site-data`` runs them on every export before it writes.

Each check recomputes what the export shows, from the export's own box-score rows and raw totals or
from the sources the export was built from (:class:`Sources`), and passes when the shown value
equals the recomputation within the precision the site shows. A failure never publishes a wrong
value and on its own never stops the build:

- a computed value that fails (an average, a ratio, a PIR or computed fantasy figure, a defence
  total, a standings line) is exported as ``null``, which the site shows as "–";
- a game whose box score disagrees with the official one, or whose official box score disagrees
  with itself, is exported exactly as the official box-score lines give it;
- a ranked list whose ranks, membership, values or stated minimum fail is republished from the
  check's own recomputation;
- a player whose registration at a club has ended is exported as having left it;
- an injury value with no source phrase behind it is dropped, and the note gives the source's words;
- an injury status shown as unknown where a source of the deciding rank gives a clear status is
  merged again without the unknown claims of that rank;
- a news item of this run whose status is not the player's status this run is left out of
  ``news.json``. This check (:func:`news_items`) runs on its own once the feed is built from the
  injury list the other checks have repaired, so it is in neither :data:`CHECKS` nor
  :data:`RUN_ORDER`.

Every failure is one warning in ``accuracy-warnings.json`` (check, item, shown, expected). When more
than :data:`SYSTEMIC_SHARE` of the lines one check covers fail in one build (a source changed its
format, or a real bug), the export stops and writes nothing. ``data/accuracy-exceptions.json`` lists
games whose league data is wrong at the source: a failure of the named check in the named game is
let through as the source gives it, uncounted and unreported.
"""

from __future__ import annotations

import dataclasses
import json
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Callable, Iterable, Mapping, Sequence

from . import all_players, box_scores, fantasy_analysis, injury_list, injury_page, news_feed, ranking, value_board
from .defence_vs_position import FIELDS as POSITION_FIELDS
from .defence_vs_position import WINDOWS as DEFENCE_WINDOWS
from .gamelog import Line, TeamTotal
from .models import Game, Player
from .round_preview import one_decimal
from .site_data import Refusal
from .site_status import _name_key

ADDS_UP = "Box score adds up"
PIR = "PIR"
FANTASY = "Fantasy points"
AVERAGES = "Averages"
PER_CREDIT = "Per credit"
DEFENCE = "Defence vs position"
STANDINGS = "Standings"
FILLED = "No filled-in values"
ONE_SOURCE = "One source per number"
GAME_SCORE = "Fantasy points = the game's"
TIES = "Ties"
EXACT = "Exact before rounding"
MINIMUMS = "Shown minimums"
INJURY = "Injury claims cite text"
ROSTERS = "Rosters"
NEWS = "News items"

#: Every check, in the task table's order; the exceptions file names them this way.
CHECKS = (ADDS_UP, PIR, FANTASY, AVERAGES, PER_CREDIT, DEFENCE, STANDINGS, FILLED, ONE_SOURCE, GAME_SCORE,
          TIES, EXACT, MINIMUMS, INJURY, ROSTERS)

#: A check whose failures pass this share of the lines it covers stops the build.
SYSTEMIC_SHARE = 0.02

#: The warnings file, written beside the export on every run.
WARNINGS_FILE = "accuracy-warnings.json"

#: The committed list of source errors let through.
EXCEPTIONS_FILE = Path(__file__).resolve().parents[2] / "data" / "accuracy-exceptions.json"

#: A value the site shows with one decimal passes within half of its last place; ratios show two.
ONE_DECIMAL = 0.05 + 1e-9
TWO_DECIMALS = 0.005 + 1e-9


@dataclass(frozen=True)
class Sources:
    """What the export was built from, for the checks that compare with a source."""

    season: str
    #: The season's box-score lines, their counted numbers from the official box score.
    lines: Sequence[Line]
    #: Each club's official team total per game.
    totals: Sequence[TeamTotal]
    games: Sequence[Game]
    #: The league's people list: one entry per registration, with its end date.
    roster: Sequence[Player]
    #: League code -> his current price in the fantasy game, ``None`` where it lists none.
    prices: Mapping[str, float | None]
    #: League code -> round -> his price at the start of that round.
    round_prices: Mapping[str, Mapping[int, float]]
    today: date
    #: League code -> his injury claims still in date, which his injury list entry is merged from.
    injury_claims: Mapping[str, Sequence[injury_list.Claim]] = field(default_factory=dict)


@dataclass
class Failure:
    """One value or line that failed ``check``; ``repair`` applies the "On failure" rule to the files."""

    check: str
    item: str
    shown: object
    expected: object
    #: The league's game code, when the failure belongs to one game (for the exceptions file).
    game: int | None = None
    repair: Callable[[dict], None] = field(default=lambda files: None, repr=False, compare=False)
    #: False for a value hidden only because a line it is made from was hidden by an earlier check:
    #: it is hidden too, but neither warned nor counted, as the line's own failure already is.
    counted: bool = True
    #: For a PIR failure: (box-score file, side key, player code), to hide the value after the rebuild.
    line_key: tuple[str, str, str] | None = None

    def warning(self) -> dict:
        return {"check": self.check, "item": self.item, "shown": self.shown, "expected": self.expected}


@dataclass
class Outcome:
    """One check's run: how many lines it covered and which failed."""

    check: str
    covered: int = 0
    failures: list[Failure] = field(default_factory=list)


def _close(shown: float | None, expected: float | None, within: float) -> bool:
    if shown is None or expected is None:
        return shown is None and expected is None
    return abs(shown - expected) <= within


class _Hidden:
    """A recomputation that cannot be made because a value it needs was hidden by an earlier check."""

    def __repr__(self) -> str:
        return "hidden"


HIDDEN = _Hidden()


# --- A view of the export ----------------------------------------------------------------------


@dataclass(frozen=True)
class _Row:
    """One player's box-score row, with its game."""

    game: dict
    club: str
    row: dict

    @property
    def won(self) -> bool:
        home = self.club == self.game["home"]
        ours, theirs = (self.game["home_score"], self.game["away_score"])[:: 1 if home else -1]
        return (ours or 0) > (theirs or 0)

    @property
    def opponent(self) -> str:
        return self.game["away"] if self.club == self.game["home"] else self.game["home"]


class _Export:
    """The files being checked, with the lookups the checks share. Built afresh for each check, so a
    check sees the repairs of the checks before it."""

    def __init__(self, files: dict, src: Sources) -> None:
        self.files = files
        self.src = src
        self.players = {p["code"]: p for p in files["players.json"]["players"]}
        self.games = {g["id"]: g for g in files["games.json"]["games"]}
        self.box = {name: content for name, content in files.items() if name.startswith(box_scores.FOLDER)}
        self.lines = {(l.game_code, l.team_code, l.player_code): l for l in src.lines if l.played}
        self.source_games = {g.game_code: g for g in src.games}
        self.by_round: dict[tuple[str, int, str], list[Line]] = defaultdict(list)
        for line in self.lines.values():
            self.by_round[line.player_code, line.round_number, line.opponent].append(line)

    def tipoff(self, game: dict) -> tuple:
        return (game["date"] is None, game["date"] or "", game["game_code"])

    def sides(self) -> Iterable[tuple[str, dict, str, dict]]:
        """(file name, game, side key, side) of every box-score side."""
        for name, content in sorted(self.box.items()):
            game = self.games.get(content["game"])
            if game is not None:
                for key in ("home", "away"):
                    yield name, game, key, content[key]

    def rows(self) -> dict[str, list[_Row]]:
        """Each player's box-score rows, oldest first by tip-off and then game code."""
        out: dict[str, list[_Row]] = defaultdict(list)
        for _, game, _, side in self.sides():
            for row in side["players"] or []:
                out[row["player"]].append(_Row(game, side["club"], row))
        for rows in out.values():
            rows.sort(key=lambda r: self.tipoff(r.game))
        return out

    def player_file(self, code: str) -> dict | None:
        player = self.players.get(code)
        return self.files.get(f"players/{player['slug']}.json") if player else None

    def name_key(self, code: str) -> str:
        player = self.players.get(code)
        return _name_key(player["name"]) if player else code

    def rebuild_box(self, name: str) -> Callable[[dict], None]:
        """The repair that exports a game exactly as the official box-score lines give it."""
        content = self.box[name]
        game = self.source_games[self.games[content["game"]]["game_code"]]
        names = {p["code"]: p["name"] for p in self.players.values()}

        def repair(files: dict) -> None:
            files.update(box_scores.build([game], list(self.src.lines), names, self.src.totals))
        return repair


def _game_rows(player_file: dict | None, rnd: int, opponent: str) -> list[dict]:
    """His player-file game rows for a round against ``opponent``."""
    if player_file is None:
        return []
    return [g for g in player_file["games"] if g["round"] == rnd and g["opponent"] == opponent]


def _hide_line_value(ex: _Export, name: str, side_key: str, code: str, key: str, chart_key: str | None) -> Callable:
    """The repair that hides one line's value: in its box-score row, his game row, and his chart/trend
    entry of that round."""
    content = ex.box[name]
    game = ex.games[content["game"]]
    club = content[side_key]["club"]
    opponent = game["away"] if club == game["home"] else game["home"]
    slug = ex.players[code]["slug"] if code in ex.players else None

    def repair(files: dict) -> None:
        for row in files[name][side_key]["players"] or []:
            if row["player"] == code:
                row[key] = None
        player_file = files.get(f"players/{slug}.json") if slug else None
        for row in _game_rows(player_file, game["round"], opponent):
            row[key] = None
        if player_file is not None and chart_key is not None:
            block = player_file["fantasy_points"]["chart"] if chart_key == "chart" else player_file["trend"]
            for entry in block:
                if entry["round"] == game["round"] and not entry["missed"]:
                    entry[key] = None
    return repair


# --- Box-score checks ---------------------------------------------------------------------------

#: Player-file game row field -> the line's attribute.
_GAME_ROW = {
    "minutes": "minutes", "pir": "pir", "points": "points", "rebounds": "rebounds", "assists": "assists",
    "steals": "steals", "blocks": "blocks", "turnovers": "turnovers", "fouls": "fouls_committed",
    "fouls_drawn": "fouls_drawn", "three_made": "three_points_made", "plus_minus": "plus_minus",
}


def _official_row(line: Line) -> dict:
    return {
        "seconds": round(line.minutes * 60),
        **{f: round(getattr(line, attr)) for f, attr in box_scores.COUNTED.items()},
        "plus_minus": None if line.plus_minus is None else round(line.plus_minus),
    }


def _differences(shown: dict, expected: dict) -> tuple[dict, dict]:
    keys = [k for k in expected if shown.get(k) != expected[k]]
    return {k: shown.get(k) for k in keys}, {k: expected[k] for k in keys}


def one_source(ex: _Export) -> Outcome:
    """Every counted number of a box-score row, and of a player's game row, is the official line's;
    each club's team row is its official team total."""
    out = Outcome(ONE_SOURCE)
    totals = {(t.game_code, t.team_code): t for t in ex.src.totals}
    for name, game, key, side in ex.sides():
        code = game["game_code"]
        if side["players"] is None:
            continue
        listed = {r["player"] for r in side["players"]}
        official = {p for (g, club, p) in ex.lines if g == code and club == side["club"]}
        for row in side["players"]:
            out.covered += 1
            line = ex.lines.get((code, side["club"], row["player"]))
            expected = _official_row(line) if line else None
            shown, wanted = _differences(row, expected) if expected else (row["player"], None)
            if shown:
                out.failures.append(Failure(ONE_SOURCE, f"{game['id']} {side['club']} {row['player']}", shown, wanted,
                                            code, ex.rebuild_box(name)))
        for player in sorted(official - listed):
            out.covered += 1
            out.failures.append(Failure(ONE_SOURCE, f"{game['id']} {side['club']} {player}", None, "a played line",
                                        code, ex.rebuild_box(name)))
        total = totals.get((code, side["club"]))
        if total is not None:
            out.covered += 1
            expected = {f: round(getattr(total, attr)) for f, attr in box_scores.COUNTED.items()}
            shown, wanted = _differences(side["team"] or {}, expected)
            if shown:
                out.failures.append(Failure(ONE_SOURCE, f"{game['id']} {side['club']} team", shown, wanted, code,
                                            ex.rebuild_box(name)))
    for code, player in ex.players.items():
        player_file = ex.player_file(code)
        if player_file is None:
            continue
        for row in player_file["games"]:
            matches = ex.by_round.get((code, row["round"], row["opponent"]), [])
            if len(matches) != 1:
                continue
            out.covered += 1
            line = matches[0]
            expected = {f: getattr(line, attr) for f, attr in _GAME_ROW.items()}
            shown = {k: row[k] for k in expected if not _close(row[k], expected[k], 1e-6)}
            if shown:
                wanted = {k: expected[k] for k in shown}

                def repair(files: dict, row=row, wanted=wanted) -> None:
                    row.update(wanted)
                out.failures.append(Failure(ONE_SOURCE, f"{player['slug']} round {row['round']}", shown, wanted,
                                            line.game_code, repair))
    return out


def adds_up(ex: _Export) -> Outcome:
    """In each game, the players' points add up to the club's team row and to the club's score."""
    out = Outcome(ADDS_UP)
    for name, game, key, side in ex.sides():
        if side["players"] is None:
            continue
        out.covered += 1
        players = sum(r["points"] for r in side["players"])
        score = game[f"{key}_score"]
        team = side["team"]["points"] if side["team"] else score
        if not players == team == score:
            out.failures.append(Failure(
                ADDS_UP, f"{game['id']} {side['club']}", {"players": players, "team": team},
                {"score": score}, game["game_code"], ex.rebuild_box(name)))
    return out


def game_score(ex: _Export) -> Outcome:
    """A line the fantasy game has scored shows exactly its score; a line it has not is marked computed."""
    out = Outcome(GAME_SCORE)
    for name, game, key, side in ex.sides():
        for row in side["players"] or []:
            line = ex.lines.get((game["game_code"], side["club"], row["player"]))
            if line is None:
                continue
            player_file = ex.player_file(row["player"])
            others = _game_rows(player_file, game["round"], line.opponent)
            for where, shown_row, value in [("box", row, None if line.fantasy_points is None else one_decimal(line.fantasy_points)),
                                            *[("game row", r, line.fantasy_points) for r in others]]:
                out.covered += 1
                computed = line.fantasy_points is None
                shown = (shown_row["fantasy_points_computed"],) if computed else (shown_row["fantasy_points"], shown_row["fantasy_points_computed"])
                wanted = (True,) if computed else (value, False)
                if shown != wanted:
                    def repair(files: dict, r=shown_row, value=value, computed=computed) -> None:
                        if not computed:
                            r["fantasy_points"] = value
                        r["fantasy_points_computed"] = computed
                    out.failures.append(Failure(GAME_SCORE, f"{game['id']} {row['player']} {where}", list(shown),
                                                list(wanted), game["game_code"], repair))
    return out


def _pir(row: dict, blocks_against: float) -> float:
    return (row["points"] + row["rebounds"] + row["assists"] + row["steals"] + row["blocks"] + row["fouls_drawn"]
            - (row["two_attempted"] - row["two_made"]) - (row["three_attempted"] - row["three_made"])
            - (row["free_throws_attempted"] - row["free_throws_made"]) - row["turnovers"] - blocks_against
            - row["fouls"])


def pir(ex: _Export) -> Outcome:
    """Each box-score row's PIR is the PIR formula applied to that row's own numbers."""
    out = Outcome(PIR)
    for name, game, key, side in ex.sides():
        for row in side["players"] or []:
            line = ex.lines.get((game["game_code"], side["club"], row["player"]))
            if line is None:
                continue
            out.covered += 1
            expected = _pir(row, round(line.blocks_against))
            if row["pir"] != expected:
                out.failures.append(Failure(PIR, f"{game['id']} {side['club']} {row['player']}", row["pir"], expected,
                                            game["game_code"],
                                            _hide_line_value(ex, name, key, row["player"], "pir", "trend"),
                                            line_key=(name, key, row["player"])))
    return out


def fantasy(ex: _Export) -> Outcome:
    """Each line the export scores itself shows PIR plus a tenth of its size in a win, to one decimal."""
    out = Outcome(FANTASY)
    for name, game, key, side in ex.sides():
        for row in side["players"] or []:
            if not row["fantasy_points_computed"]:
                continue
            out.covered += 1
            win = _Row(game, side["club"], row).won
            expected = None if row["pir"] is None else one_decimal(row["pir"] + (abs(row["pir"]) * 0.1 if win else 0.0))
            if expected is None or not _close(row["fantasy_points"], expected, 1e-9):
                # No PIR means the PIR check hid it: that failure already warns and counts for the line.
                out.failures.append(Failure(FANTASY, f"{game['id']} {side['club']} {row['player']}",
                                            row["fantasy_points"], expected, game["game_code"],
                                            _hide_line_value(ex, name, key, row["player"], "fantasy_points", "chart"),
                                            counted=expected is not None))
    return out


# --- Values filled in, rosters ------------------------------------------------------------------


def _setter(target: dict, key: str, value: object) -> Callable[[dict], None]:
    def repair(files: dict) -> None:
        target[key] = value
    return repair


def filled_in(ex: _Export) -> Outcome:
    """No shown field holds a default where its source has nothing: a price the fantasy game does not
    list, a plus-minus the feed does not give, a score of a game not finished, a height or weight the
    league does not give are all missing (null), never 0."""
    out = Outcome(FILLED)

    def compare(item: str, target: dict, key: str, expected: object, game: int | None = None) -> None:
        out.covered += 1
        if target[key] != expected:
            out.failures.append(Failure(FILLED, item, target[key], expected, game, _setter(target, key, expected)))

    for code, player in sorted(ex.players.items()):
        price = ex.src.prices.get(code)
        compare(f"players.json {code} credits", player, "credits", price if price and price > 0 else None)
    bio = {p.code: p for p in ex.src.roster}
    for code in sorted(ex.players):
        player_file = ex.player_file(code)
        if player_file is None or code not in bio:
            continue
        for key, attr in (("height_cm", "height"), ("weight_kg", "weight"), ("age", "age")):
            if not getattr(bio[code], attr):
                compare(f"players/{ex.players[code]['slug']}.json profile.{key}", player_file["profile"], key, None)
    for game in ex.files["games.json"]["games"]:
        source = ex.source_games.get(game["game_code"])
        if source is None or (source.played and source.scores_known):
            continue
        for key in ("home_score", "away_score"):
            compare(f"games.json {game['id']} {key}", game, key, None, game["game_code"])
    for name, game, key, side in ex.sides():
        for row in side["players"] or []:
            line = ex.lines.get((game["game_code"], side["club"], row["player"]))
            if line is not None and line.plus_minus is None:
                compare(f"{game['id']} {side['club']} {row['player']} plus_minus", row, "plus_minus", None,
                        game["game_code"])
    return out


def rosters(ex: _Export) -> Outcome:
    """No player whose registration at a club has ended is listed for that club, and a club's roster
    rows count only the games he played for that club."""
    out = Outcome(ROSTERS)
    active = {(p.code, p.team_code) for p in ex.src.roster if p.active}
    ended = {
        (p.code, p.team_code): p.end_date for p in ex.src.roster
        if not p.active and p.end_date is not None and p.end_date <= ex.src.today and (p.code, p.team_code) not in active
    }
    pages = ex.files["club-pages.json"]["clubs"]
    for code, player in sorted(ex.players.items()):
        out.covered += 1
        day = ended.get((code, player["club"]))
        if day is not None and player["left_club_on"] is None:
            out.failures.append(Failure(ROSTERS, f"players.json {code} {player['club']}", None, day.isoformat(), None,
                                        _left(code, player["club"], day.isoformat())))
    rows = ex.rows()
    for club, page in sorted(pages.items()):
        for row in page["roster"]:
            out.covered += 1
            code = row["player_code"]
            if (code, club) in ended:
                out.failures.append(Failure(ROSTERS, f"club-pages.json {club} {code}", "on the roster",
                                            f"left on {ended[code, club].isoformat()}", None,
                                            _left(code, club, ended[code, club].isoformat())))
                continue
            for_club = [r.row for r in rows.get(code, []) if r.club == club]
            if row["games"] != len(for_club):
                out.failures.append(Failure(ROSTERS, f"club-pages.json {club} {code} games", row["games"], len(for_club),
                                            None, _recount(club, code, len(for_club))))
    return out


def _left(code: str, club: str, day: str) -> Callable[[dict], None]:
    """The repair that exports a player as having left ``club`` on ``day``."""
    def repair(files: dict) -> None:
        for player in files["players.json"]["players"]:
            if player["code"] == code and player["club"] == club and player["left_club_on"] is None:
                player["left_club_on"] = day
        page = files["club-pages.json"]["clubs"].get(club)
        if page is not None:
            page["roster"] = [r for r in page["roster"] if r["player_code"] != code]
    return repair


#: Club roster row fields that are per-game numbers over his games for the club.
_ROSTER_NUMBERS = ("minutes", "pir", "points", "rebounds", "assists", "steals", "blocks", "true_shooting_pct",
                   "fantasy_points", "last5")


def _recount(club: str, code: str, games: int) -> Callable[[dict], None]:
    """The repair for a roster row that counts another club's games: his games for this club, and
    every per-game number of the row hidden."""
    def repair(files: dict) -> None:
        for row in files["club-pages.json"]["clubs"][club]["roster"]:
            if row["player_code"] == code:
                row["games"] = games
                row.update({key: None for key in _ROSTER_NUMBERS})
    return repair


# --- Averages and per credit --------------------------------------------------------------------

#: A per-game average -> the box-score row number it averages.
_ROW_NUMBER: dict[str, Callable[[dict], float | None]] = {
    "fantasy_points": lambda r: r["fantasy_points"],
    "minutes": lambda r: r["seconds"] / 60,
    "pir": lambda r: r["pir"],
    "points": lambda r: r["points"],
    "rebounds": lambda r: r["rebounds"],
    "off_rebounds": lambda r: r["off_rebounds"],
    "def_rebounds": lambda r: r["def_rebounds"],
    "assists": lambda r: r["assists"],
    "steals": lambda r: r["steals"],
    "blocks": lambda r: r["blocks"],
    "turnovers": lambda r: r["turnovers"],
    "fouls": lambda r: r["fouls"],
    "fouls_drawn": lambda r: r["fouls_drawn"],
    "two_made": lambda r: r["two_made"],
    "two_attempted": lambda r: r["two_attempted"],
    "three_made": lambda r: r["three_made"],
    "three_attempted": lambda r: r["three_attempted"],
    "ft_made": lambda r: r["free_throws_made"],
    "ft_attempted": lambda r: r["free_throws_attempted"],
}


def _average(rows: list[_Row], number: Callable[[dict], float | None]) -> float | None | _Hidden:
    """The mean of ``number`` over ``rows``; None with no row, :data:`HIDDEN` when a row's value is hidden."""
    values = [number(r.row) for r in rows]
    if any(v is None for v in values):
        return HIDDEN
    return sum(values) / len(values) if values else None


def _known(value: object) -> bool:
    return value is not None and value is not HIDDEN


def _windows(rows: list[_Row]) -> dict[str, list[_Row]]:
    return {"season": rows, "last3": rows[-3:], "last5": rows[-5:], "last10": rows[-10:]}


def averages(ex: _Export) -> Outcome:
    """Every per-game average equals the sum of the game lines in its window, divided by their number:
    the all-players table, and the player page's fantasy points, averages, profile, form and splits."""
    out = Outcome(AVERAGES)
    rows = ex.rows()

    def compare(item: str, target: dict, key: str, expected: float | None | _Hidden) -> None:
        if expected is HIDDEN:
            if target[key] is not None:
                out.failures.append(Failure(AVERAGES, item, target[key], None, None, _setter(target, key, None),
                                            counted=False))
            return
        out.covered += 1
        if not _close(target[key], expected, ONE_DECIMAL):
            out.failures.append(Failure(AVERAGES, item, target[key], expected, None, _setter(target, key, None)))

    for row in ex.files["all-players.json"]["players"]:
        code, his = row["code"], rows.get(row["code"], [])
        where = f"all-players.json {code}"
        for key, number in _ROW_NUMBER.items():
            compare(f"{where} {key}", row, key, _average(his, number))
        for key in ("last3", "last5"):
            compare(f"{where} {key}", row, key, _average(_windows(his)[key], _ROW_NUMBER["fantasy_points"]))
        # The Last 5 / Last 3 blocks, rounded to what the table shows, so within the same half a tenth.
        for field, size in all_players.WINDOWS.items():
            block = row.get(field)
            if block is None:
                continue
            for key, number in _ROW_NUMBER.items():
                compare(f"{where} {field}.{key}", block, key, _average(his[-size:], number))
    for code in sorted(ex.players):
        player_file = ex.player_file(code)
        his = rows.get(code, [])
        if player_file is None or not his:
            continue
        where = f"players/{ex.players[code]['slug']}.json"
        windows = _windows(his)
        block = player_file["fantasy_points"]
        for key, window in (("average", "season"), ("last3", "last3"), ("last5", "last5"), ("last10", "last10")):
            compare(f"{where} fantasy_points.{key}", block, key, _average(windows[window], _ROW_NUMBER["fantasy_points"]))
        for key in ("points", "rebounds", "off_rebounds", "def_rebounds", "assists", "steals", "blocks",
                    "turnovers", "fouls", "minutes", "pir"):
            compare(f"{where} averages.{key}", player_file["averages"], key, _average(his, _ROW_NUMBER[key]))
        for key in ("pir", "points", "rebounds", "assists", "minutes"):
            compare(f"{where} profile.{key}", player_file["profile"], key, _average(his, _ROW_NUMBER[key]))
            form = player_file["records"]["form"][key]
            compare(f"{where} records.form.{key}.season", form, "season", _average(his, _ROW_NUMBER[key]))
            compare(f"{where} records.form.{key}.last5", form, "last5", _average(windows["last5"], _ROW_NUMBER[key]))
        splits = {
            "home": [r for r in his if r.club == r.game["home"]],
            "away": [r for r in his if r.club == r.game["away"]],
            "wins": [r for r in his if r.won],
            "losses": [r for r in his if not r.won],
            "starter": [r for r in his if r.row["starter"]],
            "bench": [r for r in his if not r.row["starter"]],
        }
        for split, chosen in splits.items():
            for key in ("pir", "points", "fantasy_points"):
                compare(f"{where} splits.{split}.{key}", player_file["splits"][split], key,
                        _average(chosen, _ROW_NUMBER[key]))
    return out


def _ratio(points: float | None, credits: float | None) -> float | None:
    return points / credits if points is not None and credits else None


def per_credit(ex: _Export) -> Outcome:
    """Season per credit is the season average over current credits, last-5 per credit the last-5
    average over current credits; the player page shows the same ratio."""
    out = Outcome(PER_CREDIT)
    rows = ex.rows()

    def compare(item: str, target: dict, key: str, points: float | None, credits: float | None) -> None:
        if points is None and target[key] is not None:
            # The average it divides was hidden by the averages check.
            out.failures.append(Failure(PER_CREDIT, item, target[key], None, None, _setter(target, key, None),
                                        counted=False))
            return
        out.covered += 1
        expected = _ratio(points, credits)
        if not _close(target[key], expected, TWO_DECIMALS):
            out.failures.append(Failure(PER_CREDIT, item, target[key], expected, None, _setter(target, key, None)))

    for row in ex.files["all-players.json"]["players"]:
        credits = ex.players[row["code"]]["credits"] if row["code"] in ex.players else row["credits"]
        compare(f"all-players.json {row['code']} points_per_credit", row, "points_per_credit", row["fantasy_points"],
                credits)
        compare(f"all-players.json {row['code']} last5_per_credit", row, "last5_per_credit", row["last5"], credits)
        his = rows.get(row["code"], [])
        for field, size in all_players.WINDOWS.items():
            block = row.get(field)
            if block is None:
                continue
            # Against the unrounded average: the block's own fantasy points are rounded to a tenth.
            points = _average(his[-size:], _ROW_NUMBER["fantasy_points"]) if block["fantasy_points"] is not None else None
            compare(f"all-players.json {row['code']} {field}.points_per_credit", block, "points_per_credit",
                    None if points is HIDDEN else points, credits)
        player_file = ex.player_file(row["code"])
        if player_file is not None:
            block = player_file["fantasy_points"]
            compare(f"players/{ex.players[row['code']]['slug']}.json fantasy_points.points_per_credit", block,
                    "points_per_credit", block["average"], credits)
    return out


# --- Defence vs position and standings ----------------------------------------------------------


def _defence_values(ex: _Export) -> dict[str, dict]:
    """Each club's defence numbers recomputed from the box-score rows: per position the fantasy points
    its opponents scored per game, its own and its opponents' PIR per game (overall and per
    position), and the same PIR numbers over its last five and last three played games. A number
    made from a row value an earlier check hid is :data:`HIDDEN`."""
    position = {code: POSITION_FIELDS.get((p["position"] or " ")[0]) for code, p in ex.players.items()}
    played: dict[str, list[dict]] = defaultdict(list)
    for game in ex.games.values():
        if game["played"]:
            for club in (game["home"], game["away"]):
                played[club].append(game)
    sides = {(side["club"], game["game_code"]): side for _, game, _, side in ex.sides()}

    def totals(club: str, chosen: list[dict]) -> dict:
        fp: dict[str, float | None] = defaultdict(float)
        pir: dict[str, float | None] = defaultdict(float)

        def add(target: dict, key: str, value: float | None) -> None:
            target[key] = None if value is None or target[key] is None else target[key] + value

        for game in chosen:
            opponent = game["away"] if game["home"] == club else game["home"]
            for row in (sides.get((club, game["game_code"])) or {}).get("players") or []:
                add(pir, "scored", row["pir"])
            for row in (sides.get((opponent, game["game_code"])) or {}).get("players") or []:
                add(pir, "allowed", row["pir"])
                where = position.get(row["player"])
                if where:
                    add(fp, where, row["fantasy_points"])
                    add(pir, where, row["pir"])
        count = len(chosen)
        per = lambda total: None if not count else HIDDEN if total is None else total / count  # noqa: E731
        return {"fp": {k: per(fp[k]) for k in POSITION_FIELDS.values()},
                "pir": {k: per(pir[k]) for k in ("scored", "allowed", *POSITION_FIELDS.values())}}

    out = {}
    for club, games in played.items():
        games.sort(key=lambda g: (g["date"] or "", g["game_code"]))
        out[club] = {"season": totals(club, games),
                     **{window: totals(club, games[-size:]) for window, size in DEFENCE_WINDOWS.items()}}
    return out


def defence(ex: _Export) -> Outcome:
    """Each club's allowed totals equal the sum of its opponents' lines by position, per game."""
    out = Outcome(DEFENCE)
    values = _defence_values(ex)

    def compare(item: str, target: dict, key: str, expected: float | None | _Hidden) -> None:
        if expected is HIDDEN:
            if target[key] is not None:
                out.failures.append(Failure(DEFENCE, item, target[key], None, None, _setter(target, key, None),
                                            counted=False))
            return
        out.covered += 1
        if not _close(target[key], expected, ONE_DECIMAL):
            out.failures.append(Failure(DEFENCE, item, target[key], expected, None, _setter(target, key, None)))

    for row in ex.files["defence-vs-position.json"]["clubs"]:
        club = row["club"]
        where = f"defence-vs-position.json {club}"
        mine = values.get(club, {key: {"fp": {}, "pir": {}} for key in ("season", *DEFENCE_WINDOWS)})
        for k in POSITION_FIELDS.values():
            compare(f"{where} {k}", row[k], "value", mine["season"]["fp"].get(k))
        for k, v in mine["season"]["pir"].items():
            compare(f"{where} pir.{k}", row["pir"][k], "value", v)
        for window in DEFENCE_WINDOWS:
            for k, v in mine[window]["pir"].items():
                compare(f"{where} {window}.{k}", row[window][k], "value", v)
        fp = [mine["season"]["fp"].get(k) for k in POSITION_FIELDS.values()]
        whole = HIDDEN if HIDDEN in fp else None if None in fp else sum(fp)
        compare(f"{where} all", row, "all", whole)
    return out


def standings(ex: _Export) -> Outcome:
    """Each club's wins and losses in the overall, home and away tables are its counted results of
    the played regular-season games."""
    out = Outcome(STANDINGS)
    record: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])
    for game in ex.games.values():
        if not game["played"] or game["phase"] != "RS" or game["home_score"] is None or game["away_score"] is None:
            continue
        home_won = game["home_score"] > game["away_score"]
        for club, venue, won in ((game["home"], "home", home_won), (game["away"], "away", not home_won)):
            for table in ("all", venue):
                record[club, table][0 if won else 1] += 1
    tables = ex.files["standings.json"]["tables"]
    for table, rows in tables.items():
        for row in rows:
            out.covered += 1
            expected = record[row["club"], table]
            places = [(row, (row["wins"], row["losses"]))]
            if table == "all":
                places += [(row["home_record"], (row["home_record"]["wins"], row["home_record"]["losses"])),
                           (row["away_record"], (row["away_record"]["wins"], row["away_record"]["losses"]))]
            wanted = [tuple(expected), tuple(record[row["club"], "home"]), tuple(record[row["club"], "away"])]
            for (target, shown), want in zip(places, wanted):
                if shown != want:
                    def repair(files: dict, target=target, row=row, whole=target is row) -> None:
                        target["wins"] = target["losses"] = None
                        if whole:
                            row["pct"] = None
                    out.failures.append(Failure(STANDINGS, f"standings.json {table} {row['club']}", list(shown),
                                                list(want), None, repair))
    return out


# --- Ranked lists: ties, exact values, minimums -------------------------------------------------


@dataclass
class _List:
    """One ranked list as shown and as the checks recompute it from the box-score rows."""

    where: str
    shown: list[dict]
    expected: list[dict]
    #: The repair: the list republished as recomputed.
    put: Callable[[dict], None]
    #: The shown numbers compared with the recomputation.
    values: tuple[str, ...]
    key: str = "player_code"
    ranked: bool = True
    #: For a list with a minimum: the minimum as the data states it, and an entry's own count.
    minimum: tuple[object, Callable[[dict], float]] | None = None
    #: Whether a value the recomputation needs was hidden by an earlier check: the list is still
    #: republished without it, but that change is the hidden value's failure, not the list's own.
    hidden: bool = False


def _put(target: dict, key: str, rows: list[dict] | None) -> Callable[[dict], None]:
    def repair(files: dict) -> None:
        target[key] = rows
    return repair


def _put_rising(doc: dict, key: str, kept: list[dict]) -> Callable[[dict], None]:
    """The repair of a Rising minutes list: ``kept`` in its place, the rows shown first and the
    players qualifying less the entries left out."""
    def repair(files: dict) -> None:
        rows, first = doc[key], doc[f"{key}_first"]
        doc[f"{key}_first"] = sum(1 for e in rows[:first] if e in kept)
        doc[f"{key}_qualifying"] -= len(rows) - len(kept)
        doc[key] = kept
    return repair


def _stated(value: object) -> int:
    """A stated minimum as a number to filter on; a missing one admits everyone."""
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else 0


def _ranked_rows(items: list, value: Callable, top: int | None, then: Callable, row: Callable) -> list[dict]:
    return [row(place, item) for place, item in ranking.ranked(items, value, top=top, then=then)]


#: The per-game statistics of the leaders card -> the box-score row number.
_LEADER_STATS = {
    "pir": "pir", "pts": "points", "reb": "rebounds", "oreb": "off_rebounds", "dreb": "def_rebounds",
    "ast": "assists", "stl": "steals", "blk": "blocks", "min": "minutes", "fpt": "fantasy_points",
    "tpm": "three_made", "fd": "fouls_drawn",
}


def _leader_lists(ex: _Export, rows: dict[str, list[_Row]]) -> list[_List]:
    doc = ex.files["leaders.json"]
    stated = doc["min_games"]
    need = _stated(stated)
    pool = {code: his for code, his in rows.items() if len(his) >= need and code in ex.players}
    minimum = lambda entry: entry["games"]  # noqa: E731
    out = []
    for key, number in _LEADER_STATS.items():
        averages = [(c, _average(h, _ROW_NUMBER[number]), len(h)) for c, h in pool.items()]
        items = [a for a in averages if _known(a[1])]
        expected = _ranked_rows(
            items, lambda r: r[1], 5, lambda r: (-r[2], ex.name_key(r[0])),
            lambda place, r: {"player_code": r[0], "value": round(r[1], 1), "games": r[2], "rank": place})
        out.append(_List(f"leaders.json stats.{key}", doc["stats"][key], expected,
                         _put(doc["stats"], key, expected), ("value",), minimum=(stated, minimum),
                         hidden=any(a[1] is HIDDEN for a in averages)))
    best, hidden = [], False
    for code, his in pool.items():
        if any(r.row["fantasy_points"] is None for r in his):
            hidden = True
            continue
        top = min(his, key=lambda r: (-ranking.exact(r.row["fantasy_points"]), r.game["round"], r.game["game_code"]))
        best.append((code, top, len(his)))
    expected = _ranked_rows(
        best, lambda r: r[1].row["fantasy_points"], 5, lambda r: (-(r[1].row["pir"] or 0), ex.name_key(r[0])),
        lambda place, r: {"player_code": r[0], "value": round(r[1].row["fantasy_points"], 1), "games": r[2],
                          "rank": place, "round": r[1].game["round"], "opponent": r[1].opponent,
                          "home": r[1].club == r[1].game["home"], "game": r[1].game["id"]})
    out.append(_List("leaders.json stats.best_game", doc["stats"]["best_game"], expected,
                     _put(doc["stats"], "best_game", expected), ("value", "round", "opponent", "home", "game"),
                     minimum=(stated, minimum), hidden=hidden))
    doubles = [(c, sum(sum(r.row[k] >= 10 for k in ("points", "rebounds", "assists", "steals", "blocks")) >= 2
                       for r in h), len(h)) for c, h in pool.items()]
    expected = _ranked_rows(
        [d for d in doubles if d[1] > 0], lambda r: r[1], 5, lambda r: (r[2], ex.name_key(r[0])),
        lambda place, r: {"player_code": r[0], "value": r[1], "games": r[2], "rank": place})
    out.append(_List("leaders.json stats.dd", doc["stats"]["dd"], expected, _put(doc["stats"], "dd", expected),
                     ("value",), minimum=(stated, minimum)))
    plus = []
    for code, his in rows.items():
        known = [r.row["plus_minus"] for r in his if r.row["plus_minus"] is not None]
        if len(known) >= need and code in ex.players:
            plus.append((code, sum(known) / len(known), len(known)))
    expected = _ranked_rows(
        plus, lambda r: r[1], 5, lambda r: (-r[2], ex.name_key(r[0])),
        lambda place, r: {"player_code": r[0], "value": round(r[1], 1), "games": r[2], "rank": place})
    out.append(_List("leaders.json stats.pm", doc["stats"]["pm"], expected, _put(doc["stats"], "pm", expected),
                     ("value",), minimum=(stated, minimum)))
    return out


def _value_board_lists(ex: _Export, rows: dict[str, list[_Row]]) -> list[_List]:
    doc = ex.files["value-board.json"]
    stated = doc["min_games"]
    out_players = {e["player_code"] for e in ex.files["injuries.json"]["entries"] if e["status"] == "out"}
    club_last3 = fantasy_analysis.club_last_three(ex.files["games.json"]["games"])
    season, recent, hidden = [], [], False
    for code, his in rows.items():
        player = ex.players.get(code)
        average = _average(his, _ROW_NUMBER["fantasy_points"])
        hidden = hidden or average is HIDDEN
        if (player is None or len(his) < _stated(stated) or not player["credits"] or player["credits"] <= 0
                or code in out_players or not _known(average)):
            continue
        season.append((code, player["credits"], average, len(his)))
        last5 = his[-5:]
        if (any(r.game["game_code"] in club_last3.get(player["club"], set()) for r in last5)
                and _known(_average(last5, _ROW_NUMBER["fantasy_points"]))):
            recent.append((code, player["credits"], _average(last5, _ROW_NUMBER["fantasy_points"]), len(his)))

    def listed(items: list) -> list[dict]:
        return _ranked_rows(
            items, lambda r: r[2] / r[1], value_board.MAX_PLACES, lambda r: (-ranking.exact(r[2]), ex.name_key(r[0])),
            lambda place, r: {"player_code": r[0], "rank": place, "credits": round(r[1], 1),
                              "fantasy_points_avg": round(r[2], 1), "games": r[3], "ratio": round(r[2] / r[1], 2)})

    def put(key: str, expected: list[dict], qualifying: int) -> Callable[[dict], None]:
        # The list's rows shown first and players qualifying follow the republished rows.
        def repair(files: dict) -> None:
            doc.update(value_board.listed(key, expected, qualifying))
        return repair
    games = lambda entry: entry["games"]  # noqa: E731
    return [
        _List(f"value-board.json {key}", doc[key], expected, put(key, expected, len(items)),
              ("credits", "fantasy_points_avg", "ratio"), minimum=(stated, games), hidden=hidden)
        for key, items, expected in (("rows", season, listed(season)), ("last5_rows", recent, listed(recent)))
    ]


def _round_totals(ex: _Export, rnd: int, by_round: dict) -> tuple[list[tuple], bool]:
    """(code, club, fantasy points, PIR, minutes) of every player's round, and whether a player was
    left out because a value of his was hidden. These lists rank by fantasy points, so a hidden PIR
    does not remove a player: his PIR is the formula's, from the corrected source line."""
    players, hidden = [], False
    source_pir = None
    for code, his in by_round.get(rnd, {}).items():
        if any(r.row["fantasy_points"] is None for r in his):
            hidden = True
            continue
        if code not in ex.players:
            continue
        if source_pir is None and any(r.row["pir"] is None for r in his):
            source_pir = {(l.game_code, l.team_code, l.player_code): l.pir for l in ex.src.lines}
        pir = [r.row["pir"] if r.row["pir"] is not None else source_pir.get((r.game["game_code"], r.club, code))
               for r in his]
        if any(v is None for v in pir):
            hidden = True
            continue
        players.append((code, his[0].club, sum(r.row["fantasy_points"] for r in his),
                        sum(pir), sum(r.row["seconds"] for r in his) / 60))
    return players, hidden


def _by_round(ex: _Export) -> dict[int, dict[str, list[_Row]]]:
    by_round: dict[int, dict[str, list[_Row]]] = defaultdict(lambda: defaultdict(list))
    for code, his in ex.rows().items():
        for r in his:
            by_round[r.game["round"]][code].append(r)
    return by_round


def _award_value_list(ex: _Export) -> list[_List]:
    """Each round's Best value award: the highest PIR per credit among players with the stated minutes."""
    doc = ex.files["round-awards.json"]
    stated = doc["value_min_minutes"]
    by_round = _by_round(ex)
    out = []
    for entry in doc["rounds"]:
        rnd = entry["round"]
        award = next((a for a in entry["awards"] if a["key"] == "best_value"), None)
        if award is None:
            continue
        players, hidden = _round_totals(ex, rnd, by_round)
        prices = {code: log[rnd] for code, log in ex.src.round_prices.items() if rnd in log}
        eligible = [p for p in players if p[4] >= _stated(stated) and prices.get(p[0], 0) > 0]
        first = ranking.ranked(eligible, lambda p: p[3] / prices[p[0]], top=1, then=lambda p: (ex.name_key(p[0]), p[0]))
        top = ranking.exact(first[0][1][3] / prices[first[0][1][0]]) if first else 0
        winners = [p for _, p in first] if top > 0 else []
        value = round(top, 2) if winners else None
        expected = [{"player_code": p[0], "value": value} for p in winners]
        shown = [{"player_code": c, "value": award["value"]} for c in award["winners"]]
        minutes = {p[0]: p[4] for p in players}

        def put(files: dict, award=award, winners=[p[0] for p in winners], value=value) -> None:
            award["winners"], award["value"] = winners, value
        out.append(_List(f"round-awards.json round {rnd} best_value", shown, expected, put, ("value",), ranked=False,
                         minimum=(stated, lambda e, minutes=minutes: minutes.get(e["player_code"], 0)), hidden=hidden))
    return out


def _round_page_lists(ex: _Export) -> list[_List]:
    doc = ex.files["round-pages.json"]
    stated = doc["value_min_minutes"]
    by_round = _by_round(ex)
    out = []
    for page in doc["rounds"]:
        rnd = page["round"]
        players, hidden = _round_totals(ex, rnd, by_round)
        name = lambda p: (ex.name_key(p[0]), p[0])  # noqa: E731
        top = _ranked_rows(
            players, lambda p: p[2], 5, lambda p: (-p[3], *name(p)),
            lambda place, p: {"player_code": p[0], "rank": place, "club": p[1], "fantasy_points": one_decimal(p[2]),
                              "pir": round(p[3]), "minutes": one_decimal(p[4])})
        out.append(_List(f"round-pages.json round {rnd} top_scorers", page["top_scorers"], top,
                         _put(page, "top_scorers", top), ("fantasy_points", "pir", "minutes"), hidden=hidden))
        prices = {code: log[rnd] for code, log in ex.src.round_prices.items() if rnd in log}
        eligible = [p for p in players if p[4] >= _stated(stated) and prices.get(p[0], 0) > 0]
        value = _ranked_rows(
            eligible, lambda p: p[2] / prices[p[0]], 5, lambda p: (-ranking.exact(p[2]), *name(p)),
            lambda place, p: {"player_code": p[0], "rank": place, "club": p[1], "fantasy_points": one_decimal(p[2]),
                              "credits": prices[p[0]], "ratio": round(p[2] / prices[p[0]], 2)}) or None
        minutes = {p[0]: p[4] for p in players}
        out.append(_List(f"round-pages.json round {rnd} best_value", page["best_value"] or [], value or [],
                         _put(page, "best_value", value), ("fantasy_points", "credits", "ratio"),
                         minimum=(stated, lambda entry, minutes=minutes: minutes.get(entry["player_code"], 0)),
                         hidden=hidden))
    return out


def _round_card_list(ex: _Export) -> list[_List]:
    doc = ex.files["round-cards.json"]
    if doc["round"] is None:
        return []
    played = [r for his in ex.rows().values() for r in his if r.game["round"] == doc["round"]]
    lines = [r for r in played if r.row["pir"] is not None]
    top = _ranked_rows(
        lines, lambda r: r.row["pir"], 5, lambda r: (-r.row["points"], ex.name_key(r.row["player"])),
        lambda place, r: {"player_code": r.row["player"], "rank": place, "pir": round(r.row["pir"]),
                          "points": round(r.row["points"]), "rebounds": round(r.row["rebounds"]),
                          "assists": round(r.row["assists"])})
    return [_List("round-cards.json top", doc["top"], top, _put(doc, "top", top),
                  ("pir", "points", "rebounds", "assists"), hidden=len(lines) < len(played))]


def _status_list(ex: _Export, rows: dict[str, list[_Row]]) -> list[_List]:
    doc = ex.files["status.json"]
    stated = doc["min_games"]
    averages = [(c, _average(h, _ROW_NUMBER["pir"]), len(h)) for c, h in rows.items()
                if len(h) >= _stated(stated) and c in ex.players]
    items = [a for a in averages if _known(a[1])]
    expected = _ranked_rows(items, lambda r: r[1], 12, lambda r: (-r[2], ex.name_key(r[0])),
                            lambda place, r: {"code": r[0], "avg_pir": round(r[1], 1), "games": r[2]})
    return [_List("status.json leaders", doc["leaders"], expected, _put(doc, "leaders", expected), ("avg_pir",),
                  key="code", ranked=False, minimum=(stated, lambda entry: entry["games"]),
                  hidden=any(a[1] is HIDDEN for a in averages))]


def _club_leader_lists(ex: _Export) -> list[_List]:
    out = []
    for club, page in sorted(ex.files["club-pages.json"]["clubs"].items()):
        leaders = page["leaders"]
        stated = leaders["min_games"]
        candidates = [r for r in page["roster"] if r["games"] >= _stated(stated)]
        for stat in ("pir", "points", "rebounds", "assists"):
            pool = [r for r in candidates if r[stat] is not None]
            first = ranking.ranked(pool, lambda r: r[stat], top=1,
                                   then=lambda r: (-r["games"], ex.name_key(r["player_code"]), r["player_code"]))
            expected = [{"player_code": r["player_code"], "value": r[stat], "rank": 1} for _, r in first]
            shown = leaders[stat]
            shown_rows = [] if shown is None else [{"player_code": c, "value": shown["value"], "rank": 1}
                                                    for c in shown["player_codes"]]
            fixed = {"player_codes": [r["player_code"] for r in expected], "value": expected[0]["value"]} if expected else None
            games = {r["player_code"]: r["games"] for r in page["roster"]}
            out.append(_List(f"club-pages.json {club} leaders.{stat}", shown_rows, expected, _put(leaders, stat, fixed),
                             ("value",), minimum=(stated, lambda entry, games=games: games.get(entry["player_code"], 0)),
                             hidden=len(pool) < len(candidates)))
    return out


def _minimum_lists(ex: _Export, rows: dict[str, list[_Row]]) -> list[_List]:
    """Lists checked only for their stated minimum: they are rebuilt by no recomputation here, so a
    failing entry is left out of the list."""
    out = []
    rising = ex.files["rising-minutes.json"]
    for key, count in (("rising", lambda e: e["games"]), ("new_starters", lambda e: e["games_before"] + 3)):
        kept = [e for e in rising[key] if count(e) >= _stated(rising["min_games"])]
        out.append(_List(f"rising-minutes.json {key}", rising[key], kept, _put_rising(rising, key, kept), (),
                         ranked=False, minimum=(rising["min_games"], count)))
    cards = ex.files["round-cards.json"]
    for key, games in (("surprise", lambda e: len(rows.get(e["player_code"], []))), ("season_best", lambda e: e["games"])):
        entry = cards[key]
        if entry is None:
            continue
        ok = games(entry) >= _stated(entry["min_games"])
        out.append(_List(f"round-cards.json {key}", [entry], [entry] if ok else [], _put(cards, key, entry if ok else None),
                         (), ranked=False, minimum=(entry["min_games"], games)))
    return out


def _lists(ex: _Export) -> list[_List]:
    rows = ex.rows()
    return [*_leader_lists(ex, rows), *_value_board_lists(ex, rows), *_round_page_lists(ex), *_award_value_list(ex),
            *_round_card_list(ex),
            *_status_list(ex, rows), *_club_leader_lists(ex), *_minimum_lists(ex, rows)]


def ties(ex: _Export) -> Outcome:
    """In every ranked list, entries exactly level share a rank, and a top-N cut keeps everyone level
    with the last shown: the list holds exactly the recomputation's entries at its ranks."""
    out = Outcome(TIES)
    for listed in _lists(ex):
        if not listed.values:
            continue
        shown = {e[listed.key]: e.get("rank") for e in listed.shown}
        expected = {e[listed.key]: e.get("rank") for e in listed.expected}
        out.covered += max(len(shown), len(expected))
        for code in sorted(shown.keys() | expected.keys()):
            if shown.get(code, "absent") != expected.get(code, "absent"):
                out.failures.append(Failure(TIES, f"{listed.where} {code}", shown.get(code, "absent"),
                                            expected.get(code, "absent"), None, listed.put, not listed.hidden))
    out.covered += _defence_ranks(ex, out)
    return out


def _defence_ranks(ex: _Export, out: Outcome) -> int:
    """Each defence rank is 1 plus the number of clubs with a higher exact value; the lines covered."""
    rows = ex.files["defence-vs-position.json"]["clubs"]
    blocks = [(k, lambda r, k=k: r[k], lambda r: r["games"]) for k in POSITION_FIELDS.values()]
    blocks += [(f"pir.{k}", lambda r, k=k: r["pir"][k], lambda r: r["games"]) for k in ("scored", "allowed", *POSITION_FIELDS.values())]
    blocks += [(f"{w}.{k}", lambda r, k=k, w=w: r[w][k], lambda r, w=w: r[w]["games"])
               for w in DEFENCE_WINDOWS for k in ("scored", "allowed", *POSITION_FIELDS.values())]
    covered = 0
    for label, cell, games in blocks:
        ranked_rows = [r for r in rows if games(r)]
        values = [cell(r)["value"] for r in ranked_rows if cell(r)["value"] is not None]
        # A value the defence check hid this run still has its rank, and moves the ranks after it.
        hid = any(cell(r)["value"] is None and cell(r)["rank"] is not None for r in ranked_rows)
        for row in ranked_rows:
            covered += 1
            value = cell(row)["value"]
            expected = None if value is None else ranking.rank(value, values)
            if cell(row)["rank"] != expected:
                out.failures.append(Failure(TIES, f"defence-vs-position.json {row['club']} {label}", cell(row)["rank"],
                                            expected, None, _setter(cell(row), "rank", expected), counted=not hid))
    return covered


def exact(ex: _Export) -> Outcome:
    """Every value of a ranked list is its exact recomputation, rounded only as shown."""
    out = Outcome(EXACT)
    for listed in _lists(ex):
        expected = {e[listed.key]: e for e in listed.expected}
        for entry in listed.shown:
            other = expected.get(entry[listed.key])
            if other is None:
                continue
            for key in listed.values:
                if key == "ratio":
                    continue
                out.covered += 1
                if entry[key] != other[key]:
                    out.failures.append(Failure(EXACT, f"{listed.where} {entry[listed.key]} {key}", entry[key], other[key],
                                                None, listed.put, not listed.hidden))
    return out


def list_ratios(ex: _Export) -> Outcome:
    """A list's fantasy points per credit is its own points over the credits the list names: current
    credits on the value board, the price at the round's start on a round page."""
    out = Outcome(PER_CREDIT)
    for listed in _lists(ex):
        if "ratio" not in listed.values:
            continue
        expected = {e[listed.key]: e for e in listed.expected}
        for entry in listed.shown:
            other = expected.get(entry[listed.key])
            if other is None:
                continue
            out.covered += 1
            if entry["ratio"] != other["ratio"]:
                out.failures.append(Failure(PER_CREDIT, f"{listed.where} {entry[listed.key]} ratio", entry["ratio"],
                                            other["ratio"], None, listed.put, not listed.hidden))
    return out


def minimums(ex: _Export) -> Outcome:
    """Every list that applies a minimum states it in the data the card reads, and every entry meets it."""
    out = Outcome(MINIMUMS)
    for listed in _lists(ex):
        if listed.minimum is None:
            continue
        stated, count = listed.minimum
        out.covered += 1
        if _stated(stated) <= 0:
            out.failures.append(Failure(MINIMUMS, f"{listed.where} minimum", stated, "a stated minimum", None,
                                        lambda files: None))
        for entry in listed.shown:
            out.covered += 1
            if count(entry) < _stated(stated):
                out.failures.append(Failure(MINIMUMS, f"{listed.where} {entry[listed.key]}", count(entry), stated, None,
                                            listed.put))
    return out


# --- Injury claims ------------------------------------------------------------------------------


def _drop_injury_facts(code: str, drop_reason: bool, drop_return: bool) -> Callable[[dict], None]:
    """The repair for an injury entry with a fact no source words stand behind: the fact is dropped,
    and the note is the source's own words (or, with none, the note of the bare status)."""
    def repair(files: dict) -> None:
        entry = next(e for e in files["injuries.json"]["entries"] if e["player_code"] == code)
        if drop_reason:
            entry["reason"], entry["injury_type"] = "none", None
            entry["evidence"]["reason"] = None
        if drop_return:
            entry["expected_return"] = None
            entry["evidence"]["expected_return"] = None
            for row in files["injury-page.json"]["rows"]:
                if row["player_code"] == code:
                    row.update({"return": None, "return_to": None, "misses_to": None,
                                "misses": injury_page.UNKNOWN if entry["status"] == "out" else None})
        facts = dict(status=entry["status"], rounds=entry["rounds"], open_ended=entry["open_ended"])
        if entry["evidence"]["said"]:
            facts["own_note"] = entry["evidence"]["said"]
        else:
            facts.update(reason=entry["reason"], injury_type=entry["injury_type"])
        entry["note"], entry["note_parts"] = injury_list.note(**facts), injury_list.note_parts(**facts)
    return repair


def _clear_status(code: str, claims: list[injury_list.Claim], games: Sequence[Game]) -> Callable[[dict], None]:
    """The repair for an entry shown as unknown although a source of its rank gives a clear status:
    the entry is merged again from ``claims`` (the unknown ones of that rank left out); with none
    left to list, the player is taken off the list and the injury page."""
    def repair(files: dict) -> None:
        listed = files["injuries.json"]["entries"]
        at = next(i for i, e in enumerate(listed) if e["player_code"] == code)
        entry = injury_list.merged(claims, list(games))
        if entry is None:
            del listed[at]
            files["injury-page.json"]["rows"] = [
                r for r in files["injury-page.json"]["rows"] if r["player_code"] != code]
        else:
            listed[at] = entry
    return repair


def _unknown_over_clear(ex: _Export, entry: dict, out: Outcome) -> None:
    """An entry shown as unknown is checked against its claims: no claim of the deciding (best) rank
    may give a clear status, since unknown never outranks one."""
    code = entry["player_code"]
    claims = list(ex.src.injury_claims.get(code, ()))
    if not claims:
        return
    out.covered += 1
    best = min(c.rank for c in claims)
    if entry["status"] != "unknown" or all(c.outcome == "unknown" for c in claims if c.rank == best):
        return
    kept = [c for c in claims if c.rank != best or c.outcome != "unknown"]
    expected = injury_list.merged(kept, list(ex.src.games))
    out.failures.append(Failure(INJURY, f"injuries.json {code} status", "unknown",
                                expected["status"] if expected else injury_list.FIT, None,
                                _clear_status(code, kept, ex.src.games)))


def injury_claims(ex: _Export) -> Outcome:
    """Every reason and expected return on the injury list comes with the source words it was read
    from; the injury page's Return and Misses follow from that return. No status is unknown where a
    source of the deciding rank gives a clear one."""
    out = Outcome(INJURY)
    for entry in list(ex.files["injuries.json"]["entries"]):
        _unknown_over_clear(ex, entry, out)
    for entry in ex.files["injuries.json"]["entries"]:
        code, words = entry["player_code"], entry["evidence"]
        for fact, has, said in (("reason", entry["reason"] != "none" or entry["injury_type"] is not None, words["reason"]),
                                ("expected_return", entry["expected_return"] is not None, words["expected_return"])):
            if not has:
                continue
            out.covered += 1
            if not (said or "").strip():
                shown = entry["injury_type"] or entry["reason"] if fact == "reason" else entry["expected_return"]
                out.failures.append(Failure(INJURY, f"injuries.json {code} {fact}", shown, "the source's words", None,
                                            _drop_injury_facts(code, fact == "reason", fact == "expected_return")))
    return out


def _drop_news_item(item_id: str) -> Callable[[dict], None]:
    def repair(files: dict) -> None:
        news = files[news_feed.FILE]
        news["items"] = [item for item in news["items"] if item["id"] != item_id]
    return repair


def news_items(ex: _Export) -> Outcome:
    """Every news item this run found says the status the run's statuses give its player."""
    out = Outcome(NEWS)
    news = ex.files.get(news_feed.FILE)
    if news is None:
        return out
    for item in news_feed.new_items(news):
        out.covered += 1
        status = news["statuses"].get(item["player_code"], {}).get("status")
        if item["to"] != status:
            out.failures.append(Failure(NEWS, f"news.json {item['id']} to", item["to"], status, None,
                                        _drop_news_item(item["id"])))
    return out


# --- Running the checks -------------------------------------------------------------------------

#: The checks in the order they run: the box-score authority first, so later checks see its repairs.
RUN_ORDER: tuple[Callable[[_Export], Outcome], ...] = (
    one_source, adds_up, game_score, pir, fantasy, filled_in, rosters, averages, per_credit, defence,
    standings, ties, exact, list_ratios, minimums, injury_claims,
)


@dataclass(frozen=True)
class Exception_:
    """One listed source error: ``check`` in league game ``game`` is let through."""

    game: int
    check: str
    reason: str


def load_exceptions(path: Path | None = None) -> list[Exception_]:
    """The exceptions file's entries; none when the file is missing. A malformed file refuses the export."""
    path = EXCEPTIONS_FILE if path is None else path
    if not path.exists():
        return []
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise Refusal([f"{path.name}: not valid JSON ({error})"]) from error
    problems, out = [], []
    if not isinstance(doc, list):
        raise Refusal([f"{path.name}: must be a list of exceptions"])
    for i, entry in enumerate(doc):
        if not (isinstance(entry, dict) and set(entry) == {"game", "check", "reason"}
                and isinstance(entry["game"], int) and not isinstance(entry["game"], bool)
                and entry["check"] in CHECKS and isinstance(entry["reason"], str) and entry["reason"].strip()):
            problems.append(f"{path.name}: entry {i} needs exactly a game code, a check named as in the table "
                            f"and a one-line reason")
            continue
        out.append(Exception_(entry["game"], entry["check"], entry["reason"]))
    if problems:
        raise Refusal(problems)
    return out


def sources(state, today: date, injury_readings: Sequence[injury_list.Reading] = (),
            identity_doc: dict | None = None) -> Sources:
    """The sources of an export built from ``state`` (a :class:`.analyze.LeagueState`) on ``today``,
    with the injury sources' readings it merged its injury list from and the identity it was built
    with (the identity file when not given)."""
    from .site_data import _fantasy

    fantasy = _fantasy(state, identity_doc)
    return Sources(
        season=state.season, lines=list(state.gamelog), totals=list(state.team_totals), games=list(state.games),
        roster=list(state.players), prices={code: v.price for code, v in fantasy.items()},
        round_prices={code: v.price_log for code, v in fantasy.items()}, today=today,
        injury_claims=injury_list.current_claims(list(injury_readings), list(state.games)),
    )


def _correct_pir(files: dict, src: Sources, let_through: set, rebuild: Callable[[list[Line]], dict]
                 ) -> tuple[Sources, list[Failure]]:
    """Where a line's PIR breaks the formula, every file made from that line carries the wrong value,
    so ``files`` are rebuilt from lines whose PIR is the formula's. Returns the corrected sources and
    the PIR failures, whose value the PIR check then hides in the line's own places."""
    bad = [f for f in pir(_Export(files, src)).failures if (f.game, f.check) not in let_through]
    if not bad:
        return src, []
    ex = _Export(files, src)
    wanted = {(f.game, ex.box[f.line_key[0]][f.line_key[1]]["club"], f.line_key[2]): float(f.expected) for f in bad}
    lines = [dataclasses.replace(l, pir=wanted[l.game_code, l.team_code, l.player_code])
             if (l.game_code, l.team_code, l.player_code) in wanted else l for l in src.lines]
    files.clear()
    files.update(rebuild(lines))
    return dataclasses.replace(src, lines=lines), bad


def run(files: dict, src: Sources, exceptions: Iterable[Exception_] = (),
        checks: Sequence[Callable[[_Export], Outcome]] | None = None,
        rebuild: Callable[[list[Line]], dict] | None = None) -> list[dict]:
    """Run every check on ``files``, applying each failure's repair to them; the warnings, one per
    failure. Raises :class:`.site_data.Refusal` when more than :data:`SYSTEMIC_SHARE` of the lines one
    check covers fail; ``files`` are then partly repaired and must not be written."""
    let_through = {(e.game, e.check) for e in exceptions}
    outcomes: dict[str, Outcome] = {}
    order = RUN_ORDER if checks is None else checks
    pending: list[Failure] = []
    if rebuild is not None and pir in order:
        src, pending = _correct_pir(files, src, let_through, rebuild)
    for check in order:
        outcome = check(_Export(files, src))
        kept = [f for f in outcome.failures if (f.game, f.check) not in let_through]
        if check is pir and pending:
            ex = _Export(files, src)
            kept = [dataclasses.replace(f, repair=_hide_line_value(ex, *f.line_key, "pir", "trend")) for f in pending]
        for failure in kept:
            failure.repair(files)
        total = outcomes.setdefault(outcome.check, Outcome(outcome.check))
        total.covered += outcome.covered
        total.failures += [f for f in kept if f.counted]
    systemic = [o for o in outcomes.values() if o.failures and len(o.failures) > SYSTEMIC_SHARE * o.covered]
    if systemic:
        raise Refusal([
            f"Accuracy check '{o.check}' failed on {len(o.failures)} of {o.covered} lines "
            f"(more than {SYSTEMIC_SHARE:.0%}); first: {o.failures[0].item}: shown {o.failures[0].shown!r}, "
            f"expected {o.failures[0].expected!r}"
            for o in systemic
        ])
    return [f.warning() for o in outcomes.values() for f in o.failures]
