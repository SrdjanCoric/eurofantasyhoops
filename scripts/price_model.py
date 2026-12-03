"""How the fantasy game moves prices between rounds, and who moves next.

Questions answered
------------------
1. What rule does the EuroLeague Fantasy Challenge (Dunkest) use to change a
   player's price after a round? Fitted on every round-to-round move seen so
   far (list for Round N -> list for Round N+1), against the game's own points
   for Round N, the price going in, the season average, minutes and
   popularity.
2. With that rule and our Round-N projection, who is most likely to rise or
   fall in price after the next round (buy before the rise, sell before the
   drop)?
3. What is the ``popularity`` field, who are the cheap high-projection players
   few managers own ("differentials"), and which widely owned players project
   badly ("fades")?

Data
----
* Price lists: ``players-lists/49/matchdays/<id>/players`` (one per round,
  read as a single page; ids checked unique).
* The game's points per round: ``players/<id>/trend?league=10``.
* Minutes, PIR and results: the league's box scores (``elfantasy.gamelog``),
  joined to game ids with ``backtest_round.match_players``.
* Projections: ``analyze.project_round(state, with_preseason=False)``.

Only GET requests are made. The token is never printed.

Run (numpy is not in the repo venv; borrow it from another one):

    PYTHONPATH=<site-packages with numpy and scipy> .venv/bin/python scripts/price_model.py [--refresh]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "scripts"))

import numpy as np  # noqa: E402

from elfantasy import analyze, api, config, gamelog, prices  # noqa: E402
from elfantasy.http import session  # noqa: E402
from backtest_round import match_players  # noqa: E402

DUNKEST = "https://fantaking-api.dunkest.com/api/v1"
LIST = 49
LEAGUE = 10
POSITIONS = ("Guard", "Forward", "Center")


# --------------------------------------------------------------------------
# Reading the game (GET only)
# --------------------------------------------------------------------------

def _get(path: str, params: dict | None = None):
    response = session().get(
        f"{DUNKEST}/{path}", params=params,
        headers={"Authorization": f"Bearer {prices.token()}", "Accept": "application/json"},
        timeout=config.REQUEST_TIMEOUT,
    )
    return response


def cached(name: str, refresh: bool, build):
    path = config.CACHE_DIR / f"price-model-{name}.json"
    if path.exists() and not refresh:
        return json.loads(path.read_text(encoding="utf-8"))
    value = build()
    if not value:  # an unopened round: do not remember it as empty
        return value
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding="utf-8")
    return value


def read_lists(refresh: bool) -> dict[int, list[dict]]:
    out = {}
    for number in range(1, 60):
        md = prices.FIRST_MATCHDAY + number - 1
        rows = cached(f"matchday-{md}", refresh, lambda md=md: prices.matchday_rows(LIST, md, prices.token()))
        if not rows:
            break
        ids = [r["id"] for r in rows]
        assert len(ids) == len(set(ids)), f"matchday {md}: repeated ids"
        out[number] = rows
    return out


def read_trends(ids: list[int], refresh: bool) -> dict[int, dict]:
    def build():
        found = {}
        for pid in ids:
            response = _get(f"players/{pid}/trend", {"league": LEAGUE})
            response.raise_for_status()
            found[str(pid)] = response.json()["data"]
        return found
    return {int(k): v for k, v in cached("trends", refresh, build).items()}


def probe_history(sample_id: int) -> None:
    """Is there any older price or points history? (A few GETs, printed.)"""
    print("Probing for older history (previous seasons):")
    for league in (9, 11, 1):
        r = _get(f"players/{sample_id}/trend", {"league": league})
        body = r.json() if r.ok else {}
        n = len(((body.get("data") or {}).get("trend")) or [])
        print(f"  trend league={league}: HTTP {r.status_code}, {n} entries")
    for md in (prices.FIRST_MATCHDAY - 1, prices.FIRST_MATCHDAY - 100):
        r = _get(f"players/{sample_id}/fantasy-pts", {"league": LEAGUE, "matchday": md})
        print(f"  fantasy-pts matchday={md}: HTTP {r.status_code}"
              + (" (matchday invalid)" if r.status_code == 422 else ""))
        r = _get(f"players-lists/{LIST}/matchdays/{md}/players", {"per_page": 5, "page": 1})
        total = (r.json().get("meta") or {}).get("total") if r.ok else None
        print(f"  players-lists/{LIST}/matchdays/{md}: HTTP {r.status_code}, total={total}")
    keys = set()
    r = _get(f"players/{sample_id}/trend", {"league": LEAGUE})
    for entry in r.json()["data"]["trend"]:
        keys |= set(entry)
    print(f"  trend entry fields (league={LEAGUE}): {sorted(keys)} -> no price in the trend\n")


# --------------------------------------------------------------------------
# Fitting helpers
# --------------------------------------------------------------------------

def lstsq(cols, y):
    A = np.column_stack(cols + [np.ones(len(y))])
    coef, *_ = np.linalg.lstsq(A, y, rcond=None)
    return coef, A @ coef


def r2(y, pred):
    return 1 - ((y - pred) ** 2).sum() / ((y - y.mean()) ** 2).sum()


def to_step(x):
    """Round to the game's 0.1 steps (half away from zero)."""
    return np.sign(x) * np.floor(np.abs(x) * 10 + 0.5 + 1e-9) / 10


def rule(points, price, played, *, slope, k, dnp, floor=4.0):
    """The fitted price rule for one round (vectorised)."""
    raw = np.where(played, slope * (points - k * price), dnp)
    new = np.maximum(floor, price + to_step(raw))
    return np.round(new - price, 1), raw


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--refresh", action="store_true", help="re-read the game's lists and trends")
    args = parser.parse_args()
    season = config.CURRENT_SEASON

    # ---- the game's data -------------------------------------------------
    lists = read_lists(args.refresh)
    rounds = sorted(lists)
    print(f"Price lists found: rounds {rounds} "
          f"({', '.join(f'R{n}: {len(lists[n])} rows' for n in rounds)})")
    by = {n: {r["id"]: r for r in lists[n]} for n in rounds}
    all_ids = sorted({i for n in rounds for i in by[n]})
    trends = read_trends(all_ids, args.refresh)
    probe_history(all_ids[0])
    pts = {pid: {e["matchday"]["number"]: e["fantasy_pts"] for e in t["trend"]} for pid, t in trends.items()}
    md_numbers = sorted({e["matchday"]["number"] for t in trends.values() for e in t["trend"]})
    print(f"Trend endpoint: {len(trends)} players, matchdays with points: {md_numbers}")

    # Do avg_pts / popularity differ between the lists?
    for field in ("avg_pts", "popularity", "is_on_fire"):
        differ = sum(1 for i in all_ids if len({json.dumps(by[n][i].get(field)) for n in rounds if i in by[n]}) > 1)
        print(f"  '{field}' differs between round lists for {differ} of {len(all_ids)} players")
    print("  -> only 'quotation' is kept per round; avg_pts/popularity are today's values in every list.\n")

    # ---- box scores --------------------------------------------------------
    games = api.get_games(season)
    lines = gamelog.fetch(season, games)
    played_rounds = sorted({g.round_number for g in games if g.played})
    from elfantasy import overrides
    roster = overrides.supplement(overrides.apply(api.get_players(season)))
    last = lists[rounds[-1]]
    player_rows = [r for r in last if r["position"]["name"] in POSITIONS]
    ids, unmatched = match_players(player_rows, roster, lines)
    print(f"Box scores: {len(lines)} lines, rounds played {played_rounds}; "
          f"matched {len(ids)} of {len(player_rows)} game players to league codes "
          f"({len(unmatched)} unmatched)")
    line_of = {(l.player_code, l.round_number): l for l in lines}

    # ---- one record per player per transition ----------------------------
    recs = []
    for n in rounds[:-1]:
        for pid, a in by[n].items():
            b = by[n + 1].get(pid)
            if b is None:
                continue
            pos = a["position"]["name"]
            code = ids.get(pid)
            line = line_of.get((code, n)) if code else None
            p = pts.get(pid, {}).get(n)
            before = [pts[pid][m] for m in range(1, n) if pts.get(pid, {}).get(m) is not None]
            recs.append(dict(
                id=pid, n=n, name=f"{a['first_name']} {a['last_name']}", pos=pos,
                club=a["team"]["abbreviation"], old=a["quotation"], new=b["quotation"],
                d=round(b["quotation"] - a["quotation"], 1), pts=p if p is not None else np.nan,
                code=code, minutes=line.minutes if line else (0.0 if code else np.nan),
                pir=line.pir if line else np.nan, won=line.won if line else None,
                box_pts=line.game_points if line else np.nan,
                avg_before=np.mean(before) if before else np.nan, pop=a["popularity"],
            ))
    players = [r for r in recs if r["pos"] in POSITIONS]
    coaches = [r for r in recs if r["pos"] not in POSITIONS]
    print(f"Transitions: {len(players)} player moves and {len(coaches)} coach moves "
          f"over {len(rounds) - 1} round changes\n")

    # ---- rounding, caps, floor ------------------------------------------
    print("=== Shape of the moves ===")
    all_d = np.array([r["d"] for r in recs])
    tenths = np.all(np.abs(all_d * 10 - np.round(all_d * 10)) < 1e-6)
    all_prices = np.array([r["old"] for r in recs] + [r["new"] for r in recs])
    print(f"every change a multiple of 0.1: {tenths}; prices on a 0.1 grid: "
          f"{np.all(np.abs(all_prices * 10 - np.round(all_prices * 10)) < 1e-6)}")
    print(f"lowest price seen: {all_prices.min()}; changes range {all_d.min()} .. {all_d.max()}")
    for n in rounds[:-1]:
        dd = np.array([r["d"] for r in players if r["n"] == n])
        print(f"  R{n}->R{n+1} players: n={len(dd)}, up {np.sum(dd > 0)}, same {np.sum(dd == 0)}, "
              f"down {np.sum(dd < 0)}, min {dd.min()}, max {dd.max()}, mean {dd.mean():+.3f}")
    print(f"  change counts (players, all transitions): "
          f"{sorted(Counter(float(r['d']) for r in players).items())}")

    # ---- points source check ---------------------------------------------
    both = [r for r in players if r["minutes"] == r["minutes"] and r["minutes"] > 0 and r["pts"] == r["pts"]]
    gap = np.array([r["pts"] - r["box_pts"] for r in both])
    print(f"\nGame's points vs box-score game points (players who played, n={len(both)}): "
          f"identical (within 0.05) {np.mean(np.abs(gap) < 0.05):.1%}, mean abs gap {np.abs(gap).mean():.2f}")

    # Who did not play?
    known = [r for r in players if r["code"]]
    dnp = [r for r in known if r["minutes"] == 0]
    played0 = [r for r in known if r["minutes"] > 0 and r["pts"] == 0]
    print(f"Players with a league code: {len(known)} moves; did not play (no minutes): {len(dnp)}; "
          f"played but scored exactly 0: {len(played0)}")
    print("  DNP moves by price band:")
    for lo, hi in ((4, 4.05), (4.05, 6), (6, 9), (9, 12), (12, 30)):
        s = [r["d"] for r in dnp if lo <= r["old"] < hi]
        print(f"    price {lo:>5}-{hi:<5}: n={len(s):3d} changes {sorted(Counter(s).items())}")
    print(f"  game points the trend gives a DNP: {sorted(Counter(r['pts'] for r in dnp).items())}")

    # ---- simple forms on every player (no DNP split) ------------------------
    print("\n=== Simple forms, least squares, all player moves with game points (no DNP split) ===")
    use = [r for r in players if r["pts"] == r["pts"]]
    y = np.array([r["d"] for r in use]); P = np.array([r["pts"] for r in use]); Q = np.array([r["old"] for r in use])
    A = np.array([r["avg_before"] if r["avg_before"] == r["avg_before"] else r["pts"] for r in use])
    POP = np.array([r["pop"] for r in use])

    def report(name, cols):
        yy = y  # the moves currently being fitted
        coef, pred = lstsq(cols, yy)
        exact = np.mean(np.abs(to_step(pred) - yy) < 1e-6)
        print(f"  {name:38s} R2={r2(yy, pred):.3f}  MAE={np.abs(yy - pred).mean():.3f} cr  "
              f"exact after rounding={exact:.0%}  coef={np.round(coef, 4).tolist()}")
        return coef

    report("change ~ points", [P])
    report("change ~ points/price", [P / Q])
    report("change ~ points - season avg before", [P - A])
    report("change ~ points + price", [P, Q])
    report("change ~ points + price + avg before", [P, Q, A])
    report("change ~ points + price + popularity", [P, Q, POP])

    # ---- split: played vs DNP -------------------------------------------
    print("\n=== Split by whether the player played (league box scores) ===")
    pl = [r for r in known if r["minutes"] > 0]
    y = np.array([r["d"] for r in pl]); P = np.array([r["pts"] for r in pl]); Q = np.array([r["old"] for r in pl])
    M = np.array([r["minutes"] for r in pl]); A = np.array([r["avg_before"] if r["avg_before"] == r["avg_before"] else r["pts"] for r in pl])
    POP = np.array([r["pop"] for r in pl]); PIR = np.array([r["pir"] for r in pl])
    print(f"players who played: {len(pl)} moves")
    c1 = report("played: change ~ points + price", [P, Q])
    report("played: change ~ PIR (no win bonus) + price", [PIR, Q])
    report("played: + minutes", [P, Q, M])
    report("played: + season avg before", [P, Q, A])
    report("played: + popularity", [P, Q, POP])
    report("played: change ~ points/price", [P / Q])
    coef, *_ = np.linalg.lstsq(np.column_stack([P, Q]), y, rcond=None)
    print(f"  no intercept: change = {coef[0]:.4f} x points {coef[1]:+.4f} x price "
          f"= {coef[0]:.4f} x (points - {-coef[1] / coef[0]:.3f} x price)")

    # ---- exact rule search -------------------------------------------------
    print("\n=== Exact rule search: change = round_0.1( s x (points - k x price) ) for players who played ===")
    grid = []
    for s in (0.03, 0.035, 0.0375, 0.04, 1 / 24, 0.045, 0.05):
        for k in np.round(np.arange(0.95, 1.21, 0.01), 2):
            for src, Pv in (("game points", P), ("PIR", PIR)):
                pred = to_step(s * (Pv - k * Q))
                pred = np.round(np.maximum(4.0, Q + pred) - Q, 1)
                grid.append((np.mean(np.abs(pred - y) < 1e-6), np.abs(pred - y).mean(), s, float(k), src))
    grid.sort(key=lambda g: (-g[0], g[1]))
    for g in grid[:6]:
        print(f"  exact {g[0]:.1%}  MAE {g[1]:.3f}  s={g[2]:.4f} (1/{1 / g[2]:.0f})  k={g[3]:.2f}  using {g[4]}")
    _, _, SLOPE, K, _ = grid[0]

    # Leave one round change out.
    print("\n  Hold-out check (fit s,k on two round changes, test on the third):")
    for hold in rounds[:-1]:
        tr = np.array([r["n"] != hold for r in pl]); te = ~tr
        best = max(((np.mean(np.abs(to_step(s * (P[tr] - k * Q[tr])) - y[tr]) < 1e-6), s, k)
                    for s in (0.035, 0.0375, 0.04, 1 / 24, 0.045) for k in np.round(np.arange(0.95, 1.21, 0.01), 2)))
        _, s, k = best
        pred = to_step(s * (P[te] - k * Q[te]))
        print(f"    hold R{hold}->R{hold+1}: fitted s=1/{1 / s:.0f} k={k:.2f}; on held-out n={te.sum()}: "
              f"exact {np.mean(np.abs(pred - y[te]) < 1e-6):.1%}, MAE {np.abs(pred - y[te]).mean():.3f}")

    # DNP rule
    dd = np.array([r["d"] for r in dnp]); dq = np.array([r["old"] for r in dnp])
    DNP = -0.1
    pred = np.round(np.maximum(4.0, dq + DNP) - dq, 1)
    print(f"\n  DNP rule 'drop 0.1, never below 4.0': exact {np.mean(np.abs(pred - dd) < 1e-6):.1%} of {len(dd)} DNP moves")

    # Whole rule on every matched player
    allr = [r for r in known if r["pts"] == r["pts"]]
    yy = np.array([r["d"] for r in allr])
    pred, raw = rule(np.array([r["pts"] for r in allr]), np.array([r["old"] for r in allr]),
                     np.array([r["minutes"] > 0 for r in allr]), slope=SLOPE, k=K, dnp=DNP)
    print(f"\n  FULL RULE on all {len(allr)} matched player moves: exact {np.mean(np.abs(pred - yy) < 1e-6):.1%}, "
          f"within 0.1: {np.mean(np.abs(pred - yy) < 0.1 + 1e-6):.1%}, MAE {np.abs(pred - yy).mean():.3f} cr, "
          f"R2 {r2(yy, pred):.3f}")
    miss = sorted(((abs(p_ - r["d"]), r, p_, w) for r, p_, w in zip(allr, pred, raw) if abs(p_ - r["d"]) > 1e-6),
                  key=lambda t: -t[0])
    print(f"  misfits: {len(miss)}; largest:")
    for gap_, r, p_, w in miss[:12]:
        print(f"    R{r['n']} {r['name']:26s} {r['club']} price {r['old']:5.1f} pts {r['pts']:6.1f} "
              f"min {r['minutes']:4.1f} actual {r['d']:+.1f} rule {p_:+.1f} (raw {w:+.3f})")
    near = sum(1 for _, r, p_, w in miss if r["minutes"] > 0 and abs(abs(w * 10) % 1 - 0.5) < 0.1)
    print(f"  misfits among players who played whose raw value sat within 0.01 of a rounding edge: {near}")

    # Caps?
    big = sorted(pl, key=lambda r: -abs(SLOPE * (r["pts"] - K * r["old"])))[:5]
    print("  biggest raw moves (to look for a cap):")
    for r in big:
        print(f"    {r['name']:26s} raw {SLOPE * (r['pts'] - K * r['old']):+.3f} actual {r['d']:+.1f}")

    # Coaches
    if coaches:
        cy = np.array([r["d"] for r in coaches]); cp = np.array([r["pts"] for r in coaches]); cq = np.array([r["old"] for r in coaches])
        cpred = np.round(np.maximum(4.0, cq + to_step(SLOPE * (cp - K * cq))) - cq, 1)
        coef, lp = lstsq([cp, cq], cy)
        print(f"\n  Coaches ({len(coaches)} moves): player rule exact {np.mean(np.abs(cpred - cy) < 1e-6):.1%}; "
              f"own fit change = {coef[0]:.4f} x pts {coef[1]:+.4f} x price {coef[2]:+.3f} (R2 {r2(cy, lp):.3f})")
        cgrid = []
        for s_ in (1 / 50, 1 / 45, 1 / 40, 1 / 35, 1 / 30, 1 / 25):
            for k_ in np.round(np.arange(0.5, 1.31, 0.01), 2):
                cp_ = np.round(np.maximum(4.0, cq + to_step(s_ * (cp - k_ * cq))) - cq, 1)
                cgrid.append((np.mean(np.abs(cp_ - cy) < 1e-6), s_, float(k_)))
        cgrid.sort(key=lambda g: -g[0])
        for g in cgrid[:3]:
            print(f"    coach grid: exact {g[0]:.1%} with change = round_0.1((points - {g[2]:.2f} x price) / {1 / g[1]:.0f})")
        print(f"    coach changes by points: "
              f"{sorted(Counter((float(p_), float(d_)) for p_, d_ in zip(cp, cy)).items())}")

    print(f"\nRULE USED BELOW: played -> change = round_0.1( (points - {K:.2f} x price) x {SLOPE:.4f} ); "
          f"did not play -> {DNP:+.1f}; never below 4.0")

    # ---- Round projection ------------------------------------------------
    target = rounds[-1]
    print(f"\n=== Round {target}: projected price changes (applied to our projection) ===")
    state = analyze.load(with_preseason=False)
    projections = analyze.project_round(state, with_preseason=False)
    proj_round = projections[0].game.round_number if projections else None
    print(f"projections: {len(projections)} players for league round {proj_round}")
    ids_now, _ = match_players(player_rows, state.players, state.gamelog or lines)
    by_code = {p.player.code: p for p in projections}
    pop_all = {r["id"]: r["popularity"] for r in last}
    table = []
    for r in player_rows:
        proj = by_code.get(ids_now.get(r["id"]))
        if proj is None:
            continue
        gp = proj.projected_pir * (1 + 0.1 * proj.win_probability)
        out = proj.projected_minutes <= 0
        raw = DNP if out else SLOPE * (gp - K * r["quotation"])
        step = float(np.round(max(4.0, r["quotation"] + float(to_step(np.array(raw)))) - r["quotation"], 1))
        table.append(dict(
            name=f"{r['first_name']} {r['last_name']}", club=r["team"]["abbreviation"], pos=r["position"]["name"],
            price=r["quotation"], proj=gp, minutes=proj.projected_minutes, raw=raw, step=step,
            breakeven=K * r["quotation"], pop=r["popularity"], ppc=gp / r["quotation"],
            injured=r.get("is_injured"), chance=r.get("probability_of_playing"),
        ))
    print(f"priced players with a projection: {len(table)} of {len(player_rows)}")

    def show(rows, title):
        print(f"\n{title}")
        print(f"  {'player':26s} club pos  price  proj  break-even  exp.change  step  pop")
        for t in rows:
            print(f"  {t['name']:26s} {t['club']:4s} {t['pos'][0]}  {t['price']:5.1f} {t['proj']:5.1f}   "
                  f"{t['breakeven']:5.1f}      {t['raw']:+.3f}     {t['step']:+.1f}  {t['pop']:.1%}"
                  f"  min {t['minutes']:4.1f}" + ("  INJURED" if t["injured"] else ""))

    show(sorted(table, key=lambda t: -t["raw"])[:10], "Top 10 likely RISERS (buy before the rise):")
    # A player who sits out loses only 0.1, so a near-zero projection (mostly
    # injured or fringe players) overstates the drop; rank fallers among
    # players projected for real minutes and above the 4.0 floor.
    regular = [t for t in table if t["minutes"] >= 15 and t["price"] > 4.0 and not t["injured"]]
    print(f"\n  (fallers ranked among {len(regular)} players projected 15+ minutes, not flagged injured, price above 4.0)")
    show(sorted(regular, key=lambda t: t["raw"])[:10], "Top 10 likely FALLERS (sell before the drop):")
    low = [t for t in table if t["minutes"] < 15 and t["price"] >= 9]
    show(sorted(low, key=lambda t: t["raw"])[:8], "Pricey players projected under 15 min (fall 0.1 if they sit out, more if they play badly):")
    fallers_owned = [t for t in regular if t["pop"] >= 0.05]
    show(sorted(fallers_owned, key=lambda t: t["raw"])[:10], "Fallers among regulars owned by 5%+ of teams:")
    c = Counter(t["step"] for t in table)
    print(f"\n  projected steps (count): {sorted(c.items())}")

    # ---- Popularity -------------------------------------------------------
    print("\n=== Popularity ===")
    pv = np.array([r["popularity"] for r in last])
    pl_sum = sum(r["popularity"] for r in last if r["position"]["name"] in POSITIONS)
    co_sum = sum(r["popularity"] for r in last if r["position"]["name"] not in POSITIONS)
    print(f"range {pv.min()} .. {pv.max()}; sum over players {pl_sum:.3f}, over coaches {co_sum:.3f} "
          f"(a 10-player squad + 1 coach would give 10 and 1 if it is the share of teams owning him)")
    for pos in POSITIONS:
        s = sum(r["popularity"] for r in last if r["position"]["name"] == pos)
        print(f"  sum for {pos}s: {s:.3f}")
    print(f"  players at 0: {int(np.sum(pv == 0))}; under 1%: {int(np.sum(pv < 0.01))}; 10%+: {int(np.sum(pv >= 0.1))}")
    top = sorted(last, key=lambda r: -r["popularity"])[:10]
    print("  most owned: " + "; ".join(f"{r['first_name'][:1]}. {r['last_name']} {r['popularity']:.1%}" for r in top))

    # Popularity vs price change (popularity is today's snapshot only)
    res = []
    for r in pl:
        w = SLOPE * (r["pts"] - K * r["old"])
        res.append((r["pop"], r["d"] - float(to_step(np.array(w))), r["d"]))
    res = np.array(res)
    print(f"  corr(today's popularity, actual change) = {np.corrcoef(res[:, 0], res[:, 2])[0, 1]:+.3f}; "
          f"corr(popularity, rule residual) = {np.corrcoef(res[:, 0], res[:, 1])[0, 1]:+.3f} (n={len(res)})")

    print("\nDifferentials (per position: owned by <3% of teams, projected to play 15+ min, best points per credit):")
    for pos in POSITIONS:
        cand = [t for t in table if t["pos"] == pos and t["pop"] < 0.03 and t["minutes"] >= 15]
        show(sorted(cand, key=lambda t: -t["ppc"])[:5], f" {pos}s")
        for t in sorted(cand, key=lambda t: -t["ppc"])[:5]:
            print(f"    {t['name']:26s} points per credit {t['ppc']:.2f}")
    med = {pos: float(np.median([t["ppc"] for t in table if t["pos"] == pos and t["minutes"] >= 10])) for pos in POSITIONS}
    print(f"\n  median points per credit (players projected 10+ min): " + ", ".join(f"{p} {v:.2f}" for p, v in med.items()))
    print("\nFades (owned by 8%+ of teams, projected below their price break-even, sorted by worst points per credit):")
    for pos in POSITIONS:
        cand = [t for t in table if t["pos"] == pos and t["pop"] >= 0.08 and t["proj"] < t["breakeven"]]
        show(sorted(cand, key=lambda t: t["ppc"])[:5], f" {pos}s")
        for t in sorted(cand, key=lambda t: t["ppc"])[:5]:
            print(f"    {t['name']:26s} points per credit {t['ppc']:.2f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
