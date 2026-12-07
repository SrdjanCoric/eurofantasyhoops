"""Per-player preseason box scores.

The EuroLeague API has no preseason phase, and preseason friendlies are played
under whichever federation or tournament hosts them. Each host runs its own
statistics system, so there is no single feed — this module reads the ten that
publish machine-readable box scores and computes PIR from them:

===========================  ==================================================
FIBA LiveStats / Genius      ``data.json`` per game; PIR computed from components
Crete tournament             ``ibt.lazarus.gr`` tables; PIR computed
BasketNews Lithuania         ``EFF`` column, already PIR
LNB (French preseason)       ``Eval`` column, already PIR
SegevStats (Israeli games)   ``PIR`` column, already PIR
SuperCup Abu Dhabi            JSON ``Valuation`` column, already PIR
ACB live statistics          ``Val`` column, already PIR
Lega Basket (Italy)          JSON ``val_lega`` column, already PIR
easyCredit BBL (Germany)     embedded JSON components; PIR computed
LNB match-center (lnb.fr)    Sportradar embed JSON ``efficiency``, already PIR
===========================  ==================================================

The remaining games publish box scores only as images or PDFs. Those are
reported as uncovered rather than guessed at: OCR on these sheets misreads
digits, and a wrong PIR is worse than a missing one.
"""

from __future__ import annotations

import html
import json
import logging
import re
from dataclasses import dataclass, field
from typing import Callable
from urllib.parse import parse_qs, urlparse

from .http import get_json, get_text

log = logging.getLogger(__name__)

_TAG = re.compile(r"<[^>]+>")
_TABLE = re.compile(r"<table.*?</table>", re.S)
_ROW = re.compile(r"<tr.*?</tr>", re.S)
_CELL = re.compile(r"<t[dh].*?</t[dh]>", re.S)


def _text(fragment: str) -> str:
    return " ".join(html.unescape(_TAG.sub(" ", fragment)).split())


def _cells(row: str) -> list[str]:
    return [_text(c) for c in _CELL.findall(row)]


def _number(value: str) -> float:
    """Read a number out of a box-score cell, tolerating stray formatting."""
    match = re.search(r"-?\d+(?:\.\d+)?", value or "")
    return float(match.group()) if match else 0.0


def _minutes(value: str) -> float:
    """Minutes as a decimal, from either ``MM:SS`` or a plain count."""
    value = (value or "").strip()
    if ":" in value:
        minutes, _, seconds = value.partition(":")
        return _number(minutes) + _number(seconds) / 60.0
    return _number(value)


def _made_attempted(value: str) -> tuple[float, float]:
    """Split ``M/A``, ``M-A`` or ``M / A`` into made and attempted."""
    numbers = re.findall(r"\d+", value or "")
    if len(numbers) >= 2:
        return float(numbers[0]), float(numbers[1])
    return 0.0, 0.0


@dataclass
class PlayerLine:
    """One player's line in one game."""

    name: str
    minutes: float = 0.0
    points: float = 0.0
    rebounds: float = 0.0
    assists: float = 0.0
    steals: float = 0.0
    blocks: float = 0.0
    turnovers: float = 0.0
    fouls_drawn: float = 0.0
    fouls_committed: float = 0.0
    blocks_against: float = 0.0
    field_goals_made: float = 0.0
    field_goals_attempted: float = 0.0
    free_throws_made: float = 0.0
    free_throws_attempted: float = 0.0
    reported_pir: float | None = None

    @property
    def pir(self) -> float:
        """Performance Index Rating.

        Uses the figure the source publishes when there is one; otherwise
        applies the league's own formula to the components.
        """
        if self.reported_pir is not None:
            return self.reported_pir
        positive = (
            self.points + self.rebounds + self.assists + self.steals
            + self.blocks + self.fouls_drawn
        )
        negative = (
            (self.field_goals_attempted - self.field_goals_made)
            + (self.free_throws_attempted - self.free_throws_made)
            + self.turnovers + self.blocks_against + self.fouls_committed
        )
        return positive - negative


@dataclass
class BoxScore:
    """Both sides of one friendly."""

    source: str
    url: str
    teams: dict[str, list[PlayerLine]] = field(default_factory=dict)


# --- FIBA LiveStats --------------------------------------------------------

_FIBA_ID = re.compile(r"/u/[^/]+/(\d+)")


def _fiba(url: str) -> BoxScore:
    match = _FIBA_ID.search(url)
    if not match:
        raise ValueError(f"no game id in {url}")
    payload = get_json(
        f"https://fibalivestats.dcd.shared.geniussports.com/data/{match.group(1)}/data.json"
    )
    box = BoxScore("fibalivestats", url)
    for side in (payload.get("tm") or {}).values():
        lines = []
        for player in (side.get("pl") or {}).values():
            lines.append(
                PlayerLine(
                    name=f"{player.get('firstName', '')} {player.get('familyName', '')}".strip(),
                    minutes=_minutes(player.get("sMinutes", "")),
                    points=player.get("sPoints", 0) or 0,
                    rebounds=player.get("sReboundsTotal", 0) or 0,
                    assists=player.get("sAssists", 0) or 0,
                    steals=player.get("sSteals", 0) or 0,
                    blocks=player.get("sBlocks", 0) or 0,
                    turnovers=player.get("sTurnovers", 0) or 0,
                    fouls_drawn=player.get("sFoulsOn", 0) or 0,
                    fouls_committed=player.get("sFoulsPersonal", 0) or 0,
                    blocks_against=player.get("sBlocksReceived", 0) or 0,
                    field_goals_made=player.get("sFieldGoalsMade", 0) or 0,
                    field_goals_attempted=player.get("sFieldGoalsAttempted", 0) or 0,
                    free_throws_made=player.get("sFreeThrowsMade", 0) or 0,
                    free_throws_attempted=player.get("sFreeThrowsAttempted", 0) or 0,
                )
            )
        box.teams[side.get("name") or side.get("shortName") or "?"] = lines
    return box


# --- Crete international tournament ----------------------------------------


def _crete(url: str) -> BoxScore:
    """Read the tournament's statistics frame rather than its wrapper page."""
    page = get_text(url, suffix=".html")
    frame = re.search(r'<iframe[^>]+src="([^"]*ibtbasket[^"]*)"', page)
    if not frame:
        raise ValueError(f"no statistics frame on {url}")
    stats_url = html.unescape(frame.group(1))
    box = BoxScore("crete-ibt", stats_url)

    for table in _TABLE.findall(get_text(stats_url, suffix=".html")):
        rows = _ROW.findall(table)
        if len(rows) < 3:
            continue
        header = _cells(rows[0])
        if not header or "Player" not in header[0]:
            continue
        team = header[0].rsplit("Player", 1)[0].strip()
        lines = []
        for row in rows[2:]:
            cells = _cells(row)
            if len(cells) < 20 or not re.search(r"[A-Za-z]{2}", cells[0]):
                continue
            if cells[0].lower().startswith("total"):
                continue
            fgm2, fga2 = _made_attempted(cells[3])
            fgm3, fga3 = _made_attempted(cells[5])
            ftm, fta = _made_attempted(cells[7])
            lines.append(
                PlayerLine(
                    name=re.sub(r"^\d+\s*", "", cells[0]),
                    minutes=_minutes(cells[1]),
                    points=_number(cells[2]),
                    rebounds=_number(cells[11]),
                    fouls_committed=_number(cells[12]),
                    fouls_drawn=_number(cells[13]),
                    steals=_number(cells[15]),
                    turnovers=_number(cells[16]),
                    assists=_number(cells[17]),
                    blocks=_number(cells[18]),
                    blocks_against=_number(cells[19]),
                    field_goals_made=fgm2 + fgm3,
                    field_goals_attempted=fga2 + fga3,
                    free_throws_made=ftm,
                    free_throws_attempted=fta,
                )
            )
        if lines:
            box.teams[team] = lines
    return box


# --- Column-indexed HTML tables --------------------------------------------


def _column_table(
    url: str,
    source: str,
    *,
    name_header: str,
    minutes_header: str,
    pir_header: str,
    team_from: Callable[[list[str], str], str],
    points_header: str | None = None,
    rebounds_header: str | None = None,
    assists_header: str | None = None,
    ttl: int | None = None,
    fresh: bool = False,
) -> BoxScore:
    """Read box scores from tables that publish a ready-made rating column.

    Columns are located by their header text rather than by position, so a
    source inserting a column does not silently shift the rating.
    """
    box = BoxScore(source, url)
    for table in _TABLE.findall(get_text(url, ttl=ttl, suffix=".html", fresh=fresh)):
        rows = _ROW.findall(table)
        if len(rows) < 2:
            continue

        # Some sources put a caption row ("Domicile: Orleans") above the column
        # headings, so the header is located rather than assumed to be first.
        header_at = name_at = minutes_at = pir_at = points_at = rebounds_at = assists_at = None
        for index, row in enumerate(rows[:4]):
            lower = [h.lower() for h in _cells(row)]

            def find(label: str) -> int | None:
                label = label.lower()
                return next((i for i, h in enumerate(lower) if h == label), None)

            found = (find(name_header), find(minutes_header), find(pir_header))
            if all(value is not None for value in found):
                header_at = index
                name_at, minutes_at, pir_at = found
                # Points are optional: they let the fixture's score be checked
                # against the table, but not every source prints them.
                points_at = find(points_header) if points_header else None
                rebounds_at = find(rebounds_header) if rebounds_header else None
                assists_at = find(assists_header) if assists_header else None
                break

        if header_at is None:
            continue
        header = _cells(rows[header_at])

        lines = []
        for row in rows[header_at + 1:]:
            cells = _cells(row)
            if len(cells) <= pir_at:
                continue
            name = cells[name_at]
            if not re.search(r"[A-Za-z]{2}", name) or name.lower().startswith(("total", "команд")):
                continue
            lines.append(
                PlayerLine(
                    name=name,
                    minutes=_minutes(cells[minutes_at]),
                    points=_number(cells[points_at]) if points_at is not None else 0.0,
                    rebounds=_number(cells[rebounds_at]) if rebounds_at is not None else 0.0,
                    assists=_number(cells[assists_at]) if assists_at is not None else 0.0,
                    reported_pir=_number(cells[pir_at]),
                )
            )
        if lines:
            box.teams[team_from(header, table)] = lines
    return box


def _basketnews_lt(url: str) -> BoxScore:
    counter = iter(range(99))
    return _column_table(
        url, "basketnews.lt",
        name_header="Žaidėjas", minutes_header="MIN", pir_header="EFF",
        team_from=lambda header, table: f"team {next(counter) + 1}",
    )


def _segevstats(url: str) -> BoxScore:
    counter = iter(range(99))
    return _column_table(
        url, "segevstats",
        name_header="Name", minutes_header="Min", pir_header="PIR",
        team_from=lambda header, table: f"team {next(counter) + 1}",
    )


#: LNB writes ``No | Joueur | 5d | Min | ... | Eval``. Cells in the middle of a
#: row merge unpredictably — "0 - 0 0" arrives as one cell — so the row length
#: varies and header positions cannot be trusted past the first few columns.
#: Both figures wanted here are safe from that: minutes sit before any merge,
#: and the rating is always the final cell.
_LNB_MINUTES_AT = 3
_LNB_HEADERS = ("No", "Joueur", "5d", "Min", "Pts")


def _lnb(url: str) -> BoxScore:
    """French preseason game boxes, which label the side above each table."""
    box = BoxScore("lnb", url)
    page = get_text(url, suffix=".html")

    for table in _TABLE.findall(page):
        rows = _ROW.findall(table)
        if not rows:
            continue

        header_at = next(
            (
                index
                for index, row in enumerate(rows[:4])
                if _cells(row)[: len(_LNB_HEADERS)] == list(_LNB_HEADERS)
            ),
            None,
        )
        if header_at is None:
            continue

        label = re.search(r"(?:Domicile|Visiteur)\s*:\s*(.{1,40}?)\s+No\s+Joueur", _text(table))
        team = label.group(1).strip() if label else f"team {len(box.teams) + 1}"

        # The first player's cells run on from the header row's own cells.
        header_cells = _cells(rows[header_at])
        candidates = [header_cells[len(_LNB_HEADERS) + 14:]]
        candidates += [_cells(row) for row in rows[header_at + 1:]]

        lines = []
        for cells in candidates:
            if len(cells) <= _LNB_MINUTES_AT + 1:
                continue
            name = cells[1]
            if not re.search(r"[A-Za-z]{2}", name) or name.upper().startswith(
                ("TOTAL", "EQUIPE", "POURCENTAGE")
            ):
                continue
            lines.append(
                PlayerLine(
                    name=name,
                    minutes=_minutes(cells[_LNB_MINUTES_AT]),
                    reported_pir=_number(cells[-1]),
                )
            )
        if lines:
            box.teams[team] = lines
    return box


def _official_json_box(url: str, endpoint: str, source: str) -> BoxScore:
    """Read an official EuroLeague-family JSON box score."""
    query = parse_qs(urlparse(url).query)
    # The tracker links the human page as ``?game=4``; the API wants ``gamecode``.
    # Asking for no game at all silently returns game 1, so refuse instead.
    gamecode = query.get("gamecode", query.get("game", [""]))[0]
    if not gamecode:
        raise ValueError(f"no game code in {url}")
    seasoncode = query.get("seasoncode", [""])[0]
    payload = get_json(endpoint, {"gamecode": gamecode, "seasoncode": seasoncode})
    box = BoxScore(source, url)
    for side in payload.get("Stats") or []:
        lines = []
        for player in side.get("PlayersStats") or []:
            if player.get("Minutes") == "DNP":
                continue
            lines.append(
                PlayerLine(
                    name=player.get("Player", ""),
                    minutes=_minutes(player.get("Minutes", "")),
                    points=player.get("Points", 0) or 0,
                    rebounds=player.get("TotalRebounds", 0) or 0,
                    assists=player.get("Assistances", 0) or 0,
                    steals=player.get("Steals", 0) or 0,
                    blocks=player.get("BlocksFavour", 0) or 0,
                    turnovers=player.get("Turnovers", 0) or 0,
                    fouls_drawn=player.get("FoulsReceived", 0) or 0,
                    fouls_committed=player.get("FoulsCommited", 0) or 0,
                    blocks_against=player.get("BlocksAgainst", 0) or 0,
                    field_goals_made=(player.get("FieldGoalsMade2", 0) or 0)
                    + (player.get("FieldGoalsMade3", 0) or 0),
                    field_goals_attempted=(player.get("FieldGoalsAttempted2", 0) or 0)
                    + (player.get("FieldGoalsAttempted3", 0) or 0),
                    free_throws_made=player.get("FreeThrowsMade", 0) or 0,
                    free_throws_attempted=player.get("FreeThrowsAttempted", 0) or 0,
                    reported_pir=player.get("Valuation"),
                )
            )
        if lines:
            box.teams[side.get("Team") or f"team {len(box.teams) + 1}"] = lines
    return box


def _supercup(url: str) -> BoxScore:
    """Read the official SuperCup Abu Dhabi JSON box score."""
    return _official_json_box(
        url, "https://statssupercup.euroleague.net/api/Boxscore", "statssupercup"
    )


def _euroleague_live(url: str) -> BoxScore:
    """Read the official live.euroleague.net JSON box score."""
    return _official_json_box(
        url, "https://live.euroleague.net/api/Boxscore", "euroleague-live"
    )


# --- ACB live match statistics ---------------------------------------------


def _acb_live(url: str, *, ttl: int | None = None, fresh: bool = False) -> BoxScore:
    """Read ``live.acb.com``'s statistics tab, which renders both sides' tables.

    The page carries two empty skeleton tables (no header, skipped), the home
    and away tables, and a repeat of the home table for a second layout; the
    repeat is dropped. Names arrive as ``"0  TJ Shorts"``, shirt number first.
    """
    counter = iter(range(99))
    box = _column_table(
        url, "acb-live",
        name_header="Player", minutes_header="Min", pir_header="Val",
        points_header="Pts", rebounds_header="TR", assists_header="As",
        team_from=lambda header, table: f"team {next(counter) + 1}",
        ttl=ttl,
        fresh=fresh,
    )
    seen: list[tuple] = []
    teams: dict[str, list[PlayerLine]] = {}
    for team, lines in box.teams.items():
        for line in lines:
            line.name = re.sub(r"^\d+\s*", "", line.name)
        key = tuple((line.name, line.minutes, line.reported_pir) for line in lines)
        if key in seen:
            continue
        seen.append(key)
        teams[team] = lines
    box.teams = teams
    return box


# --- Lega Basket Serie A (Italy) ---------------------------------------------

_LBA_ID = re.compile(r"legabasket\.it/game/(\d+)")
_LBA_API = "https://www.legabasket.it/api/championships/"


def _lba(url: str) -> BoxScore:
    """Read the JSON behind a ``legabasket.it/game/<id>/...`` page.

    ``val_lega`` is the league's valutazione, the same formula as PIR (checked
    against the components). Players who never entered have no line.
    """
    match = _LBA_ID.search(url)
    if not match:
        raise ValueError(f"no game id in {url}")
    game_id = match.group(1)
    info = get_json(_LBA_API + "get-championships-matches-by-id", {"id": game_id})
    scores = get_json(_LBA_API + "get-championships-matches-scores-by-id", {"id": game_id})
    names = info.get("match") or {}
    box = BoxScore("legabasket", url)
    for side, name_key in (("ht", "h_team_name"), ("vt", "v_team_name")):
        lines = []
        for row in ((scores.get("scores") or {}).get(side) or {}).get("rows") or []:
            seconds = row.get("sec") or 0
            if not seconds:
                continue
            lines.append(
                PlayerLine(
                    name=f"{row.get('player_name', '')} {str(row.get('player_surname', '')).title()}".strip(),
                    minutes=seconds / 60,
                    points=row.get("pun") or 0,
                    rebounds=row.get("rimbalzi_t") or 0,
                    assists=row.get("ass") or 0,
                    steals=row.get("palle_r") or 0,
                    blocks=row.get("stoppate_dat") or 0,
                    turnovers=row.get("palle_p") or 0,
                    fouls_drawn=row.get("falli_sf") or 0,
                    fouls_committed=row.get("falli_c") or 0,
                    blocks_against=row.get("stoppate_sub") or 0,
                    field_goals_made=(row.get("t2_r") or 0) + (row.get("t3_r") or 0),
                    field_goals_attempted=(row.get("t2_t") or 0) + (row.get("t3_t") or 0),
                    free_throws_made=row.get("tl_r") or 0,
                    free_throws_attempted=row.get("tl_t") or 0,
                    reported_pir=row.get("val_lega"),
                )
            )
        if lines:
            box.teams[names.get(name_key) or f"team {len(box.teams) + 1}"] = lines
    return box


# --- easyCredit BBL (Germany) ------------------------------------------------

_BBL_ID = re.compile(r"easycredit-bbl\.de/spiele/(\d+)")
_NEXT_DATA = re.compile(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)


def _bbl(url: str) -> BoxScore:
    """Read the game statistics embedded in an ``easycredit-bbl.de/spiele/<id>`` page.

    The league's ``efficiency`` is not PIR (it ignores fouls both ways), so PIR
    is computed from the components. The feed has no blocks-against figure.
    """
    match = _BBL_ID.search(url)
    if not match:
        raise ValueError(f"no game id in {url}")
    page = get_text(f"https://www.easycredit-bbl.de/spiele/{match.group(1)}", suffix=".html")
    data = _NEXT_DATA.search(page)
    if not data:
        raise ValueError(f"no embedded game data on {url}")
    stats = json.loads(data.group(1))["props"]["pageProps"]["initialGameStats"]

    def number(value: object) -> float:
        return float(value or 0)

    box = BoxScore("easycredit-bbl", url)
    for side in ("homeTeam", "guestTeam"):
        team = stats.get(side) or {}
        name = ((team.get("gameStat") or {}).get("seasonTeam") or {}).get("name")
        lines = []
        for player in team.get("playerStats") or []:
            seconds = number(player.get("secondsPlayed"))
            if not seconds:
                continue
            who = player.get("seasonPlayer") or {}
            lines.append(
                PlayerLine(
                    name=f"{who.get('firstName', '')} {who.get('lastName', '')}".strip(),
                    minutes=seconds / 60,
                    points=number(player.get("points")),
                    rebounds=number(player.get("totalRebounds")),
                    assists=number(player.get("assists")),
                    steals=number(player.get("steals")),
                    blocks=number(player.get("blocks")),
                    turnovers=number(player.get("turnovers")),
                    fouls_drawn=number(player.get("foulsReceived")),
                    fouls_committed=number(player.get("foulsCommitted")),
                    field_goals_made=number(player.get("fieldGoalsMade")),
                    field_goals_attempted=number(player.get("fieldGoalsAttempted")),
                    free_throws_made=number(player.get("freeThrowsMade")),
                    free_throws_attempted=number(player.get("freeThrowsAttempted")),
                )
            )
        if lines:
            box.teams[name or f"team {len(box.teams) + 1}"] = lines
    return box


# --- basketnews.com game pages ---------------------------------------------

_BASKETNEWS_COM_ID = re.compile(r"basketnews\.com/games/view/(\d+)")


def _basketnews_com(url: str) -> BoxScore:
    """``basketnews.com/games/view/<id>`` is the English face of ``basketnews.lt``.

    The English page renders its tables client-side; the Lithuanian one at the
    same game id serves them in the HTML, and the slug after the id is cosmetic.
    """
    match = _BASKETNEWS_COM_ID.search(url)
    if not match:
        raise ValueError(f"no game id in {url}")
    return _basketnews_lt(
        f"https://www.basketnews.lt/rungtynes/ziureti/{match.group(1)}-rungtynes.html"
    )


# --- lnb.fr match-center (Sportradar embed) ----------------------------------

_LNB_MATCH_ID = re.compile(r"lnb\.fr/[a-z]{2}/match-center/([0-9a-f-]{36})")
#: The box-score tab on lnb.fr is a Sportradar "connect" widget; this is the
#: JSON it renders, keyed by the widget's website id for the LNB (12).
_LNB_EMBED = "https://embed-api.eui.connect.sportradar.com/v1/embed/12/fixture_detail"
_ISO_MINUTES = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?")


def _iso_minutes(value: str) -> float:
    """``PT24M50S`` as decimal minutes."""
    match = _ISO_MINUTES.fullmatch(value or "")
    if not match:
        return 0.0
    hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return hours * 60 + minutes + seconds / 60


def _lnb_match_center(url: str) -> BoxScore:
    """Read the Supercoupe / Betclic Elite box score behind a lnb.fr match page.

    ``efficiency`` is the league's Evaluation, the same figure the preseason
    site prints as ``Eval``. The feed has no fouls-drawn column, so the rating
    is taken as published rather than recomputed.
    """
    match = _LNB_MATCH_ID.search(url)
    if not match:
        raise ValueError(f"no match id in {url}")
    payload = get_json(_LNB_EMBED, {"fixtureId": match.group(1)})
    data = payload.get("data") or {}
    names = {
        side.get("entityId"): side.get("name")
        for side in (data.get("fixture") or {}).get("competitors") or []
    }
    box = BoxScore("lnb-match-center", url)
    base = ((data.get("statistics") or {}).get("data") or {}).get("base") or {}
    for side in ("home", "away"):
        lines = []
        team = None
        for table in (base.get(side) or {}).get("persons") or []:
            for row in table.get("rows") or []:
                if not row.get("participated"):
                    continue
                team = team or names.get(row.get("entityId"))
                stats = row.get("statistics") or {}
                lines.append(
                    PlayerLine(
                        name=row.get("personName", ""),
                        minutes=_iso_minutes(stats.get("minutes", "")),
                        points=stats.get("points") or 0,
                        rebounds=stats.get("rebounds") or 0,
                        assists=stats.get("assists") or 0,
                        steals=stats.get("steals") or 0,
                        blocks=stats.get("blocks") or 0,
                        turnovers=stats.get("turnovers") or 0,
                        fouls_committed=stats.get("foulsTotal") or 0,
                        blocks_against=stats.get("blocksReceived") or 0,
                        field_goals_made=(stats.get("pointsTwoMade") or 0)
                        + (stats.get("pointsThreeMade") or 0),
                        field_goals_attempted=(stats.get("pointsTwoAttempted") or 0)
                        + (stats.get("pointsThreeAttempted") or 0),
                        free_throws_made=stats.get("freeThrowsMade") or 0,
                        free_throws_attempted=stats.get("freeThrowsAttempted") or 0,
                        reported_pir=stats.get("efficiency"),
                    )
                )
        if lines:
            box.teams[team or f"team {len(box.teams) + 1}"] = lines
    return box


_ADAPTERS: list[tuple[re.Pattern[str], Callable[[str], BoxScore]]] = [
    (re.compile(r"fibalivestats|geniussports"), _fiba),
    (re.compile(r"crete-ibt\.com|ibt\.lazarus\.gr"), _crete),
    (re.compile(r"basketnews\.lt"), _basketnews_lt),
    (re.compile(r"basketnews\.com/games/view/"), _basketnews_com),
    (re.compile(r"live\.acb\.com/.*/estadisticas"), _acb_live),
    (re.compile(r"legabasket\.it/game/"), _lba),
    (re.compile(r"easycredit-bbl\.de/spiele/"), _bbl),
    (re.compile(r"segevstats\.com"), _segevstats),
    (re.compile(r"lnb\.info"), _lnb),
    (re.compile(r"lnb\.fr/[a-z]{2}/match-center/"), _lnb_match_center),
    (re.compile(r"live\.euroleague\.net/boxscore"), _euroleague_live),
    (re.compile(r"statssupercup\.euroleague\.net"), _supercup),
]


def supported(url: str | None) -> bool:
    """Whether a box-score link points at a source this module can read."""
    return bool(url) and any(pattern.search(url) for pattern, _ in _ADAPTERS)


def fetch(url: str) -> BoxScore | None:
    """Read one box score, or return ``None`` if the source cannot be read.

    A single unreachable or restyled source must not take down a whole
    collection run, so failures are logged and skipped.
    """
    for pattern, adapter in _ADAPTERS:
        if pattern.search(url):
            try:
                return adapter(url)
            except Exception as exc:  # noqa: BLE001 - one bad game, not a crash
                log.warning("could not read box score %s: %s", url, exc)
                return None
    return None
