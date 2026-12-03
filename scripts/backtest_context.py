"""Backtest: which game-context factors move a player's points off his own baseline?

Rows: every E2025 regular-season player-game from round 4 on where the player
was in the squad (box-score line, played or not) and has earlier games with
the same club. Each row's baseline uses only rounds before that game, exactly
the base model from backtest_minutes.py (availability "known"):

    expected minutes = recent-weighted minutes (decay 0.7) over his squad games
                       for this club
    rate             = this season's PIR/min pulled toward the position average
                       by 30 imaginary minutes
    baseline points  = expected minutes x rate x 1.05

Residual = actual game points (0 if he did not get on the floor) - baseline.
It is split exactly into two parts, both in points:

    from minutes = (actual minutes - expected minutes) x rate x 1.05
    from rate    = actual points - actual minutes x rate x 1.05

For each factor: mean residual per bucket, its standard error (sd/sqrt(n)),
mean minutes residual, and the two parts. "Effect" = best bucket minus worst
bucket, with its standard error; |effect|/se >= 2 is called "real".

Run:  .venv/bin/python scripts/backtest_context.py --season E2025
"""

from __future__ import annotations

import argparse
import logging
import math
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean, pstdev

sys.path.insert(0, str(Path(__file__).resolve().parent))

from backtest_minutes import weighted  # noqa: E402
from backtest_predictors import (  # noqa: E402
    FOREVER,
    pearson,
    position_map,
    previous_season,
    regular_season,
    rolling_elo,
)

from elfantasy import api, gamelog, ratings  # noqa: E402
from elfantasy.http import get_json  # noqa: E402

DECAY = 0.7
K = 30.0
WIN_BONUS = 1.05
FIRST_ROUND = 4
PICK_THRESHOLD = 1.5


# --- data ----------------------------------------------------------------------

def team_pace(season, games):
    """Possessions per 40 minutes for each (club, game): avg of both sides' estimates."""
    out = {}
    for g in games:
        payload = get_json(gamelog._url(season, g.game_code), ttl=FOREVER)
        poss, minutes = [], None
        for side in ("local", "road"):
            t = (payload.get(side) or {}).get("total") or {}
            if not t:
                break
            poss.append(t.get("fieldGoalsAttemptedTotal", 0) + 0.44 * t.get("freeThrowsAttempted", 0)
                        - t.get("offensiveRebounds", 0) + t.get("turnovers", 0))
            minutes = (t.get("timePlayed") or 2400.0) / 60  # team total is game seconds
        if len(poss) != 2 or not minutes:
            continue
        pace = mean(poss) * 40.0 / minutes
        out[(g.home_code, g.game_code)] = pace
        out[(g.away_code, g.game_code)] = pace
    return out


# --- rows ------------------------------------------------------------------------

def build_rows(games, lines, positions, prev_allowed, home_wp, pace):
    games_by_code = {g.game_code: g for g in games}
    last_round = max(g.round_number for g in games)
    by_player = defaultdict(list)
    for l in sorted(lines, key=lambda l: (l.round_number, l.game_code)):
        by_player[l.player_code].append(l)
    # club -> its games in order
    club_games = defaultdict(list)
    for g in sorted(games, key=lambda g: (g.date, g.game_code)):
        club_games[g.home_code].append(g)
        club_games[g.away_code].append(g)
    squad = defaultdict(set)  # (club, game_code) -> players in the box score
    line_at = {}
    for l in lines:
        squad[(l.team_code, l.game_code)].add(l.player_code)
        line_at[(l.player_code, l.game_code)] = l

    rows = []
    for r in range(FIRST_ROUND, last_round + 1):
        before = [l for l in lines if l.round_number < r]
        pos_pir, pos_min = defaultdict(float), defaultdict(float)
        for l in before:
            p = positions.get(l.player_code)
            if p:
                pos_pir[p] += l.pir
                pos_min[p] += l.minutes
        pos_rate = {p: pos_pir[p] / pos_min[p] for p in pos_min if pos_min[p]}
        allowed_before = gamelog.allowed(before, positions)
        pace_before = defaultdict(list)
        for g in games:
            if g.round_number < r:
                for c in (g.home_code, g.away_code):
                    if (c, g.game_code) in pace:
                        pace_before[c].append(pace[(c, g.game_code)])
        league_pace = mean(v for vs in pace_before.values() for v in vs)

        # Per-club, pre-game player summaries (for teammate absence/return).
        summary = {}  # (code, club) -> dict

        def player_summary(code, club):
            key = (code, club)
            if key not in summary:
                own = [l for l in by_player[code] if l.round_number < r and l.team_code == club]
                if not own:
                    summary[key] = None
                else:
                    summary[key] = {
                        "own": own,
                        "avg_min": mean(l.minutes for l in own),
                        "exp_min": weighted([l.minutes for l in own], DECAY),
                    }
            return summary[key]

        for g in (g for g in games if g.round_number == r):
            margin_home = g.home_score - g.away_score
            for club, opp, home in ((g.home_code, g.away_code, True), (g.away_code, g.home_code, False)):
                prior_club = [x for x in club_games[club] if x.round_number < r]
                prev_game = prior_club[-1] if prior_club else None
                rest_days = (g.date - prev_game.date).total_seconds() / 86400 if prev_game else None
                week = g.date.isocalendar()[:2]
                same_week = [x for x in club_games[club] if x.date.isocalendar()[:2] == week]
                if len(same_week) >= 2:
                    week_slot = "1st of double week" if same_week[0].game_code == g.game_code else "2nd of double week"
                else:
                    week_slot = "single-game week"
                wp = home_wp[g.game_code] if home else 1 - home_wp[g.game_code]
                margin = margin_home if home else -margin_home

                # Same-position teammates who averaged 15+ minutes for this club before r.
                club_players = {l.player_code for l in before if l.team_code == club}
                regulars = {}
                for code in club_players:
                    s = player_summary(code, club)
                    if s and len(s["own"]) >= 2 and s["avg_min"] >= 15 and positions.get(code):
                        # Still with the club: his latest line before r is for this club.
                        latest = [l for l in by_player[code] if l.round_number < r][-1]
                        if latest.team_code == club:
                            regulars[code] = s
                here = squad[(club, g.game_code)]
                prev_squad = squad[(club, prev_game.game_code)] if prev_game else set()
                fresh_out, any_out, returning = defaultdict(int), defaultdict(int), defaultdict(int)
                for code, s in regulars.items():
                    pos = positions[code]
                    if code not in here:
                        comes_back = any(l.team_code == club and l.round_number > r for l in by_player[code])
                        if code in prev_squad:
                            fresh_out[pos] += 1
                            any_out[pos] += 1
                        elif comes_back:
                            any_out[pos] += 1
                    else:
                        missed = 0
                        for x in reversed(prior_club):
                            if code in squad[(club, x.game_code)]:
                                break
                            missed += 1
                        if missed >= 2:
                            returning[pos] += 1

                for code in here:
                    pos = positions.get(code)
                    if not pos or pos not in pos_rate:
                        continue
                    s = player_summary(code, club)
                    if not s:
                        continue
                    own = s["own"]
                    line = line_at[(code, g.game_code)]
                    exp_min = s["exp_min"]
                    tot_min = sum(l.minutes for l in own)
                    tot_pir = sum(l.pir for l in own)
                    rate = (tot_pir + K * pos_rate[pos]) / (tot_min + K)
                    base = exp_min * rate * WIN_BONUS
                    actual = line.game_points if line.played else 0.0
                    resid = actual - base
                    from_min = (line.minutes - exp_min) * rate * WIN_BONUS
                    starter = sum(l.started for l in own) / len(own) >= 0.5
                    opp_all = allowed_before.get(opp, {}).get("All")
                    prev_all = prev_allowed.get(opp, {}).get("All")
                    is_regular_self = code in regulars
                    rows.append({
                        "round": r, "code": code, "club": club, "pos": pos,
                        "base": base, "actual": actual, "resid": resid,
                        "exp_min": exp_min, "min_resid": line.minutes - exp_min,
                        "from_min": from_min, "from_rate": resid - from_min,
                        "starter": starter,
                        "opp_pace": mean(pace_before[opp]) if pace_before[opp] else None,
                        "comb_pace": (mean(pace_before[opp]) + mean(pace_before[club]) - league_pace)
                        if pace_before[opp] and pace_before[club] else None,
                        "game_pace": pace.get((club, g.game_code)),
                        "opp_all": opp_all.pir if opp_all else None,
                        "opp_all_prev": prev_all.pir if prev_all else None,
                        "wp": wp, "margin": margin, "won": line.won,
                        "rest": rest_days, "week_slot": week_slot,
                        "home": home,
                        "trend": own[-1].minutes - exp_min,
                        "last_min": own[-1].minutes,
                        # teammates at his position, himself excluded
                        "mate_fresh_out": fresh_out[pos],
                        "mate_any_out": any_out[pos],
                        "mate_return": returning[pos] - (1 if is_regular_self and _missed_two(code, club, prior_club, squad) else 0),
                    })
    return rows


def _missed_two(code, club, prior_club, squad):
    missed = 0
    for x in reversed(prior_club):
        if code in squad[(club, x.game_code)]:
            break
        missed += 1
    return missed >= 2


# --- reporting -------------------------------------------------------------------

def se(values):
    return pstdev(values) / math.sqrt(len(values)) if len(values) > 1 else float("nan")


SUMMARY = []  # (factor, knowable, best, worst, effect, se, n_best, n_worst, min_effect)


def bucket_table(title, rows, buckets, key_fn, knowable=True, record=True, extra_note=""):
    """buckets: list of (label, predicate on the factor value)."""
    print(f"\n--- {title} {'' if knowable else '[HINDSIGHT]'} {extra_note}")
    print(f"  {'bucket':26} {'n':>5} {'resid':>7} {'±se':>5} {'min.resid':>9} {'±se':>5}"
          f" {'pts:min':>7} {'pts:rate':>8} {'base':>6} {'act/base':>8}")
    stats = []
    for label, pred in buckets:
        sel = [r for r in rows if key_fn(r) is not None and pred(key_fn(r))]
        if not sel:
            print(f"  {label:26} {0:5d}")
            continue
        res = [r["resid"] for r in sel]
        mr = [r["min_resid"] for r in sel]
        row = (label, len(sel), mean(res), se(res), mean(mr), se(mr),
               mean(r["from_min"] for r in sel), mean(r["from_rate"] for r in sel),
               mean(r["base"] for r in sel),
               sum(r["actual"] for r in sel) / sum(r["base"] for r in sel))
        stats.append(row)
        print(f"  {label:26} {row[1]:5d} {row[2]:+7.2f} {row[3]:5.2f} {row[4]:+9.2f} {row[5]:5.2f}"
              f" {row[6]:+7.2f} {row[7]:+8.2f} {row[8]:6.2f} {row[9]:8.3f}")
    if len(stats) >= 2:
        best = max(stats, key=lambda s: s[2])
        worst = min(stats, key=lambda s: s[2])
        eff = best[2] - worst[2]
        eff_se = math.sqrt(best[3] ** 2 + worst[3] ** 2)
        # first vs last bucket (ordered effect), less cherry-picked
        first, last = stats[0], stats[-1]
        ordered = last[2] - first[2]
        ordered_se = math.sqrt(first[3] ** 2 + last[3] ** 2)
        min_eff = last[4] - first[4]
        verdict = "real" if abs(ordered) >= 2 * ordered_se else "noise"
        print(f"  last-vs-first bucket: {ordered:+.2f} ± {ordered_se:.2f} pts ({verdict}),"
              f" minutes {min_eff:+.2f};  best-vs-worst: {eff:+.2f} ± {eff_se:.2f}"
              f" ({best[0]} vs {worst[0]})")
        if record:
            SUMMARY.append((title, knowable, first[0], last[0], ordered, ordered_se,
                            first[1], last[1], min_eff, eff, eff_se))
    return stats


def correlation(label, rows, key):
    have = [r for r in rows if r[key] is not None]
    if len(have) < 3:
        return
    xs = [r[key] for r in have]
    print(f"  corr with residual: {pearson(xs, [r['resid'] for r in have]):+.3f}, with minutes resid:"
          f" {pearson(xs, [r['min_resid'] for r in have]):+.3f}, with rate part:"
          f" {pearson(xs, [r['from_rate'] for r in have]):+.3f}  (n={len(have)})")


def terciles(rows, key):
    vals = sorted(r[key] for r in rows if r[key] is not None)
    a, b = vals[len(vals) // 3], vals[2 * len(vals) // 3]
    return [(f"low (<{a:.1f})", lambda x: x < a), (f"mid", lambda x: a <= x < b),
            (f"high (>={b:.1f})", lambda x: x >= b)]


def ols(X, y):
    """Least squares with plain-Python normal equations; returns (coefs, standard errors)."""
    p = len(X[0])
    xtx = [[sum(row[i] * row[j] for row in X) for j in range(p)] for i in range(p)]
    xty = [sum(row[i] * v for row, v in zip(X, y)) for i in range(p)]
    # invert xtx (Gauss-Jordan)
    a = [r[:] + [1.0 if i == j else 0.0 for j in range(p)] for i, r in enumerate(xtx)]
    for c in range(p):
        piv = max(range(c, p), key=lambda i: abs(a[i][c]))
        a[c], a[piv] = a[piv], a[c]
        d = a[c][c]
        a[c] = [v / d for v in a[c]]
        for i in range(p):
            if i != c:
                f = a[i][c]
                a[i] = [vi - f * vc for vi, vc in zip(a[i], a[c])]
    inv = [r[p:] for r in a]
    beta = [sum(inv[i][j] * xty[j] for j in range(p)) for i in range(p)]
    resid = [v - sum(b * x for b, x in zip(beta, row)) for row, v in zip(X, y)]
    s2 = sum(e * e for e in resid) / (len(y) - p)
    return beta, [math.sqrt(s2 * inv[i][i]) for i in range(p)]


def joint_regression(rows):
    """All pre-game factors together, so overlaps (Elo vs home vs weak opponents) are not double-counted."""
    have = [r for r in rows if r["opp_all_prev"] is not None and r["opp_all"] is not None
            and r["comb_pace"] is not None]
    names = ["intercept", "win prob - 0.5", "home (1/0)", "opp allowed this season (per 10 PIR)",
             "opp allowed last season (per 10 PIR)", "combined pace (per 5 poss)",
             "same-pos regular newly out (1/0)", "minutes trend (per 5 min)"]
    m_a = mean(r["opp_all"] for r in have)
    m_p = mean(r["opp_all_prev"] for r in have)
    m_c = mean(r["comb_pace"] for r in have)

    def feats(r):
        return [1.0, r["wp"] - 0.5, 1.0 if r["home"] else 0.0, (r["opp_all"] - m_a) / 10,
                (r["opp_all_prev"] - m_p) / 10, (r["comb_pace"] - m_c) / 5,
                1.0 if r["mate_fresh_out"] else 0.0, r["trend"] / 5]

    X = [feats(r) for r in have]
    print(f"\n=== Joint regression of the points residual on all pre-game factors (n={len(have)},"
          " rows with last-season opponent data) ===")
    for target, label in (("resid", "points residual"), ("min_resid", "minutes residual")):
        beta, ses = ols(X, [r[target] for r in have])
        print(f"  target: {label}")
        for n_, b, e in zip(names, beta, ses):
            flag = "real" if abs(b) >= 2 * e else "noise"
            print(f"    {n_:42} {b:+7.3f} ± {e:5.3f}  ({flag})")
    # Same, as a multiplier: residual / baseline, regulars only (baseline >= 5 points).
    big = [r for r in have if r["base"] >= 5]
    beta, ses = ols([feats(r) for r in big], [r["resid"] / r["base"] for r in big])
    print(f"  target: residual as a share of baseline (baseline >= 5 pts, n={len(big)})")
    for n_, b, e in zip(names, beta, ses):
        flag = "real" if abs(b) >= 2 * e else "noise"
        print(f"    {n_:42} {b:+7.3f} ± {e:5.3f}  ({flag})")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--season", default="E2025")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)

    season, prev = args.season, previous_season(args.season)
    games, lines = regular_season(season)
    positions = position_map(season, prev)
    _, prev_lines = regular_season(prev)
    prev_allowed = gamelog.allowed(prev_lines, position_map(prev, season))
    prev_games_all = [g for g in api.get_games(prev) if g.played]
    start_elo = ratings.carry_over(ratings.fit_elo(prev_games_all))
    home_wp = rolling_elo(games, start_elo)
    pace = team_pace(season, games)

    rows = build_rows(games, lines, positions, prev_allowed, home_wp, pace)
    all_res = [r["resid"] for r in rows]
    print(f"Season {season}: {len(games)} RS games, rounds {FIRST_ROUND}-{max(g.round_number for g in games)}; "
          f"{len(rows)} player-games (in squad, with earlier games for the club)")
    print(f"Residual (actual - baseline): mean {mean(all_res):+.2f}, sd {pstdev(all_res):.2f};"
          f" mean baseline {mean(r['base'] for r in rows):.2f}, mean actual {mean(r['actual'] for r in rows):.2f}")
    print(f"Minutes residual: mean {mean(r['min_resid'] for r in rows):+.2f}, sd {pstdev(r['min_resid'] for r in rows):.2f}")
    print("Columns: resid = mean points residual; min.resid = mean (actual - expected) minutes;"
          " pts:min / pts:rate = residual split into the part from minutes and the part from PIR per minute.")
    regs = [r for r in rows if r["exp_min"] >= 15]
    print(f"'Regulars' below = expected minutes >= 15 ({len(regs)} rows).")

    # 1. pace
    print("\n=== 1. Pace (possessions per 40 min, this season, games before the round) ===")
    print(f"  league pace mean {mean(set(pace.values())):.1f}, sd {pstdev(list(pace.values())):.1f} (per game)")
    bucket_table("1a Opponent pace (terciles)", rows, terciles(rows, "opp_pace"), lambda r: r["opp_pace"])
    correlation("", rows, "opp_pace")
    bucket_table("1b Combined expected pace (terciles)", rows, terciles(rows, "comb_pace"), lambda r: r["comb_pace"])
    correlation("", rows, "comb_pace")
    bucket_table("1b' Combined pace, regulars only", regs, terciles(regs, "comb_pace"), lambda r: r["comb_pace"], record=False)
    bucket_table("1c Actual game pace (terciles)", rows, terciles(rows, "game_pace"), lambda r: r["game_pace"], knowable=False)
    correlation("", rows, "game_pace")
    have = [r for r in rows if r["comb_pace"] is not None]
    print(f"  pre-game combined pace vs actual game pace, per row: pearson "
          f"{pearson([r['comb_pace'] for r in have], [r['game_pace'] for r in have]):+.3f}")

    # 2. opponent total PIR allowed
    print("\n=== 2. Opponent PIR allowed per game, all positions ===")
    bucket_table("2a Opp PIR allowed, this season so far (terciles)", rows, terciles(rows, "opp_all"), lambda r: r["opp_all"])
    correlation("", rows, "opp_all")
    bucket_table("2b Opp PIR allowed, last season (terciles)", rows, terciles(rows, "opp_all_prev"), lambda r: r["opp_all_prev"])
    correlation("", rows, "opp_all_prev")

    # 3. Elo
    print("\n=== 3. Pre-game Elo win probability (own club) ===")
    wp_b = [("heavy underdog <25%", lambda x: x < 0.25), ("underdog 25-40%", lambda x: 0.25 <= x < 0.40),
            ("coin-flip 40-60%", lambda x: 0.40 <= x <= 0.60), ("favourite 60-75%", lambda x: 0.60 < x <= 0.75),
            ("heavy favourite >75%", lambda x: x > 0.75)]
    bucket_table("3a Win probability, everyone", rows, wp_b, lambda r: r["wp"])
    correlation("", rows, "wp")
    bucket_table("3b Win probability, starters", [r for r in rows if r["starter"]], wp_b, lambda r: r["wp"])
    bucket_table("3c Win probability, bench", [r for r in rows if not r["starter"]], wp_b, lambda r: r["wp"])
    fav = [("not heavy fav (<=75%)", lambda x: x <= 0.75), ("heavy favourite >75%", lambda x: x > 0.75)]
    bucket_table("3d Starters: heavy favourite vs rest", [r for r in rows if r["starter"]], fav, lambda r: r["wp"])
    bucket_table("3e Bench: heavy favourite vs rest", [r for r in rows if not r["starter"]], fav, lambda r: r["wp"])
    mg = [("close 0-10", lambda x: abs(x) <= 10), ("11-20", lambda x: 11 <= abs(x) <= 20), ("blowout 21+", lambda x: abs(x) >= 21)]
    bucket_table("3f Final margin, starters", [r for r in rows if r["starter"]], mg, lambda r: r["margin"], knowable=False)
    bucket_table("3g Final margin, bench", [r for r in rows if not r["starter"]], mg, lambda r: r["margin"], knowable=False)
    bucket_table("3h Won vs lost", rows, [("lost", lambda x: not x), ("won", lambda x: x)], lambda r: r["won"], knowable=False)

    # 4. rest
    print("\n=== 4. Rest and schedule ===")
    rest_b = [("<=2.5 days", lambda x: x <= 2.5), ("3+ days", lambda x: x > 2.5)]
    bucket_table("4a Days since club's last game, everyone", rows, rest_b, lambda r: r["rest"])
    bucket_table("4b Days since last game, exp. minutes >= 25", [r for r in rows if r["exp_min"] >= 25], rest_b, lambda r: r["rest"])
    slot_b = [("single-game week", lambda x: x == "single-game week"), ("1st of double week", lambda x: x == "1st of double week"),
              ("2nd of double week", lambda x: x == "2nd of double week")]
    bucket_table("4c Week slot, everyone", rows, slot_b, lambda r: r["week_slot"])
    bucket_table("4d Week slot, exp. minutes >= 25", [r for r in rows if r["exp_min"] >= 25], slot_b, lambda r: r["week_slot"])

    # 5. home
    print("\n=== 5. Home vs away ===")
    bucket_table("5 Away vs home", rows, [("away", lambda x: not x), ("home", lambda x: x)], lambda r: r["home"])

    # 6. minutes trend
    print("\n=== 6. Minutes trend: last game minutes minus recent-weighted average ===")
    tr = [("falling (<-4 min)", lambda x: x < -4), ("flat (-4..+4)", lambda x: -4 <= x <= 4), ("rising (>+4 min)", lambda x: x > 4)]
    bucket_table("6a Minutes trend, everyone", rows, tr, lambda r: r["trend"])
    correlation("", rows, "trend")
    bucket_table("6b Minutes trend, regulars", regs, tr, lambda r: r["trend"], record=False)

    # 7. teammates
    print("\n=== 7. Same-position teammate (15+ min average) absence / return ===")
    yn = [("none", lambda x: x == 0), ("1+", lambda x: x >= 1)]
    bucket_table("7a Teammate newly out (was in squad last game)", rows, yn, lambda r: r["mate_fresh_out"])
    bucket_table("7b Teammate out, fresh or ongoing (ongoing = returns later)", rows, yn, lambda r: r["mate_any_out"])
    bucket_table("7c Teammate newly out, remaining regulars", regs, yn, lambda r: r["mate_fresh_out"], record=False)
    bucket_table("7d Teammate newly out, remaining bench (not starters)", [r for r in rows if not r["starter"]], yn,
                 lambda r: r["mate_fresh_out"], record=False)
    bucket_table("7e Teammate returns after missing 2+ games", rows, yn, lambda r: r["mate_return"])

    joint_regression(rows)

    # summary
    print("\n=== Summary: last-vs-first bucket, points per game (|effect| >= 2 se = real; >= "
          f"{PICK_THRESHOLD} pts = could change a pick) ===")
    for knowable in (True, False):
        print(f"\n  {'PRE-GAME KNOWABLE' if knowable else 'HINDSIGHT ONLY'}")
        print(f"  {'factor':58} {'effect':>7} {'±se':>5} {'n first':>7} {'n last':>6} {'min':>6}  verdict")
        rows_s = sorted((s for s in SUMMARY if s[1] == knowable), key=lambda s: -abs(s[4]))
        for s in rows_s:
            real = abs(s[4]) >= 2 * s[5]
            usable = real and abs(s[4]) >= PICK_THRESHOLD
            verdict = ("real, pick-changing" if usable else "real, small" if real else "noise")
            print(f"  {s[0][:58]:58} {s[4]:+7.2f} {s[5]:5.2f} {s[6]:7d} {s[7]:6d} {s[8]:+6.2f}  {verdict}"
                  f"   [{s[2]} -> {s[3]}]")


if __name__ == "__main__":
    main()
