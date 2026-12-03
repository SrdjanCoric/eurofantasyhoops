"""Build design/mockup/dashboard.html from real season data (mock-up only)."""
import json
import re
import statistics
from collections import Counter, defaultdict
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

from elfantasy import api, gamelog, prices
from elfantasy.http import get_json

HERE = Path(__file__).parent
OUT = Path("/Users/srdjancoric/Dropbox/Projects/euroleague-fantasy/design/mockup")
MAN = json.loads((OUT / "img/manifest.json").read_text())
SEASON = "E2026"
ROUND = 14  # last round played
TZ = ZoneInfo("Europe/Belgrade")
CODE = {"RMB": "MAD", "PAO": "PAN", "KBA": "BAS", "VBC": "PAM", "EFS": "IST", "MTA": "TEL",
        "BJK": "BES", "CZV": "RED", "FBT": "ULK", "PBB": "PRS", "BAY": "MUN"}
BACK = {v: k for k, v in CODE.items()}
SHORT = {c: (v["short"] or v["name"]) for c, v in MAN["clubs"].items()}
# Order among clubs level on wins, as the reference shows it after round 14. Point difference
# reproduces 18 of the 20 places; the reference's exact rule is not published, so it is pinned.
REF_ORDER = "OLY PAM PAN ULK DUB MAD RED BAR PAR ZAL PRS HTA IST VIR BES MIL MUN TEL ASV BAS".split()
VALUE_MIN_GAMES = 9   # reproduces the reference's value board
LEADER_MIN_GAMES = 5

ab = lambda c: BACK.get(c, c)

games = api.get_games(SEASON)
played = sorted([g for g in games if g.played], key=lambda g: (g.round_number, g.game_code))
upcoming = sorted([g for g in games if not g.played], key=lambda g: (g.round_number, g.date, g.game_code))
lines = gamelog.fetch(SEASON, played)
rows = prices.matchday_rows(49, 1542, prices.token())

# ---- extra box-score fields the reader does not carry yet, from the same cached payloads ----
RAW = {}    # (game, player code) -> stats
TEAM = {}   # (game, club) -> team totals
POSN = {}   # player code -> Guard / Forward / Center
for g in played:
    payload = get_json(gamelog._url(SEASON, g.game_code), ttl=gamelog.SETTLED_TTL)
    for side, club in (("local", g.home_code), ("road", g.away_code)):
        block = payload.get(side) or {}
        TEAM[(g.game_code, club)] = block.get("total") or {}
        for entry in block.get("players") or []:
            code = ((entry.get("player") or {}).get("person") or {}).get("code")
            if code:
                RAW[(g.game_code, code)] = entry.get("stats") or {}
                if (entry.get("player") or {}).get("positionName"):
                    POSN[code] = entry["player"]["positionName"]

by = defaultdict(list)
for l in lines:
    if l.played:
        by[(l.team_code, l.player_code)].append(l)


def toks(s):
    return frozenset(t for t in re.split(r"[^a-z0-9]+", s.lower().replace("'", "")) if t)


def disp(name):
    last, _, first = name.partition(",")
    out = f"{first.strip().title()} {last.strip().title()}".strip()
    return " ".join(w.upper() if w.lower() in {"tj", "iv", "ii", "iii", "rj", "aj", "dj", "pj", "jr"} else w for w in out.split())


MAN_TOK = {toks(k): k for k in MAN["players"]}
FILES = {toks(f.name[2:-4]): f.name for f in (OUT / "img").glob("p-*.png")}


def photo(name, cls="av", lazy=False):
    m = MAN["players"].get(name) or MAN["players"].get(MAN_TOK.get(toks(name), ""))
    if m and m["img"]:
        return f'<img class="{cls}" src="{m["img"]}" alt=""{" loading=lazy" if lazy else ""}>'
    if toks(name) in FILES:  # photo on disk that the manifest does not list
        return f'<img class="{cls}" src="img/{FILES[toks(name)]}" alt=""{" loading=lazy" if lazy else ""}>'
    ini = "".join(w[0] for w in (disp(name) if "," in name else name).split()[:2]).upper()
    return f'<span class="{cls} ph">{ini}</span>'


def crest(code, cls="crest sm", lazy=False):
    return f'<img class="{cls}" src="img/club-{code.lower()}.png" alt=""{" loading=lazy" if lazy else ""}>'


# ---- injuries (names, status and notes shared with the injuries page) ----
INJ_DATA = json.loads((HERE / "dash_inj.json").read_text())
STATUS = {"out": "Out", "doubt": "Doubtful", "gtd": "Game-time decision", "exp": "Expected", "nis": "Not in squad", "unk": "Unknown"}
ST_ORDER = ["exp", "gtd", "nis", "doubt", "out", "unk"]
INJ = []
for name, club, pos, _price, st, note, *_ in INJ_DATA["inj"]:
    INJ.append((name, club, pos, st, note))
for name, club, st in INJ_DATA["extra"]:
    m = MAN["players"].get(MAN_TOK.get(toks(name), ""))
    pos = (m or {}).get("pos", "")[:1]
    note = "Not in the round 14 squad. No reason given." if st == "nis" else "Left out of the round 14 squad. Coach's decision."
    INJ.append((name, club, pos, st, note))
INJ.sort(key=lambda r: r[0].lower())
INJ_ST = {toks(r[0]): r[3] for r in INJ}

# ---- fixtures ----
fixtures = defaultdict(list)  # club -> upcoming (round, opponent, home)
for g in upcoming:
    fixtures[g.home_code].append((g.round_number, g.away_code, True))
    fixtures[g.away_code].append((g.round_number, g.home_code, False))
NEXT_ROUND = upcoming[0].round_number
FRI = {c for g in upcoming if g.round_number == NEXT_ROUND and g.date.astimezone(TZ).weekday() == 4 for c in (g.home_code, g.away_code)}

# ---- what each club gives away to each position (fantasy points per game, all opposing players) ----
conc = defaultdict(float)
ngames = Counter()
for g in played:
    ngames[g.home_code] += 1
    ngames[g.away_code] += 1
for l in lines:
    if l.played and POSN.get(l.player_code):
        conc[(l.opponent, POSN[l.player_code][0])] += l.game_points
ALLOW = {k: v / ngames[k[0]] for k, v in conc.items()}
# The same per rotation player (10+ minutes), so guards, forwards and centers share one scale.
ROTATION_MIN = 10
rsum, rcnt, hsum, hcnt = defaultdict(float), Counter(), defaultdict(float), Counter()
for l in lines:
    if l.minutes >= ROTATION_MIN and POSN.get(l.player_code):
        pos = POSN[l.player_code][0]
        rsum[(l.opponent, pos)] += l.game_points
        rcnt[(l.opponent, pos)] += 1
        hsum[(pos, l.home)] += l.game_points
        hcnt[(pos, l.home)] += 1
ALLOW_P = {k: v / rcnt[k] for k, v in rsum.items()}
# home boost: half the gap between what a rotation player scores at home and away
HOME = {p: (hsum[(p, True)] / hcnt[(p, True)] - hsum[(p, False)] / hcnt[(p, False)]) / 2 for p in "GFC"}


def ease(club, pos, opp, home):
    return ALLOW_P.get((opp, pos), 0) + (HOME[pos] if home else -HOME[pos])


pairs = sorted(ease(c, p, o, h) for c, fx in fixtures.items() for p in "GFC" for (_r, o, h) in fx[:5])


def diff5(score):
    """1 = easiest fifth of all upcoming player-fixture pairs, 5 = hardest."""
    below = sum(1 for x in pairs if x < score) / len(pairs)
    return 5 - min(4, int(below * 5))


# ---- players ----
price = {}
for r in rows:
    if r.get("position", {}).get("name") == "Head Coach":
        continue
    club = CODE.get(r["team"]["abbreviation"], r["team"]["abbreviation"])
    price[(club, r["last_name"].upper(), r["first_name"][:1].upper())] = r
SUFFIX = {"jr", "sr", "ii", "iii", "iv"}
price_tok = {(k[0], toks(f'{r["first_name"]} {r["last_name"]}') - SUFFIX): r for k, r in price.items()}
_last = defaultdict(list)
for k, r in price.items():
    _last[(k[0], toks(r["last_name"]) - SUFFIX)].append(r)
price_last = {k: v[0] for k, v in _last.items() if len(v) == 1}  # surname unique in the club
club_rounds = defaultdict(list)
for g in played:
    club_rounds[g.home_code].append(g.game_code)
    club_rounds[g.away_code].append(g.game_code)


def pct(a, b):
    return 100 * a / b if b else 0.0


def role_of(p):
    """Placeholder rule from box-score averages; the reference's own rule is not published."""
    if p["gp"] < 4 or p["min"] < 9:
        return ""
    fga = p["a2"] + p["a3"]
    three = p["a3"] / fga if fga else 0
    per30 = lambda k: p[k] / p["min"] * 30
    if p["usg"] >= 23.5 and per30("pts") >= 15:
        return "scorer"
    if per30("ast") >= 4.3:
        return "creator"
    if three < 0.33 and (p["pos"] == "C" or per30("reb") >= 5.5):
        return "inside"
    if three >= 0.4:
        return "shooter"
    return "helper"


players, unmatched = [], []
for (club, code), ls in by.items():
    name = ls[-1].player_name
    last, _, first = name.partition(",")
    r = (price.get((club, last.strip().upper(), first.strip()[:1].upper())) or price_tok.get((club, toks(name) - SUFFIX))
         or price_last.get((club, toks(last) - SUFFIX)))
    if not r:
        unmatched.append((club, name, len(ls)))
        continue
    n = len(ls)
    f = [x.game_points for x in ls]
    raw = [RAW.get((x.game_code, code), {}) for x in ls]
    tot = lambda k: sum(float(s.get(k) or 0) for s in raw)
    mean = lambda a: sum(getattr(x, a) for x in ls) / n
    m2, a2, m3, a3, ftm, fta = (tot(k) for k in ("fieldGoalsMade2", "fieldGoalsAttempted2", "fieldGoalsMade3", "fieldGoalsAttempted3", "freeThrowsMade", "freeThrowsAttempted"))
    pts_tot = sum(x.points for x in ls)
    fga = a2 + a3
    cr = float(r["quotation"])
    fpt = sum(f) / n
    sd = statistics.pstdev(f) if n > 1 else 0
    cv = sd / fpt if fpt > 0 else 9
    # usage: share of the club's possessions he finishes while on court
    poss = fga + 0.44 * fta + sum(x.turnovers for x in ls)
    tposs = tmin = 0.0
    for x in ls:
        t = TEAM.get((x.game_code, club), {})
        tposs += float(t.get("fieldGoalsAttemptedTotal") or 0) + 0.44 * float(t.get("freeThrowsAttempted") or 0) + float(t.get("turnovers") or 0)
        tmin += float(t.get("timePlayed") or 0) / 60  # the team total is game length (40 min), not 200 player-minutes
    pmin = sum(x.minutes for x in ls)
    usg = 100 * poss * tmin / (pmin * tposs) if pmin and tposs else 0.0
    last3_codes = set(club_rounds[club][-3:])
    recent = any(x.game_code in last3_codes for x in ls)
    l3 = ls[-3:]
    has_l3 = n >= 4 and recent
    pos = r["position"]["name"][0]
    fx = fixtures[club][:5]
    sched = [(rn, opp, home, diff5(ease(club, pos, opp, home))) for rn, opp, home in fx]
    p = dict(
        name=name, club=club, abbr=ab(club), pos=pos, cr=cr, own=float(r.get("popularity") or 0) * 100, gp=n,
        fpt=fpt, f3=sum(f[-3:]) / len(f[-3:]), f5=sum(f[-5:]) / len(f[-5:]), val=fpt / cr,
        min=mean("minutes"), pir=mean("pir"), pts=mean("points"), reb=mean("rebounds"),
        oreb=tot("offensiveRebounds") / n, dreb=tot("defensiveRebounds") / n, ast=mean("assists"),
        stl=mean("steals"), blk=mean("blocks"), to=mean("turnovers"), pf=mean("fouls_committed"), fd=mean("fouls_drawn"),
        pps=(2 * m2 + 3 * m3) / fga if fga else 0.0, m2=m2 / n, a2=a2 / n, p2=pct(m2, a2), m3=m3 / n, a3=a3 / n, p3=pct(m3, a3),
        ftm=ftm / n, fta=fta / n, ftp=pct(ftm, fta), ts=pct(pts_tot, 2 * (fga + 0.44 * fta)), efg=pct(m2 + 1.5 * m3, fga),
        sched=sched, odb=ALLOW_P.get((fx[0][1], pos)) if fx else None,
        minl3=sum(x.minutes for x in l3) / len(l3) if has_l3 else None,
        dl3=(sum(f[-3:]) / len(f[-3:]) - fpt) if has_l3 else None,
        fpi=statistics.quantiles(f, n=5, method="inclusive")[3] if n >= 3 else None,
        usg=usg, diff=fpt - cr, x1=pct(sum(1 for v in f if v >= cr), n), x15=pct(sum(1 for v in f if v >= 1.5 * cr), n),
        tag="bal" if n < 5 else "safe" if cv < 0.7 else "bal" if cv < 1.0 else "boom", small=n < 8,
        out=INJ_ST.get(toks(disp(name))) == "out", day="Fri" if club in FRI else "Thu",
        slug="-".join(sorted(toks(name))) + "-" + club.lower(),
    )
    p["role"] = role_of(p)
    players.append(p)
players.sort(key=lambda p: -p["fpt"])
TAG = {"safe": ("tag-safe", "SAFE"), "bal": ("tag-bal", "BAL"), "boom": ("tag-boom", "BOOM")}

# (key, header, set: b = both views, s = statistics, a = fantasy analysis, tooltip)
COLS = [
    ("name", "Player", "b", ""), ("pos", "Pos", "b", "G guard, F forward, C center"), ("club", "Club", "b", ""),
    ("cr", "Credits", "b", "Price in the fantasy game"), ("fpt", "Pts", "b", "Fantasy points per game"),
    ("f3", "Last 3", "b", "Fantasy points, last 3 games played"), ("f5", "Last 5", "b", "Fantasy points, last 5 games played"),
    ("val", "Pts/cr", "b", "Fantasy points per credit"), ("own", "Own %", "s", "Share of fantasy squads holding him"),
    ("sched", "Next 5", "a", "Next five opponents. Green is easier, red is harder"), ("odb", "Opp D", "a", "Fantasy points a regular (10+ minutes) at his position scores against the next opponent. Lower is harder"),
    ("gp", "GP", "b", "Games played"),
    ("min", "Min", "s", "Minutes per game"), ("pir", "PIR", "s", "Performance index rating per game"), ("pts", "Points", "s", "Points per game"),
    ("reb", "Reb", "s", "Rebounds per game"), ("oreb", "OReb", "s", "Offensive rebounds per game"), ("dreb", "DReb", "s", "Defensive rebounds per game"),
    ("ast", "Ast", "s", "Assists per game"), ("stl", "Stl", "s", "Steals per game"), ("blk", "Blk", "s", "Blocks per game"),
    ("to", "TO", "s", "Turnovers per game"), ("pf", "PF", "s", "Fouls committed per game"), ("fd", "FD", "s", "Fouls drawn per game"),
    ("pps", "PPS", "s", "Points per shot from the field"), ("m2", "2PM", "s", "Two-pointers made per game"), ("a2", "2PA", "s", "Two-pointers tried per game"),
    ("p2", "2P%", "s", "Two-point percentage"), ("m3", "3PM", "s", "Three-pointers made per game"), ("a3", "3PA", "s", "Three-pointers tried per game"),
    ("p3", "3P%", "s", "Three-point percentage"), ("ftm", "FTM", "s", "Free throws made per game"), ("fta", "FTA", "s", "Free throws tried per game"),
    ("ftp", "FT%", "s", "Free-throw percentage"), ("ts", "TS%", "s", "True shooting percentage"), ("efg", "eFG%", "s", "Effective field-goal percentage"),
    ("minl3", "Min L3", "a", "Minutes per game, last 3 games"), ("dl3", "Δ L3", "a", "Last 3 minus season fantasy points. Plus means he is heating up"),
    ("fpi", "FPI", "a", "Fantasy ceiling: he beats this in one game out of five"), ("usg", "USG%", "a", "Share of his club's attacks he finishes while on court"),
    ("diff", "Diff", "a", "Fantasy points minus price"), ("x1", "Hit 1×", "a", "Share of games where his fantasy points reached his price"),
    ("x15", "Hit 1.5×", "a", "Share of games where his fantasy points reached 1.5 times his price"),
]
DEC2 = {"val", "pps"}
SIGNED = {"dl3", "diff"}
PCT0 = {"x1", "x15"}


def cell(p, key, kind):
    cls = "" if kind == "b" else f" class={kind}"
    v = p[key]
    if key == "sched":
        if not v:
            return f"<td{cls} data-v=\"\">–</td>"
        chips = "".join(
            f'<i class="f{d}" title="Round {rn} · {"home" if home else "away"} v {ab(opp)} · difficulty {d} of 5">{ab(opp) if home else ab(opp).lower()}</i>'
            for rn, opp, home, d in v)
        return f'<td{cls} data-v="{sum(d for *_x, d in v) / len(v):.2f}"><span class="n5">{chips}</span></td>'
    if v is None:
        return f'<td{cls} data-v="">–</td>'
    if key == "fpt":
        return f'<td class="hi">{v:.1f}</td>'
    if key == "gp":
        return f"<td{cls}>{v}</td>"
    if key == "pir":
        return f"<td{cls}><b>{v:.1f}</b></td>"
    if key in SIGNED:
        tone = "up-t" if v > 0.05 else "dn-t" if v < -0.05 else ""
        return f'<td{cls} data-v="{v:.2f}"><span class="{tone}">{v:+.1f}</span></td>'
    if key in PCT0:
        return f'<td{cls} data-v="{v:.1f}">{v:.0f}%</td>'
    return f"<td{cls}>{v:.{2 if key in DEC2 else 1}f}</td>"


def trow(p):
    tags = f'<span class="tag {TAG[p["tag"]][0]}">{TAG[p["tag"]][1]}</span>'
    if p["small"]:
        tags += ' <span class="tag-small">Small sample</span>'
    if p["out"]:
        tags += ' <span class="pill st-out">Out</span>'
    tags += f' <span class="tag tag-day">{p["day"]}</span>'
    nm = escape(disp(p["name"]))
    head = (
        f'<tr data-n="{nm.lower()}" data-pos="{p["pos"]}" data-club="{p["abbr"]}" data-role="{p["role"]}" data-id="{p["slug"]}">'
        f'<td data-v="{nm.lower()}"><span class="who"><button class="star" aria-label="Follow {nm}" aria-pressed="false">☆</button>{photo(p["name"], lazy=True)}'
        f'<a href="player.html">{nm}</a> {tags}</span></td>'
        f'<td>{p["pos"]}</td><td data-v="{p["abbr"]}"><span class="who" style="justify-content:flex-end">{crest(p["club"], lazy=True)}{p["abbr"]}</span></td>'
    )
    return head + "".join(cell(p, k, kind) for k, _h, kind, _t in COLS[3:]) + "</tr>"


def thead():
    out = []
    for k, h, kind, tip in COLS:
        cls = "" if kind == "b" else f' class="{kind}"'
        out.append(f'<th{cls} data-k="{k}"{" title=" + chr(34) + escape(tip) + chr(34) if tip else ""}{" aria-sort=descending" if k == "fpt" else ""}>{h}</th>')
    return "".join(out)


table = "\n".join(trow(p) for p in players)

# value board
val = sorted([p for p in players if p["gp"] >= VALUE_MIN_GAMES], key=lambda p: (-round(p["val"], 2), -p["fpt"]))[:12]
value = "\n".join(
    f'<a class="lr" href="player.html">{photo(p["name"])}<span class="nm">{escape(disp(p["name"]))}</span>'
    f'<span class="val mt">{p["cr"]:.1f} cr · {p["abbr"]}</span><span class="valnum">{p["val"]:.2f}</span></a>' for p in val)

# season leaders: top five per statistic, for the dropdown
LEAD_STATS = [("pir", "PIR", 1), ("pts", "Points", 1), ("reb", "Rebounds", 1), ("oreb", "Offensive rebounds", 1), ("dreb", "Defensive rebounds", 1),
              ("ast", "Assists", 1), ("stl", "Steals", 1), ("blk", "Blocks", 1), ("min", "Minutes", 1), ("fpt", "Fantasy points", 1)]
eligible = [p for p in players if p["gp"] >= LEADER_MIN_GAMES]
leaders = {}
for k, _label, _d in LEAD_STATS:
    # level on the shown figure: the player with more games goes first, as on the reference
    top = sorted(eligible, key=lambda p: (-round(p[k], 1), -p["gp"], -p[k]))[:5]
    leaders[k] = [[disp(p["name"]), p["abbr"], photo(p["name"]), f"{p[k]:.1f}"] for p in top]
leader_opts = "".join(f'<option value="{k}"{" selected" if k == "reb" else ""}>{label}</option>' for k, label, _d in LEAD_STATS)

# round in numbers: best PIR, more points first when level
rlast = sorted([l for l in lines if l.round_number == ROUND and l.played], key=lambda l: (-l.pir, -l.points))
avg = {(p["club"], p["name"]): p["pir"] for p in players}
posn = {(p["club"], p["name"]): p["pos"] for p in players}
top5 = "\n".join(
    f'<a class="lr" href="player.html"><span class="rk">{i}</span>{photo(l.player_name)}<span class="nm">{escape(disp(l.player_name))}</span>'
    f'<span class="val mt">{l.points:.0f} PTS · {l.rebounds:.0f} REB · {l.assists:.0f} AST</span><span class="val big">{l.pir:.0f}</span></a>'
    for i, l in enumerate(rlast[:5], 1))
sur = max((l for l in rlast if (l.team_code, l.player_name) in avg), key=lambda l: l.pir - avg[(l.team_code, l.player_name)])
sur_delta = sur.pir - avg[(sur.team_code, sur.player_name)]
mvp = rlast[0]
best = max((p for p in players if p["gp"] >= 8), key=lambda p: p["pir"])

# ---- standings: all, home, away ----
res = defaultdict(list)  # club -> (home?, won?, for, against)
for g in played:
    res[g.home_code].append((True, g.home_score > g.away_score, g.home_score, g.away_score))
    res[g.away_code].append((False, g.away_score > g.home_score, g.away_score, g.home_score))


def record(club, venue):
    gs = [x for x in res[club] if venue == "all" or x[0] == (venue == "home")]
    w = sum(x[1] for x in gs)
    return dict(club=club, w=w, l=len(gs) - w, pct=w / len(gs) if gs else 0, pf=sum(x[2] for x in gs), pa=sum(x[3] for x in gs), form=[x[1] for x in gs[-5:]], n=len(gs))


def ordered(venue):
    recs = [record(c, venue) for c in res]
    if venue == "all":
        return sorted(recs, key=lambda r: (-r["pct"], REF_ORDER.index(r["club"])))
    return sorted(recs, key=lambda r: (-r["pct"], -(r["pf"] - r["pa"]), -r["w"]))


def form_html(form):
    return '<span class="form">' + "".join(f'<i class="{"w" if w else "l"}">{"W" if w else "L"}</i>' for w in form) + "</span>"


def pct3(x):
    return f"{x:.3f}".replace("0.", ".", 1) if x < 1 else "1.000"


def stand_rows(venue):
    out = []
    for i, r in enumerate(ordered(venue), 1):
        zone = " class=\"z1\"" if i <= 6 else " class=\"z2\"" if i <= 10 else ""
        out.append(
            f'<tr{zone}><td><a class="who" href="club.html">{crest(r["club"], "crest")}<span class="tn">{escape(SHORT.get(r["club"], r["club"]))}</span></a></td><td>{r["w"]}</td><td>{r["l"]}</td>'
            f'<td data-v="{r["pct"]:.4f}"><b>{pct3(r["pct"])}</b></td><td data-v="{sum(r["form"])}">{form_html(r["form"])}</td></tr>')
    return "\n".join(out)


def streak(club):
    gs = res[club]
    k = 0
    for x in reversed(gs):
        if x[1] != gs[-1][1]:
            break
        k += 1
    return ("W" if gs[-1][1] else "L") + str(k)


full = []
for i, r in enumerate(ordered("all"), 1):
    h, a = record(r["club"], "home"), record(r["club"], "away")
    d = (r["pf"] - r["pa"]) / r["n"]
    full.append(
        f'<tr{" class=z1" if i <= 6 else " class=z2" if i <= 10 else ""}><td data-v="{i}"><span class="who"><span class="rk">{i}</span>{crest(r["club"], "crest")}{escape(SHORT.get(r["club"], r["club"]))}</span></td>'
        f'<td>{r["w"]}</td><td>{r["l"]}</td><td data-v="{r["pct"]:.4f}"><b>{pct3(r["pct"])}</b></td>'
        f'<td data-v="{h["pct"]:.4f}">{h["w"]}-{h["l"]}</td><td data-v="{a["pct"]:.4f}">{a["w"]}-{a["l"]}</td>'
        f'<td>{r["pf"] / r["n"]:.1f}</td><td>{r["pa"] / r["n"]:.1f}</td><td data-v="{d:.2f}"><span class="{"up-t" if d > 0 else "dn-t"}">{d:+.1f}</span></td>'
        f'<td data-v="{(1 if streak(r["club"])[0] == "W" else -1) * int(streak(r["club"])[1:])}">{streak(r["club"])}</td><td data-v="{sum(r["form"])}">{form_html(r["form"])}</td></tr>')

# ---- schedule: every round, for the round picker ----
sched = defaultdict(list)
for g in sorted(games, key=lambda g: (g.round_number, g.date or 0, g.game_code)):
    when = g.date.astimezone(TZ)
    sched[g.round_number].append([
        when.strftime("%a %-d %b"), when.strftime("%H:%M"), ab(g.home_code), g.home_code.lower(), ab(g.away_code), g.away_code.lower(),
        f"{g.home_score}–{g.away_score}" if g.played else ""])
rounds_played = max(g.round_number for g in played)

# round preview list (next round)
fixlist = "\n".join(
    f'<a class="lr sunk" href="match.html">{crest(g.home_code, "crest")}<span class="nm">{ab(g.home_code)}</span>'
    f'<span class="mt" style="margin-inline:auto">{g.date.astimezone(TZ).strftime("%a %H:%M")}</span>'
    f'<span class="nm">{ab(g.away_code)}</span>{crest(g.away_code, "crest")}</a>' for g in upcoming if g.round_number == NEXT_ROUND)

# ---- injury card ----
inj_html = "\n".join(
    f'<div class="lr" data-st="{st}" data-club="{club}" style="align-items:flex-start">{photo(name, "av lg", lazy=True)}'
    f'<div style="min-width:0;flex:1"><div>{escape(name)} <span class="mt">{pos}</span></div><div class="small muted" style="font-weight:400;white-space:normal">{escape(note)}</div>'
    f'<span class="pill st-{st}" style="margin-top:5px">{STATUS[st]}</span></div>{crest(CODE.get(club, club), "crest", lazy=True)}</div>'
    for name, club, pos, st, note in INJ)
stc, clc = Counter(r[3] for r in INJ), Counter(r[1] for r in INJ)
inj_status_opts = f'<option value="">All statuses ({len(INJ)})</option>' + "".join(f'<option value="{s}">{STATUS[s]} ({stc[s]})</option>' for s in ST_ORDER if stc[s])
inj_club_opts = f'<option value="">All clubs ({len(clc)})</option>' + "".join(f'<option value="{c}">{c} ({clc[c]})</option>' for c in sorted(clc))

# ---- defence vs position, all clubs ----
dvp = []
rank = {p: {c: i for i, c in enumerate(sorted(res, key=lambda c: -ALLOW.get((c, p), 0)), 1)} for p in "GFC"}
band = lambda r: 1 if r <= 4 else 2 if r <= 8 else 3 if r <= 12 else 4 if r <= 16 else 5
for c in sorted(res, key=lambda c: -sum(ALLOW.get((c, p), 0) for p in "GFC")):
    cells = "".join(
        f'<td{" class=hi" if rank[p][c] == 1 else ""}>{ALLOW.get((c, p), 0):.1f}</td><td><span class="fdr f{band(rank[p][c])}">{rank[p][c]}</span></td>' for p in "GFC")
    dvp.append(f'<tr><td><span class="who">{crest(c, "crest")}{escape(SHORT.get(c, c))}</span></td>{cells}<td>{sum(ALLOW.get((c, p), 0) for p in "GFC"):.1f}</td></tr>')

club_opts = "".join(f"<option>{c}</option>" for c in sorted({p["abbr"] for p in players}))

page = (HERE / "dashboard.tpl.html").read_text()
subs = dict(
    TABLE=table, THEAD=thead(), VALUE=value, TOP5=top5, FIXLIST=fixlist, INJ=inj_html, INJ_N=str(len(INJ)),
    INJ_STATUS=inj_status_opts, INJ_CLUB=inj_club_opts, LEADER_OPTS=leader_opts, LEADERS_JSON=json.dumps(leaders, ensure_ascii=False),
    STAND_ALL=stand_rows("all"), STAND_HOME=stand_rows("home"), STAND_AWAY=stand_rows("away"), FULLTABLE="\n".join(full),
    SCHED_JSON=json.dumps(sched, ensure_ascii=False, separators=(",", ":")), NEXT_ROUND=str(NEXT_ROUND), LAST_ROUND=str(rounds_played),
    DVP="\n".join(dvp), CLUB_OPTS=club_opts, COUNT=str(len(players)),
    MVP_NAME=disp(mvp.player_name), MVP_PIR=f"{mvp.pir:.0f}", MVP_IMG=photo(mvp.player_name, "av sq"),
    MVP_SUB=f'{SHORT.get(mvp.team_code, mvp.team_code)} · {posn.get((mvp.team_code, mvp.player_name), "")}',
    BEST_NAME=disp(best["name"]), BEST_PIR=f'{best["pir"]:.1f}', BEST_IMG=photo(best["name"], "av sq"),
    BEST_SUB=f'{SHORT.get(best["club"], best["club"])} · {best["pos"]}',
    SUR_NAME=disp(sur.player_name), SUR_IMG=photo(sur.player_name, "av sq"), SUR_PIR=f"{sur.pir:.0f}",
    SUR_SUB=f"Surprise of the round · {ab(sur.team_code)}", SUR_DELTA=f"+{sur_delta:.1f} above his average",
)
for k, v in subs.items():
    page = page.replace("{{" + k + "}}", v)
left = re.findall(r"\{\{\w+\}\}", page)
assert not left, left
(OUT / "dashboard.html").write_text(page)

by_name = {disp(p["name"]): p for p in players}
print("wrote dashboard.html", len(page), "bytes;", len(players), "players; unmatched", unmatched)
print("no photo:", [disp(p["name"]) for p in players if "ph" in photo(p["name"])], [r[0] for r in INJ if "ph" in photo(r[0])])
print("value:", [(disp(p["name"]), round(p["val"], 2), p["gp"]) for p in val])
print("reb:", leaders["reb"], "| round:", [(disp(l.player_name), l.pir) for l in rlast[:5]])
for nm in ("Sasha Vezenkov", "Zacharie Perrin", "Theo Maledon"):
    p = by_name.get(nm)
    if p:
        print(nm, {k: (round(v, 2) if isinstance(v, float) else v) for k, v in p.items() if k not in ("name", "slug")})
print("roles:", Counter(p["role"] for p in players), "tags:", Counter(p["tag"] for p in players))
print("standings:", [ab(r["club"]) for r in ordered("all")])
print("home boost", {k: round(v, 2) for k, v in HOME.items()}, "opp d range", round(min(ALLOW_P.values()), 1), round(max(ALLOW_P.values()), 1), "chips", Counter(d for p in players for *_x, d in p["sched"]))
