from common import *

STYLE = '''
.cband{align-items:center}
.cband .crestbox{width:92px;height:92px;flex:none;border-radius:16px;background:var(--hero-tile);display:grid;place-items:center}
.cband .crestbox img{width:66px;height:66px;object-fit:contain}
.cband h1{font-size:clamp(28px,4vw,42px);font-weight:800;letter-spacing:-1px;line-height:1.05;margin:2px 0 6px}
.cband .eyebrow{color:var(--hero-ink);opacity:.9}
.cband .meta{font-size:12.5px;font-weight:600;line-height:1.7}
.cband .meta a{text-decoration:underline;text-underline-offset:2px}
.cband .rec{margin-left:auto;text-align:right;display:flex;flex-direction:column;gap:8px;align-items:flex-end}
.cband .rec .lab{color:var(--hero-ink)}
.cband .recchips{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}
.cband .rc{display:inline-flex;align-items:baseline;gap:5px;border-radius:8px;padding:4px 10px;background:var(--hero-tile);color:var(--hero-ink);font-size:14px;font-weight:800;line-height:1.3;font-variant-numeric:tabular-nums}
.cband .rc small{font-size:10px;font-weight:700;letter-spacing:.3px}
.cband .rc.w{background:var(--green2);color:var(--fdr-ink)}
.cband .rc.l{background:var(--red);color:var(--on-accent)}
.leaders .lr{font-size:13px;padding:10px 12px}
.leaders .lr .k{font-weight:800}
.ovgrid{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,5fr) minmax(0,3fr);gap:14px;align-items:start}
.ovgrid .wide{grid-column:2/4}
.ovgrid .tall{grid-row:span 2}
.up .lr{padding:10px 2px}
.up .who2{display:flex;flex-direction:column;min-width:0;line-height:1.3}
.up .who2 .mt{text-transform:uppercase;letter-spacing:.3px}
.fbars{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:6px;align-items:end}
.fb{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;font-weight:700;line-height:1.15;text-align:center;font-variant-numeric:tabular-nums}
.fb i{display:block;width:100%;height:34px;border-radius:7px 7px 0 0;background:var(--red)}
.fb.w i{height:86px;background:var(--green2)}
.fb .rd{font-size:10.5px;color:var(--ink2)}
.tiles.c4{grid-template-columns:repeat(4,minmax(0,1fr))}
.tile b.acc{color:var(--accent-text)}
.irgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 22px}
.ir{display:grid;grid-template-columns:18px minmax(0,1fr);gap:2px 8px;font-size:12.5px}
.ir .ps{font-size:11px;font-weight:700;color:var(--ink2);padding-top:2px}
.ir .top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:700}
.ir .top .pill{margin-left:auto}
.ir .mt,.mt{font-size:11px;font-weight:600;color:var(--faint)}
.ir p{margin:2px 0 0;color:var(--ink2);line-height:1.4}
a.mt{text-decoration:underline;text-underline-offset:2px;white-space:nowrap}
.dt.stand th:nth-child(2),.dt.stand td:nth-child(2){text-align:left}
.dt.stand th:first-child{text-align:center;padding-left:10px}
.dt tr.me td{background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--ink);font-weight:700}
.dt.sticky tr.me td:first-child{background:color-mix(in srgb,var(--accent) 12%,var(--card))}
.dt td.rk{width:34px;text-align:center;color:var(--ink2);font-weight:700}
.dt td.po{box-shadow:inset 3px 0 0 var(--accent)}
.dt td.pi{box-shadow:inset 3px 0 0 var(--green)}
.dt.tight td{padding:7px 10px}
.dt.tight th{padding:7px 10px}
.domgrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) minmax(0,.6fr);gap:14px 26px;align-items:start}
.domgrid h3{margin:0 0 2px;font-size:11.5px;font-weight:700;letter-spacing:.8px;text-transform:uppercase}
.dt td small{color:var(--faint);font-size:11px;margin-left:5px}
@media (max-width:1100px){.ovgrid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.ovgrid .wide{grid-column:1/-1}.ovgrid .tall{grid-row:auto}.irgrid{grid-template-columns:repeat(2,minmax(0,1fr))}.domgrid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
@media (max-width:720px){.ovgrid,.irgrid,.domgrid{grid-template-columns:minmax(0,1fr)}.ovgrid .wide{grid-column:auto}.cband .rec{margin-left:0;text-align:left;align-items:flex-start}.cband .recchips{justify-content:flex-start}.tiles.c4{grid-template-columns:repeat(2,minmax(0,1fr))}}
'''

UP = [('MTA','H','R15 · Buesa Arena','3 Dec 21:00',1),('ZAL','A','R16 · Zalgirio Arena','10 Dec 19:00',4),('BAR','H','R17 · Buesa Arena','16 Dec 20:30',2),
      ('PBB','H','R18 · Buesa Arena','18 Dec 20:30',2),('CZV','A','R19 · Belgrade Arena','23 Dec 20:00',5),('VBC','H','R20 · Buesa Arena','29 Dec 20:30',4)]
up = '\n'.join('<a class="lr" href="match.html">%s<span class="who2"><span class="nm">%s%s</span><span class="mt">%s</span></span><span class="val">%s</span>%s</a>'
               % (crest(o, 'md'), '@ ' if ha == 'A' else '', cname(o), sub, when, fdr(d)) for o, ha, sub, when, d in UP)

FORM = [('R5','DUB',79,93),('@R6','VIR',78,86),('@R7','PAO',79,85),('R8','RMB',86,104),('@R9','ASV',79,94),('@R10','FBT',65,84),('@R11','PAR',66,80),('R12','HTA',82,85),('@R13','BAY',81,100),('R14','EFS',86,81)]
fbars = '\n'.join('<a class="fb%s" href="match.html" title="%s %s %d–%d"><span>%d<br>%d</span><i></i><span class="rd">%s</span>%s</a>'
                  % (' w' if a > b else '', 'at' if r[0] == '@' else 'vs', cname(o), a, b, a, b, r, crest(o, 'sm')) for r, o, a, b in FORM)

LEAD = [('PIR','Kenneth Faried','13.8'),('Points','A.J. Lawson','10.6'),('Rebounds','Kenneth Faried','6.9'),('Assists','Damion Baugh','3.7')]
lead = '\n'.join('<a class="lr sunk" href="player.html"><span class="nm"><span class="k">%s</span> · %s</span><span class="val"><span class="pirchip">%s</span></span></a>' % (k, n, v) for k, n, v in LEAD)

IR = [('C','Kenneth Faried','out','Left thigh injury keeps him out of round 15. Expected back on Monday 7 Dec.'),
      ('F','Rodions Kurucs','out','Out of round 15 with a virus.'),
      ('F','Tadas Sedekerskis','out','Right thigh muscle injury from round 7. Misses round 15, expected back on Monday 7 Dec.'),
      ('F','Pedro Souza','nis','Was not in the squad for round 14. Reason not disclosed.'),
      ('C','Thierry Henry Alves de Souza','nis','Was not in the squad for round 14. Reason not disclosed.')]
ir = '\n'.join('<div class="ir"><span class="ps">%s</span><div><div class="top"><a href="player.html">%s</a>%s</div><div class="mt">Applies to R15</div><p>%s <a class="mt" href="https://www.baskonia.com/" target="_blank" rel="noopener" title="Source: baskonia.com (opens in a new tab)">source</a></p></div></div>'
               % (p, n, pill(s), note) for p, n, s, note in IR)

ROSTER = [('Zacharie Perrin',1,'C',1,24.2,20.0,11.0,12.0,1.0,0.0,0.0,67.1),('Kenan Kamenjas',1,'C',3,25.5,16.3,12.0,9.0,0.7,0.7,0.3,58.4),
 ('Kenneth Faried',0,'C',11,22.0,13.8,8.7,6.9,1.0,0.7,1.2,59.4),('Tadas Sedekerskis',1,'F',7,18.5,13.0,10.1,4.7,0.3,0.6,0.0,81.1),
 ('Chris Duarte',0,'G',11,19.5,10.4,10.3,3.3,1.8,0.8,0.3,59.3),('Marcio Santos',1,'C',7,16.4,9.6,8.3,4.0,0.7,0.7,0.1,66.4),
 ('Rolands Smits',1,'C',2,22.3,9.5,9.5,4.0,1.0,1.0,0.0,69.6),('DJ Stewart',0,'G',14,23.5,9.0,9.4,2.6,1.1,1.3,0.1,53.1),
 ('A.J. Lawson',0,'G',14,23.4,8.1,10.6,2.6,1.9,0.1,0.2,51.4),('Kobi Simmons',0,'G',13,22.7,6.5,8.7,2.3,3.5,0.2,0.1,46.1),
 ('Rodions Kurucs',0,'F',11,20.1,6.5,4.9,3.9,3.0,0.7,0.0,50.5),('Damion Baugh',0,'G',13,18.0,6.2,5.7,1.6,3.7,0.8,0.1,48.0),
 ('Clement Frisch',0,'F',11,15.4,6.1,5.6,2.1,0.9,0.5,0.5,59.2),('Stefan Joksimovic',0,'F',12,13.8,4.2,5.5,1.8,2.2,0.6,0.2,43.2),
 ('Matteo Spagnolo',0,'G',13,13.8,3.6,4.7,1.1,1.8,0.1,0.0,62.0),('Markus Howard',1,'G',3,10.4,0.7,4.7,0.7,0.3,0.0,0.0,46.7)]
OUTS = {'Kenneth Faried', 'Rodions Kurucs', 'Tadas Sedekerskis'}
roster = '\n'.join(
    '<tr><td><span class="who">%s<a href="player.html">%s</a>%s%s</span></td><td>%s</td><td>%d</td><td>%.1f</td><td data-v="%.1f"><span class="pirchip">%.1f</span></td><td>%.1f</td><td>%.1f</td><td>%.1f</td><td>%.1f</td><td>%.1f</td><td>%.1f</td></tr>'
    % (av(n), n, ' <span class="tag-small">Small sample</span>' if sm else '', ' <span class="pill st-out">Out</span>' if n in OUTS else '', p, gp, mn, pir, pir, pts, reb, ast, stl, blk, ts)
    for n, sm, p, gp, mn, pir, pts, reb, ast, stl, blk, ts in ROSTER)

DOM = [('Kenan Kamenjas','2','28.5','30.5','19.5'),('Tadas Sedekerskis','4','18.0','16.8','8.3'),('Kobi Simmons','7','23.9','16.4','15.1'),('Kenneth Faried','7','23.1','14.3','9.4'),
 ('Clement Frisch','8','19.5','10.8','8.6'),('A.J. Lawson','8','23.1','8.9','11.0'),('Damion Baugh','9','18.8','8.1','6.3'),('Rodions Kurucs','6','18.5','7.5','7.8'),
 ('Stefan Joksimovic','9','15.2','7.0','7.0'),('Matteo Spagnolo','9','15.1','4.7','5.8'),('Rolands Smits','2','17.5','3.5','8.0')]
dom = '\n'.join('<tr><td><a href="player.html">%s</a></td><td>%s</td><td>%s</td><td><b>%s</b></td><td>%s</td></tr>' % r for r in DOM)
CMP = [('Points','92.1','85.8','+6.3'),('Field goals','32/64.1<small>49.9%</small>','32.7/69.7<small>46.9%</small>','+3 pp'),('Three-pointers','10.6/25.8<small>40.9%</small>','8.6/27.8<small>30.8%</small>','+10.1 pp'),
 ('Free throws','17.6/22.7<small>77.5%</small>','11.9/16.2<small>73.3%</small>','+4.2 pp'),('Rebounds','31.2','35.1','−3.9'),('Assists','19.7','17','+2.7'),('Steals','8.2','7.2','+1'),
 ('Blocks','3.2','2.6','+0.6'),('Turnovers','12.2','13.9','−1.7'),('Fouls','19.7','22.2','−2.5'),('PIR','105','86.9','+18.1')]
cmp_ = '\n'.join('<tr><td>%s</td><td><b>%s</b></td><td><b>%s</b></td><td>%s</td></tr>' % r for r in CMP)

ST = [('OLY',11,3,'.786','+116'),('VBC',10,4,'.714','+101'),('PAO',10,4,'.714','+97'),('FBT',9,5,'.643','+81'),('DUB',9,5,'.643','+8'),('RMB',8,6,'.571','+90'),
 ('CZV',8,6,'.571','+26'),('BAR',8,6,'.571','+21'),('PAR',8,6,'.571','+17'),('ZAL',8,6,'.571','+6'),('PBB',8,6,'.571','-20'),('HTA',7,7,'.500','+12'),
 ('EFS',6,8,'.429','-1'),('VIR',6,8,'.429','-27'),('BJK',6,8,'.429','-36'),('MIL',4,10,'.286','-62'),('BAY',4,10,'.286','-81'),('MTA',4,10,'.286','-84'),
 ('ASV',4,10,'.286','-115'),('KBA',2,12,'.143','-149')]
def strow(i, r):
    c, w, l, pct, pm = r
    zone = ' po' if i <= 6 else ' pi' if i <= 10 else ''
    return '<tr%s><td class="rk%s">%d</td><td><a class="who" href="club.html">%s%s</a></td><td>%d</td><td>%d</td><td>%d</td><td><b>%s</b></td><td data-v="%s">%s</td></tr>' % (
        ' class="me"' if c == 'KBA' else '', zone, i, crest(c), cname(c), w + l, w, l, pct, pm.replace('+', ''), pm)
STH = '<thead><tr><th>#</th><th>Team</th><th>GP</th><th>W</th><th>L</th><th>%</th><th>+/−</th></tr></thead>'
st1 = '\n'.join(strow(i + 1, r) for i, r in enumerate(ST[:10]))
st2 = '\n'.join(strow(i + 11, r) for i, r in enumerate(ST[10:]))

RT = [('OLY','Olympiacos Piraeus','90.4','81.3','+9.1','70.1'),('PAO','Panathinaikos AKTOR Athens','85.9','78.7','+7.1','82.7'),('VBC','Valencia Basket','93.6','86.8','+6.9','81.7'),
 ('RMB','Real Madrid','96.1','89.9','+6.2','87'),('FBT','Fenerbahce Istanbul','84.3','78.6','+5.6','82.7'),('CZV','Crvena Zvezda Belgrade','84.3','82.4','+1.9','73'),
 ('PAR','Partizan Belgrade','79.5','77.8','+1.7','77.9'),('HTA','Hapoel Tel Aviv','89.6','88.7','+0.9','81.6'),('BAR','FC Barcelona','89.2','88.3','+0.9','82.1'),
 ('ZAL','Zalgiris Kaunas','87.4','86.8','+0.6','72.5'),('DUB','Dubai Basketball','84.5','83.9','+0.6','72.7'),('EFS','Anadolu Efes Istanbul','86.3','86.4','-0.1','76.9'),
 ('PBB','Paris Basketball','91.1','92.4','-1.3','93.1'),('VIR','Virtus Bologna','87.6','89.5','-1.9','81.3'),('BJK','Besiktas Istanbul','87','89.9','-2.9','79.8'),
 ('MIL','Armani Olimpia Milan','82.7','87.1','-4.4','83'),('BAY','FC Bayern Munich','89.1','95.1','-6','80.6'),('MTA','Maccabi Rapyd Tel Aviv','84.5','90.6','-6.1','78.9'),
 ('ASV','LDLC ASVEL Villeurbanne','87.6','95.9','-8.2','82.5'),('KBA','Baskonia Vitoria-Gasteiz','80.6','91.2','-10.6','75.9')]
LONG = {r[0]: r[1] for r in RT}
def me(c):
    return ' class="me"' if c == 'KBA' else ''
def who(c):
    return '<a class="who" href="club.html">%s%s</a>' % (crest(c), LONG[c])
rt = '\n'.join('<tr%s><td>%s</td><td>%s</td><td>%s</td><td data-v="%s"><b class="%s">%s</b></td><td>%s</td></tr>'
               % (me(c), who(c), o, d, n.replace('+', ''), 'up-t' if n[0] == '+' else 'dn-t', n, t) for c, _, o, d, n, t in RT)
DV = [('EFS','41.6','27.6','17.1'),('MIL','37.6','33','16.6'),('KBA','40.7','28.6','21.9'),('BJK','42.3','33','14.6'),('CZV','37.3','31.8','13.4'),('DUB','38.6','27.4','17.9'),
 ('BAR','44.6','29.6','14.1'),('BAY','45.4','31.4','18.4'),('FBT','35.4','26.5','16.7'),('HTA','38.4','32.4','17.9'),('ASV','42.6','34.3','19'),('MTA','39.9','35.8','15'),
 ('OLY','38','29.1','14.1'),('PAO','34.5','27.8','16.4'),('PBB','45.6','31.5','15.2'),('PAR','35.9','28.8','13.1'),('RMB','42.8','31.4','15.8'),('VBC','40','33.1','13.6'),
 ('VIR','41.9','32','15.6'),('ZAL','39','31.2','16.6')]
dv = '\n'.join('<tr%s><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>' % (me(c), who(c), g, f, ce) for c, g, f, ce in DV)
FF = '''RMB,57.4,15.6,30.9,71.1,9.7,28.9,21.3,22.2,33.2,29.7,15.2|HTA,57.1,14.4,23.7,70.3,9.9,29.7,21.0,23.0,30.8,30.4,14.3|BAR,56.9,17.2,34.4,70.4,9.4,29.6,22.4,20.2,26.6,31.0,16.9|ASV,56.9,17.5,26.5,62.4,10.9,37.6,22.0,21.6,30.2,32.3,17.7|BAY,56.9,17.1,29.7,69.7,9.1,30.3,20.6,19.5,30.5,25.8,13.6|OLY,56.5,15.7,34.7,68.0,10.4,32.0,18.4,20.5,29.3,22.8,18.5|PAO,55.2,16.5,32.2,70.4,9.9,29.6,19.6,22.0,35.4,26.9,16.8|PBB,55.2,15.7,33.1,65.6,10.9,34.4,23.5,19.9,22.6,32.4,17.9|BJK,55.0,15.3,27.4,70.2,8.9,29.8,25.2,20.3,25.6,40.7,15.7|MTA,54.6,17.2,31.9,73.2,7.7,26.8,21.1,19.8,26.5,33.3,16.2|FBT,54.3,17.2,31.1,70.1,9.9,29.9,22.4,19.9,28.0,33.9,16.4|CZV,54.0,16.6,29.3,66.6,11.6,33.4,22.6,20.1,26.4,30.2,17.2|VBC,53.9,12.8,33.9,71.7,9.1,28.3,20.8,21.9,27.2,28.6,16.2|EFS,53.8,15.7,25.9,70.3,9.7,29.7,20.6,21.9,31.6,27.5,16.6|ZAL,53.7,16.0,33.3,73.9,8.7,26.1,21.1,21.9,29.9,29.0,14.4|DUB,53.2,14.6,31.7,70.2,9.8,29.8,19.2,21.6,35.0,24.9,12.0|MIL,52.2,17.8,30.0,68.0,9.4,32.0,21.7,21.6,30.7,30.5,17.8|VIR,51.7,15.2,33.2,67.6,11.7,32.4,21.9,21.4,33.5,25.4,13.2|PAR,51.2,13.7,25.7,70.4,9.4,29.6,21.4,20.6,30.1,29.5,18.6|KBA,50.8,17.9,30.4,70.0,9.2,30.0,21.0,20.8,31.5,29.8,14.5'''
ff = '\n'.join('<tr%s><td>%s</td>%s</tr>' % (me(p[0]), who(p[0]), ''.join('<td>%s</td>' % v for v in p[1:])) for p in (r.split(',') for r in FF.split('|')))

BODY = '''
    <a class="backlink" href="dashboard.html">← Back to standings</a>

    <section class="phero cband">
      <div class="crestbox"><img src="img/club-bas.png" alt="Baskonia crest"></div>
      <div>
        <div class="eyebrow">EuroLeague · Club</div>
        <h1>Baskonia</h1>
        <div class="meta">Season 2026-27 · 20th in the standings<br>Vitoria-Gasteiz, Spain · Buesa Arena · 15,431 seats · <a href="https://www.baskonia.com/" target="_blank" rel="noopener">official site</a><br>Coach: Paolo Galbiati, Velimir Perasovic <span style="opacity:.85;font-style:italic">(more than one coach this season)</span></div>
      </div>
      <div class="rec">
        <span class="lab">Season record</span>
        <div class="recchips"><span class="rc w" title="Wins">2 <small>W</small></span><span class="rc l" title="Losses">12 <small>L</small></span><span class="rc" title="Share of games won">.143</span></div>
        <span class="lab">14 games · −149 point difference (without overtime)</span>
      </div>
    </section>

    <div class="rowbar">
      <div class="seg" role="group" aria-label="Club sections" id="club-tabs">
        <button id="tabbtn-overview" aria-pressed="true" data-show="#tab-overview">Overview</button><button id="tabbtn-standings" aria-pressed="false" data-show="#tab-standings">Standings</button><button id="tabbtn-ratings" aria-pressed="false" data-show="#tab-ratings">Ratings</button>
      </div>
    </div>

    <div class="stack" id="tab-overview">
      <div class="ovgrid">
        <section class="card tall up">
          <div class="ch"><h2 class="ct">Upcoming games</h2><span class="cs">times are CET</span></div>
          <div class="list">
%s
          </div>
          <div class="legend" style="margin-top:12px">Difficulty %s<span>1 easiest · 5 hardest</span></div>
        </section>
        <section class="card">
          <div class="ch"><h2 class="ct">Form <span class="r">last 10</span></h2></div>
          <div class="fbars">
%s
          </div>
          <div class="legend" style="margin-top:12px"><span><i style="background:var(--green2)"></i>Win</span><span><i style="background:var(--red)"></i>Loss</span><span>@ = away</span></div>
        </section>
        <section class="card">
          <div class="ch"><h2 class="ct">Club leaders</h2></div>
          <div class="list gap leaders">
%s
          </div>
        </section>
        <section class="card wide">
          <div class="ch"><h2 class="ct">Team ratings</h2><span class="cs">rank in the league</span></div>
          <div class="tiles c4">
            <div class="tile"><b class="acc">80.6</b><span>Offence · 19th</span></div>
            <div class="tile"><b class="acc">91.2</b><span>Defence · 17th</span></div>
            <div class="tile"><b class="acc">−10.6</b><span>Net · 20th</span></div>
            <div class="tile"><b class="acc">75.9</b><span>Pace · 16th</span></div>
          </div>
          <p class="foot">Offence and defence are points per game with overtime included. That is why net × games differs from the point difference in the standings, which leaves overtime out. Pace is the estimated number of possessions.</p>
        </section>
      </div>

      <section class="card">
        <div class="ch"><h2 class="ct">Injury report</h2><a class="backlink" href="injuries.html">Full report →</a></div>
        <div class="irgrid">
%s
        </div>
      </section>

      <section class="card flush">
        <div class="ch" style="padding:16px 17px 0"><h2 class="ct">Roster <span class="r">Baskonia</span></h2><span class="cs">per-game averages · click a column to sort</span></div>
        <div class="tw"><table class="dt plain sticky" id="roster-table">
          <thead><tr><th>Player</th><th>Pos</th><th>GP</th><th>Min</th><th aria-sort="descending">PIR</th><th>Pts</th><th>Reb</th><th>Ast</th><th>Stl</th><th>Blk</th><th>TS%%</th></tr></thead>
          <tbody>
%s
          </tbody>
        </table></div>
        <p class="foot" style="padding:0 17px 14px">GP = games played. TS%% = true shooting, which counts twos, threes and free throws together.</p>
      </section>

    </div>

    <div class="stack" id="tab-standings" hidden>
      <section class="card">
        <div class="ch"><h2 class="ct">EuroLeague standings</h2><span class="cs">Baskonia highlighted</span></div>
        <div class="legend" style="margin-bottom:10px"><span><i style="background:var(--accent)"></i>Playoffs (1–6)</span><span><i style="background:var(--green)"></i>Play-in (7–10)</span></div>
        <div class="grid">
          <div class="s6 tw"><table class="dt plain tight stand" id="standings-a">%s<tbody>
%s
          </tbody></table></div>
          <div class="s6 tw"><table class="dt plain tight stand" id="standings-b">%s<tbody>
%s
          </tbody></table></div>
        </div>
      </section>
    </div>

    <div class="stack" id="tab-ratings" hidden>
      <div class="grid">
        <section class="card s6">
          <div class="ch"><h2 class="ct">Team ratings <span class="r">offence, defence, pace</span></h2><span class="cs">points per game, overtime included</span></div>
          <div class="tw"><table class="dt plain tight" id="ratings-table">
            <thead><tr><th>Team</th><th>Off</th><th>Def</th><th>Net</th><th>Pace</th></tr></thead>
            <tbody>
%s
            </tbody>
          </table></div>
        </section>
        <section class="card s6">
          <div class="ch"><h2 class="ct">Schedule strength <span class="r">points allowed by position</span></h2><span class="cs">vs guards, forwards, centers</span></div>
          <p class="small muted" style="margin:-4px 0 8px">A higher number means the team gives up points to that position more easily, which is a good matchup for opposing players there.</p>
          <div class="tw"><table class="dt plain tight" id="dvp-table">
            <thead><tr><th aria-sort="ascending">Team (defence)</th><th>vs Guards</th><th>vs Forwards</th><th>vs Centers</th></tr></thead>
            <tbody>
%s
            </tbody>
          </table></div>
        </section>
      </div>
      <section class="card flush">
        <div class="ch" style="padding:16px 17px 0"><h2 class="ct">Rebounds, fouls and free throws</h2><span class="cs">per-game averages · all teams</span></div>
        <div class="tw"><table class="dt plain tight sticky" id="factors-table">
          <thead><tr><th>Team</th><th aria-sort="descending">eFG%%</th><th>TOV%%</th><th>OREB%%</th><th>DREB%%</th><th>Opp. OREB</th><th>Opp. OREB%%</th><th>Fouls</th><th>Fouls drawn</th><th>FT rate</th><th>Opp. FT rate</th><th>Opp. TOV%%</th></tr></thead>
          <tbody>
%s
          </tbody>
        </table></div>
        <p class="foot" style="padding:0 17px 14px">eFG%% = shooting percentage that gives extra weight to threes. TOV%% = share of possessions that end in a turnover. OREB%% and DREB%% = share of available offensive and defensive rebounds the team gets. FT rate = free throws attempted per field-goal attempt. "Opp." = what opponents do against the team.</p>
      </section>
    </div>

    <section class="card" id="domestic">
      <div class="ch"><h2 class="ct">Domestic league <span class="r">Liga ACB</span></h2><a class="backlink" href="#">All domestic leagues →</a></div>
      <div class="domgrid">
        <div>
          <h3>Players</h3>
          <div class="tw"><table class="dt plain tight" id="domestic-players">
            <thead><tr><th>Player</th><th>GP</th><th>Min</th><th>PIR</th><th>Pts</th></tr></thead>
            <tbody>
%s
            </tbody>
          </table></div>
        </div>
        <div>
          <h3>How the club plays in its league</h3>
          <div class="cs">Liga ACB · 9 games in the averages · record 5–4</div>
          <div class="tw"><table class="dt plain tight" id="domestic-team">
            <thead><tr><th>Stat</th><th>Club</th><th>Allows</th><th>Difference</th></tr></thead>
            <tbody>
%s
            </tbody>
          </table></div>
          <p class="foot">Per-game averages. "Allows" is what opponents score against the club. Shooting differences are in percentage points (pp). Rebounds and turnovers are sums of player lines, so they can be a little lower than the official team totals. 9 of the club's 10 games are counted; one cup game is left out.</p>
        </div>
        <div>
          <h3>Between rounds</h3>
          <div class="cs">Before R15 · 25 Nov 22:30 to 3 Dec 21:00</div>
          <p class="small muted" style="margin:10px 0 0">The club played no domestic game in this gap.</p>
        </div>
      </div>
    </section>
''' % (up, fdr_legend(), fbars, lead, ir, roster, STH, st1, STH, st2, rt, dv, ff, dom, cmp_)

write('club.html', 'Baskonia: EuroLeague club profile', 'dashboard', STYLE, BODY)
