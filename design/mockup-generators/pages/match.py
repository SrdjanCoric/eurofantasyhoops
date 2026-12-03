from common import *

STYLE = '''
.mhead{text-align:center}
.mhead .top{font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--ink2)}
.mhead .teams{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:14px;padding:14px 0}
.mhead .tm{display:flex;align-items:center;gap:14px;min-width:0;text-align:left}
.mhead .tm.r{flex-direction:row-reverse;text-align:right}
.mhead .tm h2{margin:0 0 6px;font-size:clamp(17px,2.4vw,24px);font-weight:800;letter-spacing:-.5px;line-height:1.1}
.mhead .vs{font-size:12px;font-weight:700;letter-spacing:1.5px;color:var(--faint)}
.mhead .info{border-top:1px solid var(--line);padding-top:12px;font-size:12px;color:var(--ink2);display:flex;flex-wrap:wrap;gap:4px 18px;justify-content:center}
.seg.wide{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));width:100%;background:var(--card);box-shadow:var(--sh-cell)}
.seg.wide button{padding:10px 6px;font-size:13px}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px 28px}
.two h3{margin:0 0 8px;font-size:14px;font-weight:700;display:flex;align-items:center;gap:8px}
.wc{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.wc b{display:block;font-size:24px;font-weight:800;letter-spacing:-.4px;line-height:1.1;font-variant-numeric:tabular-nums}
.wc b.acc{font-size:15px;color:var(--accent-text)}
.wc span span,.wc .k{font-size:11px;font-weight:600;color:var(--ink2)}
.ab{display:flex;flex-wrap:wrap;align-items:center;gap:3px 8px;padding:7px 0;border-bottom:1px solid var(--line);font-size:12.5px;font-weight:700}
.ab:last-child{border-bottom:0}
.ab .mt,.mt{font-size:11px;font-weight:600;color:var(--faint)}
.h2h{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:12px;font-weight:700;margin-bottom:12px}
.h2h .side{display:flex;align-items:center;gap:10px}
.h2h .side.r{justify-content:flex-end}
.h2h .big{text-align:center;font-size:24px;font-weight:800;letter-spacing:-.4px;line-height:1.1;font-variant-numeric:tabular-nums}
.h2h .big small{display:block;font-size:11px;font-weight:600;color:var(--ink2);letter-spacing:0}
.gm{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:12px;background:var(--tile);border-radius:12px;padding:8px 14px;box-shadow:var(--sh-chip);font-size:13px;font-weight:700}
.gm .side{display:flex;align-items:center;gap:10px;min-width:0}
.gm .side.r{justify-content:flex-end;text-align:right}
.gm .mid{text-align:center;font-size:14px;font-weight:800;line-height:1.3;font-variant-numeric:tabular-nums}
.gm .mid small{display:block;font-size:11px;font-weight:500;color:var(--faint)}
.gm .mid .win{color:var(--accent-text)}
.cmphead{display:flex;justify-content:space-between;font-size:13px;font-weight:800;padding:0 4px}
.cmphead span{display:flex;align-items:center;gap:8px}
.cmp{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) minmax(0,1fr);align-items:center;gap:10px;padding:8px 2px;border-bottom:1px solid var(--line);font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
.cmp:last-child{border-bottom:0}
.cmp .c{text-align:center;font-size:12.5px;color:var(--ink2);font-weight:600}
.cmp .r{text-align:left}
.cmp .ftxt{letter-spacing:3px;font-weight:800}
.dt.vs td:nth-child(3){color:var(--ink);font-weight:800}
.dt.vs th:first-child,.dt.vs td:first-child{width:55%}
.pv h3{margin:0 0 6px;font-size:19px;font-weight:800;letter-spacing:-.3px;line-height:1.25}
.pv p{margin:0 0 10px;font-size:13.5px;line-height:1.6;color:var(--ink);max-width:980px}
.pv p:last-child{margin-bottom:0}
.pv p.lead{color:var(--ink2)}
.pv .verdict{background:var(--raise)}
.cmp small{font-size:11px;font-weight:600;color:var(--faint);margin:0 5px}
.cmp .best{color:var(--accent-text)}
.dt.left th,.dt.left td{text-align:right}
.dt td .pct{display:inline-block;min-width:38px;text-align:right;font-size:11.5px;font-weight:700;margin-left:6px}
.dt td small{color:var(--faint);font-size:11px;margin-left:5px}
.coach{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:baseline;padding:12px 17px 14px;border-top:1px solid var(--line);font-size:12.5px;color:var(--ink2)}
.coach b{color:var(--ink)}
@media (max-width:720px){.two{grid-template-columns:minmax(0,1fr)}}
@media (max-width:560px){.mhead .tm,.mhead .tm.r{flex-direction:column;text-align:center;gap:8px}.mhead .tm .crest.lg{width:44px;height:44px}.seg.wide{grid-template-columns:repeat(3,minmax(0,1fr))}.seg.wide button{font-size:12px;padding:9px 2px}.gm{padding:8px 10px;gap:8px}.cmp{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) minmax(0,1fr);font-size:12.5px}.cmp .c{font-size:11.5px}.cmp .ftxt{letter-spacing:1.5px}}
'''

def side_abs(c, poses):
    out = []
    for name, pos, st in absences(c):
        pos = pos or poses.get(name, '')
        ap = applies(name, st)
        out.append('<div class="ab"><a href="player.html">%s</a><span class="mt">%s</span>%s<span class="mt">%s</span></div>' % (name, pos, pill(st), ap))
    return '\n'.join(out)
abs_r = side_abs('RMB', {'Olivier Sarr': 'C'})
abs_b = side_abs('BAR', {})

MEET = [('RMB',80,61,'BAR','16 Jan 2026 · 2025-26 · R22'),('BAR',92,101,'RMB','7 Nov 2025 · 2025-26 · R9'),('RMB',96,91,'BAR','27 Feb 2025 · 2024-25 · R27'),
 ('BAR',90,97,'RMB','28 Nov 2024 · 2024-25 · R12'),('BAR',83,78,'RMB','3 Jan 2024 · 2023-24 · R18'),('RMB',65,64,'BAR','26 Oct 2023 · 2023-24 · R5'),
 ('BAR',66,78,'RMB','19 May 2023 · 2022-23 · Final Four'),('RMB',91,86,'BAR','26 Jan 2023 · 2022-23 · R21'),('BAR',75,73,'RMB','13 Oct 2022 · 2022-23 · R2'),
 ('BAR',83,86,'RMB','19 May 2022 · 2021-22 · Final Four')]
meet = '\n'.join('<a class="gm" href="match.html"><span class="side">%s%s</span><span class="mid"><span class="%s">%d</span> : <span class="%s">%d</span><small>%s</small></span><span class="side r">%s%s</span></a>'
                 % (crest(h), h, 'win' if a > b else '', a, 'win' if b > a else '', b, sub, w, crest(w)) for h, a, b, w, sub in MEET)

def vs_table(rows):
    return '\n'.join('<tr><td><a class="who" href="player.html">%s</a></td><td>%s</td><td>%s</td><td>%s</td></tr>' % (n, g, p, f) for n, g, p, f in rows)
vs_r = vs_table([('Walter Tavares','6','16.7','18.1'),('Facundo Campazzo','6','15.2','16.5'),('Alberto Abalde','6','5.3','5.9'),('Theo Maledon','4','18.5','19.8'),('Andres Feliz','4','2.0','2.3'),('Mikael Jantunen','3','3.7','4.1')])
vs_b = vs_table([('Joel Parra','6','5.8','5.9'),('Dario Brizuela','6','3.0','3.0'),('Kevin Punter','5','12.8','12.8'),('Josh Nebo','4','11.3','11.5'),('Olek Balcerowski','2','3.5','3.6'),('Justin Robinson','1','13.0','14.3')])

# label, left value, left rank, right value, right rank, which side is better ('l', 'r' or '')
def cmp_rows(rows):
    out = []
    for lab, lv, lr, rv, rr, best in rows:
        l = '<span class="%s">%s</span>%s' % ('best' if best == 'l' else '', lv, ('<small>#%s</small>' % lr) if lr else '')
        r = '%s<span class="%s">%s</span>' % (('<small>#%s</small>' % rr) if rr else '', 'best' if best == 'r' else '', rv)
        out.append('<div class="cmp"><span>%s</span><span class="c">%s</span><span class="r">%s</span></div>' % (l, lab, r))
    return '\n'.join(out)
basic = cmp_rows([('Wins–losses','8–6','6','8–6','8',''),('Points per game','96.1','1','89.2','6','l'),('Points allowed','89.9','15','88.3','11','r'),
                  ('Home record / away record','5–1','2','5–1','3',''),('Form (last 5)','<span class="ftxt">LWLLW</span>','','<span class="ftxt">WWLLL</span>','','')])
adv = cmp_rows([('Pace (possessions)','80.2','','77.1','',''),('Offensive rating','119.9','1','115.6','5','l'),('Defensive rating','112.1','8','114.4','13','l'),
 ('Net rating','+7.7','4','+1.2','8','l'),('eFG%','57.4%','1','56.9%','5','l'),('TOV%','15.6%','7','17.2%','17','l'),('OREB%','30.9%','11','34.4%','2','r'),
 ('DREB%','71.1%','4','70.4%','6','l'),('Opponent offensive rebounds','9.7','10','9.4','7','r'),('Free-throw rate','33.2%','4','26.6%','16','l'),
 ('Opponent free-throw rate','29.7%','10','31.0%','15','l'),('Fouls per game','21.3','11','22.4','16','l'),('Fouls drawn','22.2','2','20.2','15','l'),('Forced TOV%','15.2%','14','16.9%','7','r')])
dvp = cmp_rows([('Fantasy points allowed to guards','14.1','16','12.8','9','r'),('Fantasy points allowed to forwards','11.4','8','13.1','15','l'),('Fantasy points allowed to centers','15.7','13','14.2','7','r')])
proj = cmp_rows([('Expected points','95.2','','88.8','','l'),('Expected possessions (pace)','79.5','','79.5','','')])

def fan(rows):
    out = []
    for n, st, pos, cr, l5, sz, d, pct, dv, rk in rows:
        col = 'up-t' if pct.startswith('+') else 'dn-t' if pct.startswith('-') else 'muted'
        out.append('<tr><td><span class="who"><a href="player.html">%s</a>%s</span></td><td>%s</td><td>%s</td><td><b>%s</b></td><td>%s</td><td data-v="%d">%s<span class="pct %s">%s</span></td><td data-v="%s"><b>%s</b><small>#%s of 20</small></td></tr>'
                   % (n, (' ' + pill(st)) if st else '', pos, cr, l5, sz, d, fdr(d, True), col, pct.replace('-', '−'), dv, dv, rk))
    return '\n'.join(out)
fan_r = fan([('Theo Maledon','out','G','13.9','25.0','22.0',1,'+14%','12.8','11'),('Andres Feliz','','G','10.1','18.0','15.4',1,'+13%','12.8','11'),
 ('Facundo Campazzo','','G','13.1','16.7','14.3',1,'+13%','12.8','11'),('Walter Tavares','','C','14.5','12.7','15.6',1,'+18%','14.2','14'),
 ('Alberto Abalde','out','F','6.0','9.7','8.1',1,'+9%','13.1','6'),('Timothe Luwawu-Cabarrot','','F','9.4','9.4','5.5',1,'+12%','13.1','6')])
fan_b = fan([('Justin Robinson','','G','12.7','15.0','14.4',3,'0%','14.1','4'),('Dario Brizuela','','G','6.9','12.6','7.7',3,'-1%','14.1','4'),
 ('Kevin Punter','out','G','13.3','12.3','16.0',3,'+2%','14.1','4'),('Josh Nebo','out','C','12.0','11.3','12.8',3,'-3%','15.7','8'),
 ('Umoja Gibson','doubt','G','9.8','10.7','12.0',3,'+1%','14.1','4'),('Olek Balcerowski','','C','8.1','10.6','9.1',4,'-4%','15.7','8')])
FANH = '<thead><tr><th>Player</th><th>Pos</th><th>Price</th><th aria-sort="descending">FPT last 5</th><th>FPT season</th><th>Player difficulty</th><th>Defence vs position</th></tr></thead>'

BODY = '''
    <a class="backlink" href="dashboard.html">← Back to dashboard</a>

    <section class="card mhead">
      <h1 class="top" style="margin:0">Round 15 · 2026-27 <span style="position:absolute;left:-9999px">Real Madrid v Barcelona</span></h1>
      <div class="teams">
        <a class="tm" href="club.html">%s<div><h2>Real Madrid</h2>%s</div></a>
        <span class="vs">VS</span>
        <a class="tm r" href="club.html">%s<div><h2>Barcelona</h2>%s</div></a>
      </div>
      <div class="info"><span>Thu 3 Dec 2026, 20:45 CET</span><span>Movistar Arena</span><span>Referees: Robert Lottermoser, Thomas Bissuel, Manuel Attard</span></div>
    </section>

    <div class="seg wide" role="group" aria-label="Match sections" id="match-tabs">
      <button id="tabbtn-overview" aria-pressed="true" data-show="#tab-overview">Overview</button><button id="tabbtn-h2h" aria-pressed="false" data-show="#tab-h2h">Head to head</button><button id="tabbtn-compare" aria-pressed="false" data-show="#tab-compare">Comparison</button><button id="tabbtn-fantasy" aria-pressed="false" data-show="#tab-fantasy">Fantasy</button><button id="tabbtn-preview" aria-pressed="false" data-show="#tab-preview">Our preview</button>
    </div>

    <div class="stack" id="tab-overview">
      <section class="card">
        <div class="ch"><h2 class="ct">Before the game</h2></div>
        <p class="small muted" style="margin:0">This game has not been played yet. The score, box score and shot chart appear here as soon as it ends and the data arrives.</p>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Difficulty and win chance</h2><span class="cs">difficulty: 1 easiest · 5 hardest</span></div>
        <div class="two">
          <div><h3>%sReal Madrid</h3><div class="wc">%s<span><b>74%%</b><span>win chance</span></span><span><b class="acc">RMB +6.4</b><span>expected margin</span></span></div></div>
          <div><h3>%sBarcelona</h3><div class="wc">%s<span><b>26%%</b><span>win chance</span></span><span><b class="acc">BAR −6.4</b><span>expected margin</span></span></div></div>
        </div>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Absences</h2><a class="backlink" href="injuries.html">Full injury report →</a></div>
        <div class="two">
          <div><h3>%sReal Madrid</h3>
%s
          </div>
          <div><h3>%sBarcelona</h3>
%s
          </div>
        </div>
        <p class="foot">Collected from club announcements and press reports. Updated 5 minutes ago.</p>
      </section>
    </div>

    <div class="stack" id="tab-h2h" hidden>
      <section class="card">
        <div class="ch"><h2 class="ct">Head-to-head record</h2></div>
        <div class="h2h"><span class="side">%sReal Madrid</span><span class="big">22–18<small>40 games</small></span><span class="side r">Barcelona%s</span></div>
        <div class="tiles c3">
          <div class="tile"><b>+3.3</b><span>Average margin (RMB)</span></div>
          <div class="tile"><b>80.4–77.1</b><span>Average points</span></div>
          <div class="tile"><b>76.5</b><span>Pace (possessions)</span></div>
        </div>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Last meetings</h2><span class="cs">home team on the left · winner's score highlighted</span></div>
        <div class="list gap">
%s
        </div>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Players against this opponent <span class="r">Real Madrid</span></h2></div>
        <div class="tw"><table class="dt plain vs" id="h2h-rmb"><thead><tr><th>Player</th><th>GP</th><th>PIR</th><th>FPT</th></tr></thead><tbody>
%s
        </tbody></table></div>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Players against this opponent <span class="r">Barcelona</span></h2></div>
        <div class="tw"><table class="dt plain vs" id="h2h-bar"><thead><tr><th>Player</th><th>GP</th><th>PIR</th><th>FPT</th></tr></thead><tbody>
%s
        </tbody></table></div>
      </section>
      <p class="foot" style="margin:0">GP = games played against this opponent. FPT = fantasy points per game.</p>
    </div>

    <div class="stack" id="tab-compare" hidden>
      <div class="cmphead"><span>%sRMB</span><span>BAR%s</span></div>
      <section class="card">
        <div class="ch"><h2 class="ct">Basics</h2><span class="cs"># = rank in the league · better value highlighted</span></div>
%s
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Advanced stats</h2></div>
%s
        <p class="foot">Ratings are points per 100 possessions. eFG%% gives extra weight to threes. TOV%% is the share of possessions lost to turnovers. OREB%% and DREB%% are the share of available rebounds taken.</p>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Defence vs position <span class="r">fantasy points</span></h2></div>
        <p class="small muted" style="margin:-4px 0 6px">Here rank 1 is the best defence (it allows the fewest fantasy points). That is the reverse of the defence-vs-position table, where the weakest defence comes first.</p>
%s
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Game projection</h2></div>
        <p class="small muted" style="margin:-4px 0 6px">A model estimate from the rounds played so far. It does not guarantee the result.</p>
%s
      </section>
    </div>

    <div class="stack" id="tab-fantasy" hidden>
      <section class="card flush">
        <div class="ch" style="padding:16px 17px 0"><h2 class="ct" style="display:flex;align-items:center;gap:8px">%sReal Madrid</h2></div>
        <div class="tw"><table class="dt plain" id="fantasy-rmb">%s<tbody>
%s
        </tbody></table></div>
        <div class="coach"><span>Coach</span><b>Pedro Martínez</b><span><b>8.9</b> cr</span><span><b>74%%</b> win chance</span><span><b>+6.4</b> expected margin</span><span>Expected coach points ≈ <b>9.7</b> (estimate)</span></div>
      </section>
      <section class="card flush">
        <div class="ch" style="padding:16px 17px 0"><h2 class="ct" style="display:flex;align-items:center;gap:8px">%sBarcelona</h2></div>
        <div class="tw"><table class="dt plain" id="fantasy-bar">%s<tbody>
%s
        </tbody></table></div>
        <div class="coach"><span>Coach</span><b>Aleksander Sekulić</b><span><b>7.2</b> cr</span><span><b>26%%</b> win chance</span><span><b>−6.4</b> expected margin</span><span>Expected coach points ≈ <b>−3.1</b> (estimate)</span></div>
      </section>
      <p class="foot" style="margin:0">FPT = fantasy points per game. cr = credits. Player difficulty: how hard the game is for this player, from the opponent by stat category plus home or away (1 is easiest); the %% is the gap to his average. Defence vs position: fantasy points the opponent allows to that position (#1 is the weakest defence).</p>
    </div>

    <div class="stack pv" id="tab-preview" hidden>
      <section class="card">
        <div class="ch"><h2 class="ct">Our preview</h2></div>
        <h3>Madrid are short-handed, Barcelona more so</h3>
        <p class="lead">Madrid are the favourites at home even with four rotation players out. Barcelona arrive without Punter and Nebo and have lost three in a row.</p>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Who comes in better</h2></div>
        <p>Madrid score more than anyone in the league (96.1 a game) but give a lot back: they are 15th in points allowed. Barcelona are sixth in scoring and mid-table in defence.</p>
        <p>Both teams are 8–6. Madrid are 5–1 at home and Barcelona 5–1 away. Barcelona have lost their last three games.</p>
        <p>Madrid won the last three meetings. The model gives them a 74%% chance here.</p>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Where the game turns</h2></div>
        <p>Barcelona are second in the league at grabbing their own misses. That is their best route to extra shots. Their weak spot is turnovers, where they rank 17th.</p>
        <p>Madrid get to the free-throw line a lot and are second in fouls drawn. Barcelona foul often. That is where Madrid can build a lead.</p>
        <p>Madrid like a faster game (80.2 possessions against 77.1). Without two guards, Barcelona will find that pace hard to match.</p>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Injuries and who gains</h2></div>
        <p>Madrid are without Maledon, Abalde, Deck and Jantunen. Feliz gains the most, about five more minutes, then Llull. On the wing, Luwawu-Cabarrot and Okeke pick up two or three minutes each.</p>
        <p>Barcelona miss Punter, Nebo and Makoundou, and Gibson is doubtful. Balcerowski could play about 18 more minutes. Robinson and Brizuela take the guard minutes, and Hayes is expected back.</p>
      </section>
      <section class="card">
        <div class="ch"><h2 class="ct">Fantasy picks</h2></div>
        <p><b>Walter Tavares</b>: 18.1 fantasy points a game in six meetings with Barcelona, and Nebo is out. Our captain pick.</p>
        <p><b>Andres Feliz</b>: about five more minutes without Maledon, and 18.0 fantasy points over his last five games.</p>
        <p><b>Olek Balcerowski</b>: about 18 more minutes without Nebo, for only 8.1 credits.</p>
        <p><b>Justin Robinson</b>: Madrid are the fourth-softest defence against guards, and he takes part of Punter's minutes.</p>
        <p><b>Coach</b>: Pedro Martínez has a 74%% win chance and about 9.7 expected points. Sekulić projects below zero.</p>
      </section>
      <section class="card verdict">
        <div class="ch"><h2 class="ct">Verdict</h2></div>
        <p>Madrid are the favourites, by about six points. Barcelona can stay close through offensive rebounds, but only if they stop turning the ball over.</p>
      </section>
      <p class="foot" style="margin:0">Written by the editors from the numbers on the other tabs. Estimates come from a model and do not guarantee the result.</p>
    </div>
''' % (crest('RMB', 'lg'), form('LWLLW'), crest('BAR', 'lg'), form('WWLLL'),
       crest('RMB'), fdr(2), crest('BAR'), fdr(5), crest('RMB'), abs_r, crest('BAR'), abs_b,
       crest('RMB'), crest('BAR'), meet, vs_r, vs_b, crest('RMB'), crest('BAR'), basic, adv, dvp, proj,
       crest('RMB'), FANH, fan_r, crest('BAR'), FANH, fan_b)

write('match.html', 'Real Madrid v Barcelona: Round 15', '', STYLE, BODY, bare=True)
