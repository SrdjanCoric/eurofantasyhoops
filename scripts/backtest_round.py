"""Replay one fantasy round: pick the best squad with what was known before it.

Question answered: if, before Round N, we had picked the best 100-credit squad
using only data available after Round N-1, how many points would it have
scored in Round N, against the best squad in hindsight and against simple
alternative ways of ranking players?

Data cut
--------
* Box scores of rounds before N are "known"; Round N's box scores are the outcome.
* Prices are the game's own prices for Round N, read from the EuroLeague Fantasy
  (Dunkest) per-matchday player list ``players-lists/49/matchdays/<id>/players``.
  That list keeps one price list per matchday, so the Round N list is exactly
  what a manager paid before Round N. Positions come from the same list.
* Win chances come from the repo's Elo: last season, carried over, then the
  current season's games before Round N only.
* No injury report is replayed (none was saved). Two pools are run instead:
  (a) anyone who played at least once before Round N is assumed available;
  (b) the same pool minus anyone who did not play in Round N (perfect
      knowledge of who sits out) — shows what injury news is worth.

Optimiser
---------
An exact integer programme (scipy's HiGHS MILP): choose 10 players (4 G, 4 F,
2 C) and a coach within the budget and the club cap, a legal starting five, a
sixth man and a captain, maximising

    0.5 x squad + 0.5 x (starters + sixth man) + 1.0 x captain + coach

which is "starters, sixth man and coach at 100%, bench at 50%, captain x2".

Run (scipy is not in the repo venv; borrow it from another one):

    PYTHONPATH=<site-packages with scipy> .venv/bin/python scripts/backtest_round.py
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from pathlib import Path
from statistics import NormalDist

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

import numpy as np  # noqa: E402
from scipy.optimize import Bounds, LinearConstraint, milp  # noqa: E402

from elfantasy import analyze, api, config, fantasy, gamelog, overrides, prices, ratings  # noqa: E402
from elfantasy.http import session  # noqa: E402
from elfantasy.names import best_match  # noqa: E402

DUNKEST = "https://fantaking-api.dunkest.com/api/v1"
PLAYERS_LIST = 49  # the game's player list for this competition
#: The game's matchday ids, found through players/<id>/trend (each entry names
#: its matchday id and number). Checked again at run time.
MATCHDAY_ID = {1: 1528, 2: 1529, 3: 1530, 4: 1531}
#: The game's club abbreviations in terms of the league's codes.
CLUB = {
    "ASV": "ASV", "BAR": "BAR", "KBA": "BAS", "BJK": "BES", "DUB": "DUB",
    "HTA": "HTA", "EFS": "IST", "RMB": "MAD", "MIL": "MIL", "BAY": "MUN",
    "OLY": "OLY", "VBC": "PAM", "PAO": "PAN", "PAR": "PAR", "PBB": "PRS",
    "CZV": "RED", "MTA": "TEL", "FBT": "ULK", "VIR": "VIR", "ZAL": "ZAL",
}
FORMATIONS = [(2, 2, 1), (1, 2, 2), (2, 1, 2), (1, 3, 1), (3, 1, 1)]
POSITIONS = ("Guard", "Forward", "Center")
NEED = {"Guard": 4, "Forward": 4, "Center": 2}
BUDGET = 100.0
CLUB_CAP = 6
MARGIN_SIGMA = 11.4


# --------------------------------------------------------------------------
# The game's own data
# --------------------------------------------------------------------------

def _headers() -> dict:
    return {"Authorization": f"Bearer {prices.token()}", "Accept": "application/json"}


def _get(path: str, params: dict | None = None) -> dict:
    response = session().get(
        f"{DUNKEST}/{path}", params=params, headers=_headers(), timeout=config.REQUEST_TIMEOUT
    )
    response.raise_for_status()
    return response.json()


def matchday_list(matchday_id: int, *, refresh: bool = False) -> list[dict]:
    """Every player and coach with the price the game set for that matchday."""
    cache = config.CACHE_DIR / f"backtest-dunkest-matchday-{matchday_id}.json"
    if cache.exists() and not refresh:
        return json.loads(cache.read_text(encoding="utf-8"))
    # One page: paging a list sorted on price repeats and drops tied rows.
    payload = _get(
        f"players-lists/{PLAYERS_LIST}/matchdays/{matchday_id}/players",
        {"per_page": 1000, "page": 1, "sort_by": "quotation", "sort_order": "desc"},
    )
    rows = payload["data"]
    ids = [r["id"] for r in rows]
    if len(ids) != len(set(ids)) or len(ids) != payload["meta"]["total"]:
        raise RuntimeError(f"matchday {matchday_id}: {len(set(ids))} distinct of {payload['meta']['total']}")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(rows), encoding="utf-8")
    return rows


def game_points_from_game(player_id: int, matchday_id: int) -> dict | None:
    """The game's own fantasy points for one player in one matchday."""
    try:
        return _get(f"players/{player_id}/fantasy-pts", {"league": 10, "matchday": matchday_id})["data"]
    except Exception as error:  # a spot check, never fatal
        print(f"    (could not read the game's points for {player_id}: {type(error).__name__})")
        return None


# --------------------------------------------------------------------------
# One player in the pool
# --------------------------------------------------------------------------

@dataclass
class Pick:
    id: int
    name: str
    position: str
    club: str
    price: float
    code: str | None = None  # league player code
    values: dict[str, float] = field(default_factory=dict)
    actual: float = 0.0  # Round N game points (0 if he did not play)
    played_target: bool = False
    games_before: int = 0  # games played before Round N


@dataclass
class Coach:
    id: int
    name: str
    club: str
    price: float
    expected: float = 0.0
    actual: float = 0.0
    win_probability: float = 0.0


def coach_points(margin: int) -> int:
    """Coach score by final margin (positive = won). OT is not visible here."""
    size = abs(margin)
    if margin > 0:
        return 10 if size <= 10 else 20 if size <= 20 else 25
    return -5 if size <= 10 else -10 if size <= 20 else -20


def expected_coach_points(win_probability: float) -> float:
    """Margin ~ Normal(mean, 11.4), mean set so that P(margin > 0) is the win chance."""
    p = min(max(win_probability, 1e-4), 1 - 1e-4)
    margin = NormalDist(MARGIN_SIGMA * NormalDist().inv_cdf(p), MARGIN_SIGMA)
    c = margin.cdf
    return (
        10 * (c(10.5) - c(0)) + 20 * (c(20.5) - c(10.5)) + 25 * (1 - c(20.5))
        - 5 * (c(0) - c(-10.5)) - 10 * (c(-10.5) - c(-20.5)) - 20 * c(-20.5)
    )


# --------------------------------------------------------------------------
# Optimiser
# --------------------------------------------------------------------------

@dataclass
class Lineup:
    players: list[Pick]
    starters: list[Pick]
    sixth: Pick
    captain: Pick
    coach: Coach

    @property
    def bench(self) -> list[Pick]:
        return [p for p in self.players if p not in self.starters and p is not self.sixth]

    def weight(self, pick: Pick) -> float:
        if pick is self.captain:
            return 2.0
        if pick in self.starters or pick is self.sixth:
            return 1.0
        return 0.5

    def score(self, value, coach_value) -> float:
        return sum(self.weight(p) * value(p) for p in self.players) + coach_value(self.coach)

    @property
    def cost(self) -> float:
        return round(sum(p.price for p in self.players) + self.coach.price, 2)


def solve(pool: list[Pick], coaches: list[Coach], value, coach_value) -> Lineup:
    """Exact best squad, lineup, captain and coach for the given values."""
    n, nc, nf = len(pool), len(coaches), len(FORMATIONS)
    X, S, M, K, Y, F = 0, n, 2 * n, 3 * n, 4 * n, 4 * n + nc
    N = F + nf
    v = np.array([value(p) for p in pool], float)
    objective = np.zeros(N)
    objective[X:X + n] = 0.5 * v
    objective[S:S + n] = 0.5 * v
    objective[M:M + n] = 0.5 * v
    objective[K:K + n] = v
    objective[Y:Y + nc] = [coach_value(c) for c in coaches]

    rows, lo, hi = [], [], []

    def row(coefs, low, high):
        r = np.zeros(N)
        for i, x in coefs:
            r[i] += x
        rows.append(r), lo.append(low), hi.append(high)

    for i in range(n):
        row([(S + i, 1), (M + i, 1), (X + i, -1)], -np.inf, 0)  # starter or sixth -> in squad, not both
        row([(K + i, 1), (S + i, -1)], -np.inf, 0)  # captain is a starter
    row([(S + i, 1) for i in range(n)], 5, 5)
    row([(M + i, 1) for i in range(n)], 1, 1)
    row([(K + i, 1) for i in range(n)], 1, 1)
    row([(Y + j, 1) for j in range(nc)], 1, 1)
    row([(F + k, 1) for k in range(nf)], 1, 1)
    for slot, position in enumerate(POSITIONS):
        ids = [i for i, p in enumerate(pool) if p.position == position]
        row([(X + i, 1) for i in ids], NEED[position], NEED[position])
        row([(S + i, 1) for i in ids] + [(F + k, -FORMATIONS[k][slot]) for k in range(nf)], 0, 0)
    row([(X + i, pool[i].price) for i in range(n)] + [(Y + j, coaches[j].price) for j in range(nc)],
        -np.inf, BUDGET + 1e-6)
    for club in {p.club for p in pool}:
        row([(X + i, 1) for i, p in enumerate(pool) if p.club == club], -np.inf, CLUB_CAP)

    result = milp(-objective, constraints=LinearConstraint(np.array(rows), lo, hi),
                  integrality=np.ones(N), bounds=Bounds(0, 1))
    if not result.success:
        raise RuntimeError(f"optimiser failed: {result.message}")
    x = result.x.round().astype(int)
    take = lambda base: [pool[i] for i in range(n) if x[base + i]]
    return Lineup(
        players=take(X), starters=take(S), sixth=take(M)[0], captain=take(K)[0],
        coach=[coaches[j] for j in range(nc) if x[Y + j]][0],
    )


def best_lineup(players: list[Pick], coach: Coach, value) -> Lineup:
    """Best starting five, sixth man and captain for a fixed squad."""
    best, best_score = None, -1e18
    for formation in FORMATIONS:
        starters = []
        for slot, position in enumerate(POSITIONS):
            mine = sorted((p for p in players if p.position == position), key=value, reverse=True)
            starters += mine[:formation[slot]]
        rest = sorted((p for p in players if p not in starters), key=value, reverse=True)
        lineup = Lineup(players, starters, rest[0], max(starters, key=value), coach)
        score = lineup.score(value, lambda c: 0.0)
        if score > best_score:
            best, best_score = lineup, score
    return best


def check(lineup: Lineup) -> list[str]:
    """Every rule of the game the lineup breaks (empty when legal)."""
    problems = []
    players = lineup.players
    if len(players) != 10 or len({p.id for p in players}) != 10:
        problems.append(f"{len(players)} players")
    count = Counter(p.position for p in players)
    if any(count[pos] != NEED[pos] for pos in POSITIONS):
        problems.append(f"positions {dict(count)}")
    if lineup.cost > BUDGET + 1e-9:
        problems.append(f"cost {lineup.cost}")
    clubs = Counter(p.club for p in players)
    if max(clubs.values()) > CLUB_CAP:
        problems.append(f"club cap {clubs.most_common(1)}")
    shape = tuple(sum(p.position == pos for p in lineup.starters) for pos in POSITIONS)
    if len(lineup.starters) != 5 or shape not in FORMATIONS:
        problems.append(f"formation {shape}")
    if lineup.sixth in lineup.starters or lineup.sixth not in players:
        problems.append("sixth man")
    if lineup.captain not in lineup.starters:
        problems.append("captain not a starter")
    if any(p not in players for p in lineup.starters):
        problems.append("starter outside squad")
    return problems


# --------------------------------------------------------------------------
# Building the replay
# --------------------------------------------------------------------------

def match_players(rows, roster, lines):
    """Game player id -> league player code, matched by name within the club."""
    by_club: dict[str, dict[str, str]] = defaultdict(dict)  # club -> code -> name
    for player in roster:
        by_club[player.team_code][player.code] = player.name
    for line in lines:
        by_club[line.team_code].setdefault(line.player_code, line.player_name)
    out, unmatched = {}, []
    for row in rows:
        club = CLUB[row["team"]["abbreviation"]]
        full = f"{row['first_name']} {row['last_name']}"
        candidates = list(by_club[club].items())
        hit = best_match(full, candidates, key=lambda c: c[1], on_unique_part=True)
        if hit is None:
            unmatched.append(f"{full} ({club})")
            continue
        out[row["id"]] = hit[0]
    return out, unmatched


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--round", type=int, default=3)
    parser.add_argument("--random", type=int, default=1000, help="random squads per pool")
    parser.add_argument("--refresh", action="store_true", help="re-read the game's price lists")
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()
    target = args.round
    season = config.CURRENT_SEASON

    print(f"=== Replaying Round {target} of {season} with data up to Round {target - 1} ===\n")

    # ---- the league's data ------------------------------------------------
    teams = api.get_teams(season)
    roster = overrides.supplement(overrides.apply(api.get_players(season)))
    games = api.get_games(season)
    upto = [g for g in games if g.round_number <= target]
    lines = gamelog.fetch(season, upto)
    known = [l for l in lines if l.round_number < target]
    outcome = [l for l in lines if l.round_number == target]
    target_games = [g for g in games if g.round_number == target]
    assert all(g.played for g in target_games), "target round not finished"
    print(f"box-score lines: {len(known)} before Round {target}, {len(outcome)} in Round {target} "
          f"({len(target_games)} games)")

    # ---- the game's prices --------------------------------------------------
    md = MATCHDAY_ID[target]
    rows = matchday_list(md, refresh=args.refresh)
    first = matchday_list(MATCHDAY_ID[1], refresh=args.refresh)
    probe = game_points_from_game(rows[0]["id"], md)
    if probe is not None:
        print(f"matchday id {md} is the game's matchday number {probe['matchday']['number']}")
        assert probe["matchday"]["number"] == target
    # The Round 1 list must equal the preseason prices committed on 21 September.
    try:
        old = json.loads(subprocess.check_output(
            ["git", "show", "7fb242b:data/fantasy-positions.json"], cwd=ROOT, stderr=subprocess.DEVNULL))
        committed = {e["fantasy_name"]: float(e["price"]) for e in old["players"] if e.get("fantasy_name")}
        committed |= {e["name"]: float(e["price"]) for e in old["unmatched"] + old["coaches"]}
        same = sum(1 for r in first if committed.get(f"{r['first_name'][:1]}. {r['last_name']}") == r["quotation"])
        print(f"Round 1 list vs preseason prices committed 2026-09-21: {same} of {len(first)} identical")
    except Exception as error:
        print(f"(could not compare with committed prices: {type(error).__name__})")
    players_rows = [r for r in rows if r["position"]["name"] in POSITIONS]
    coach_rows = [r for r in rows if r["position"]["name"] == "Head Coach"]
    moved = sum(1 for r in rows if r["quotation"] != {x["id"]: x["quotation"] for x in first}.get(r["id"], r["quotation"]))
    print(f"Round {target} price list: {len(players_rows)} players, {len(coach_rows)} coaches; "
          f"{moved} prices differ from Round 1")

    ids, unmatched = match_players(players_rows, roster, lines)
    played_codes = {l.player_code for l in lines if l.played}
    print(f"matched {len(ids)} of {len(players_rows)} game players to league codes; "
          f"unmatched: {len(unmatched)}")
    lost = sorted({f"{l.player_name} ({l.team_code}, R{l.round_number})" for l in lines
                   if l.played and l.player_code not in set(ids.values())})
    print(f"players who played R1-R{target} but have no price (cannot be picked): {len(lost)}"
          + (f" -> {', '.join(lost)}" if lost else ""))
    if unmatched:
        hot = [u for u in unmatched]
        print(f"   unmatched game players: {', '.join(hot)}")

    # ---- the model, cut at the previous round -----------------------------
    cut_games = [replace(g, played=False, home_score=0, away_score=0)
                 if g.round_number >= target else g for g in games]
    baseline_games = api.get_games(config.BASELINE_SEASON)
    elo = ratings.carry_over(ratings.fit_elo(baseline_games))
    mean = sum(elo.values()) / len(elo)
    for team in teams:
        elo.setdefault(team.code, mean)
    elo = ratings.fit_elo(cut_games, initial=elo)
    baseline = {s.player_code: s for s in api.get_player_stats(config.BASELINE_SEASON) if s.player_code}
    current = gamelog.averages(known, season)
    state = analyze.LeagueState(
        season=season, teams=teams, players=roster, games=cut_games, stats=baseline,
        stats_season=config.BASELINE_SEASON, injuries=[], preseason=[], elo=elo, form={},
        defence=analyze._points_conceded(cut_games), current=current, with_preseason=False,
        gamelog=known,
    )
    projections = {}
    win = {}
    for game in (g for g in cut_games if g.round_number == target):
        for proj in analyze.project_game(state, game, with_preseason=False):
            projections[proj.player.code] = proj
        for team in (game.home_code, game.away_code):
            win[team] = ratings.win_probability(elo, game.home_code, game.away_code, for_team=team)

    # ---- per-player values --------------------------------------------------
    by_code_known = defaultdict(list)
    for l in known:
        by_code_known[l.player_code].append(l)
    actual_line = {l.player_code: l for l in outcome}
    club_games_before = Counter()
    for g in games:
        if g.played and g.round_number < target:
            club_games_before[g.home_code] += 1
            club_games_before[g.away_code] += 1

    picks = []
    no_projection = []
    for r in players_rows:
        code = ids.get(r["id"])
        club = CLUB[r["team"]["abbreviation"]]
        pick = Pick(r["id"], f"{r['first_name']} {r['last_name']}", r["position"]["name"], club,
                    float(r["quotation"]), code)
        own = [l for l in by_code_known.get(code, []) if l.played]
        pick.games_before = len(own)
        line = actual_line.get(code)
        pick.played_target = bool(line and line.played)
        pick.actual = line.game_points if line and line.played else 0.0
        proj = projections.get(code)
        if proj is None and own:
            no_projection.append(pick.name)
        p_win = win.get(club, 0.5)
        stats = baseline.get(code)
        n_club = club_games_before[club] or 1
        avg_min = sum(l.minutes for l in own) / len(own) if own else 0.0
        rate = stats.pir_per_minute if stats and stats.minutes > 0 else fantasy.LEAGUE_PIR_PER_MINUTE
        pick.values = {
            "model": proj.projected_pir * (1 + 0.1 * p_win) if proj else 0.0,
            "avg_played": sum(l.game_points for l in own) / len(own) if own else 0.0,
            "avg_zeros": sum(l.game_points for l in own) / n_club,
            "last_season": stats.pir if stats else 0.0,
            "minutes_x_rate": avg_min * rate,
            "hindsight": pick.actual,
        }
        picks.append(pick)
    if no_projection:
        print(f"players with games but no model projection (value 0): {', '.join(no_projection)}")

    coaches = []
    for r in coach_rows:
        club = CLUB[r["team"]["abbreviation"]]
        game = next(g for g in target_games if club in (g.home_code, g.away_code))
        margin = (game.home_score - game.away_score) * (1 if club == game.home_code else -1)
        coaches.append(Coach(r["id"], f"{r['first_name']} {r['last_name']}", club, float(r["quotation"]),
                             expected=expected_coach_points(win[club]), actual=coach_points(margin),
                             win_probability=win[club]))

    # ---- sanity: game points against the box score and the game's own -----
    print("\n--- Spot check: Round points from the box score vs the game's own number ---")
    sample = sorted((p for p in picks if p.played_target), key=lambda p: -p.actual)
    sample = sample[:3] + [p for p in sample if not actual_line[p.code].won][1:3] + \
        [p for p in sample if actual_line[p.code].pir < 0][:1]
    sample = list({p.id: p for p in sample}.values())
    for p in sample:
        l = actual_line[p.code]
        theirs = game_points_from_game(p.id, md)
        print(f"  {p.name:24} {p.club} PIR {l.pir:5.1f} {'won ' if l.won else 'lost'} -> "
              f"{'PIR x 1.1' if l.won else 'PIR    '} = {l.game_points:6.2f}   game says "
              f"{theirs['fantasy_pts'] if theirs else '?'}")

    # ---- pools ----------------------------------------------------------------
    pools = {
        "a: no injury knowledge": [p for p in picks if p.games_before > 0],
        "b: perfect availability": [p for p in picks if p.games_before > 0 and p.played_target],
    }
    every = picks  # the ceiling may use anyone the game priced
    strategies = [
        ("1 model", "model", "repo projection (last season + R1-R2), PIR x (1 + 0.1 x win chance)"),
        ("2 avg played", "avg_played", f"R1-R{target - 1} average game points, games played only"),
        ("3 avg w/ zeros", "avg_zeros", f"R1-R{target - 1} average game points, missed games as 0"),
        ("4 last season", "last_season", "last season PIR per game"),
        ("5 min x rate", "minutes_x_rate", f"R1-R{target - 1} minutes per game played x last-season PIR/min"),
    ]
    expected = lambda c: c.expected
    actual_value = lambda p: p.actual
    actual_coach = lambda c: c.actual

    print("\n--- Coaches: Elo win chance before the round, expected and actual coach points ---")
    for c in sorted(coaches, key=lambda c: -c.expected):
        print(f"  {c.name:22} {c.club} {c.price:5.1f}  win {c.win_probability:4.0%}  "
              f"expected {c.expected:6.2f}  actual {c.actual:+d}")

    ceiling = solve(every, coaches, actual_value, actual_coach)
    ceiling_points = ceiling.score(actual_value, actual_coach)

    def show(label, lineup, metric):
        value = (lambda p: p.values[metric])
        proj = lineup.score(value, expected if metric != "hindsight" else actual_coach)
        act = lineup.score(actual_value, actual_coach)
        problems = check(lineup)
        print(f"\n  [{label}] cost {lineup.cost:.1f}, formation "
              f"{'-'.join(str(sum(p.position == pos for p in lineup.starters)) for pos in POSITIONS)}, "
              f"projected {proj:.1f}, ACTUAL {act:.1f} ({act / ceiling_points:.0%} of ceiling), "
              f"rules: {'OK' if not problems else 'BROKEN ' + '; '.join(problems)}")
        order = [lineup.captain] + [p for p in lineup.starters if p is not lineup.captain] + \
            [lineup.sixth] + lineup.bench
        for p in order:
            role = ("CAPTAIN" if p is lineup.captain else "start" if p in lineup.starters
                    else "6th" if p is lineup.sixth else "bench")
            print(f"    {role:8}{p.name:26}{p.position[0]} {p.club} {p.price:5.1f}  "
                  f"value {p.values[metric]:6.2f}  actual {p.actual:6.2f}"
                  f"{'' if p.played_target else '  (did not play)'}  x{lineup.weight(p)}")
        c = lineup.coach
        print(f"    coach   {c.name:26}  {c.club} {c.price:5.1f}  expected {c.expected:6.2f}  actual {c.actual:+d}")
        return proj, act, problems

    print(f"\n=== Hindsight ceiling (anyone priced, actual Round {target} points) ===")
    show("6 hindsight", ceiling, "hindsight")
    # The optimiser's lineup must be the best lineup for its own squad.
    again = best_lineup(ceiling.players, ceiling.coach, actual_value)
    assert abs(again.score(actual_value, actual_coach) - ceiling_points) < 1e-6

    print("\n--- How well each ranking lines up with actual Round", target, "points, player by player ---")
    for pool_name, pool in pools.items():
        actual = np.array([p.actual for p in pool])
        rank = lambda a: np.argsort(np.argsort(a)).astype(float)
        cells = []
        for label, metric, _ in strategies:
            v = np.array([p.values[metric] for p in pool])
            cells.append(f"{label}: r={np.corrcoef(v, actual)[0, 1]:.2f} rank-r={np.corrcoef(rank(v), rank(actual))[0, 1]:.2f}")
        print(f"  pool {pool_name} ({len(pool)} players): " + "; ".join(cells))

    summary = {}
    rng = np.random.default_rng(args.seed)
    for pool_name, pool in pools.items():
        print(f"\n\n=== Pool {pool_name}: {len(pool)} players ===")
        results = {}
        for label, metric, text in strategies:
            value = (lambda p, m=metric: p.values[m])
            lineup = solve(pool, coaches, value, expected)
            check_again = best_lineup(lineup.players, lineup.coach, value)
            assert abs(check_again.score(value, expected) - lineup.score(value, expected)) < 1e-6
            print(f"\n{label}: {text}")
            results[label] = show(label, lineup, metric)
        # Random squads: uniform over legal squads, lineup chosen by the model.
        random_scores = {}
        for band, low in (("random <=100", 0.0), ("random 95-100", 95.0)):
            scores, costs = [], []
            by_pos = {pos: [p for p in pool if p.position == pos] for pos in POSITIONS}
            tries = 0
            while len(scores) < args.random and tries < 5_000_000:
                tries += 1
                squad = []
                for pos in POSITIONS:
                    idx = rng.choice(len(by_pos[pos]), NEED[pos], replace=False)
                    squad += [by_pos[pos][i] for i in idx]
                coach = coaches[rng.integers(len(coaches))]
                cost = sum(p.price for p in squad) + coach.price
                if cost > BUDGET + 1e-9 or cost < low:
                    continue
                if max(Counter(p.club for p in squad).values()) > CLUB_CAP:
                    continue
                lineup = best_lineup(squad, coach, lambda p: p.values["model"])
                assert not check(lineup), (check(lineup), [(p.name, p.position, p.club) for p in squad], coach.name)
                scores.append(lineup.score(actual_value, actual_coach))
                costs.append(cost)
            arr = np.array(scores)
            random_scores[band] = (arr.mean(), np.percentile(arr, 50), np.percentile(arr, 90), len(arr), float(np.mean(costs)), tries)
            print(f"\n{band}: {len(arr)} legal squads (from {tries} draws), mean cost {np.mean(costs):.1f}; "
                  f"lineup by model; ACTUAL mean {arr.mean():.1f}, median {np.percentile(arr, 50):.1f}, "
                  f"90th pct {np.percentile(arr, 90):.1f}, best {arr.max():.1f} "
                  f"({arr.mean() / ceiling_points:.0%} of ceiling on average)")
        summary[pool_name] = (results, random_scores)

    print("\n\n=== SUMMARY: Round", target, "actual points (prices = the game's Round", target, "list) ===")
    print(f"Hindsight ceiling: {ceiling_points:.1f}")
    head = f"{'strategy':18}" + "".join(f"{name:>34}" for name in pools)
    print(head)
    for label, _, _ in strategies:
        cells = []
        for pool_name in pools:
            proj, act, problems = summary[pool_name][0][label]
            cells.append(f"{act:7.1f} ({act / ceiling_points:4.0%}) proj {proj:6.1f}{'' if not problems else ' !'}")
        print(f"{label:18}" + "".join(f"{c:>34}" for c in cells))
    for band in ("random <=100", "random 95-100"):
        cells = []
        for pool_name in pools:
            mean_, med, p90, n, cost, _ = summary[pool_name][1][band]
            cells.append(f"{mean_:7.1f} ({mean_ / ceiling_points:4.0%}) mean of {n}")
        print(f"{band:18}" + "".join(f"{c:>34}" for c in cells))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
