"""``member/game-projections.json``: the expected score, margin, possessions and fantasy points of
every unplayed game, for the match page's "Game projection" card.

Our own rules. The total comes from pace and ratings (``team-advanced.json``); the margin is the
win-chance model's (``difficulty.json``), so the projected score never contradicts the win chance
shown on the same page. Fantasy totals add up ``member/projections.json``'s player numbers for the
game, so they agree with the projections page. Every number is rounded to one decimal.
"""

from __future__ import annotations

FILE = "member/game-projections.json"


def _one(value: float | None) -> float | None:
    return None if value is None else round(value, 1) + 0.0  # + 0.0 turns -0.0 into 0.0


def _ratings(advanced_doc: dict) -> dict[str, tuple[float | None, float | None, float | None]]:
    return {
        c["club"]: (c["pace"]["value"], c["off_rating"]["value"], c["def_rating"]["value"])
        for c in advanced_doc["clubs"]
    }


def _scores(home: tuple, away: tuple, margin: float) -> tuple[float | None, float | None, float | None]:
    """Possessions and the two expected scores, unrounded; all ``None`` when a number is missing."""
    if None in home or None in away:
        return None, None, None
    (h_pace, h_off, h_def), (a_pace, a_off, a_def) = home, away
    possessions = (h_pace + a_pace) / 2
    total = possessions * ((h_off + a_def) / 2 + (a_off + h_def) / 2) / 100
    return possessions, (total + margin) / 2, (total - margin) / 2


def _fantasy(club_of: dict[str, str], projections_doc: dict, game: dict) -> tuple[float | None, float | None]:
    if game["round"] not in projections_doc["rounds"]:
        return None, None
    sums: dict[str, list[float]] = {game["home"]: [], game["away"]: []}
    for player in projections_doc["players"]:
        club = club_of.get(player["code"])
        if club not in sums:
            continue
        home = club == game["home"]
        opponent = game["away"] if home else game["home"]
        for entry in player["rounds"]:
            if (entry["round"] == game["round"] and entry["points"] is not None
                    and entry["opponent"] == opponent and entry["home"] is home):
                sums[club].append(entry["points"])
    total = lambda points: _one(sum(points)) if points else None  # noqa: E731
    return total(sums[game["home"]]), total(sums[game["away"]])


def build(games: list[dict], players: list[dict], advanced_doc: dict, difficulty_doc: dict,
          projections_doc: dict) -> dict:
    """The file: one entry per unplayed game of ``games``, in their order.

    ``games`` and ``players`` are rows as ``games.json`` and ``players.json`` hold them; the three
    documents are ``team-advanced.json``, ``difficulty.json`` and ``member/projections.json``.
    """
    ratings = _ratings(advanced_doc)
    club_of = {p["code"]: p["club"] for p in players}
    entries = []
    for game in games:
        if game["played"]:
            continue
        fixture = next(f for f in difficulty_doc["clubs"][game["home"]] if f["game_code"] == game["game_code"])
        margin = fixture["team"]["expected_margin"]
        possessions, home_points, away_points = _scores(ratings[game["home"]], ratings[game["away"]], margin)
        home_fantasy, away_fantasy = _fantasy(club_of, projections_doc, game)
        entries.append({
            "id": game["id"],
            "round": game["round"],
            "possessions": _one(possessions),
            "home_points": _one(home_points),
            "away_points": _one(away_points),
            "margin": _one(margin),
            "home_fantasy": home_fantasy,
            "away_fantasy": away_fantasy,
        })
    return {"games": entries}
