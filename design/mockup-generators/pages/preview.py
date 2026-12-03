from common import *

GAMES = [
 ('EFS','VBC','Thu 3 Dec 2026, 18:30','Turkcell Basketball Development Center, Istanbul'),
 ('FBT','CZV','Thu 3 Dec 2026, 18:45','Ulker Sports and Event Hall, Istanbul'),
 ('HTA','MIL','Thu 3 Dec 2026, 19:45','Arena Botevgrad, Tel Aviv'),
 ('BAY','PBB','Thu 3 Dec 2026, 20:00','SAP Garden, Munich'),
 ('RMB','BAR','Thu 3 Dec 2026, 20:45','Movistar Arena, Madrid'),
 ('KBA','MTA','Thu 3 Dec 2026, 21:00','Buesa Arena, Vitoria-Gasteiz'),
 ('VIR','PAR','Thu 3 Dec 2026, 21:00','PalaDozza, Bologna'),
 ('BJK','PAO','Fri 4 Dec 2026, 18:00','Turkcell Basketball Development Center, Istanbul'),
 ('ZAL','DUB','Fri 4 Dec 2026, 19:00','Zalgirio Arena, Kaunas'),
 ('OLY','ASV','Fri 4 Dec 2026, 20:15','Sunel Arena, Piraeus'),
]

STYLE = '''
.gm{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:12px;background:var(--tile);border-radius:12px;padding:15px 16px;box-shadow:var(--sh-chip);font-size:14px;font-weight:700}
.gm .side{display:flex;align-items:center;gap:10px;min-width:0}
.gm .side.r{justify-content:flex-end;text-align:right}
.gm .mid{text-align:center;font-size:12px;font-weight:700;line-height:1.35}
.gm .mid small{display:block;font-size:11px;font-weight:500;color:var(--ink2)}
.dt.ctr th,.dt.ctr td{text-align:center}
.dt.ctr th:nth-child(-n+2),.dt.ctr td:nth-child(-n+2){text-align:left}
.dt.tight td{padding:6px 10px}
.ha{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:var(--line);color:var(--ink2);font-size:10px;font-weight:800;margin-right:8px}
.picks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.picks h3{margin:0;font-size:14px;font-weight:700;letter-spacing:-.2px}
.picks p{margin:2px 0 10px;font-size:11.5px;color:var(--ink2)}
.pk .who2{min-width:0;display:flex;flex-direction:column;line-height:1.3}
.pk .pv{margin-left:auto;text-align:right;line-height:1.2;font-variant-numeric:tabular-nums}
.pk .pv b{display:block;font-size:15px;font-weight:800;color:var(--accent-text)}
.pk .pv b.up-t{color:var(--green)}
.pk .pv small{font-size:10.5px;font-weight:600;color:var(--ink2)}
.pk .crest{width:28px;height:28px}
.pk .who2 .mt{color:var(--ink2)}
.absgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:12px}
.abscard{background:var(--tile);border-radius:12px;padding:12px 13px;box-shadow:var(--sh-chip);min-width:0}
.abscard h3{margin:0 0 8px;font-size:14px;font-weight:700;display:flex;align-items:center;gap:8px}
.ab{display:flex;flex-wrap:wrap;align-items:center;gap:3px 8px;padding:3px 0;font-size:12.5px;font-weight:700}
.ab .mt{font-size:11px;font-weight:500;color:var(--ink2)}
.stt{font-size:11.5px;font-weight:700;white-space:nowrap}
.stt.st-out,.stt.st-doubt,.stt.st-gtd,.stt.st-exp,.stt.st-nis,.stt.st-unk{background:none;border:0}
.stt.st-unk{color:var(--ink)}
#difficulty-table th:not([aria-sort])::after{content:" \\2195";opacity:.55}
.card > p.small.muted,.picks p{color:var(--ink2)}
@media (max-width:900px){.picks{grid-template-columns:1fr}}
@media (max-width:560px){.gm{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px 10px}.gm .mid{grid-column:1/-1;grid-row:1}}
'''

def game(h, a, when, sub, cls=''):
    return ('<a class="gm" href="match.html"><span class="side">%s<span class="nm">%s</span></span>'
            '<span class="mid">%s<small>%s</small></span>'
            '<span class="side r"><span class="nm">%s</span>%s</span></a>') % (crest(h, 'md'), cname(h), when, sub, cname(a), crest(a, 'md'))

games = '\n'.join(game(*g) for g in GAMES)

rows = []
for club, (opp, ha, d, ch, mg) in sorted(NEXT.items(), key=lambda kv: (kv[1][2], -kv[1][3])):
    rows.append('<tr><td><a class="who" href="club.html">%s%s</a></td><td data-v="%s"><span class="ha" title="%s">%s</span><a href="club.html">%s</a></td>'
                '<td data-v="%d">%s</td><td>%d%%</td><td data-v="%s"><b>%s</b></td></tr>'
                % (crest(club), cname(club), cname(opp), 'Home' if ha == 'H' else 'Away', ha, cname(opp), d, fdr(d, True), ch, mg.replace('+', ''), mg))
diff = '\n'.join(rows)

PCLUB = {'Evan Fournier': 'OLY', 'Cory Joseph': 'OLY', 'Codi Miller-McIntyre': 'OLY', 'Nadir Hifi': 'PBB', 'Tyrique Jones': 'OLY',
         'Jared Rhoden': 'PBB', 'Aliou Diarra': 'VIR', 'Marius Grigonis': 'ZAL'}
def pick(name, sub, big, small, up=False):
    return ('<a class="lr sunk pk" href="player.html">%s<span class="who2"><span class="nm">%s</span><span class="mt">%s</span></span>'
            '<span class="pv">%s<small>%s</small></span></a>') % (crest(PCLUB[name]), name, sub, big, small)

P1 = [('Evan Fournier','G · vs ASVEL','+29%'),('Cory Joseph','G · vs ASVEL','+25%'),('Codi Miller-McIntyre','G · vs ASVEL','+24%')]
P2 = [('Nadir Hifi','G · @ Bayern','15.1','#1 of 20'),('Tyrique Jones','C · vs ASVEL','22.8','#1 of 20'),('Jared Rhoden','G · @ Bayern','15.1','#1 of 20')]
P3 = [('Cory Joseph','G · vs ASVEL','2.14','7.2 cr'),('Aliou Diarra','C · vs Partizan','1.83','12.1 cr'),('Marius Grigonis','F · vs Dubai','1.82','8 cr')]
p1 = '\n'.join(('<a class="lr sunk pk" href="player.html">%s<span class="who2"><span class="nm">%s</span><span class="mt">%s</span></span>'
                '<span style="margin-left:auto">%s</span><span class="pv" style="margin-left:0"><b class="up-t">%s</b><small>vs average</small></span></a>')
               % (crest(PCLUB[n]), n, s, fdr(1, True), v) for n, s, v in P1)
p2 = '\n'.join(pick(n, s, '<b>%s</b>' % v, r) for n, s, v, r in P2)
p3 = '\n'.join(pick(n, s, '<b>%s</b>' % v, r) for n, s, v, r in P3)

order = ['CZV','RMB','BAR','BAY','EFS','PAO','PAR','KBA','BJK','DUB','MTA','OLY','VIR','ASV','HTA','MIL','PBB','FBT','VBC','ZAL']
cards = []
for c in order:
    items = []
    for name, pos, st in absences(c):
        ap = applies(name, st)
        items.append('<div class="ab"><a href="player.html">%s</a><span class="stt st-%s">%s</span>%s</div>' % (name, st, STATUS[st], ('<span class="mt">%s</span>' % ap) if ap else ''))
    cards.append('<div class="abscard"><h3><a href="club.html" style="display:contents">%s%s</a></h3>\n%s\n</div>' % (crest(c), cname(c), '\n'.join(items)))
absgrid = '\n'.join(cards)

keys = '\n'.join([
    game('FBT','CZV','Thu 3 Dec 2026, 18:45','Both teams in the top eight · expected margin 5.5 points'),
    game('RMB','BAR','Thu 3 Dec 2026, 20:45','Both teams in the top eight · expected margin 6.4 points'),
    game('EFS','VBC','Thu 3 Dec 2026, 18:30','Expected margin 0.3 points'),
])

BODY = '''
    <a class="backlink" href="dashboard.html">← Back to dashboard</a>

    <section class="card">
      <div class="eyebrow">EuroLeague · Preview</div>
      <h1 class="h1" style="margin-top:2px">Round preview: Round 15</h1>
    </section>

    <section class="card">
      <div class="ch"><h2 class="ct">Games of the round</h2><span class="cs">10 games · times are CET</span></div>
      <div class="list gap">
%s
      </div>
    </section>

    <section class="card">
      <div class="ch"><h2 class="ct">Opponent difficulty by team</h2><span class="cs">click a column to sort</span></div>
      <p class="small muted" style="margin:-4px 0 10px">Difficulty runs from 1 to 5 (1 is the easiest opponent). Win chance and expected margin in points are from each team's side. Sorted from the easiest opponent.</p>
      <div class="tw"><table class="dt plain ctr tight" id="difficulty-table">
        <thead><tr><th>Team</th><th>Opponent</th><th>Difficulty</th><th>Win chance</th><th>Expected margin</th></tr></thead>
        <tbody>
%s
        </tbody>
      </table></div>
      <div class="legend" style="margin-top:12px">Difficulty %s<span>1 easiest · 5 hardest</span><span><span class="ha" style="margin-right:4px">H</span>home</span><span><span class="ha" style="margin-right:4px">A</span>away</span></div>
    </section>

    <section class="card">
      <div class="ch"><h2 class="ct">For players</h2><span class="tag-small">Login</span></div>
      <div class="picks">
        <div>
          <h3>Best player difficulty</h3>
          <p>How hard the game is for this player: the opponent by stat category, plus home or away (1 is easiest).</p>
          <div class="list gap">
%s
          </div>
        </div>
        <div>
          <h3>Softest defence vs position</h3>
          <p>Fantasy points the opponent allows to the position. Rank 1 is the weakest defence.</p>
          <div class="list gap">
%s
          </div>
        </div>
        <div>
          <h3>Value for credits</h3>
          <p>Fantasy points over the last 5 games per credit, only in games no harder than average.</p>
          <div class="list gap">
%s
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="ch"><h2 class="ct">Absences</h2><a class="backlink" href="injuries.html">Full injury report →</a></div>
      <div class="absgrid">
%s
      </div>
      <p class="foot">Collected from club announcements and press reports. Updated 5 minutes ago. The <a href="injuries.html" style="color:var(--accent-text)">injury report</a> has the note and source for each player.</p>
    </section>

    <section class="card">
      <div class="ch"><h2 class="ct">Key games</h2></div>
      <p class="small muted" style="margin:-4px 0 10px">First the games where both teams are in the top eight, then the closest games by expected margin. Three at most.</p>
      <div class="list gap">
%s
      </div>
    </section>
''' % (games, diff, fdr_legend(), p1, p2, p3, absgrid, keys)

write('preview.html', 'Round 15 preview: EuroLeague fantasy', 'preview', STYLE, BODY)
