"""Backtest: early in a season, which information predicted later fantasy points?

For each cutoff N (rounds 1..N seen), build per-player predictors using only
what was known after round N, then compare them with what each player scored
in (a) the next five rounds and (b) the rest of the regular season.

Fantasy game points = PIR, plus 10% of |PIR| in a win. A club game the player
missed counts as 0. Players are those with at least one box-score line
(played or dressed) in rounds 1..N.

The second half looks at single games in the future window: after removing
each player's own average, how much do the opponent's "PIR allowed to the
position", home/away and the win chance move a game's points?

Run:  .venv/bin/python scripts/backtest_predictors.py --season E2025 --cutoffs 2 3 4
"""

from __future__ import annotations

import argparse
import logging
import math
from collections import defaultdict
from statistics import mean, pstdev

from elfantasy import api, config, fantasy, gamelog, ratings
from elfantasy.models import PlayerStats

FOREVER = 10**9  # finished seasons do not change; keep the cache
POSITIONS = ("Guard", "Forward", "Center")


# --- small statistics helpers ------------------------------------------------

def pearson(xs, ys):
    if len(xs) < 3:
        return float("nan")
    mx, my = mean(xs), mean(ys)
    sx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    sy = math.sqrt(sum((y - my) ** 2 for y in ys))
    if sx == 0 or sy == 0:
        return float("nan")
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (sx * sy)


def ranks(values):
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out


def spearman(xs, ys):
    return pearson(ranks(xs), ranks(ys))


def slope(xs, ys):
    mx, my = mean(xs), mean(ys)
    var = sum((x - mx) ** 2 for x in xs)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / var if var else float("nan")


def fmt(value, width=7, digits=2):
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return "-".rjust(width)
    return f"{value:{width}.{digits}f}"


# --- data --------------------------------------------------------------------

def previous_season(season: str) -> str:
    return f"{season[0]}{int(season[1:]) - 1}"


def regular_season(season: str):
    games = [g for g in api.get_games(season) if g.phase == "RS" and g.played]
    return games, gamelog.fetch(season, games, ttl=FOREVER)


def last_season_stats(season: str) -> dict[str, PlayerStats]:
    """One row per player; a mid-season mover keeps his longest stint."""
    out: dict[str, PlayerStats] = {}
    for row in api.get_player_stats(season):
        if row.games_played and (
            row.player_code not in out or row.games_played > out[row.player_code].games_played
        ):
            out[row.player_code] = row
    return out


def position_map(*seasons: str) -> dict[str, str]:
    """League-listed position; the earlier seasons fill gaps in the later ones."""
    out: dict[str, str] = {}
    for season in seasons:
        for player in api.get_players(season):
            if player.position in POSITIONS:
                out.setdefault(player.code, player.position)
    return out


def club_game_by_round(games) -> dict[tuple[str, int], object]:
    out = {}
    for g in games:
        out[(g.home_code, g.round_number)] = g
        out[(g.away_code, g.round_number)] = g
    return out


def leave_one_out_allowed(lines, positions):
    """Hindsight PIR allowed per (club, position), minus the game being scored."""
    per_game = defaultdict(float)  # (club, position, game) -> PIR conceded
    club_games = defaultdict(set)
    for line in lines:
        club_games[line.opponent].add(line.game_code)
        position = positions.get(line.player_code)
        if position:
            per_game[(line.opponent, position, line.game_code)] += line.pir
    totals = {
        (club, pos): sum(per_game.get((club, pos, g), 0.0) for g in played)
        for club, played in club_games.items() for pos in POSITIONS
    }

    def value(club, position, game_code):
        n = len(club_games.get(club, ()))
        if n < 2 or (club, position) not in totals:
            return None
        return (totals[(club, position)] - per_game.get((club, position, game_code), 0.0)) / (n - 1)

    return value


def rolling_elo(games, start):
    """Pre-game home win probability for every game, Elo updated game by game."""
    current = dict(start)
    out = {}
    for g in sorted(games, key=lambda g: (g.date is None, g.date, g.game_code)):
        out[g.game_code] = ratings.win_probability(current, g.home_code, g.away_code)
        current = ratings.fit_elo([g], initial=current)
    return out


# --- per-player build ----------------------------------------------------------

def build_players(n, lines, games, prior, positions, elo_n, last_round):
    """Predictors (known after round n) and targets (what happened next)."""
    by_round = club_game_by_round(games)
    own = defaultdict(dict)  # player -> round -> Line
    for line in lines:
        own[line.player_code][line.round_number] = line

    players = {}
    late = []  # players with no line by round n who appear later
    for code, rounds in own.items():
        seen = {r: l for r, l in rounds.items() if r <= n}
        if not seen:
            late.append(code)
            continue
        first = min(seen)
        team_now = seen[max(seen)].team_code

        # Rounds 1..n, from his first appearance, misses as 0.
        past_club = [r for r in range(first, n + 1)
                     if (seen[r].team_code if r in seen else team_now, r) in by_round]
        played = [seen[r] for r in past_club if r in seen and seen[r].played]
        club_games = len(past_club)
        minutes_total = sum(l.minutes for l in played)

        p = {"code": code, "name": seen[max(seen)].player_name, "team": team_now,
             "position": positions.get(code), "club_games": club_games,
             "played_n": len(played)}
        p["cur_played_gp"] = mean(l.game_points for l in played) if played else None
        p["cur_all_gp"] = sum(l.game_points for l in played) / club_games if club_games else None
        p["cur_min"] = minutes_total / club_games if club_games else None
        p["start_share"] = sum(l.started for l in played) / club_games if club_games else None
        last = seen.get(n)
        p["last_gp"] = last.game_points if last and last.played else 0.0
        p["last_min"] = last.minutes if last and last.played else 0.0

        stats = prior.get(code)
        p["ls_pir"] = stats.pir if stats else None
        p["ls_gp"] = stats.pir * 1.05 if stats else None

        # The repo's own projection: shrunk rate x shrunk minutes.
        current = None
        if played:
            current = PlayerStats(code, p["name"], team_now, "", games_played=len(played),
                                  minutes=minutes_total / len(played),
                                  pir=mean(l.pir for l in played))
        rate = fantasy.project_rate(stats, current=current)
        mins = fantasy.project_minutes(stats, None, current=current, club_games=club_games)
        p["blend_rate_x_min"] = rate * mins * 1.05

        # Simple game-points shrinkage toward last season.
        if p["ls_gp"] is None:
            p["blend_simple"] = p["cur_all_gp"]
        else:
            w = minutes_total / (minutes_total + config.RATE_PRIOR_MINUTES)
            p["blend_simple"] = w * p["cur_all_gp"] + (1 - w) * p["ls_gp"]

        # Future windows: one club game per round, misses as 0.
        for label, end in (("next5", n + 5), ("rest", last_round)):
            team = team_now
            pts, played_pts, probs = [], [], []
            for r in range(n + 1, end + 1):
                line = rounds.get(r)
                if line:
                    team = line.team_code
                game = by_round.get((team, r))
                if game is None:
                    continue
                gp = line.game_points if line and line.played and line.team_code == team else 0.0
                pts.append(gp)
                if line and line.played:
                    played_pts.append(gp)
                probs.append(ratings.win_probability(elo_n, game.home_code, game.away_code,
                                                     for_team=team))
            p[f"y_{label}"] = mean(pts) if pts else None
            p[f"y_{label}_played"] = mean(played_pts) if played_pts else None
            p[f"elo_wp_{label}"] = mean(probs) if probs else None
            p[f"blend_x_win_{label}"] = (
                p["blend_rate_x_min"] * fantasy.win_factor(p[f"elo_wp_{label}"])
                if probs else None)
        players[code] = p
    return players, late


PREDICTORS = [
    # key, label, on the points scale (MAE makes sense)
    ("ls_pir", "Last season PIR/game", False),
    ("ls_gp", "Last season PIR x1.05", True),
    ("cur_played_gp", "Rds 1..N pts, played only", True),
    ("cur_all_gp", "Rds 1..N pts, misses=0", True),
    ("cur_min", "Rds 1..N minutes/club game", False),
    ("start_share", "Rds 1..N share started", False),
    ("last_gp", "Round N pts", True),
    ("last_min", "Round N minutes", False),
    ("blend_simple", "Blend pts (w=min/(min+100))", True),
    ("blend_rate_x_min", "Repo model: rate x minutes", True),
    ("elo_wp", "Club Elo win prob (future)", False),
    ("blend_x_win", "Repo model x win factor", True),
]


def value(p, key, window):
    if key in ("elo_wp", "blend_x_win"):
        return p.get(f"{key}_{window}")
    return p.get(key)


def player_tables(players, n):
    pool = list(players.values())
    for window, title in (("next5", f"rounds {n + 1}-{n + 5}"), ("rest", f"rounds {n + 1}-end")):
        target = f"y_{window}"
        rows = [p for p in pool if p[target] is not None]
        ys_all = [p[target] for p in rows]
        print(f"\n  Target: avg game points per club game, {title}  "
              f"(players {len(rows)}, mean {mean(ys_all):.2f})")
        print("  " + "predictor".ljust(30) + "      n  pears  spear    MAE"
              " | played-only: n  pears  spear | regulars*: n  spear")
        for key, label, scale in PREDICTORS:
            have = [p for p in rows if value(p, key, window) is not None]
            xs = [value(p, key, window) for p in have]
            ys = [p[target] for p in have]
            mae = mean(abs(x - y) for x, y in zip(xs, ys)) if scale and have else None
            po = [p for p in have if p[f"{target}_played"] is not None]
            pxs = [value(p, key, window) for p in po]
            pys = [p[f"{target}_played"] for p in po]
            reg = [p for p in have if p["cur_played_gp"] is not None
                   and p["played_n"] and p["cur_min"] * p["club_games"] / p["played_n"] >= 15]
            print("  " + label.ljust(30) + f"{len(have):7d}" + fmt(pearson(xs, ys))
                  + fmt(spearman(xs, ys)) + fmt(mae)
                  + f" | {len(po):13d}" + fmt(pearson(pxs, pys)) + fmt(spearman(pxs, pys))
                  + f" | {len(reg):11d}"
                  + fmt(spearman([value(p, key, window) for p in reg], [p[target] for p in reg])))

        # Common subset: everyone with last-season stats and a played game so far.
        common = [p for p in rows if p["ls_pir"] is not None and p["cur_played_gp"] is not None
                  and p["elo_wp_" + window] is not None]
        print(f"\n  Same, on the common subset with every predictor defined "
              f"(n={len(common)}): spearman / pearson")
        for key, label, _ in PREDICTORS:
            xs = [value(p, key, window) for p in common]
            ys = [p[target] for p in common]
            print("    " + label.ljust(30) + fmt(spearman(xs, ys)) + fmt(pearson(xs, ys)))

        # Ranking test.
        print(f"\n  Top-20 test ({title}): avg future pts of the top 20 by each predictor "
              "(and of the top 8 per position)")
        print("  " + "predictor".ljust(30) + "  top20    G8    F8    C8")
        def top(selection, key, k):
            have = [p for p in selection if value(p, key, window) is not None]
            best = sorted(have, key=lambda p: value(p, key, window), reverse=True)[:k]
            return mean(p[target] for p in best) if best else None
        for key, label, _ in [(target, "(hindsight: actual best)", True)] + PREDICTORS:
            cells = [top(rows, key, 20)] + [
                top([p for p in rows if p["position"] == pos], key, 8) for pos in POSITIONS]
            print("  " + label.ljust(30) + "".join(fmt(c, 7) for c in cells))
        print("  " + "(everyone in the pool)".ljust(30) + fmt(mean(ys_all), 7))


# --- per-game (opponent, venue, win) ------------------------------------------

def game_tables(n, lines, games, positions, prev_allowed, elo_n, pregame_home_wp, last_round):
    allowed_n = gamelog.allowed([l for l in lines if l.round_number <= n], positions)
    allowed_full = gamelog.allowed(lines, positions)
    loo = leave_one_out_allowed(lines, positions)
    games_by_code = {g.game_code: g for g in games}

    for window, end, title in (("next5", n + 5, f"rounds {n + 1}-{n + 5}"),
                               ("rest", last_round, f"rounds {n + 1}-end")):
        future = [l for l in lines if n < l.round_number <= end and l.played
                  and positions.get(l.player_code)]
        by_player = defaultdict(list)
        for l in future:
            by_player[l.player_code].append(l)
        rows = []
        for code, own in by_player.items():
            if len(own) < 2:
                continue
            avg = mean(l.game_points for l in own)
            for l in own:
                g = games_by_code[l.game_code]
                pos = positions[code]
                prev = prev_allowed.get(l.opponent, {}).get(pos)
                home_wp = pregame_home_wp[l.game_code]
                rows.append({
                    "resid": l.game_points - avg,
                    "pir_resid": l.pir - mean(x.pir for x in own),
                    "minutes": l.minutes,
                    "opp_n": allowed_n.get(l.opponent, {}).get(pos).pir
                    if l.opponent in allowed_n else None,
                    "opp_prev": prev.pir if prev else None,
                    "opp_full": allowed_full[l.opponent][pos].pir,
                    "opp_loo": loo(l.opponent, pos, l.game_code),
                    "home": 1.0 if l.home else 0.0,
                    "won": 1.0 if l.won else 0.0,
                    "wp_cutoff": ratings.win_probability(elo_n, g.home_code, g.away_code,
                                                         for_team=l.team_code),
                    "wp_pregame": home_wp if l.home else 1 - home_wp,
                })
        sd = pstdev(r["resid"] for r in rows)
        print(f"\n  Player-games, {title}: {len(rows)} played games by "
              f"{len({c for c in by_player if len(by_player[c]) >= 2})} players "
              f"(>=2 games). Residual = game pts minus own window avg; sd {sd:.2f}")
        print("  " + "factor".ljust(42) + "     n  pears   r^2%  slope  | resid by group")
        for key, label in (
            ("opp_n", f"Opp PIR allowed to pos, rounds 1..{n}"),
            ("opp_prev", "Opp PIR allowed to pos, last season"),
            ("opp_full", "Opp PIR allowed to pos, full season*"),
            ("opp_loo", "Opp allowed, full season, excl. this game"),
            ("home", "Home (1) vs away (0)"),
            ("won", "Won (1) vs lost (0)  [hindsight]"),
            ("wp_cutoff", f"Win prob, Elo as of round {n}"),
            ("wp_pregame", "Win prob, Elo updated to the game"),
        ):
            have = [r for r in rows if r[key] is not None]
            xs = [r[key] for r in have]
            ys = [r["resid"] for r in have]
            r_ = pearson(xs, ys)
            if key in ("home", "won"):
                hi = [r["resid"] for r in have if r[key] == 1.0]
                lo = [r["resid"] for r in have if r[key] == 0.0]
                groups = f"yes {mean(hi):+.2f} / no {mean(lo):+.2f}"
            elif key.startswith("wp"):
                cuts = [("<35%", lambda x: x < 0.35), ("35-65%", lambda x: 0.35 <= x <= 0.65),
                        (">65%", lambda x: x > 0.65)]
                groups = "  ".join(
                    f"{name} {mean([r['resid'] for r in have if f(r[key])]):+.2f}"
                    for name, f in cuts if any(f(r[key]) for r in have))
            else:
                # Five most / least generous opponents for that position.
                srt = sorted(have, key=lambda r: r[key])
                fifth = max(1, len(srt) // 4)
                groups = (f"softest 25% {mean(r['resid'] for r in srt[-fifth:]):+.2f} / "
                          f"toughest 25% {mean(r['resid'] for r in srt[:fifth]):+.2f}")
            print("  " + label.ljust(42) + f"{len(have):6d}" + fmt(r_) + fmt(100 * r_ * r_, 7, 1)
                  + fmt(slope(xs, ys), 7, 3) + "  | " + groups)
        print("  (* full season includes the game being scored; the 'excl.' line removes it)")
        # Does the early signal agree with hindsight at all?
        both = [r for r in rows if r["opp_n"] is not None and r["opp_loo"] is not None]
        print(f"  Agreement of rounds-1..{n} 'allowed' with full-season 'allowed' "
              f"(per game row): pearson {pearson([r['opp_n'] for r in both], [r['opp_loo'] for r in both]):.2f}")


def club_level_agreement(n, lines, positions, prev_allowed):
    early = gamelog.allowed([l for l in lines if l.round_number <= n], positions)
    late = gamelog.allowed([l for l in lines if l.round_number > n], positions)
    print(f"\n  Club x position 'allowed' ({len(early)} clubs): does rounds 1..{n} match "
          f"rounds {n + 1}-end?")
    for pos in POSITIONS + ("All",):
        clubs = [c for c in early if c in late]
        a = [early[c][pos].pir for c in clubs]
        b = [late[c][pos].pir for c in clubs]
        prev = [c for c in clubs if c in prev_allowed]
        pa = [prev_allowed[c][pos].pir for c in prev]
        pb = [late[c][pos].pir for c in prev]
        print(f"    {pos:8s} early vs later: pearson {pearson(a, b):+.2f} spearman {spearman(a, b):+.2f}"
              f"   | last season vs later ({len(prev)} clubs): pearson {pearson(pa, pb):+.2f}"
              f"   | later spread sd {pstdev(b):.2f} PIR/game")


# --- main --------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--season", default="E2025")
    parser.add_argument("--cutoffs", type=int, nargs="+", default=[2, 3, 4])
    parser.add_argument("--skip-prev-boxscores", action="store_true",
                        help="do not fetch last season's box scores (predictor 9)")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)

    season, prev = args.season, previous_season(args.season)
    games, lines = regular_season(season)
    last_round = max(g.round_number for g in games)
    positions = position_map(season, prev)
    prior = last_season_stats(prev)
    prev_games_all = [g for g in api.get_games(prev) if g.played]
    start_elo = ratings.carry_over(ratings.fit_elo(prev_games_all))
    pregame_home_wp = rolling_elo(games, start_elo)

    prev_allowed = {}
    if not args.skip_prev_boxscores:
        prev_rs, prev_lines = regular_season(prev)
        prev_allowed = gamelog.allowed(prev_lines, position_map(prev, season))
        print(f"Last season ({prev}) box scores: {len({l.game_code for l in prev_lines})} "
              f"regular-season games, {len(prev_allowed)} clubs")

    in_box = {l.player_code for l in lines}
    print(f"Season {season}: {len(games)} regular-season games, rounds 1-{last_round}, "
          f"{len(lines)} box-score lines, {len(in_box)} players")
    print(f"Positions known (league list, {season} then {prev}): "
          f"{sum(1 for c in in_box if c in positions)} of {len(in_box)} players")

    for n in args.cutoffs:
        cutoff_games = [g for g in games if g.round_number <= n]
        elo_n = ratings.fit_elo(cutoff_games, initial=start_elo)
        players, late = build_players(n, lines, games, prior, positions, elo_n, last_round)
        print("\n" + "=" * 100)
        print(f"CUTOFF: after round {n}")
        print("=" * 100)
        with_prior = sum(1 for p in players.values() if p["ls_pir"] is not None)
        no_play = sum(1 for p in players.values() if p["cur_played_gp"] is None)
        print(f"  Pool: {len(players)} players in a box score by round {n}; "
              f"{with_prior} ({100 * with_prior / len(players):.0f}%) have {prev} stats; "
              f"{no_play} dressed but never played (no played-only average).")
        later = [l for l in lines if l.played and l.round_number > n]
        late_set = set(late)
        share = sum(l.game_points for l in later if l.player_code in late_set) / sum(
            l.game_points for l in later)
        print(f"  Left out: {len(late)} players with no box-score line by round {n} who appear "
              f"later (late signings / long injuries); they scored {100 * share:.1f}% "
              f"of all game points after round {n}.")
        player_tables(players, n)
        print("\n  * regulars = averaged >= 15 minutes in the games they played so far")
        print("\n  --- Single games: opponent, venue, result ---")
        game_tables(n, lines, games, positions, prev_allowed, elo_n, pregame_home_wp, last_round)
        club_level_agreement(n, lines, positions, prev_allowed)


if __name__ == "__main__":
    main()
