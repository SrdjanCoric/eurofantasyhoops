#!/usr/bin/env python3
"""Writes compare/projections/prices/login/account mock-up pages."""
import json, os, re, sys

OUT = sys.argv[1]
M = "−"  # minus sign
HERE = os.path.dirname(os.path.abspath(__file__))

# real numbers, written by mockdata.py (fantasy game prices and ownership, price history, fixtures, game logs)
D = json.load(open(os.path.join(HERE, "mockdata.json")))
PL = D["players"]
BY = {p["name"]: p for p in PL}
FIT = D["fit"]

CREST = {"EFS": "ist", "VBC": "pam", "FBT": "ulk", "CZV": "red", "HTA": "hta", "MIL": "mil", "BAY": "mun",
         "PBB": "prs", "RMB": "mad", "BAR": "bar", "KBA": "bas", "MTA": "tel", "VIR": "vir", "PAR": "par",
         "BJK": "bes", "PAO": "pan", "ZAL": "zal", "DUB": "dub", "OLY": "oly", "ASV": "asv"}
CLUBNAME = {"ASV": "ASVEL", "BAR": "Barcelona", "KBA": "Baskonia", "BAY": "Bayern", "BJK": "Besiktas", "CZV": "Crvena Zvezda",
            "DUB": "Dubai", "EFS": "Efes", "FBT": "Fenerbahce", "HTA": "Hapoel TLV", "MTA": "Maccabi", "MIL": "Milan",
            "OLY": "Olympiacos", "PAO": "Panathinaikos", "PBB": "Paris", "PAR": "Partizan", "RMB": "Real Madrid",
            "VBC": "Valencia", "VIR": "Virtus", "ZAL": "Zalgiris"}
OUT_PILL = '<span class="pill st-out">Out</span>'
DASH = "—"

# consistency tags as the dashboard shows them
_dash = open(os.path.join(OUT, "dashboard.html")).read()
TAGS = dict(re.findall(r'player\.html">([^<]+)</a> <span class="tag tag-([a-z]+)">', _dash))
TAGTXT = {"safe": "SAFE", "bal": "BAL", "boom": "BOOM"}


def opp_label(p, rnd=15):
    fx = p["fix"][str(rnd)]
    return ("vs " if fx["ha"] == "H" else "at ") + fx["opp"]


# example projection: recent form, moved a little for the opponent and for home or away
FACT = {1: 1.08, 2: 1.04, 3: 1.0, 4: 0.96, 5: 0.92}


# first round back for the players the injury page says are out of round 15 only
BACK = {"Kenneth Faried": 16, "Tadas Sedekerskis": 16, "Rodions Kurucs": 16}


def proj(p, rnd):
    if p["out"] and rnd < BACK.get(p["name"], 99):
        return None
    fx = p["fix"][str(rnd)]
    base = 0.6 * p["l5"] + 0.4 * p["fp"]
    return round(base * FACT[fx["d"]] * (1.02 if fx["ha"] == "H" else 0.98), 1)


# example price model: fitted on how prices really moved against the last-4 average this season
def exp_change(p):
    return round(FIT["a"] + FIT["b"] * (p["l4"] - p["cr"]), 1)


def break_even(p):
    # the score that pulls his form (last-4 average and the next game, weighed evenly) back to the level his price asks for
    return max(0.0, 2 * (p["cr"] - FIT["a"] / FIT["b"]) - p["l4"])


def head(title, style=""):
    st = ("<style>\n" + style.strip("\n") + "\n</style>\n") if style else ""
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{title} | Euro Fantasy Hoops</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="site.css">
{st}</head>
<body>
<div class="page">
"""


def tail(script=""):
    sc = ("<script>\n" + script.strip("\n") + "\n</script>\n") if script else ""
    return f"""
  <div id="site-footer"></div>
</div>
<script src="site.js"></script>
{sc}</body>
</html>
"""


HEAD_STYLE = """
.pagehead{padding:20px 4px 8px}
@media (max-width:720px){.pagehead{padding:14px 2px 4px}}
"""


def heading(eyebrow, h1, sub, login=True):
    tag = ' <span class="tag-small" style="vertical-align:middle;letter-spacing:.33px">Login</span>' if login else ""
    return f"""    <div class="pagehead">
      <div class="eyebrow">{eyebrow}</div>
      <h1 class="h1">{h1}{tag}</h1>
      <p class="small muted" style="margin:6px 0 0;max-width:90ch">{sub}</p>
    </div>
"""


def av(p, cls="av"):
    """Real photo where the manifest has one, initials otherwise."""
    if isinstance(p, str):
        p = BY[p]
    if p["img"] and os.path.exists(os.path.join(OUT, p["img"])):
        return f'<img class="{cls}" src="{p["img"]}" alt="">'
    return f'<span class="{cls} ph">{(p["first"][:1] + p["last"][:1]).upper()}</span>'


def crest(code, cls="crest sm"):
    return f'<img class="{cls}" src="img/club-{CREST[code]}.png" alt="">'


def signed(x, digits=1):
    if abs(x) < 0.05:
        return "0.0"
    return ("+" if x > 0 else M) + f"{abs(x):.{digits}f}"


def write(name, html):
    with open(f"{OUT}/{name}", "w") as f:
        f.write(html)
    print("wrote", name, len(html))


SEARCH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>'

# =====================================================================
# compare.html
# =====================================================================
# players ranked against everyone with at least 5 games
POOL = [p for p in PL if p["gp"] >= 5]


def pct(p, fn):
    v = fn(p)
    return round(100 * sum(1 for q in POOL if fn(q) <= v) / len(POOL))


def cmp_player(n, name, colour):
    p = dict(BY[name])
    fx = p["fix"]["15"]
    tag = TAGS.get(name, "bal")
    bars = [("Fantasy points", pct(p, lambda q: q["fp"]), ""), ("Points per credit", pct(p, lambda q: q["fp"] / q["cr"]), ""),
            ("Scoring", pct(p, lambda q: q["pts"]), ""), ("Rebounds", pct(p, lambda q: q["reb"]), ""),
            ("Assists", pct(p, lambda q: q["ast"]), ""), ("Steals + blocks", pct(p, lambda q: q["stl"] + q["blk"]), "def"),
            ("Minutes", pct(p, lambda q: q["mn"]), "")]
    bars = [(l, v, k or ("low" if v < 30 else "")) for l, v, k in bars]
    p.update(n=n, c=colour, hw=f'{p["h"]} cm · {p["w"]} kg', ppc=p["fp"] / p["cr"], opp=opp_label(p), fdr=fx["d"],
             tag=(tag, TAGTXT[tag]), series=[p["rounds"].get(str(r)) for r in range(3, 15)], pct=bars)
    return p


CMP = [cmp_player(1, "Sasha Vezenkov", "var(--accent)"), cmp_player(2, "Moses Wright", "var(--green)"),
       cmp_player(3, "Nadir Hifi", "var(--blue)"), cmp_player(4, "Aliou Diarra", "var(--violet)")]

CMP_STYLE = HEAD_STYLE + """
/* page-only pieces, built from site.css tokens */
.slots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
@media (max-width:1000px){.slots{grid-template-columns:repeat(2,minmax(0,1fr))}}
.slot{position:relative;display:flex;flex-direction:column;gap:10px;min-height:172px}
.slot .x{position:absolute;top:12px;right:12px;width:28px;height:28px;border:0;border-radius:9px;background:var(--tile);box-shadow:var(--sh-chip);color:var(--ink2);font-size:17px;line-height:1;display:grid;place-items:center}
.slot .x:hover{color:var(--ink)}
.slot .av.xl{width:60px;height:60px;border-radius:14px}
.slot .nm{font-size:16px;font-weight:700;letter-spacing:-.4px;line-height:1.2}
.slot .nm small{display:block;font-size:11.5px;font-weight:600;letter-spacing:0;color:var(--ink2)}
.slot .meta{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:12px;font-weight:600;color:var(--ink2)}
.slot .bot{display:flex;align-items:flex-end;justify-content:space-between;gap:8px;margin-top:auto}
.slot .bignum{font-size:28px}
.swatch{display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--c);flex:none}
.slot.empty{background:transparent;box-shadow:none;border:1.5px dashed var(--line2);justify-content:center}
.slot.empty .search{flex:none;min-width:0}
.addbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.addbar .search{flex:1 1 240px}
.addbar .search input{background:var(--tile)}
.addbar .search input:disabled{opacity:.55}
.cmp th{cursor:default}
.cmp th .who{justify-content:flex-end;font-size:11.5px}
.cmp td.hi{color:var(--accent-text);background:color-mix(in srgb,var(--accent) 14%,transparent)}
.cmp tr.grp td{padding:14px 16px 6px;font-size:10.5px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:var(--faint);border-bottom:0;background:var(--card)}
.cmp .cellrow{display:inline-flex;align-items:center;gap:7px}
.cmp[data-hide~="1"] tr>:nth-child(2),.cmp[data-hide~="2"] tr>:nth-child(3),.cmp[data-hide~="3"] tr>:nth-child(4),.cmp[data-hide~="4"] tr>:nth-child(5){display:none}
#cmp-chart{height:360px}
@media (max-width:1100px){#cmp-chart{height:280px}}
.cmp-side{grid-column:span 5}
@media (max-width:1100px){.cmp-side{grid-column:span 12}}
.pc-head{display:flex;align-items:center;gap:9px;margin-bottom:12px;font-size:13px;font-weight:700}
.slots .bar{grid-template-columns:minmax(84px,1fr) minmax(40px,1.2fr) 26px}
.slots.pc{grid-template-columns:repeat(4,minmax(0,1fr))}
@media (max-width:1000px){.slots.pc{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:720px){
  .slots.pc{grid-template-columns:minmax(0,1fr)}
  .cmp{font-size:12.5px}
  .cmp td,.cmp th{padding:10px 7px}
  .cmp td:first-child,.cmp th:first-child{white-space:normal;padding-left:12px;min-width:96px;max-width:118px;line-height:1.25}
  .cmp th .who{flex-direction:column;align-items:flex-end;gap:3px;font-size:10px}
  .cmp .cellrow{flex-direction:column;align-items:flex-end;gap:3px;font-size:11px}
  .cmp tr.grp td{padding:12px 12px 4px}
}
"""


def compare():
    slots = ""
    for p in CMP:
        slots += f"""      <article class="card slot" data-slot="{p['n']}" data-name="{p['first']} {p['last']}" style="--c:{p['c']}">
        <button class="x" id="remove-{p['n']}" type="button" aria-label="Remove {p['first']} {p['last']}" title="Remove">&times;</button>
        <a href="player.html">{av(p, 'av xl')}</a>
        <div class="nm"><small>{p['first']}</small><span class="swatch" aria-hidden="true"></span> <a href="player.html">{p['last']}</a></div>
        <div class="meta">{crest(p['club'], 'crest')}{CLUBNAME[p['club']]}</div>
        <div class="bot"><span class="meta"><span class="pos">{p['pos']}</span>{p['hw']}</span><div class="bignum">{p['cr']}<small>credits</small></div></div>
      </article>
"""
    th = "".join(f'<th scope="col"><span class="who">{av(p, "av sm")}{p["last"]}</span></th>' for p in CMP)

    def row(label, key, best, fmt="{:.1f}", suffix=""):
        tds = "".join(f'<td data-v="{fmt.format(p[key])}">{fmt.format(p[key])}{suffix}</td>' for p in CMP)
        return f'<tr data-best="{best}"><td>{label}</td>{tds}</tr>\n'

    def grp(t):
        return f'<tr class="grp"><td colspan="5">{t}</td></tr>\n'

    rows = grp("Fantasy")
    rows += row("Credits", "cr", "min")
    rows += row("Fantasy points per game", "fp", "max")
    rows += row("Last 3 games", "l3", "max")
    rows += row("Last 5 games", "l5", "max")
    rows += row("Fantasy points per credit", "ppc", "max", "{:.2f}")
    rows += row("Picked by", "own", "max", "{:.1f}", "%")
    rows += grp("Per game")
    rows += row("Minutes", "mn", "max")
    rows += row("PIR", "pir", "max")
    rows += row("Points", "pts", "max")
    rows += row("Rebounds", "reb", "max")
    rows += row("Assists", "ast", "max")
    rows += row("Steals", "stl", "max")
    rows += row("Blocks", "blk", "max")
    rows += row("Turnovers", "to", "min")
    rows += grp("Round 15")
    rows += '<tr data-best="min"><td>Next opponent</td>' + "".join(
        f'<td data-v="{p["fdr"]}"><span class="cellrow">{p["opp"]} <span class="fdr f{p["fdr"]}">{p["fdr"]}</span></span></td>' for p in CMP) + "</tr>\n"
    rows += '<tr><td>Consistency</td>' + "".join(
        f'<td><span class="tag tag-{p["tag"][0]}">{p["tag"][1]}</span></td>' for p in CMP) + "</tr>\n"

    legend = "".join(
        f'<span data-for="{p["n"]}"><i style="background:{p["c"]}"></i>{p["last"]} <span class="num" style="color:var(--faint)">last 3: {p["l3"]:.1f}</span></span>' for p in CMP)

    pcs = ""
    for p in CMP:
        bars = "".join(
            f'<div class="bar{(" " + k) if k else ""}"><span>{lab}</span><span class="track"><i style="width:{v}%"></i></span><b>{v}</b></div>'
            for lab, v, k in p["pct"])
        pcs += f"""      <section class="card" data-for="{p['n']}" style="--c:{p['c']}">
        <div class="pc-head">{av(p)}<span class="swatch" aria-hidden="true"></span>{p['first']} {p['last']} <span class="cs" style="margin-left:auto">{p['pos']} · {p['club']}</span></div>
        <div class="bars">{bars}</div>
      </section>
"""
    hot = max(CMP, key=lambda p: p["l3"])
    last2 = [p_ for p_ in hot["series"] if p_ is not None][-2:]
    peak = max(CMP, key=lambda p: max(x for x in p["series"] if x is not None))
    pk = max(x for x in peak["series"] if x is not None)
    pk_r = 3 + peak["series"].index(pk)
    gaps = [f'{p["last"]} missed ' + ", ".join(f"R{3 + i}" for i, x in enumerate(p["series"]) if x is None) for p in CMP if None in p["series"]]
    chart_note = (f'{hot["last"]} scored {last2[0]} and {last2[1]} in his last two games. '
                  f'{peak["last"]} has the highest score on the chart: {pk} in R{pk_r}.'
                  + (" " + ". ".join(gaps) + ", so his line has a gap." if gaps else ""))
    quick = [(max(CMP, key=lambda p: p["fp"]), "Most fantasy points per game"), (max(CMP, key=lambda p: p["ppc"]), "Most points per credit"),
             (hot, "Hottest last 3 games"), (min(CMP, key=lambda p: (p["fdr"], -p["fp"])), "Easiest next opponent")]
    quick_html = "".join(f'<div class="tile"><b>{p["last"]}</b><span>{t}</span></div>' for p, t in quick)
    series = ",\n    ".join(
        "{slot:%d,name:'%s',c:'%s',v:[%s]}" % (p["n"], p["last"], p["c"], ",".join("null" if x is None else str(x) for x in p["series"])) for p in CMP)

    html = head("Player Comparison", CMP_STYLE) + f"""  <div id="site-header" data-active="compare" data-bare></div>

  <main class="stack">
{heading("Tools", "Player comparison", "Pick up to four players and see them side by side. The best value in each row is highlighted.")}
    <!-- the four slots -->
    <div class="slots" id="slots">
{slots}    </div>

    <!-- add player: what the search slot does -->
    <section class="card addbar" aria-label="Add player">
      <h2 class="ct">Add player</h2>
      <label class="search">{SEARCH_SVG}<input id="compare-add" type="search" placeholder="Search by name…" aria-label="Add a player by name" disabled></label>
      <span class="small muted" id="slot-count"><b style="color:var(--ink)">4 of 4</b> slots used. Remove a player (&times;) to free a slot.</span>
      <button class="btn sm ghost" id="compare-clear" type="button" style="margin-left:auto">Clear all</button>
      <p class="foot" style="flex-basis:100%;margin:0">An empty slot shows a search box. Type a name, pick the player from the list, and he fills the slot. The table, chart and bars update at once.</p>
    </section>

    <div class="grid">
      <!-- stat by stat -->
      <section class="s7">
        <div class="card flush"><div class="tw"><table class="dt sticky cmp" id="compare-table">
          <tbody>
<tr><th scope="col">Per game, season 26/27</th>{th}</tr>
{rows}          </tbody>
        </table></div></div>
        <p class="foot">Highlighted = best of the players shown. For credits and turnovers, lower is better. Difficulty runs from 1 (easiest) to 5 (hardest). SAFE = steady scores, BAL = balanced, BOOM = big games mixed with poor ones. Credits, picked-by and all per-game numbers are real, through round 14.</p>
      </section>

      <!-- round by round -->
      <div class="stack cmp-side">
        <section class="card">
          <div class="ch"><h2 class="ct">Fantasy points by round <span class="r">R3–R14</span></h2><span class="cs">one line per player</span></div>
          <div class="legend" id="cmp-legend" style="margin-bottom:8px">{legend}</div>
          <svg class="chart" id="cmp-chart" role="img" aria-label="Fantasy points per round for the players shown, rounds 3 to 14"></svg>
          <p class="foot">{chart_note}</p>
        </section>
        <section class="card">
          <div class="ch"><h2 class="ct">Quick read</h2></div>
          <div class="tiles">
            {quick_html}
          </div>
        </section>
      </div>
    </div>

    <!-- percentiles -->
    <div>
      <div class="rowbar" style="margin-bottom:10px"><h2 class="h2">How each player ranks in the league</h2><span class="cs push">0 = lowest, 100 = highest · against the {len(POOL)} players with 5 or more games</span></div>
      <div class="slots pc">
{pcs}      </div>
    </div>
  </main>
""" + tail("""
(function () {
  var S = [
    %s
  ];
  var LABELS = ['R3','R4','R5','R6','R7','R8','R9','R10','R11','R12','R13','R14'];
  var hidden = {};
  var svg = document.getElementById('cmp-chart');
  var table = document.getElementById('compare-table');

  /* shared line chart, drawn at the real pixel width so the text stays readable on a phone */
  function draw() {
    var W = svg.clientWidth || 640, H = svg.clientHeight || 280, L = 30, R = 16, T = 12, B = 26;
    var lo = -5, hi = 48, n = LABELS.length;
    var x = function (i) { return L + i * (W - L - R) / (n - 1); };
    var y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
    var s = '';
    [0, 10, 20, 30, 40].forEach(function (t) {
      s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '"' + (t === 0 ? ' style="stroke:var(--faint)"' : '') + '/>';
      s += '<text class="ax" x="' + (L - 8) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + t + '</text>';
    });
    var step = W < 460 ? 2 : 1;
    LABELS.forEach(function (l, i) {
      if ((n - 1 - i) %% step) return;
      s += '<text class="ax" x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + l + '</text>';
    });
    S.forEach(function (p) {
      if (hidden[p.slot]) return;
      /* a missed game leaves a gap in the line */
      var seg = [];
      var flush = function () {
        if (seg.length > 1) s += '<polyline points="' + seg.join(' ') + '" style="fill:none;stroke:' + p.c + ';stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round"/>';
        seg = [];
      };
      p.v.forEach(function (v, i) { if (v === null) flush(); else seg.push(x(i).toFixed(1) + ',' + y(v).toFixed(1)); });
      flush();
      p.v.forEach(function (v, i) {
        if (v === null) return;
        s += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="3.4" style="fill:var(--card);stroke:' + p.c + ';stroke-width:2"><title>' + p.name + ', ' + LABELS[i] + ': ' + v + '</title></circle>';
      });
    });
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = s;
  }

  /* highlight the best value in each row among the players still shown */
  function mark() {
    [].forEach.call(table.rows, function (r) {
      var best = r.getAttribute('data-best');
      var cells = [].slice.call(r.cells, 1);
      cells.forEach(function (c) { c.classList.remove('hi'); });
      if (!best) return;
      var live = cells.filter(function (c, i) { return !hidden[i + 1]; });
      var vals = live.map(function (c) { return parseFloat(c.getAttribute('data-v')); });
      var top = best === 'min' ? Math.min.apply(null, vals) : Math.max.apply(null, vals);
      live.forEach(function (c, i) { if (vals[i] === top && live.length > 1) c.classList.add('hi'); });
    });
  }

  function refresh() {
    var gone = Object.keys(hidden);
    table.setAttribute('data-hide', gone.join(' '));
    var used = 4 - gone.length;
    document.getElementById('slot-count').innerHTML = '<b style="color:var(--ink)">' + used + ' of 4</b> slots used.' + (used === 4 ? ' Remove a player (&times;) to free a slot.' : ' Search to fill an empty slot.');
    document.getElementById('compare-add').disabled = used === 4;
    mark(); draw();
  }

  function remove(slot) {
    var n = slot.getAttribute('data-slot');
    if (hidden[n]) return;
    hidden[n] = true;
    slot.classList.add('empty');
    slot.innerHTML = '<span class="ct">Empty slot</span>' +
      '<label class="search">%s<input id="slot-search-' + n + '" type="search" placeholder="Search by name…" aria-label="Add a player to slot ' + n + '"></label>' +
      '<span class="small muted">Type a name, then pick from the list.</span>';
    document.querySelectorAll('[data-for="' + n + '"]').forEach(function (e) { e.hidden = true; });
  }

  document.getElementById('slots').addEventListener('click', function (ev) {
    var b = ev.target.closest('.x');
    if (!b) return;
    remove(b.closest('.slot')); refresh();
  });
  document.getElementById('compare-clear').addEventListener('click', function () {
    document.querySelectorAll('#slots .slot').forEach(remove); refresh();
  });
  window.addEventListener('resize', draw);
  mark(); draw();
})();
""" % (series, SEARCH_SVG.replace("'", "\\'")))
    write("compare.html", html)


# =====================================================================
# projections.html
# =====================================================================
# the nine players ruled out of round 15 that the page must show as out
NAMED_OUT = ["Kenneth Faried", "Kevin Punter", "Theo Maledon", "Jean Montero", "Josh Nebo", "Alberto Abalde",
             "Konstantinos Mitoglou", "Tadas Sedekerskis", "Rodions Kurucs"]
_fit = sorted([p for p in PL if p["gp"] >= 8 and not p["out"] and (p["lastround"] or 0) >= 13], key=lambda p: -proj(p, 15))[:22]
PROJ = _fit + [BY[n] for n in NAMED_OUT]
POSNAME = {"G": "Guard", "F": "Forward", "C": "Center"}

PROJ_STYLE = HEAD_STYLE + """
/* page-only pieces, built from site.css tokens */
.picks{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}
@media (max-width:1250px){.picks{grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}}
.pick{display:flex;flex-direction:column;gap:12px}
.pick .ch{margin-bottom:0;align-items:center}
.pick .body{display:flex;align-items:center;gap:12px}
.pick .foot{margin:0}
.pick.hero .foot{color:inherit;opacity:.9}
.pick.hero .cs{color:inherit}
.opp{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;white-space:nowrap}
.pj{display:inline-flex;align-items:center;gap:7px;justify-content:flex-end}
.pj .op{font-size:11.5px;font-weight:600;color:var(--faint)}
.pj b{min-width:36px;text-align:right;font-size:14px}
.pj .fdr{min-width:24px;height:22px;font-size:12px;border-radius:7px}
.pj .none{color:var(--faint);font-weight:600}
.pj .nopill{min-width:24px}
.pick .body .big,.pick .body .bignum{flex:none}
.pick .nm,.pick .h2{overflow-wrap:anywhere}
.how{display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap}
.how p{margin:0;flex:1 1 420px}
.how .steps{display:flex;gap:8px;flex-wrap:wrap;flex:1 1 420px}
.how .steps .tile{flex:1 1 150px}
.how .steps .tile b{font-size:13px;letter-spacing:0;margin-bottom:2px}
.how .steps .tile span{text-transform:none;letter-spacing:0;font-weight:500;font-size:11.5px}
"""


def proj_rows(items):
    out = ""
    for p in items:
        vals = [proj(p, r) for r in (15, 16, 17)]
        got = [v for v in vals if v is not None]
        cells = ""
        for i, (rnd, v) in enumerate(zip((15, 16, 17), vals)):
            fx = p["fix"][str(rnd)]
            hi = ' class="hi"' if i == 0 else ""
            if v is None:
                mark = OUT_PILL if rnd == 15 or p["long"] else '<span class="nopill"></span>'
                cells += f'<td data-v="-1"{hi}><span class="pj"><span class="op">{opp_label(p, rnd)}</span>{mark}<b class="none">{DASH}</b></span></td>'
            else:
                cells += f'<td data-v="{v}"{hi}><span class="pj"><span class="op">{opp_label(p, rnd)}</span><span class="fdr f{fx["d"]}">{fx["d"]}</span><b>{v:.1f}</b></span></td>'
        total = f'<td data-v="{sum(got):.1f}"><b>{sum(got):.1f}</b></td>' if got else f'<td data-v="-1">{DASH}</td>'
        ppc = f'<td>{sum(got) / len(got) / p["cr"]:.2f}</td>' if got else f'<td data-v="-1">{DASH}</td>'
        out += (f'<tr data-pos="{p["pos"]}" data-club="{p["club"]}" data-cr="{p["cr"]}"><td><span class="who">{av(p)}<a href="player.html">{p["name"]}</a></span></td>'
                f'<td>{p["pos"]}</td><td data-v="{p["club"]}"><span class="who" style="justify-content:flex-end">{crest(p["club"])}{p["club"]}</span></td>'
                f'<td>{p["cr"]:.1f}</td>{cells}{total}{ppc}</tr>\n')
    return out


def projections():
    top = _fit[:5]
    picks = ""
    for i, p in enumerate(top, 1):
        fx = p["fix"]["15"]
        opp, f, pts = opp_label(p), fx["d"], proj(p, 15)
        where = "At home against" if fx["ha"] == "H" else "Away at"
        reason = (f'{where} {CLUBNAME[fx["opp"]]}, difficulty {f} of 5. '
                  f'His last 5 games: {p["l5"]:.1f} fantasy points in {p["mn5"]:.0f} minutes on average.')
        sub = f'{p["club"]} · {p["pos"]} · {p["cr"]:.1f} credits'
        if i == 1:
            picks += f"""      <a class="hero pick" href="player.html">
        <div class="ch"><h2 class="ct">Captain pick 1</h2><span class="opp">{opp} <span class="fdr f{f}">{f}</span></span></div>
        <div class="body">{av(p, 'av sq')}<div style="min-width:0"><div class="nm">{p["name"]}</div><div class="sub">{sub}</div></div><div class="big">{pts:.1f}<small>expected</small></div></div>
        <p class="foot">{reason}</p>
      </a>
"""
        else:
            picks += f"""      <a class="card pick" href="player.html">
        <div class="ch"><h2 class="ct">Captain pick {i}</h2><span class="opp">{opp} <span class="fdr f{f}">{f}</span></span></div>
        <div class="body">{av(p, 'av sq')}<div style="min-width:0"><div class="h2">{p["name"]}</div><div class="small muted">{sub}</div></div><div class="bignum" style="margin-left:auto">{pts:.1f}<small>expected</small></div></div>
        <p class="foot">{reason}</p>
      </a>
"""
    clubs = sorted({p["club"] for p in PROJ})
    club_opts = "".join(f'<option value="{c}">{c}</option>' for c in clubs)
    thead = ('<thead><tr><th>Player</th><th>Pos</th><th>Club</th><th>Credits</th><th aria-sort="descending">R15</th><th>R16</th><th>R17</th>'
             '<th>Total</th><th>Pts/credit</th></tr></thead>')
    main_rows = proj_rows(PROJ)
    locked_rows = proj_rows(PROJ[:4])
    n_out = len(NAMED_OUT)

    html = head("Expected Points", PROJ_STYLE) + f"""  <div id="site-header" data-active="projections" data-bare></div>

  <main class="stack">
{heading("Tools", "Expected points", "How many fantasy points each player is likely to score in the next three rounds: R15, R16 and R17.")}
    <!-- how the number is made -->
    <section class="card how">
      <p class="small"><b>How we get the number.</b> <span class="muted">We take a player's recent minutes and multiply them by what he produces per minute. Then we move the number up or down for two things: how hard the opponent is, and how likely his team is to win. Fantasy points get +10% in a win. A player who is ruled out gets no number.</span></p>
      <div class="steps">
        <div class="tile"><b>1. Minutes</b><span>What he played in his last 5 games</span></div>
        <div class="tile"><b>2. Production</b><span>Fantasy points per minute</span></div>
        <div class="tile"><b>3. Opponent</b><span>Easy or hard matchup</span></div>
        <div class="tile"><b>4. Win chance</b><span>Winners get +10%</span></div>
      </div>
    </section>

    <!-- captain picks -->
    <div>
      <div class="rowbar" style="margin-bottom:10px"><h2 class="h2">Top 5 captain picks for R15</h2><span class="cs push">highest expected fantasy points this round · your captain scores double</span></div>
      <div class="picks">
{picks}      </div>
    </div>

    <!-- filters + table -->
    <section class="card">
      <div class="filters">
        <select class="sel" id="proj-pos" aria-label="Position"><option value="">All positions</option><option value="G">Guard</option><option value="F">Forward</option><option value="C">Center</option></select>
        <select class="sel" id="proj-club" aria-label="Club"><option value="">All clubs</option>{club_opts}</select>
        <select class="sel" id="proj-price" aria-label="Maximum price"><option value="">Any price</option><option value="12">Up to 12 credits</option><option value="14">Up to 14 credits</option><option value="16">Up to 16 credits</option><option value="18">Up to 18 credits</option></select>
        <button class="btn sm ghost" id="proj-reset" type="button">Reset</button>
        <span class="cs" id="proj-count" style="margin-left:auto">{len(PROJ)} of {len(PROJ)} players</span>
      </div>
    </section>

    <section>
      <div class="rowbar" style="margin-bottom:10px"><div><div class="eyebrow">Next three rounds</div><h2 class="h1" style="color:var(--accent-text);font-size:22px">Expected fantasy points</h2></div>
        <div class="legend push"><span>Difficulty (1 easiest, 5 hardest)</span><span class="form"><span class="fdr f1">1</span><span class="fdr f2">2</span><span class="fdr f3">3</span><span class="fdr f4">4</span><span class="fdr f5">5</span></span></div></div>
      <div class="card flush"><div class="tw"><table class="dt sticky" id="proj-table">
        {thead}
        <tbody>
{main_rows}        </tbody>
      </table></div></div>
      <p class="foot" id="proj-empty" hidden>No player matches these filters. Try a higher price or another club.</p>
      <p class="foot">Each round shows the opponent ("vs" = home, "at" = away), how hard that opponent is, and the expected fantasy points. <b>Out</b> = ruled out of that round, so no number. A dash on its own = no return date yet. Total = the rounds with a number, added up. Pts/credit = average expected points per round, divided by his price. Click a column to sort. Credits, fixtures and who is out are real. The expected points are example values: the real model comes later. {len(PROJ)} players shown in this mock-up: the top {len(PROJ) - n_out} for round 15 and {n_out} who are out.</p>
    </section>

    <!-- what a signed-out visitor sees -->
    <section>
      <div class="rowbar" style="margin-bottom:10px"><h2 class="h2">What you see before you sign in</h2><span class="cs push">example of the locked state</span></div>
      <div class="locked">
        <div class="content">
          <div class="card flush"><div class="tw"><table class="dt" aria-hidden="true">
            <tbody>
<tr><th>Player</th><th>Pos</th><th>Club</th><th>Credits</th><th>R15</th><th>R16</th><th>R17</th><th>Total</th><th>Pts/credit</th></tr>
{locked_rows}            </tbody>
          </table></div></div>
        </div>
        <div class="lockmsg"><div class="lockbox"><h3>Sign in to see projections</h3><p>Free account. No payment.</p><a class="btn" href="login.html">Sign in</a></div></div>
      </div>
    </section>
  </main>
""" + tail("""
(function () {
  var pos = document.getElementById('proj-pos'), club = document.getElementById('proj-club'), price = document.getElementById('proj-price');
  var rows = [].slice.call(document.getElementById('proj-table').tBodies[0].rows);
  function apply() {
    var shown = 0;
    rows.forEach(function (r) {
      var ok = (!pos.value || r.getAttribute('data-pos') === pos.value) &&
               (!club.value || r.getAttribute('data-club') === club.value) &&
               (!price.value || parseFloat(r.getAttribute('data-cr')) <= parseFloat(price.value));
      r.hidden = !ok; if (ok) shown++;
    });
    document.getElementById('proj-count').textContent = shown + ' of ' + rows.length + ' players';
    document.getElementById('proj-empty').hidden = shown > 0;
  }
  [pos, club, price].forEach(function (s) { s.addEventListener('change', apply); });
  document.getElementById('proj-reset').addEventListener('click', function () { pos.value = club.value = price.value = ''; apply(); });
})();
""")
    write("projections.html", html)


# =====================================================================
# prices.html
# =====================================================================
_live = [p for p in PL if p["gp"] >= 6 and not p["out"] and (p["lastround"] or 0) >= 13 and p["cr"] >= 9]
RISERS = sorted(_live, key=lambda p: -(FIT["a"] + FIT["b"] * (p["l4"] - p["cr"])))[:5]
FALLERS = sorted(_live, key=lambda p: FIT["a"] + FIT["b"] * (p["l4"] - p["cr"]))[:5]
_names = ["Sasha Vezenkov", "Jonas Valanciunas", "Kendrick Nunn", "Facundo Campazzo", "Elijah Bryant", "Mathias Lessort", "Nadir Hifi",
          "Moses Wright", "Aliou Diarra", "TJ Shorts", "Kevin Punter", "Kenneth Faried", "Theo Maledon", "Jean Montero"]
PRICES = RISERS + [BY[n] for n in _names if BY[n] not in RISERS + FALLERS] + FALLERS
PRICES.sort(key=lambda p: (-exp_change(p) if not p["out"] else 0, p["name"]))


def num(x):
    return (M if x < -0.05 else "") + f"{abs(x):.1f}"


def season_change(p):
    return p["cr"] - next(v for v in p["hist"] if v is not None)


def last_change(p):
    return p["hist"][14] - p["hist"][13] if p["hist"][13] is not None else 0.0


def why(p):
    if exp_change(p) > 0:
        return f'Last 4 games: {p["l4"]:.1f} fantasy points on average, well above what {p["cr"]:.1f} credits asks for.'
    return f'Last 4 games: {num(p["l4"])} fantasy points on average. He needs about {break_even(p):.0f} next game to hold his price.'


PRICE_STYLE = HEAD_STYLE + """
/* page-only pieces, built from site.css tokens */
.pr{align-items:flex-start;gap:12px}
.pr .txt{min-width:0;flex:1}
.pr .why{font-size:12.5px;font-weight:400;color:var(--ink2);white-space:normal;line-height:1.4}
.pr .now{margin-left:auto;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.pr .now b{font-size:15px;font-weight:800}
.pr .now small{font-size:10.5px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:var(--ink2)}
.flat{color:var(--faint)}
"""


def delta(x):
    if abs(x) < 0.05:
        return '<span class="flat">0.0</span>'
    return f'<span class="delta {"up" if x > 0 else "dn"}">{signed(x)}</span>'


def tone(x):
    if abs(x) < 0.05:
        return '<span class="flat">0.0</span>'
    return f'<span class="{"up-t" if x > 0 else "dn-t"}" style="font-weight:700">{signed(x)}</span>'


def prices():
    def lst(items):
        out = ""
        for p in items:
            out += (f'<a class="lr pr" href="player.html">{av(p, "av lg")}<div class="txt"><div>{p["name"]} <span class="mt">{p["pos"]} · {p["club"]}</span></div>'
                    f'<div class="why">{why(p)}</div></div><div class="now"><b>{p["cr"]:.1f}</b>{delta(exp_change(p))}</div></a>\n')
        return out

    risers, fallers = RISERS, FALLERS
    rows = ""
    for p in PRICES:
        if p["out"]:
            exp = f'<td data-v="0" class="hi">{OUT_PILL} <span class="flat">{DASH}</span></td>'
            be = f'<td data-v="-1"><span class="flat">{DASH}</span></td>'
        else:
            exp = f'<td data-v="{exp_change(p)}" class="hi">{delta(exp_change(p))}</td>'
            be = f'<td data-v="{break_even(p):.1f}">{break_even(p):.1f}</td>' if break_even(p) > 0 else '<td data-v="0"><span class="flat">Any</span></td>'
        rows += (f'<tr><td><span class="who">{av(p)}<a href="player.html">{p["name"]}</a> <span class="mt" style="font-size:11px;font-weight:600;color:var(--faint)">{p["pos"]} · {p["club"]}</span></span></td>'
                 f'<td><b>{p["cr"]:.1f}</b></td><td data-v="{season_change(p):.1f}">{tone(season_change(p))}</td><td data-v="{last_change(p):.1f}">{tone(last_change(p))}</td>'
                 f'{exp}<td data-v="{p["l4"]:.1f}">{num(p["l4"])}</td>{be}</tr>\n')

    w = BY["Moses Wright"]
    wh = w["hist"]
    low = min(wh)
    low_r = max(i for i, v in enumerate(wh) if v == low) + 1
    wfx = w["fix"]["15"]
    wbe = break_even(w)
    hold = (f'He holds {w["cr"]:.1f} even with a zero {"against" if wfx["ha"] == "H" else "at"} {CLUBNAME[wfx["opp"]]}' if wbe <= 0
            else f'He needs {wbe:.1f} fantasy points {"against" if wfx["ha"] == "H" else "at"} {CLUBNAME[wfx["opp"]]} to hold {w["cr"]:.1f}')
    wlast2 = [w["rounds"][k] for k in sorted(w["rounds"], key=int)][-2:]

    html = head("Price Radar", PRICE_STYLE) + f"""  <div id="site-header" data-active="prices" data-bare></div>

  <main class="stack">
{heading("Tools", "Price radar", "Who is likely to cost more or less after round 15. Buy the risers before they go up. Sell the fallers before they drop.")}
    <div class="grid">
      <section class="card s6">
        <div class="ch"><h2 class="ct">Likely risers <span class="r">after R15</span></h2><span class="cs">credits now · expected change</span></div>
        <div class="list">
{lst(risers)}        </div>
      </section>
      <section class="card s6">
        <div class="ch"><h2 class="ct">Likely fallers <span class="r">after R15</span></h2><span class="cs">credits now · expected change</span></div>
        <div class="list">
{lst(fallers)}        </div>
      </section>
    </div>

    <!-- featured player: price history -->
    <div class="grid">
      <section class="card s8">
        <div class="ch"><h2 class="ct">Price history <span class="r">Moses Wright · R1–R15</span></h2><span class="cs">credits going into each round</span></div>
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">{av(w, "av sq")}<div><div class="h2"><a href="player.html">Moses Wright</a></div><div class="small muted">Milan · C</div></div><div class="bignum" style="margin-left:auto">{w["cr"]:.1f}<small>credits now</small></div></div>
        <svg class="chart" id="price-chart" data-values="{",".join(str(v) for v in wh)}" data-labels="{",".join(f"R{i}" for i in range(1, 16))}" data-moves="1" data-dec="1" data-h="230" role="img" aria-label="Moses Wright price in credits, rounds 1 to 15"></svg>
        <div class="legend" style="margin-top:10px"><span><i style="background:var(--green)"></i>Price went up</span><span><i style="background:var(--red)"></i>Price went down</span></div>
      </section>
      <section class="card s4">
        <div class="ch"><h2 class="ct">Wright in numbers</h2></div>
        <div class="tiles">
          <div class="tile"><b class="{"pos-t" if season_change(w) > 0 else "neg"}">{signed(season_change(w))}</b><span>Since the season began</span></div>
          <div class="tile"><b class="{"pos-t" if last_change(w) > 0 else "neg"}">{signed(last_change(w))}</b><span>Last change (after R14)</span></div>
          <div class="tile"><b>{low:.1f}</b><span>Lowest price (R{low_r})</span></div>
          <div class="tile"><b>{w["l4"]:.1f}</b><span>Average of last 4 games</span></div>
          <div class="tile wide"><b class="{"pos-t" if exp_change(w) > 0 else "neg"}">{signed(exp_change(w))} expected</b><span>{hold}</span></div>
        </div>
        <p class="foot">He was at {low:.1f} going into round {low_r}. Scores of {wlast2[0]} and {wlast2[1]} in his last two games pushed him back up fast. The price line is real. The expected change is an example value.</p>
      </section>
    </div>

    <!-- full table -->
    <section>
      <div class="rowbar" style="margin-bottom:10px"><div><div class="eyebrow">All price moves</div><h2 class="h1" style="color:var(--accent-text);font-size:22px">Price table</h2></div>
        <span class="cs push">credits · click a column to sort</span></div>
      <div class="card flush"><div class="tw"><table class="dt sticky" id="price-table">
        <thead><tr><th>Player</th><th>Credits now</th><th>This season</th><th>Last change</th><th aria-sort="descending">Expected next</th><th>Last-4 average</th><th>Break-even</th></tr></thead>
        <tbody>
{rows}        </tbody>
      </table></div></div>
      <p class="foot">Break-even = the fantasy points he needs in his next game to hold his price. Score more and the price goes up. Score less and it goes down. <b>Any</b> = his recent scores are high enough that he holds his price whatever he does next. Last-4 average = his average fantasy points over his last four games. <b>Out</b> = ruled out of round 15, so no change is expected. Credits, past price changes and last-4 averages are real, from the fantasy game. Expected change and break-even are example values: the real price model comes later. {len(PRICES)} players shown in this mock-up.</p>
    </section>
  </main>
""" + tail()
    write("prices.html", html)


# =====================================================================
# login.html
# =====================================================================
FORM_STYLE = """
/* page-only pieces, built from site.css tokens */
.field{width:100%;height:46px;border:0;border-radius:14px;background:var(--tile);box-shadow:var(--sh-inset);color:var(--ink);font:500 14px var(--font);padding:10px 14px}
.field::placeholder{color:var(--faint)}
.flabel{display:block;font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:var(--ink2);margin-bottom:6px}
.btn.wide{width:100%;justify-content:center;height:46px;font-size:14px}
.or{display:flex;align-items:center;gap:12px;font-size:11px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:var(--faint)}
.or::before,.or::after{content:"";flex:1;height:1px;background:var(--line2)}
"""

LOGIN_STYLE = FORM_STYLE + """
.signin{width:100%;max-width:440px;margin:clamp(12px,6vh,64px) auto;padding:26px 24px;display:flex;flex-direction:column;gap:16px}
.signin .brand{justify-content:center}
.signin h1{text-align:center}
.signin .lead{margin:0;text-align:center;font-size:13.5px;color:var(--ink2)}
.signin form{display:flex;flex-direction:column;gap:10px}
.signin .fine{margin:0;font-size:11.5px;color:var(--faint);line-height:1.5;text-align:center}
.signin .fine a{color:var(--ink2);text-decoration:underline}
.unlocks{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
"""

BALL = '<svg viewBox="0 0 24 24" fill="none" stroke="var(--on-accent)" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 2.6 3 10.2 0 12.8M18.4 5.6c-3 2.6-3 10.2 0 12.8"/></svg>'
GMARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.2 7.2A8.5 8.5 0 1 0 20.5 12H12.4"/></svg>'


def login():
    html = head("Sign In", LOGIN_STYLE) + f"""  <div id="site-header" data-active="" data-bare></div>

  <main class="stack">
    <section class="card signin" aria-labelledby="signin-title">
      <a class="brand" href="dashboard.html"><span class="mark">{BALL}</span><span><b>Euro Fantasy Hoops</b><span class="sub">EuroLeague dashboard</span></span></a>
      <div>
        <div class="eyebrow" style="text-align:center">Free account</div>
        <h1 class="h1" id="signin-title" style="font-size:24px">Sign in to Euro Fantasy Hoops</h1>
      </div>
      <p class="lead">Free account. No payment. Unlocks the full player table, comparison, projections, price radar, shot maps and on/off numbers.</p>

      <button class="btn ghost wide" id="login-google" type="button">{GMARK} Continue with Google</button>

      <div class="or">or</div>

      <form id="login-form" onsubmit="return false" novalidate>
        <div>
          <label class="flabel" for="login-email">Email</label>
          <input class="field" id="login-email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com">
        </div>
        <button class="btn wide" id="login-send" type="submit">Email me a sign-in link</button>
        <p class="note" id="login-sent" hidden>Check your inbox. The link signs you in with one click. (Mock-up: nothing was sent.)</p>
      </form>

      <p class="fine">No password to remember. We keep your email and the players you follow, and nothing else. No ads and no newsletters. You can delete your account at any time. <a href="#">Privacy</a></p>
    </section>
  </main>
""" + tail("""
/* mock only: nothing is sent anywhere */
document.getElementById('login-form').addEventListener('submit', function (ev) {
  ev.preventDefault();
  document.getElementById('login-sent').hidden = false;
});
""")
    write("login.html", html)


# =====================================================================
# account.html
# =====================================================================
ACCOUNT_STYLE = HEAD_STYLE + FORM_STYLE + """
.kv{display:flex;align-items:center;gap:12px;padding:12px 2px;border-bottom:1px solid var(--line);font-size:13.5px;flex-wrap:wrap}
.kv:last-child{border-bottom:0}
.kv .k{flex:0 0 130px;font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:var(--ink2)}
.kv .v{font-weight:600;min-width:0;overflow-wrap:anywhere}
.kv .act{margin-left:auto}
.starbtn{border:0;background:none;padding:0 2px;font-size:17px;line-height:1;color:var(--accent-text)}
.lr.off{opacity:.45}
.lr.off .starbtn{color:var(--faint)}
.danger{box-shadow:var(--sh-card),inset 0 0 0 1px color-mix(in srgb,var(--red-ink) 45%,transparent)}
.danger .ct{color:var(--red-ink)}
.btn.danger-btn{background:color-mix(in srgb,var(--red) 18%,transparent);color:var(--red-ink);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--red-ink) 45%,transparent)}
.btn.danger-btn:disabled{opacity:.45;cursor:not-allowed}
.check{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--ink2)}
.check input{width:16px;height:16px;accent-color:var(--red)}
.sep{display:flex;align-items:center;gap:12px;margin-top:8px;font-size:11px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:var(--faint)}
.sep::after{content:"";flex:1;height:1px;background:var(--line2)}
"""


def account():
    frows = ""
    for i, p in enumerate([BY["Sasha Vezenkov"], BY["Moses Wright"], BY["Aliou Diarra"]], 1):
        frows += (f'<div class="lr"><button class="starbtn" id="unfollow-{i}" type="button" aria-pressed="true" aria-label="Stop following {p["name"]}" title="Stop following">★</button>'
                  f'{av(p)}<a class="nm" href="player.html">{p["name"]}</a><span class="mt">{p["pos"]}</span>{crest(p["club"])}<span class="mt">{p["club"]}</span><span class="val">{p["cr"]:.1f} credits</span></div>\n')
    html = head("Your Account", ACCOUNT_STYLE) + f"""  <div id="site-header" data-active="" data-bare data-signed-in></div>

  <main class="stack">
{heading("Account", "Your account", "Your sign-in details, the players you follow and how the site looks.", login=False)}
    <div class="grid">
      <div class="stack s6">
        <section class="card">
          <div class="ch"><h2 class="ct">Sign-in details</h2><span class="pill st-exp">Signed in</span></div>
          <div class="kv"><span class="k">Email</span><span class="v">alex.novak@example.com</span></div>
          <div class="kv"><span class="k">Sign-in method</span><span class="v">Email sign-in link</span><span class="small muted">no password</span></div>
          <div class="kv"><span class="k">Member since</span><span class="v">2 October 2026</span></div>
          <div class="kv"><span class="k">Plan</span><span class="v">Free</span><span class="small muted">everything is included</span></div>
        </section>

        <section class="card">
          <div class="ch"><h2 class="ct">Followed players</h2><span class="cnt" id="follow-count">3</span></div>
          <div class="list" id="follow-list">
{frows}          </div>
          <p class="foot">Tap the star to stop following a player. Followed players show first in the player table.</p>
        </section>
      </div>

      <div class="stack s6">
        <section class="card">
          <div class="ch"><h2 class="ct">Theme</h2><span class="cs">saved on this device</span></div>
          <div class="seg" role="group" aria-label="Theme" id="theme-seg">
            <button id="theme-dark" type="button" aria-pressed="true" data-mode-set="dark">Dark</button>
            <button id="theme-light" type="button" aria-pressed="false" data-mode-set="light">Light</button>
          </div>
          <p class="foot">Dark is the default. You can also switch with the sun button at the top of every page.</p>
        </section>

        <section class="card">
          <div class="ch"><h2 class="ct">This device</h2></div>
          <div class="kv" style="padding-top:0"><span class="v">You are signed in on this device.</span><a class="btn ghost act" id="sign-out" href="login.html">Sign out</a></div>
        </section>

        <div class="sep">Danger area</div>
        <section class="card danger" aria-labelledby="delete-title">
          <div class="ch"><h2 class="ct" id="delete-title">Delete account</h2><span class="cs">cannot be undone</span></div>
          <p class="small muted" style="margin:0 0 12px">This deletes your email, your followed players and your settings for good.</p>
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
            <label class="check" for="delete-confirm"><input id="delete-confirm" type="checkbox"> I understand this cannot be undone</label>
            <button class="btn danger-btn" id="delete-account" type="button" disabled style="margin-left:auto">Delete account</button>
          </div>
          <p class="note" id="delete-done" hidden style="margin-top:12px">Mock-up: nothing was deleted.</p>
        </section>
      </div>
    </div>
  </main>
""" + tail("""
(function () {
  var root = document.documentElement;
  /* theme buttons follow the same setting as the header button */
  function sync() {
    var light = root.getAttribute('data-mode') === 'light';
    document.getElementById('theme-light').setAttribute('aria-pressed', light ? 'true' : 'false');
    document.getElementById('theme-dark').setAttribute('aria-pressed', light ? 'false' : 'true');
  }
  document.getElementById('theme-seg').addEventListener('click', function (ev) {
    var b = ev.target.closest('button'); if (!b) return;
    var m = b.getAttribute('data-mode-set');
    root.setAttribute('data-mode', m);
    try { localStorage.setItem('efh-mode', m); } catch (e) {}
    sync();
  });
  var mt = document.getElementById('mode-toggle');
  if (mt) mt.addEventListener('click', function () { setTimeout(sync, 0); });
  sync();

  /* follow stars */
  document.getElementById('follow-list').addEventListener('click', function (ev) {
    var b = ev.target.closest('.starbtn'); if (!b) return;
    var on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.textContent = on ? '\\u2605' : '\\u2606';
    b.closest('.lr').classList.toggle('off', !on);
    document.getElementById('follow-count').textContent = document.querySelectorAll('#follow-list .starbtn[aria-pressed="true"]').length;
  });

  /* delete needs the tick first; mock only */
  var ck = document.getElementById('delete-confirm'), del = document.getElementById('delete-account');
  ck.addEventListener('change', function () { del.disabled = !ck.checked; });
  del.addEventListener('click', function () { document.getElementById('delete-done').hidden = false; });
})();
""")
    write("account.html", html)


compare()
projections()
prices()
login()
account()
