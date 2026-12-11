"""The data files the public site is built from: ``elfantasy site-data --out <dir>``.

Each file's shape is fixed by a JSON Schema in ``schemas/site-data/``, and the
rules every later file follows are in that folder's README. Nothing is written
until every file has been built and checked, so a refusal leaves the output
folder as it was.
"""

from __future__ import annotations

import dataclasses
import json
import re
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Callable, Iterable, Mapping

from jsonschema import Draft202012Validator

from . import (all_players, box_scores, club_pages, coaches, compare, defence_vs_position, difficulty, domestic_file, fantasy_join, game_projections,
               gamelog, head_to_head, identity, injury_list,
               injury_page,
               leaders, match_clubs, match_pages, onoff_files, overrides, player_career, player_cards, player_difficulty, player_fantasy, phrase_translation, player_percentiles, player_price,
               player_profile, player_records, price_model, price_radar, projection_rounds, rising_minutes, round_awards, round_cards, round_pages, round_picks, round_preview, shot_map, site_status, standings,
               team_advanced, team_ratings, value_board)
from .analyze import LeagueState
from .domestic import ClubReport
from .earlier_seasons import EarlierSeason
from .models import Game, Player
from .playbyplay import LeftOut, UsedGame
from .shots import Shot

SCHEMAS = Path(__file__).resolve().parents[2] / "schemas" / "site-data"

#: Placeholder players the package makes for fantasy rows the league feed does not list.
_PLACEHOLDER = "FG-"


class Refusal(Exception):
    """The files cannot be written; ``problems`` says why, one line each."""

    def __init__(self, problems: list[str]) -> None:
        super().__init__("\n".join(problems))
        self.problems = problems


_KEEP_UPPER = {"II", "III", "IV"}

#: Words the rules below cannot case, by the league's capital spelling.
_WORD_OVERRIDES = {"TYTY": "TyTy", "AJ": "AJ"}

_VOWELS = frozenset("AEIOUY")


def _word(word: str, given: bool = False) -> str:
    """One word of a league spelling in display case. ``given`` marks a first name, where two
    consonants are initials (``TJ``, ``CJ``)."""
    if word in _KEEP_UPPER:
        return word
    if word in ("JR", "JR."):
        return "Jr."
    if word.upper() in _WORD_OVERRIDES:
        return _WORD_OVERRIDES[word.upper()]
    if given and len(word) == 2 and word.isalpha() and not _VOWELS & set(word.upper()):
        return word.upper()
    cased = re.sub(r"(^|[-'’.])(\w)", lambda m: m.group(1) + m.group(2).upper(), word.lower())
    # McCollum, Miller-McIntyre: the letter after a "Mc" prefix is a capital too.
    return re.sub(r"(^|-)Mc(\w)", lambda m: m.group(1) + "Mc" + m.group(2).upper(), cased)


def _words(text: str, given: bool = False) -> list[str]:
    return [_word(w, given) for w in text.split()]


def display_name(league: str) -> str:
    """``BALDWIN IV, WADE`` -> ``Wade Baldwin IV``; a name with no comma keeps its order."""
    surname, comma, first = league.partition(",")
    if comma:
        return " ".join(_words(first, given=True) + _words(surname))
    words = league.split()
    return " ".join(_word(w, given=i < len(words) - 1) for i, w in enumerate(words))


def surname(league: str) -> str:
    """``DE COLO, NANDO`` -> ``De Colo``; a name with no comma: its last word."""
    before, comma, _ = league.partition(",")
    words = _words(before if comma else league)
    return " ".join(words if comma else words[-1:])


def season_label(season: str) -> str:
    """``E2026`` -> ``2026-27``."""
    start = int(season[1:])
    return f"{start}-{(start + 1) % 100:02d}"


def _utc(moment: datetime) -> str:
    # The feed's ``utcDate`` is UTC, so a time without an offset is read as UTC.
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_club_table() -> list[dict]:
    """The rows of ``data/club-codes.json``, each with code, fantasy code and short name."""
    text = (identity._TEXT,)
    rows = identity._read(identity.CLUB_CODES, {}, {
        "clubs": {"code": text, "fantasy_code": text, "short_name": text},
    })
    return rows["clubs"]


def _clubs(state: LeagueState, table: list[dict]) -> list[dict]:
    rows = {row["code"]: row for row in table}
    return [
        {
            "code": team.code,
            "fantasy_code": rows[team.code]["fantasy_code"],
            "name": team.name,
            "short_name": rows[team.code]["short_name"],
            "country": team.country or None,
            "crest_file": None,
        }
        for team in sorted(state.teams, key=lambda t: t.code)
    ]


def left_on(state: LeagueState, today: date) -> dict[str, date]:
    """League code -> the day the league ended his registration at his club, for each player whose
    only roster entry is no longer active and whose end date has passed: he is no club's player
    any more, though players.json keeps the club he last played for."""
    return {
        p.code: p.end_date
        for p in state.players
        if p.code and not p.active and p.end_date is not None and p.end_date <= today
    }


def injury_readings(state: LeagueState, injuries: injury_list.Inputs,
                    left: Mapping[str, date]) -> list[injury_list.Reading]:
    """Every injury source's reading for a build; ``left`` holds the players who have left their club."""
    # A player who has left his club is no club's player: no source can put him on its injury list.
    people = [(code, spelling, club) for code, spelling, club, _, _ in _people(state) if code not in left]
    rostered = [p for p in state.players if p.code not in left]
    return injury_list.readings(injuries, state.teams, rostered, state.games, state.gamelog, people)


#: The code of a fantasy-game player the league feed does not list, for one export: ``FO-<fantasy id>``.
FANTASY_ONLY = "FO-"


def with_injured_fantasy_only(state: LeagueState, identity_doc: dict, club_table: list[dict],
                              injuries: injury_list.Inputs) -> tuple[LeagueState, dict]:
    """``state`` and ``identity_doc`` with each ``fantasy_only`` player of the identity file whom an
    injury report lists (:func:`.injury_list.reported`) added as a player and an identity entry, for
    this export only.

    He has no league code and no game: he gets the code ``FO-<fantasy id>``, his name, position and
    shirt number from the fantasy round list, his club as the league's code for the game's club,
    and a slug made from his name like a new entry's (:func:`.identity.new_slugs`). A player the
    round list no longer carries is not in the fantasy game and is left out.
    """
    in_game = {row["id"]: row for row in identity.load_round_players()["players"]}
    to_league = {row["fantasy_code"]: row["code"] for row in club_table}
    clubs = {team.code for team in state.teams}
    found: dict[str, tuple[int, Player]] = {}
    for entry in identity_doc["fantasy_only"]:
        row = in_game.get(entry["fantasy_id"])
        club = to_league.get(entry["club"], entry["club"])
        if row is None or club not in clubs:
            continue
        code = f"{FANTASY_ONLY}{entry['fantasy_id']}"
        found[code] = (entry["fantasy_id"], Player(
            code=code, name=f"{row['last_name'].upper()}, {row['first_name'].upper()}", team_code=club,
            position=row["position"], dorsal=row["jersey"] or "",
        ))
    if not found:
        return state, identity_doc
    trial = dataclasses.replace(state, players=[*state.players, *(player for _, player in found.values())])
    listed = injury_list.reported(injury_readings(trial, injuries, left_on(state, injuries.today)), state.games)
    added = {code: found[code] for code in sorted(listed & found.keys())}
    if not added:
        return state, identity_doc
    slugs = identity.new_slugs(
        {e["slug"] for e in identity_doc["players"]}, [(str(fid), p.name) for fid, p in added.values()]
    )
    ids = {fid for fid, _ in added.values()}
    doc = {
        **identity_doc,
        "players": [
            *identity_doc["players"],
            *({"code": code, "fantasy_id": fid, "slug": slugs[str(fid)], "name": p.name}
              for code, (fid, p) in added.items()),
        ],
        "fantasy_only": [e for e in identity_doc["fantasy_only"] if e["fantasy_id"] not in ids],
    }
    return dataclasses.replace(state, players=[*state.players, *(p for _, p in added.values())]), doc


def _people(state: LeagueState) -> list[tuple[str, str, str, str | None, str | None]]:
    """Who goes in players.json: (code, league spelling, club, position, shirt number).

    Rostered players with a league code, then box-score players on no roster,
    each at the club of his latest line.
    """
    people = {
        p.code: (p.code, p.name, p.team_code, p.position or None, p.dorsal or None)
        for p in state.players
        if p.code and not p.code.startswith(_PLACEHOLDER)
    }
    latest = {}
    for line in sorted(state.gamelog, key=lambda l: (l.round_number, l.game_code)):
        if line.player_code and line.player_code not in people:
            latest[line.player_code] = (line.player_code, line.player_name, line.team_code, None, None)
    return [*people.values(), *latest.values()]


def _players(state: LeagueState, entries: dict[str, dict], prices: dict[str, float | None],
             left: dict[str, date]) -> list[dict]:
    """Every player of the league's people list; ``credits`` is his price in the fantasy game's
    current-round data, games played or not, None where the game lists none (or 0, which is no
    price); ``left_club_on`` the day he left his club (:func:`left_on`), or None."""
    return [
        {
            "code": code,
            "slug": entries[code]["slug"],
            "fantasy_id": entries[code]["fantasy_id"],
            "name": display_name(spelling),
            "surname": surname(spelling),
            "club": club,
            "position": position,
            "shirt_number": shirt,
            "credits": prices.get(code) or None,
            "left_club_on": left[code].isoformat() if code in left else None,
            "photo_file": None,
            "thumb_file": None,
        }
        for code, spelling, club, position, shirt in sorted(_people(state))
    ]


def _fantasy(state: LeagueState, identity_doc: dict | None = None) -> dict[str, fantasy_join.FantasyValues]:
    """Each player's fantasy values, through his fantasy id in ``identity_doc`` (the identity file
    when not given); all ``None`` where he has none."""
    people = [
        Player(code=code, name=spelling, team_code=club, position=position or "")
        for code, spelling, club, position, _ in _people(state)
    ]
    return fantasy_join.join(people, doc=identity_doc)


def with_new_links(
    state: LeagueState, identity_doc: dict, club_table: list[dict], *, ttl: int | None = None
) -> tuple[LeagueState, fantasy_join.AutoLinks]:
    """The identity this export uses (:func:`.fantasy_join.auto_link` over the people of
    ``players.json``), and ``state`` with the fantasy game's own scores of the lines of every
    player it newly links."""
    people = _people(state)
    links = fantasy_join.auto_link(
        identity_doc, identity.load_round_players(), club_table,
        [identity.LeaguePlayer(code, spelling, club, shirt or "") for code, spelling, club, _, shirt in people],
        {line.player_code for line in state.gamelog if line.played},
    )
    if any(entry["fantasy_id"] is not None for entry in links.added):
        scores = fantasy_join.line_points(state.season, ttl=ttl, doc=links.doc)
        state = dataclasses.replace(state, gamelog=gamelog.with_game_scores(state.gamelog, scores))
    return state, links


def _coaches(state: LeagueState, clubs: list[dict], games: list[dict], say: Callable[[str], None]) -> dict:
    """``coaches.json``, with the game's own round scores of each head coach for points per credit."""
    fantasy = overrides.fantasy()
    ids = [int(r["id"]) for key in ("players", "unmatched") for r in fantasy.get(key, [])
           if r.get("position") == "Head Coach" and r.get("id") is not None]
    played: dict[str, set[int]] = defaultdict(set)
    for g in games:
        if g["played"]:
            played[g["home"]].add(g["round"])
            played[g["away"]].add(g["round"])
    return coaches.build(clubs, fantasy, say=say, round_points=fantasy_join.coach_points(state.season, ids),
                         played_rounds=played)


def _game(game: Game) -> dict:
    return {
        "id": f"{game.season}-{game.game_code}",
        "season": game.season,
        "game_code": game.game_code,
        "round": game.round_number,
        "phase": game.phase,
        "date": _utc(game.date) if game.date else None,
        "home": game.home_code,
        "away": game.away_code,
        "played": game.played,
        "home_score": game.home_score if game.played else None,
        "away_score": game.away_score if game.played else None,
    }


def build(
    state: LeagueState,
    identity_doc: dict,
    club_table: list[dict],
    *,
    now: datetime,
    injuries: injury_list.Inputs,
    earlier: list[EarlierSeason],
    shots: Iterable[Shot] = (),
    rebuilt: Iterable[UsedGame | LeftOut] = (),
    domestic: Mapping[str, ClubReport] | None = None,
    say: Callable[[str], None] = lambda line: None,
) -> dict[str, dict]:
    """The data files, as ``file name -> content``; per-player files are ``players/<slug>.json`` and
    per-game box scores ``box-scores/<game id>.json``.

    ``earlier`` holds the earlier seasons (:func:`.earlier_seasons.load`), which only the career and
    opponents blocks of the player files and ``head-to-head.json`` read. ``shots`` holds the season's
    field-goal attempts (:func:`.shots.fetch`), which only ``member/shots/<slug>.json`` reads.
    ``rebuilt`` holds the season's played games from :func:`.playbyplay.fetch`, which only
    ``member/onoff/<slug>.json`` reads. ``domestic`` holds :func:`.domestic.read`'s club reports,
    which only ``domestic.json`` reads; with none, no club's league is read.

    ``photo_file``, ``thumb_file`` and ``crest_file`` are ``None`` here; :mod:`.site_images` fills them in for
    the images it saves. ``say`` gets one line per injury source not read, per name that
    matched no one player, per listed player left off the injury page, and per fantasy head-coach
    row left unused or overruled (:func:`.coaches.build`).
    """
    entries = {entry["code"]: entry for entry in identity_doc["players"]}
    tabled = {row["code"] for row in club_table}
    problems = [
        f"No row in {identity.CLUB_CODES.name}: club {team.code}"
        for team in sorted(state.teams, key=lambda t: t.code)
        if team.code not in tabled
    ]
    problems += [
        f"No entry in {identity.IDENTITY.name}: {code} · {spelling} · {club}"
        for code, spelling, club, _, _ in sorted(_people(state))
        if code not in entries
    ]
    if problems:
        raise Refusal(problems)
    games = sorted(
        (_game(g) for g in state.games),
        key=lambda g: (g["date"] is None, g["date"] or "", g["game_code"]),
    )
    fantasy = _fantasy(state, identity_doc)
    prices = {c: v.price for c, v in fantasy.items()}
    left = left_on(state, now.date())
    players = _players(state, entries, prices, left)
    names = {p["code"]: p["name"] for p in players}
    clubs = _clubs(state, club_table)
    found = injury_readings(state, injuries, left)
    for line in injury_list.messages(found):
        say(line)
    injuries_doc = injury_list.build(found, state.games, names)
    #: Players the merged injury list has as out: lists that recommend players leave them off.
    out = {e["player_code"] for e in injuries_doc["entries"] if e["status"] == "out"}
    difficulty_doc = difficulty.build(games, state.gamelog, players, state.elo, [c["code"] for c in clubs])
    player_difficulty_doc = player_difficulty.build(games, state.gamelog, players, difficulty_doc)
    short_names = {c["code"]: c["short_name"] for c in clubs}
    venues = {f"{g.season}-{g.game_code}": (g.venue_name, g.venue_address) for g in state.games}
    homes = {t.code: t.city for t in state.teams}
    standings_doc = standings.build(state.games, short_names)
    defence_doc = defence_vs_position.build(games, state.gamelog, players, [c["code"] for c in clubs])
    all_players_doc = all_players.build(state.gamelog, players, games, fantasy, injuries_doc, state.team_totals)
    played = all_players.played_games(state.gamelog, players, games)
    #: A problem game is neither played nor missed for a player: its round stays off his charts.
    unsettled = {p.game_code for p in state.box_problems}
    charted_games = [g for g in games if g["game_code"] not in unsettled]
    fantasy_blocks = player_fantasy.build(players, played, charted_games, all_players_doc, fantasy)
    card_blocks = player_cards.build(players, played, all_players_doc, standings_doc)
    percentile_blocks = player_percentiles.build(players, played, all_players_doc)
    record_blocks = player_records.build(players, played, charted_games, all_players_doc)
    history_rounds = fantasy_join.history_rounds()
    price_history = fantasy_join._history()
    next_opponents = {club: fixtures[0]["opponent"] for club, fixtures in difficulty_doc["clubs"].items() if fixtures}
    career_blocks = player_career.build(
        players, state.season, state.gamelog, earlier, short_names, next_opponents, season_label)
    projections_doc = projection_rounds.build(
        projection_rounds.loaded_injuries(state, injuries), now=now, injury_entries=injuries_doc["entries"],
        difficulty_doc=difficulty_doc, player_difficulty_doc=player_difficulty_doc, played=played,
        codes={p["code"] for p in players if p["left_club_on"] is None})
    team_advanced_doc = team_advanced.build([c["code"] for c in clubs], state.games, state.team_totals)
    blocks = {
        code: {
            "fantasy_points": fantasy_blocks[code]["fantasy_points"],
            "price": player_price.block(fantasy.get(code, fantasy_join.FantasyValues()), history_rounds),
            "games": fantasy_blocks[code]["games"],
            **card_blocks[code],
            **percentile_blocks[code],
            **record_blocks[code],
            **career_blocks[code],
        }
        for code in fantasy_blocks
    }
    built_at = _utc(now.replace(microsecond=0))
    press = injury_list.press_downloaded_at(injuries, found)
    return {
        "meta.json": {
            "season": state.season,
            "season_label": season_label(state.season),
            "generated_at": built_at,
        },
        "clubs.json": {"clubs": clubs},
        coaches.FILE: _coaches(state, clubs, games, say),
        "players.json": {"players": players},
        "games.json": {"games": games},
        "status.json": {
            **site_status.build(games, state.gamelog, names),
            **site_status.refresh_fields(
                built_at, None if press is None else _utc(press), games, state.gamelog, history_rounds),
            "prices_as_of": overrides.fantasy().get("fetched"),
        },
        "standings.json": standings_doc,
        "round-cards.json": round_cards.build(games, state.gamelog, names),
        "round-awards.json": round_awards.build(
            games, state.gamelog, names, {c: v.price_log for c, v in fantasy.items()}),
        "round-pages.json": round_pages.build(
            games, state.gamelog, names, {c: v.price_log for c, v in fantasy.items()}),
        "leaders.json": leaders.build(state.gamelog, names, state.season),
        "value-board.json": value_board.build(state.gamelog, prices, names, players, games, out=out),
        "rising-minutes.json": rising_minutes.build(played, players, games, out=out),
        "injuries.json": injuries_doc,
        "injury-page.json": injury_page.build(
            injuries_doc, players, games, state.gamelog, prices, player_difficulty_doc, say=say),
        "all-players.json": all_players_doc,
        "difficulty.json": difficulty_doc,
        "player-difficulty.json": player_difficulty_doc,
        "round-preview.json": round_preview.build(
            games, venues, homes, short_names, difficulty_doc,
            standings=standings_doc, injuries=injuries_doc, players=players,
            done=site_status.with_stats(games, state.gamelog)),
        round_picks.FILE: round_picks.build(
            games, state.gamelog, players, prices, injuries_doc, difficulty_doc, player_difficulty_doc, defence_doc),
        "defence-vs-position.json": defence_doc,
        "club-pages.json": club_pages.build(
            state.teams, state.games, state.coaches, difficulty=difficulty_doc, display_name=display_name,
            players=state.players, played=played, names=names, standings_doc=standings_doc, injuries_doc=injuries_doc),
        "team-ratings.json": team_ratings.build([c["code"] for c in clubs], state.games, state.team_totals),
        "team-advanced.json": team_advanced_doc,
        compare.FILE: compare.build(
            players, played, games, all_players_doc, difficulty_doc, player_difficulty_doc, state.players),
        projection_rounds.FILE: projections_doc,
        game_projections.FILE: game_projections.build(
            games, players, team_advanced_doc, difficulty_doc, projections_doc),
        price_model.FILE: price_radar.add(
            price_model.build(
                season=state.season, history=price_history, identity_doc=identity_doc, lines=state.gamelog,
                positions=overrides.fantasy(), projections_doc=projections_doc, games=state.games,
                clubs={p["code"]: p["club"] for p in players if p["left_club_on"] is None}, say=say),
            history=price_history, played=played, games=games, players=players),
        domestic_file.FILE: domestic_file.build(
            domestic or {}, [c["code"] for c in clubs], state.games,
            {code: sum(line.minutes for line in lines) / len(lines) for code, lines in played.items()}),
        phrase_translation.FILE: {**phrase_translation.EMPTY, "phrases": []},
        "matches.json": match_pages.build(
            [g["id"] for g in games], state.games, difficulty_doc=difficulty_doc, injuries_doc=injuries_doc,
            names=names, display_name=display_name),
        "match-clubs.json": match_clubs.build(
            [c["code"] for c in clubs], state.games, state.gamelog, players, roster=state.players, played=played,
            prices=prices, injuries_doc=injuries_doc),
        "head-to-head.json": head_to_head.build(
            [c["code"] for c in clubs], state.season, state.games, state.gamelog, earlier, state.players, names,
            label=season_label, utc=_utc),
        **player_profile.build(state.players, players, all_players_doc, fantasy, blocks),
        **box_scores.build(state.games, state.gamelog, names, state.team_totals),
        **shot_map.build(players, state.season, shots),
        **onoff_files.build(
            players, state.season, {p.code for p in state.players}, state.games, list(rebuilt), state.gamelog,
            excused=state.excused, now=injury_list.said_now(found, state.games),
            joined={p.code: p.start_date for p in state.players}),
    }


#: The folder of per-player files, all checked by the one schema ``player.schema.json``.
PLAYER_FOLDER = "players/"


def _schema_name(name: str) -> str:
    if name.startswith(PLAYER_FOLDER):
        return "player.schema.json"
    if name.startswith(box_scores.FOLDER):
        return "box-score.schema.json"
    if name.startswith(shot_map.FOLDER):
        return shot_map.SCHEMA
    if name.startswith(onoff_files.FOLDER):
        return onoff_files.SCHEMA
    return name.replace(".json", ".schema.json")


def _schema_problems(files: dict[str, dict]) -> list[str]:
    problems = []
    for name, content in files.items():
        schema = json.loads((SCHEMAS / _schema_name(name)).read_text(encoding="utf-8"))
        errors = Draft202012Validator(schema).iter_errors(content)
        problems += [f"{name} {e.json_path}: {e.message}" for e in sorted(errors, key=lambda e: e.json_path)]
    return problems


def _reference_problems(files: dict[str, dict]) -> list[str]:
    clubs = {club["code"] for club in files["clubs.json"]["clubs"]}
    players, games = files["players.json"]["players"], files["games.json"]["games"]
    problems = [
        f"players.json: player {p['code']} has club {p['club']}, which is not a code in clubs.json"
        for p in players
        if p["club"] not in clubs
    ]
    problems += [
        f"games.json: game {g['id']} has {side} {g[side]}, which is not a code in clubs.json"
        for g in games
        for side in ("home", "away")
        if g[side] not in clubs
    ]
    by_slug: dict[str, list[str]] = defaultdict(list)
    for player in players:
        by_slug[player["slug"]].append(player["code"])
    problems += [
        f"players.json: slug {slug!r} is on players {', '.join(codes)}"
        for slug, codes in sorted(by_slug.items())
        if len(codes) > 1
    ]
    by_id: dict[str, int] = defaultdict(int)
    for game in games:
        by_id[game["id"]] += 1
    problems += [
        f"games.json: id {game_id!r} is on {count} games"
        for game_id, count in sorted(by_id.items())
        if count > 1
    ]
    return problems


def check(files: dict[str, dict]) -> None:
    """Refuse files that break their schema, refer to an unknown club, or repeat a slug or game id."""
    problems = _schema_problems(files)
    if problems:
        raise Refusal(problems)
    problems = _reference_problems(files)
    if problems:
        raise Refusal(problems)


def write(files: dict[str, dict], out: Path) -> None:
    """Write each file into ``out``, creating it; other files there are left alone."""
    out.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        text = json.dumps(content, ensure_ascii=False, indent=1) + "\n"
        (out / name).parent.mkdir(exist_ok=True)
        (out / name).write_text(text, encoding="utf-8")
