from common import *
from collections import Counter

STYLE = '''
.band{display:flex;gap:20px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
.band .txt{flex:1 1 380px;max-width:640px}
.band .txt p{margin:8px 0 0;font-size:13px;color:var(--ink2)}
.band .nums{display:flex;gap:26px;text-align:right}
.band .nums b{display:block;font-size:26px;font-weight:800;letter-spacing:-.4px;line-height:1.1;font-variant-numeric:tabular-nums}
.band .nums span{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:var(--ink2)}
.seg.pillseg button[aria-pressed="true"]{border-radius:99px}
.chips{display:inline-flex;flex-wrap:wrap;gap:2px;background:var(--tile);border-radius:12px;padding:3px;box-shadow:var(--sh-chip)}
.chips button{border:0;background:transparent;border-radius:9px;padding:5px 11px;font-size:12px;font-weight:700;color:var(--ink2)}
.chips button[aria-pressed="true"]{background:var(--accent-deep);color:var(--on-accent)}
.linkbtn{border:0;background:none;padding:4px 6px;font-size:12px;font-weight:700;color:var(--accent-text);text-decoration:underline;text-underline-offset:2px}
.dt.inj th:not([aria-sort])::after{content:" \\2195";opacity:.55}
.sortnote{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:0;padding:0 16px 10px;font-size:12px;color:var(--ink2)}
.dt.left th,.dt.left td{text-align:left}
.dt.inj td{padding:8px 10px;vertical-align:middle}
.dt.inj td.nt{white-space:normal;min-width:270px;max-width:380px;font-size:12.5px;line-height:1.4;color:var(--ink)}
.dt.inj td.min{white-space:normal;min-width:170px;max-width:230px;font-size:12px}
.dt.inj td.min em{font-style:normal;font-weight:700;color:var(--green)}
.dt.inj .who small{display:block;font-size:11px;font-weight:500;color:var(--faint)}
.dt.inj tr.grp td{background:var(--raise);color:var(--ink);font-weight:700;font-size:12.5px;padding:7px 14px}
.dt.inj tr.grp .n{margin-left:8px;color:var(--ink2);font-weight:600}
.dt.inj.sorted tr.grp{display:none}
.dt.inj td.dash{color:var(--faint)}
.mt{font-size:11px;font-weight:600;color:var(--faint)}
a.mt{text-decoration:underline;text-underline-offset:2px;margin-left:4px;white-space:nowrap}
.extra summary{cursor:pointer;font-size:12.5px;font-weight:700;display:flex;align-items:center;gap:8px;list-style:none}
.extra summary::-webkit-details-marker{display:none}
.extra summary::before{content:"▸";color:var(--ink2)}
.extra[open] summary::before{content:"▾"}
.extra .tw{margin:12px -18px -18px}
.defs{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px 26px}
.defs div{display:flex;align-items:flex-start;gap:9px;font-size:12.5px;line-height:1.5;color:var(--ink2)}
.defs .pill{flex:none}
'''

# where each note comes from: the club's own site, or a news outlet when the club has said nothing
SITE = {'ASV': 'ldlcasvel.com', 'BAR': 'www.fcbarcelona.com', 'KBA': 'www.baskonia.com', 'BAY': 'fcbayern.com', 'BJK': 'bjk.com.tr',
        'CZV': 'kkcrvenazvezda.rs', 'DUB': 'dubaibasketball.com', 'EFS': 'www.anadoluefessk.org', 'FBT': 'www.fenerbahce.org',
        'HTA': 'www.eurohoops.net', 'MTA': 'maccabi.co.il', 'MIL': 'www.olimpiamilano.com', 'OLY': 'www.olympiacosbc.gr', 'PAO': 'www.paobc.gr',
        'PBB': 'www.parisbasketball.paris', 'PAR': 'kkpartizan.rs', 'RMB': 'www.realmadrid.com', 'VBC': 'www.valenciabasket.com',
        'VIR': 'www.virtus.it', 'ZAL': 'zalgiris.lt'}
def source(c, st):
    host = 'basketnews.com' if st == 'unk' else SITE[c]
    return '<a class="mt" href="https://%s/" target="_blank" rel="noopener" title="Source: %s (opens in a new tab)">source</a>' % (host, host.replace('www.', ''))

# players with no injury reported: name -> (pos, price, PIR, who gets the minutes, 1 if the coach left him out)
XD = {'Myles Cale': ('F','5.7','4.6','Patty Mills +3, Tyty Washington Jr +3',0), 'David Lighty': ('F','4.1','4.1','Jae Crowder +2, Both Gach +2',0),
 'Yves Pons': ('F','5.8','3.7','',0), 'Pedro Souza': ('F','4.0','—','',0), 'Thierry Henry Alves de Souza': ('C','4.0','—','',0),
 'Kilian Fischer': ('C','4.0','—','',1), 'Niels Giffey': ('F','4.0','1.0','',1), 'Niko Jerkic': ('G','4.0','—','',0), 'Andrija Susic': ('G','4.0','—','',0),
 'Caspar Vossenberg': ('G','4.0','—','',0), 'Yagiz Aksu': ('G','4.0','—','',1), 'Patrick Baldwin': ('F','8.3','4.6','Christian Koloko +4, Johnathan Motley +2',0),
 'Andrej Bjelic': ('G','4.0','—','',0), 'Justin Anderson': ('F','5.1','6.3','',0), 'Davion Mintz': ('G','4.7','2.1','',1), 'Ruzgar Fenemen': ('G','4.0','—','',1),
 'Darius Karutasu': ('F','4.0','—','',1), 'Erkan Yilmaz': ('F','4.0','2.3','Collin Malcolm +1, Dario Saric +1',0), 'Tamir Blatt': ('G','6.3','8.8','',1),
 'Khadeen Carrington': ('G','5.6','1.3','',1), 'Bar Timor': ('G','4.0','1.8','',1), 'Amit Ebo': ('G','4.0','—','',1), 'TJ Leaf': ('F','7.6','3.0','',1),
 'William Rayman': ('F','4.0','0.9','',1), 'Georgios Bourneles': ('G','4.0','—','',1), 'Antonis Karagiannidis': ('C','5.1','—','',1),
 'Panagiotis Kalaitzakis': ('G','4.0','1.7','',1), 'Eleftherios Mantzoukas': ('F','4.1','6.5','',1), 'Dimitris Moraitis': ('G','4.0','-1.0','',1),
 'Iason Varvaritis': ('G','4.0','—','',1), 'Daulton Hommes': ('F','4.8','3.4','',1), 'Uros Danilovic': ('F','4.0','—','',1), 'Olivier Sarr': ('C','7.4','4.5','',1),
 'Lucas Mari': ('G','4.0','—','',1), 'Matteo Baiocchi': ('G','4.0','-1.2','',1), 'Francesco Ferrari': ('F','4.0','0.1','',1), 'Achille Lonati': ('G','4.0','—','',0),
 'Marek Blazevic': ('C','6.9','1.5','',1)}
assert set(XD) == set(e[0] for e in EXTRA)

def table_rows(recs):
    """recs: (name, club, pos, price, status, note html, return, misses, pir, minutes)"""
    cnt = Counter(r[1] for r in recs)
    out = []
    for c in sorted(cnt, key=lambda c: cname(c)):
        opp, ha, d, _, _ = NEXT[c]
        out.append('<tr class="grp" data-club="%s"><td colspan="11"><a class="who" href="club.html">%s%s<span class="n">%d</span></a></td></tr>' % (c, crest(c), cname(c), cnt[c]))
        for name, club, pos, price, st, note, ret, miss, pir, mins in [r for r in recs if r[1] == c]:
            mm = re.sub(r'(\+\d+)', r'<em>\1</em>', mins) if mins else '—'
            out.append(
                '<tr data-row data-club="%s" data-pos="%s" data-status="%s" data-price="%s" data-name="%s">'
                '<td><span class="who">%s<span><a href="player.html">%s</a><small>%s</small></span></span></td>'
                '<td><a class="who" href="club.html">%s%s</a></td><td>%s</td><td>%s</td>'
                '<td data-v="%d">%s</td><td class="nt">%s</td>'
                '<td>%s</td><td>%s</td><td data-v="%d"><span class="who"><a href="match.html">%s (%s)</a>%s</span></td><td%s>%s</td><td class="min">%s</td></tr>'
                % (c, pos, st, price, name.lower(), av(name), name, cname(c), crest(c, 'sm'), c, pos, price,
                   ORDER.index(st), pill(st), note, ret, miss, d, opp, ha, fdr(d), '' if pir != '—' else ' data-v="—"', pir, mm))
    return '\n'.join(out)

main_recs = [(n, c, pos, price, st, note + ' ' + source(c, st), ret, miss, pir, mins) for n, c, pos, price, st, note, ret, miss, pir, mins, lng in INJ]
extra_recs = [(n, c, XD[n][0], XD[n][1], st, 'Was not in the squad for round 14. ' + ("Coach's decision." if XD[n][4] else 'Reason not disclosed.'), '—', '—', XD[n][2], XD[n][3]) for n, c, st in EXTRA]
table = table_rows(main_recs)
extra = table_rows(extra_recs)
cnt = Counter(r[1] for r in INJ + EXTRA)
clubs_sorted = sorted(cnt, key=lambda c: cname(c))
allst = [r[4] for r in main_recs + extra_recs]
N_ALL, N_OUT, N_Q = len(allst), sum(s in ('out', 'doubt', 'nis') for s in allst), sum(s in ('exp', 'gtd') for s in allst)
THEAD = '<thead><tr><th>Player</th><th>Club</th><th>Pos</th><th>Price</th><th>Status</th><th>Injury</th><th>Return</th><th>Misses</th><th>Next game</th><th>PIR</th><th>Who gets the minutes</th></tr></thead>'

club_opts = ''.join('<option value="%s">%s (%d)</option>' % (c, cname(c), cnt[c]) for c in clubs_sorted)
st_btns = ''.join('<button type="button" aria-pressed="false" data-m="status" data-v="%s">%s</button>' % (s, STATUS[s]) for s in ['exp', 'gtd', 'nis', 'doubt', 'out', 'unk'])

BODY = '''
    <a class="backlink" href="dashboard.html">← Back to dashboard</a>

    <section class="card band">
      <div class="txt">
        <div class="eyebrow">EuroLeague · Availability</div>
        <h1 class="h1" style="font-size:clamp(28px,4vw,40px);margin-top:2px">Injury report</h1>
        <p>Every player whose next game is in doubt, with price, next game and expected return. Filter by club, position, status or price, or open one of the quick views below. A player drops off the list when his return date passes. A player who is fit is not on it.</p>
        <p class="mt" style="font-weight:500">From club announcements and press reports, each with a source link. Updated 5 minutes ago.</p>
      </div>
      <div class="nums">
        <div><b id="n-all">%d</b><span>Listed</span></div>
        <div><b id="n-out">%d</b><span>Out next round</span></div>
        <div><b id="n-q">%d</b><span>Questionable</span></div>
      </div>
    </section>

    <div class="rowbar">
      <div class="seg pillseg" role="group" aria-label="Quick view" id="inj-view">
        <button type="button" aria-pressed="true" data-view="">All</button><button type="button" aria-pressed="false" data-view="next">Next round</button><button type="button" aria-pressed="false" data-view="q">Questionable</button><button type="button" aria-pressed="false" data-view="long">Long-term</button>
      </div>
      <span class="cs push"><b id="inj-count" style="color:var(--ink)">%d</b> players shown</span>
    </div>

    <section class="card flush">
      <div class="filters" style="padding:14px 16px">
        <select class="sel" id="inj-club" aria-label="Club"><option value="">All clubs (20)</option>%s</select>
        <div class="chips" role="group" aria-label="Position (pick one)"><button type="button" aria-pressed="false" data-s="pos" data-v="G">G</button><button type="button" aria-pressed="false" data-s="pos" data-v="F">F</button><button type="button" aria-pressed="false" data-s="pos" data-v="C">C</button></div>
        <div class="chips" role="group" aria-label="Status (pick any)">%s</div>
        <div class="chips" role="group" aria-label="Price in credits (pick one)"><button type="button" aria-pressed="false" data-s="price" data-v="lo">Up to 7</button><button type="button" aria-pressed="false" data-s="price" data-v="mid">7–10</button><button type="button" aria-pressed="false" data-s="price" data-v="hi">10+</button></div>
        <div class="chips" role="group" aria-label="Out next round"><button type="button" aria-pressed="false" data-s="outnext" data-v="1">Out next round</button></div>
        <label class="search" style="flex:1 1 180px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.500-3.500"/></svg><input id="inj-search" type="search" placeholder="Search by name…" aria-label="Search by name"></label>
        <button type="button" class="linkbtn" id="inj-reset" hidden>Reset filters</button>
      </div>
      <p class="sortnote" id="inj-sortnote" hidden><span>Sorted by <b id="inj-sortcol" style="color:var(--ink)"></b>, so clubs are not grouped. The Club column says who plays where.</span><button type="button" class="linkbtn" id="inj-group">Group by club again</button></p>
      <div class="tw" id="inj-wrap"><table class="dt plain left inj" id="inj-table" data-nosort>
        %s
        <tbody>
%s
        </tbody>
      </table></div>
      <p class="foot" id="inj-empty" hidden style="padding:0 16px 16px">No player with an injury note matches these filters.</p>
      <p class="foot" style="padding:0 16px 14px;margin-top:8px">Price is in credits. Next game shows the opponent, home (H) or away (A), and difficulty from 1 (easiest) to 5 (hardest). Misses is the number of rounds the player is expected to sit out; "?" means nobody has said. Click a column heading to sort.</p>
    </section>

    <section class="card">
      <details class="extra" id="inj-extra">
        <summary>Not in the last squad, no injury reported <span class="cnt" id="inj-extra-n">%d</span></summary>
        <div class="tw"><table class="dt plain left inj" id="inj-extra-table" data-nosort>
          %s
          <tbody>
%s
          </tbody>
        </table></div>
      </details>
    </section>

    <section class="card">
      <div class="ch"><h2 class="ct">What each status means</h2></div>
      <div class="defs">
        <div><span class="pill soft st-exp">Expected</span>Expected to play, but not confirmed.</div>
        <div><span class="pill soft st-gtd">Game-time decision</span>The call is made just before the game.</div>
        <div><span class="pill soft st-nis">Not in squad</span>Was not in the squad for the last round played. The reason is unknown. This is not injury information.</div>
        <div><span class="pill soft st-doubt">Doubtful</span>Unlikely to play, but there is a chance.</div>
        <div><span class="pill soft st-out">Out</span>Will not play.</div>
        <div><span class="pill soft st-unk">Unknown</span>The status is unclear or not known yet.</div>
      </div>
    </section>
    <section class="card">
      <div class="ch"><h2 class="ct">About this report</h2></div>
      <p class="small muted" style="margin:0;max-width:820px">Each row comes from a club announcement or a press report, linked as its source. "Not in squad" only means the player was left out of the squad in the last round played. "Who gets the minutes" is our estimate from a model of how minutes are shared. It is not an official line-up.</p>
    </section>
''' % (N_ALL, N_OUT, N_Q, N_ALL, club_opts, st_btns, THEAD, table, len(EXTRA), THEAD, extra)

SCRIPT = '''
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var tables = [$('inj-table'), $('inj-extra-table')];
  var parts = tables.map(function (t) {
    var all = [].slice.call(t.tBodies[0].rows);
    return { t: t, all: all, rows: all.filter(function (r) { return r.hasAttribute('data-row'); }), grps: all.filter(function (r) { return r.className === 'grp'; }) };
  });
  var everyRow = parts[0].rows.concat(parts[1].rows);
  var club = $('inj-club'), search = $('inj-search'), extra = $('inj-extra');
  var f = { view: '', pos: '', price: '', outnext: '', status: {} };
  var OUT = { out: 1, doubt: 1, nis: 1 }, Q = { exp: 1, gtd: 1 };

  /* header numbers come from the rows on the page, so they always agree with the filters */
  var n = function (set) { return everyRow.filter(function (r) { return set[r.dataset.status]; }).length; };
  $('n-all').textContent = everyRow.length; $('n-out').textContent = n(OUT); $('n-q').textContent = n(Q);

  function match(d) {
    var p = parseFloat(d.price), q = search.value.trim().toLowerCase(), any = Object.keys(f.status).length;
    if (club.value && d.club !== club.value) return false;
    if (f.pos && d.pos !== f.pos) return false;
    if (any && !f.status[d.status]) return false;
    if (q && d.name.indexOf(q) < 0) return false;
    if (f.price === 'lo' && !(p < 7)) return false;
    if (f.price === 'mid' && !(p >= 7 && p < 10)) return false;
    if (f.price === 'hi' && !(p >= 10)) return false;
    if ((f.outnext || f.view === 'next') && !OUT[d.status]) return false;
    if (f.view === 'q' && !Q[d.status]) return false;
    if (f.view === 'long' && d.status !== 'out') return false;
    return true;
  }
  function apply() {
    var shown = [0, 0];
    parts.forEach(function (part, i) {
      var per = {};
      part.rows.forEach(function (r) {
        var ok = match(r.dataset);
        r.hidden = !ok;
        if (ok) { shown[i]++; per[r.dataset.club] = (per[r.dataset.club] || 0) + 1; }
      });
      part.grps.forEach(function (g) { var k = per[g.dataset.club] || 0; g.hidden = !k; g.querySelector('.n').textContent = k; });
    });
    $('inj-count').textContent = shown[0] + shown[1];
    $('inj-extra-n').textContent = shown[1];
    $('inj-wrap').hidden = !shown[0];
    $('inj-empty').hidden = shown[0] > 0;
    extra.parentNode.hidden = !shown[1];
    if (!shown[0] && shown[1]) extra.open = true;
    var active = club.value || search.value || f.pos || f.price || f.outnext || f.view || Object.keys(f.status).length;
    $('inj-reset').hidden = !active;
  }

  /* sorting: first click sorts high to low, second low to high, third goes back to the club groups */
  var sortCol = -1, sortDir = '';
  function val(r, i) {
    var c = r.cells[i], v = c.getAttribute('data-v') || c.textContent.trim();
    if (v === '—' || v === '?' || v === '') return null;
    var x = parseFloat(v); return isNaN(x) ? v.toLowerCase() : x;
  }
  function sort() {
    parts.forEach(function (part) {
      var body = part.t.tBodies[0], heads = [].slice.call(part.t.tHead.rows[0].cells);
      heads.forEach(function (th, i) { if (i === sortCol && sortDir) th.setAttribute('aria-sort', sortDir); else th.removeAttribute('aria-sort'); });
      part.t.classList.toggle('sorted', !!sortDir);
      var order = part.all;
      if (sortDir) {
        var sign = sortDir === 'ascending' ? 1 : -1;
        order = part.rows.slice().sort(function (a, b) {
          var x = val(a, sortCol), y = val(b, sortCol);
          if (x === null || y === null) return (x === null) - (y === null);
          if (typeof x !== typeof y) { x = String(x); y = String(y); }
          return (x > y ? 1 : x < y ? -1 : 0) * sign;
        }).concat(part.grps);
      }
      order.forEach(function (r) { body.appendChild(r); });
    });
    $('inj-sortnote').hidden = !sortDir;
    if (sortDir) $('inj-sortcol').textContent = tables[0].tHead.rows[0].cells[sortCol].textContent.toLowerCase() + (sortDir === 'ascending' ? ' (low to high)' : ' (high to low)');
  }
  tables.forEach(function (t) {
    [].slice.call(t.tHead.rows[0].cells).forEach(function (th, i) {
      th.addEventListener('click', function () {
        if (sortCol !== i) { sortCol = i; sortDir = 'descending'; }
        else sortDir = sortDir === 'descending' ? 'ascending' : sortDir === 'ascending' ? '' : 'descending';
        sort();
      });
    });
  });
  $('inj-group').addEventListener('click', function () { sortDir = ''; sort(); });

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-view')) { f.view = b.getAttribute('data-view'); apply(); return; }
    if (b.hasAttribute('data-m')) {            /* status: pick any number */
      var v = b.getAttribute('data-v'), on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) f.status[v] = 1; else delete f.status[v];
      apply(); return;
    }
    if (b.hasAttribute('data-s')) {            /* position, price, out next round: one at a time, click again to clear */
      var key = b.getAttribute('data-s'), was = b.getAttribute('aria-pressed') === 'true';
      [].forEach.call(b.parentNode.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', 'false'); });
      b.setAttribute('aria-pressed', was ? 'false' : 'true');
      f[key] = was ? '' : b.getAttribute('data-v');
      apply(); return;
    }
    if (b.id === 'inj-reset') {
      f = { view: '', pos: '', price: '', outnext: '', status: {} };
      club.value = ''; search.value = '';
      [].forEach.call(document.querySelectorAll('.chips button'), function (x) { x.setAttribute('aria-pressed', 'false'); });
      [].forEach.call(document.querySelectorAll('#inj-view button'), function (x) { x.setAttribute('aria-pressed', x.getAttribute('data-view') === '' ? 'true' : 'false'); });
      apply();
    }
  });
  club.addEventListener('change', apply);
  search.addEventListener('input', apply);
  apply();
})();
'''

write('injuries.html', 'EuroLeague injury report', 'injuries', STYLE, BODY, SCRIPT)
