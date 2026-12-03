#!/usr/bin/env python3
"""Pulls the real numbers the five tool pages need and writes mockdata.json next to this file.

Run with the project's venv python from the project root. Never prints the fantasy token.
"""
import json, os, re, sys, unicodedata

ROOT = '/Users/srdjancoric/Dropbox/Projects/euroleague-fantasy'
HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)
sys.path.insert(0, os.path.join(HERE, 'gen'))
import common  # the other pages' shared tables: INJ, NEXT

from elfantasy import prices, api, gamelog

# euroleague club code -> fantasy-game abbreviation
E2F = {'MAD': 'RMB', 'PAN': 'PAO', 'BAS': 'KBA', 'PAM': 'VBC', 'IST': 'EFS', 'TEL': 'MTA', 'BES': 'BJK',
       'RED': 'CZV', 'ULK': 'FBT', 'PRS': 'PBB', 'MUN': 'BAY'}
f = lambda c: E2F.get(c, c)


def toks(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    return frozenset(t for t in re.split(r'[^a-z0-9]+', s.lower().replace("'", '')) if t)


rows = prices.matchday_rows(49, 1542, prices.token())
ph = json.load(open('data/price-history.json'))
games = api.get_games('E2026')
lines = gamelog.fetch('E2026', [g for g in games if g.played])
manifest = json.load(open('design/mockup/img/manifest.json'))['players']
photo = {toks(k): v for k, v in manifest.items()}

# fixtures for rounds 15-17 and real defence numbers
fx = {}
for g in games:
    if g.round_number in (15, 16, 17):
        h, a = f(g.home_code), f(g.away_code)
        fx.setdefault(h, {})[g.round_number] = (a, 'H')
        fx.setdefault(a, {})[g.round_number] = (h, 'A')

# fantasy points each club gives up per game (real) -> 1 (gives up most, easiest) .. 5
conceded, ngames = {}, {}
for l in lines:
    if not l.played:
        continue
    o = f(l.opponent)
    conceded[o] = conceded.get(o, 0) + l.game_points
for g in games:
    if g.played:
        for c in (g.home_code, g.away_code):
            ngames[f(c)] = ngames.get(f(c), 0) + 1
allow = {c: conceded[c] / ngames[c] for c in conceded}
order = sorted(allow, key=lambda c: -allow[c])
DEF = {c: 1 + i * 5 // len(order) for i, c in enumerate(order)}
# values another page already shows
PIN = {('KBA', 16): 4, ('KBA', 17): 2}


def diff(club, rnd):
    opp, ha = fx[club][rnd]
    if rnd == 15:
        return common.NEXT[club][2]
    if (club, rnd) in PIN:
        return PIN[(club, rnd)]
    d = DEF[opp] + (1 if ha == 'A' and DEF[opp] < 5 and allow[opp] < sorted(allow.values())[len(allow) // 2] else 0)
    return max(1, min(5, d))


# game log per player
log = {}
for l in lines:
    log.setdefault((toks(l.player_name), f(l.team_code)), []).append(l)
bylast = {}
for (tk, club), ls in log.items():
    last = toks(ls[0].player_name.split(',')[0])
    bylast.setdefault((last, club), []).append((tk, club))

OUT = {n: (note, bool(lt)) for n, club, pos, pr, st, note, ret, miss, pir, who, lt in common.INJ if st == 'out'}
OUT_T = {toks(n): n for n in OUT}

avg = lambda xs: sum(xs) / len(xs) if xs else None
players = []
unmatched = []
for r in rows:
    name = f"{r['first_name']} {r['last_name']}".strip()
    club = r['team']['abbreviation']
    tk = toks(name)
    key = (tk, club)
    if key not in log:
        c = bylast.get((toks(r['last_name']), club), [])
        key = c[0] if len(c) == 1 else None
    ls = sorted([l for l in log.get(key, []) if l.played], key=lambda l: l.round_number) if key else []
    if not ls and r['quotation'] >= 9:
        unmatched.append(name)
    pid = str(r['id'])
    hist = [ph[str(k)].get(pid) for k in range(1, 16)]
    fp = [round(l.game_points, 1) for l in ls]
    n = len(ls)
    m = photo.get(tk)
    if not m:
        cand = [v for k, v in photo.items() if toks(r['last_name']) <= k and v['club'] and f(v['club']) == club]
        m = cand[0] if len(cand) == 1 else None
    players.append(dict(
        id=pid, name=name, first=r['first_name'], last=r['last_name'], club=club, pos=r['position']['name'][0],
        cr=r['quotation'], own=round(r['popularity'] * 100, 1), img=m['img'] if m else None,
        h=m.get('h') if m else None, w=m.get('w') if m else None,
        out=tk in OUT_T, out_note=OUT[OUT_T[tk]][0] if tk in OUT_T else None, long=OUT[OUT_T[tk]][1] if tk in OUT_T else False,
        gp=n, hist=hist,
        rounds={l.round_number: round(l.game_points, 1) for l in ls},
        fp=avg(fp), l3=avg(fp[-3:]), l4=avg(fp[-4:]), l5=avg(fp[-5:]), last3sum=sum(fp[-3:]), lastfp=fp[-1] if fp else None,
        lastround=ls[-1].round_number if ls else None,
        mn=avg([l.minutes for l in ls]), mn5=avg([l.minutes for l in ls[-5:]]), pir=avg([l.pir for l in ls]),
        pts=avg([l.points for l in ls]), reb=avg([l.rebounds for l in ls]), ast=avg([l.assists for l in ls]),
        stl=avg([l.steals for l in ls]), blk=avg([l.blocks for l in ls]), to=avg([l.turnovers for l in ls]),
        fpsd=(sum((x - avg(fp)) ** 2 for x in fp) / n) ** .5 if n else None,
        fix={rnd: dict(opp=fx[club][rnd][0], ha=fx[club][rnd][1], d=diff(club, rnd)) for rnd in (15, 16, 17)},
    ))

# how prices really moved against form: change after round r  ~  a + b * (last-4 average through r - price before r)
xs, ys = [], []
for p in players:
    for rnd in range(5, 15):
        before, after = p['hist'][rnd - 1], p['hist'][rnd]
        got = [v for k, v in sorted(p['rounds'].items()) if k <= rnd]
        if before is None or after is None or rnd not in p['rounds'] or len(got) < 4:
            continue
        xs.append(avg(got[-4:]) - before)
        ys.append(after - before)
mx, my = avg(xs), avg(ys)
b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
a = my - b * mx

json.dump(dict(players=players, fit=dict(a=a, b=b, n=len(xs)), allow=allow, DEF=DEF), open(os.path.join(HERE, 'mockdata.json'), 'w'))
print('players', len(players), 'with games', sum(1 for p in players if p['gp']), 'photos', sum(1 for p in players if p['img']))
print('unmatched (9+ credits, no games):', unmatched)
print('fit', a, b, len(xs))
print('out matched', sorted(p['name'] for p in players if p['out']))
print('out NOT matched', sorted(set(OUT) - {OUT_T[toks(p['name'])] for p in players if p['out']}))
print('DEF', DEF)
for c in ('MIL', 'KBA', 'OLY'):
    print(c, {r: (fx[c][r], diff(c, r)) for r in (15, 16, 17)})
for nm in ('Moses Wright', 'Sasha Vezenkov', 'Nadir Hifi', 'Aliou Diarra'):
    p = next(p for p in players if p['name'] == nm)
    print(nm, p['cr'], p['own'], round(p['fp'], 2), round(p['l3'], 1), round(p['l5'], 1), p['rounds'], p['img'], p['h'], p['w'])
