"""Backtest: how should next game's points be predicted from this season alone?

Each round r is predicted from rounds 1..r-1 only, one game ahead, and the
prediction is scored against what the player actually got (a missed game is
0). Predicted points = expected minutes x PIR per minute x 1.05 (the average
win bonus).

What is compared:

- Minutes: plain average of the games the player was in the squad for, or
  recent games weighted more (each older game counts ``decay`` times the next),
  or the last game alone. A game the player was left out of the squad
  entirely is treated as an absence (usually injury) and not averaged in; a
  game in the squad without playing counts as 0 minutes.
- Rate (PIR per minute): this season's own, pulled toward this season's
  average for the position by ``k`` imaginary minutes, so two games of a
  hot streak do not count as skill. Or last season's blended in, as the repo
  model does today, for comparison.
- Availability:
    none     — nobody is known to be out; expected minutes are scaled by how
               often the player has been in the squad.
    known    — the injury report is perfect: players missing from the target
               game's squad score 0, everyone else is in.
    shifted  — as ``known``, and each club's minutes at a position are shared
               out among the players actually available, so a teammate's
               absence raises the others' minutes and a return lowers them.

Run:  .venv/bin/python scripts/backtest_minutes.py --season E2025
"""

from __future__ import annotations

import argparse
import logging
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from backtest_predictors import (  # noqa: E402
    last_season_stats,
    pearson,
    position_map,
    previous_season,
    regular_season,
    spearman,
)

POSITIONS = ("Guard", "Forward", "Center")
MAX_MINUTES = 38.0
WIN_BONUS = 1.05


def history_by_player(lines):
    """Per player: [(round, club, line)] in round order (squad appearances only)."""
    out = defaultdict(list)
    for line in sorted(lines, key=lambda l: l.round_number):
        out[line.player_code].append(line)
    return out


def weighted(values, decay):
    """Average with the newest value weighted 1, the one before ``decay``, ..."""
    if not values:
        return None
    if decay == "last":
        return values[-1]
    weights = [decay ** (len(values) - 1 - i) for i in range(len(values))]
    return sum(w * v for w, v in zip(weights, values)) / sum(weights)


def predict_round(r, games, lines_before, target_lines, positions, prior, variant):
    """Predicted points for every player of every club playing in round ``r``."""
    decay, k, rate_basis, availability = variant
    hist = history_by_player(lines_before)
    # This season's position averages (rate), rounds before r.
    pos_pir = defaultdict(float)
    pos_min = defaultdict(float)
    for line in lines_before:
        pos = positions.get(line.player_code)
        if pos:
            pos_pir[pos] += line.pir
            pos_min[pos] += line.minutes
    pos_rate = {p: pos_pir[p] / pos_min[p] for p in pos_min if pos_min[p]}

    # Club games played before r, per club.
    club_games = defaultdict(list)
    for g in games:
        if g.round_number < r:
            club_games[g.home_code].append(g.round_number)
            club_games[g.away_code].append(g.round_number)

    in_target = {(l.player_code, l.team_code) for l in target_lines}
    out = {}
    for g in (g for g in games if g.round_number == r):
        for club in (g.home_code, g.away_code):
            roster = [
                code for code, own in hist.items()
                if own[-1].team_code == club and positions.get(code)
            ]
            rows = {}
            for code in roster:
                own = [l for l in hist[code] if l.team_code == club]
                if not own:
                    continue
                minutes = weighted([l.minutes for l in own], decay)
                if minutes is None:
                    continue
                pos = positions[code]
                total_min = sum(l.minutes for l in own)
                total_pir = sum(l.pir for l in own)
                base = pos_rate.get(pos, 0.5)
                if rate_basis == "season":
                    rate = (total_pir + k * base) / (total_min + k)
                else:  # last season blended in, as the repo model does
                    last = prior.get(code)
                    prior_rate = last.pir_per_minute if last and last.minutes else base
                    w = total_min / (total_min + 100.0)
                    rate = w * (total_pir / total_min if total_min else prior_rate) + (1 - w) * prior_rate
                    if rate_basis == "prior-minutes" and last and last.minutes:
                        gp = len(own)
                        mw = gp / (gp + 2.0)
                        minutes = mw * minutes + (1 - mw) * last.minutes
                since_first = [rnd for rnd in club_games[club] if rnd >= own[0].round_number]
                dressed_share = min(1.0, len(own) / max(1, len(since_first)))
                rows[code] = [minutes, rate, pos, dressed_share]

            if availability == "none":
                for code, (m, rate, pos, share) in rows.items():
                    out[code] = (m * share * rate * WIN_BONUS, club)
                continue

            available = {c: v for c, v in rows.items() if (c, club) in in_target}
            for code in rows:
                if code not in available:
                    out[code] = (0.0, club)
            if availability == "known":
                for code, (m, rate, pos, share) in available.items():
                    out[code] = (m * rate * WIN_BONUS, club)
                continue

            # shifted: share each position's usual minutes among who is there.
            usual = defaultdict(float)
            n_games = max(1, len(club_games[club]))
            for line in lines_before:
                if line.team_code == club and positions.get(line.player_code):
                    usual[positions[line.player_code]] += line.minutes / n_games
            for pos in POSITIONS:
                group = {c: v for c, v in available.items() if v[2] == pos}
                expected = sum(v[0] for v in group.values())
                scale = usual[pos] / expected if expected > 0 else 1.0
                scale = max(0.6, min(1.6, scale))
                for code, (m, rate, _, _) in group.items():
                    out[code] = (min(MAX_MINUTES, m * scale) * rate * WIN_BONUS, club)
    return out


def evaluate(games, lines, positions, prior, variant, rounds):
    preds, actual = [], []
    top_hits = []
    for r in rounds:
        before = [l for l in lines if l.round_number < r]
        target = [l for l in lines if l.round_number == r]
        pts = {l.player_code: l.game_points for l in target if l.played}
        guess = predict_round(r, games, before, target, positions, prior, variant)
        round_rows = []
        for code, (p, _club) in guess.items():
            a = pts.get(code, 0.0)
            preds.append(p)
            actual.append(a)
            round_rows.append((p, a))
        round_rows.sort(reverse=True)
        top_hits.append(sum(a for _, a in round_rows[:20]) / 20)
    mae = sum(abs(p - a) for p, a in zip(preds, actual)) / len(preds)
    return {
        "n": len(preds),
        "mae": mae,
        "pearson": pearson(preds, actual),
        "spearman": spearman(preds, actual),
        "top20": sum(top_hits) / len(top_hits),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--season", default="E2025")
    parser.add_argument("--early", type=int, nargs=2, default=(3, 6), help="first and last round of the early window")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)

    games, lines = regular_season(args.season)
    prev = previous_season(args.season)
    positions = position_map(args.season, prev)
    prior = last_season_stats(prev)
    last_round = max(g.round_number for g in games)

    variants = []
    for availability in ("none", "known", "shifted"):
        for decay in (1.0, 0.85, 0.7, 0.5, "last"):
            for k in (30, 100):
                variants.append((decay, k, "season", availability))
        variants.append((1.0, 0, "prior", availability))
        variants.append((1.0, 0, "prior-minutes", availability))

    windows = {
        f"rounds {args.early[0]}-{args.early[1]}": range(args.early[0], args.early[1] + 1),
        f"rounds 3-{last_round}": range(3, last_round + 1),
    }
    for label, rounds in windows.items():
        print(f"\n=== Predicting one game ahead, {label} ({args.season}) ===")
        print(f"{'availability':10} {'minutes weighting':18} {'rate':22} {'n':>6} {'MAE':>6} {'Pearson':>8} {'Spearman':>9} {'top20':>6}")
        for variant in variants:
            decay, k, basis, availability = variant
            res = evaluate(games, lines, positions, prior, variant, rounds)
            weighting = {1.0: "equal", "last": "last game only"}.get(decay, f"recent x{decay}")
            if basis == "season":
                rate = f"this season, k={k}"
            elif basis == "prior":
                rate = "blend w/ last season"
            else:
                rate = "last season mins+rate"
            print(f"{availability:10} {weighting:18} {rate:22} {res['n']:6d} {res['mae']:6.2f} {res['pearson']:8.3f} {res['spearman']:9.3f} {res['top20']:6.2f}")


if __name__ == "__main__":
    main()
