import os, re, json

OUT = '/Users/srdjancoric/Dropbox/Projects/euroleague-fantasy/design/mockup'
IMG = os.path.join(OUT, 'img')

# abbr -> (image code, short name)
CLUBS = {
    'ASV': ('asv', 'ASVEL'), 'BAR': ('bar', 'Barcelona'), 'KBA': ('bas', 'Baskonia'), 'BAY': ('mun', 'Bayern'),
    'BJK': ('bes', 'Besiktas'), 'CZV': ('red', 'Crvena Zvezda'), 'DUB': ('dub', 'Dubai'), 'EFS': ('ist', 'Efes'),
    'FBT': ('ulk', 'Fenerbahce'), 'HTA': ('hta', 'Hapoel TLV'), 'MTA': ('tel', 'Maccabi'), 'MIL': ('mil', 'Milan'),
    'OLY': ('oly', 'Olympiacos'), 'PAO': ('pan', 'Panathinaikos'), 'PBB': ('prs', 'Paris'), 'PAR': ('par', 'Partizan'),
    'RMB': ('mad', 'Real Madrid'), 'VBC': ('pam', 'Valencia'), 'VIR': ('vir', 'Virtus'), 'ZAL': ('zal', 'Zalgiris'),
}
# club -> (opponent, H/A, difficulty, win chance, expected margin) for round 15
NEXT = {
    'OLY': ('ASV', 'H', 1, 91, '+13.6'), 'HTA': ('MIL', 'H', 1, 75, '+6.6'), 'KBA': ('MTA', 'H', 1, 53, '+0.6'),
    'MTA': ('KBA', 'A', 1, 47, '-0.6'), 'RMB': ('BAR', 'H', 2, 74, '+6.4'), 'ZAL': ('DUB', 'H', 2, 65, '+3.7'),
    'BAY': ('PBB', 'H', 2, 51, '+0.3'), 'PBB': ('BAY', 'A', 2, 49, '-0.3'), 'FBT': ('CZV', 'H', 3, 72, '+5.5'),
    'PAO': ('BJK', 'A', 3, 60, '+2.3'), 'VIR': ('PAR', 'H', 3, 57, '+1.8'), 'VBC': ('EFS', 'A', 3, 51, '+0.3'),
    'PAR': ('VIR', 'A', 3, 43, '-1.8'), 'EFS': ('VBC', 'H', 4, 49, '-0.3'), 'BJK': ('PAO', 'H', 4, 40, '-2.3'),
    'DUB': ('ZAL', 'A', 4, 35, '-3.7'), 'CZV': ('FBT', 'A', 5, 28, '-5.5'), 'BAR': ('RMB', 'A', 5, 26, '-6.4'),
    'MIL': ('HTA', 'A', 5, 25, '-6.6'), 'ASV': ('OLY', 'A', 5, 9, '-13.6'),
}
STATUS = {'out': 'Out', 'doubt': 'Doubtful', 'gtd': 'Game-time decision', 'exp': 'Expected', 'nis': 'Not in squad', 'unk': 'Unknown'}
ORDER = ['out', 'doubt', 'nis', 'gtd', 'unk', 'exp']

# (name, club, pos, price, status, note, return, misses, pir, who gets the minutes, long-term)
INJ = [
 ('Juhann Begarin','ASV','F','5.1','unk','Missed rounds 8–14 with an undisclosed injury. Also sat out the domestic cup game on 2 Dec.','—','—','3.7','',0),
 ('Tosan Evbuomwan','BAR','F','8.0','doubt','Oblique muscle tear on 9 Nov. No return date given.','—','—','6.1','',0),
 ('Umoja Gibson','BAR','G','9.8','doubt','Strained a left abdominal muscle in round 11. Given about three weeks, so round 15 is the earliest return.','—','—','11.1','',0),
 ('Killian Hayes','BAR','G','8.9','exp','New signing. Sat out round 14 with discomfort and is expected to play in round 15.','R15','—','—','',0),
 ('Yoan Makoundou','BAR','C','5.6','out','Left ankle injury. Away from team training to rebuild fitness, with no return date.','—','?','7.6','',1),
 ('Josh Nebo','BAR','C','12.0','out','Partial tear of the right patellar tendon on 22 Nov. Out for three to four months.','—','?','12.1','Olek Balcerowski +18, Abdu Kone +0',1),
 ('Kevin Punter','BAR','G','13.3','out','Sprained an ankle in a league game on 8 Nov. Out six weeks, back around round 18.','—','?','14.8','Justin Robinson +5, Dario Brizuela +4',1),
 ('Kenneth Faried','KBA','C','10.6','out','Left thigh injury keeps him out of round 15. Expected back on Monday 7 Dec.','—','?','13.8','Kenan Kamenjas +5, Zacharie Perrin +4',0),
 ('Rodions Kurucs','KBA','F','6.0','out','Out of round 15 with a virus.','—','?','6.5','Clement Frisch +5, Stefan Joksimovic +5',0),
 ('Tadas Sedekerskis','KBA','F','10.2','out','Right thigh muscle injury from round 7. Misses round 15, expected back on Monday 7 Dec.','—','?','13.0','Clement Frisch +4, Stefan Joksimovic +3',0),
 ('Justus Hollatz','BAY','G','4.0','unk','Missed rounds 12–14. Reason not disclosed.','—','—','0.5','',0),
 ('Wenyen Gabriel','BJK','C','8.0','out','Long-term injury, details not disclosed (22 Nov). No return date.','—','?','7.3','Ante Zizic +18',1),
 ('Jaylen Nowell','BJK','G','8.4','out','Had surgery on a broken nose on 10 Nov. No return date.','—','?','7.8','Lonnie Walker IV +4, Scottie Wilbekin +4',1),
 ('Eugene Omoruyi','BJK','C','10.0','unk','Missed round 14. Reason not disclosed.','—','—','9.5','',0),
 ('Mady Sissoko','BJK','C','8.6','unk','Was in the 12-man squad for round 14 but did not play.','—','—','—','',0),
 ('Nikola Djurisic','CZV','G','4.0','out','Strained a quadriceps on national-team duty (2 Dec). Out about a month.','—','?','2.8','Tyson Carter +2, Nick Weiler-Babb +2',1),
 ('Ebuka Izundu','CZV','C','7.0','unk','Missed round 14. Reason not disclosed.','—','—','3.7','',0),
 ('Chris Jones','CZV','G','11.6','out','Tendinitis. Did not travel for round 15 and is being treated in Belgrade. Could return in the next few games.','—','?','12.0','Tyson Carter +5, Nick Weiler-Babb +3',0),
 ('Vojin Medarevic','CZV','C','4.0','out','Not registered for the EuroLeague.','—','?','—','',1),
 ('Stefan Miljenovic','CZV','G','4.0','out','Ankle surgery on 10 Nov. No return date.','—','?','0.0','Tyson Carter +1, Nick Weiler-Babb +0',1),
 ('Aleksej Nedeljkovic','CZV','G','4.0','out','Not registered for the EuroLeague.','—','?','—','',1),
 ('Davis Bertans','DUB','F','4.0','out','Hamstring injury. Missed rounds 10–14, is out of round 15 and has no return date.','—','?','2.1','Dwayne Bacon +3, Jaron Blossomgame +2',1),
 ('Mam Jaiteh','DUB','C','5.4','out','Still in rehab after an Achilles tendon injury.','—','?','—','',1),
 ('Thomas Walkup','DUB','G','6.4','gtd','Missed round 14 with a back problem.','—','—','3.3','',0),
 ('Isaia Cordinier','EFS','G','7.7','out','In rehab after surgery.','—','?','8.7','',1),
 ('Bruno Fernando','EFS','C','10.6','gtd','Calf injury on 14 Nov, given three to four weeks. Return expected between rounds 15 and 17.','—','—','11.5','',0),
 ('Mike James','EFS','G','14.6','out','Achilles tendon injury in round 3. Had surgery.','Season over','?','14.0','Matthew Strazel +7, Jordan Loyd +7',1),
 ('Trent Forrest','FBT','G','8.3','exp','Missed round 14. Reason not disclosed.','R15','—','5.5','',0),
 ('Braxton Key','FBT','F','7.3','out','Surgery on a dislocated finger with tissue damage. Out six to eight weeks, back around rounds 19–21.','—','?','7.9','Shavon Shields +5, Will Clyburn +4',1),
 ('Nicolo Melli','FBT','F','7.5','out','Meniscus surgery. Out six to eight weeks, back around rounds 19–21.','—','?','7.3','Shavon Shields +5, Will Clyburn +4',1),
 ('Bruno Caboclo','HTA','C','6.2','out','Small calf tear. Missed rounds 11–14 and is out of round 15.','—','?','4.0','Dan Oturu +4, Tai Odiase +3',0),
 ('Shane Hunter','MTA','F','4.5','out','Not registered for the EuroLeague.','—','?','—','',1),
 ('Iffe Lundberg','MTA','G','7.2','out','Partial quadriceps tendon tear, needs surgery. Not expected back before February.','—','?','7.3','Yam Madar +4, Keaton Wallace +4',1),
 ('Leandro Bolmaro','MIL','G','8.8','exp','Missed round 14 with groin discomfort. Expected to play in round 15.','R15','—','8.9','',0),
 ('Devin Booker','MIL','C','7.9','out','Ruled out for up to three months on 6 Nov.','—','?','6.4','Moses Wright +10, Ousmane Diop +5',1),
 ("Ze'Rik Onyema",'MIL','C','7.5','gtd','New signing (25 Nov).','—','—','—','',0),
 ('Alec Peters','MIL','F','9.9','out','Missed round 14 with a hip (psoas muscle) injury.','—','?','8.9','Giampaolo Ricci +10, Jason Burnell +7',0),
 ('Tyler Dorsey','OLY','G','11.4','out','Away from the team. Not an injury.','—','?','12.0','Evan Fournier +3, Cory Joseph +3',0),
 ('Codi Miller-McIntyre','OLY','G','9.9','exp','Missed round 14 through illness.','R15','—','8.7','',0),
 ('Jean Montero','OLY','G','13.9','out','Left knee meniscus injury. Expected out until the end of April.','—','?','20.3','Evan Fournier +5, Cory Joseph +4',1),
 ('Konstantinos Mitoglou','PAO','F','5.9','out','Strained a left hamstring playing for Greece against Georgia on 26 Nov. Out two to three weeks.','—','?','7.1','Guerschon Yabusele +2, Isaac Bonga +1',0),
 ('Kostas Sloukas','PAO','G','9.0','exp','Missed round 14 with knee swelling. Back in team training.','R15','—','6.6','',0),
 ('Nobel Boungou-Colo','PBB','F','4.6','out','Not registered for the EuroLeague.','—','?','—','',1),
 ('Terry Tarpey','PBB','G','5.9','unk','Missed rounds 13–14. Reason not disclosed.','—','—','5.2','',0),
 ('TJ Warren','PBB','F','10.5','unk','Missed round 14. Reason not disclosed.','—','—','10.1','',0),
 ('Joffrey Lauvergne','PAR','C','6.0','out','Taken off the EuroLeague registration list until further notice. Chris Silva took his place.','—','?','0.4','',1),
 ('Lamar Stevens','PAR','F','8.6','out','Calf strain. Could rejoin the team soon.','—','?','11.3','Robert Franks +8, Arijan Lakic +3',0),
 ('Ethan Thompson','PAR','F','8.6','exp','Hip injury. Trained fully.','R15','—','7.0','',0),
 ('Luca Vildoza','PAR','G','6.9','exp','Ankle problem. Trained fully.','R15','—','7.2','',0),
 ('Derek Willis','PAR','C','6.7','exp','Ankle injury. Trained fully.','R15','—','5.0','',0),
 ('Alberto Abalde','RMB','F','6.0','out','Left big-toe flexor injury.','—','?','7.6','Timothe Luwawu-Cabarrot +3, Chuma Okeke +3',0),
 ('Gabriel Deck','RMB','F','6.7','out','Left shoulder surgery on 14 Oct. Expected back between mid-February and mid-March.','—','?','-1.0','Timothe Luwawu-Cabarrot +2, Chuma Okeke +2',1),
 ('Usman Garuba','RMB','C','4.7','out','Torn anterior cruciate ligament.','Season over','6+','6.4','',1),
 ('Mikael Jantunen','RMB','F','5.8','out','Full tear of the plantar fascia in the left foot (30 Oct). No return date.','—','?','7.4','Timothe Luwawu-Cabarrot +2, Chuma Okeke +2',1),
 ('Theo Maledon','RMB','G','13.9','out','Right hamstring tendon problem, announced by the club on 2 Dec. No grade or return date given.','—','?','20.9','Andres Feliz +5, Sergio Llull +3',0),
 ('Maksym Shulga','RMB','F','6.2','unk','Missed round 14 on national-team duty.','—','—','1.0','',0),
 ('Nathan Reuvers','VBC','F','9.0','out','Left foot bone injury kept him out of rounds 8–14. Hurt the foot again on 2 Dec.','—','?','8.1','Kameron Taylor +5, Dylan Osetkowski +4',0),
 ('Jasiel Rivero','VBC','F','7.7','unk','Missed round 14 with a left foot injury.','—','—','7.8','',0),
 ('Davide Casarin','VIR','G','4.1','out','Bone bruise on 9 Nov. Out eight weeks, until at least round 21.','—','?','2.0','Trent Frazier +1, Marcus Carr +1',1),
 ('Bo Klintman','VIR','F','8.7','out','Missed round 14 with left ankle inflammation.','—','?','7.3','Aliou Diarra +7, Mouhamet Diouf +5',0),
 ('Dovydas Giedraitis','ZAL','G','4.0','out','Hurt an ankle on national-team duty and needs surgery. Out for several months (2 Dec).','—','?','-0.6','Carsen Edwards +1, Keenan Evans +1',1),
 ('Nigel Williams-Goss','ZAL','G','8.2','unk','Missed round 14 after aggravating a hamstring injury from round 6.','—','—','5.5','',0),
]
# listed but with no injury information: (name, club, status)
EXTRA = [
 ('Andrej Bjelic','CZV','nis'),('Patrick Baldwin','CZV','nis'),('Olivier Sarr','RMB','unk'),
 ('Andrija Susic','BAY','nis'),('Caspar Vossenberg','BAY','nis'),('Niko Jerkic','BAY','nis'),('Kilian Fischer','BAY','unk'),('Niels Giffey','BAY','unk'),
 ('Darius Karutasu','EFS','doubt'),('Ruzgar Fenemen','EFS','doubt'),('Erkan Yilmaz','EFS','nis'),
 ('Dimitris Moraitis','PAO','unk'),('Eleftherios Mantzoukas','PAO','unk'),('Iason Varvaritis','PAO','unk'),('Panagiotis Kalaitzakis','PAO','unk'),
 ('Uros Danilovic','PAR','doubt'),('Pedro Souza','KBA','nis'),('Thierry Henry Alves de Souza','KBA','nis'),('Yagiz Aksu','BJK','unk'),
 ('Justin Anderson','DUB','nis'),('Davion Mintz','DUB','gtd'),
 ('Amit Ebo','MTA','unk'),('TJ Leaf','MTA','unk'),('William Rayman','MTA','unk'),
 ('Antonis Karagiannidis','OLY','out'),('Georgios Bourneles','OLY','doubt'),
 ('Achille Lonati','VIR','nis'),('Francesco Ferrari','VIR','unk'),('Matteo Baiocchi','VIR','unk'),
 ('David Lighty','ASV','nis'),('Myles Cale','ASV','nis'),('Yves Pons','ASV','unk'),
 ('Bar Timor','HTA','doubt'),('Khadeen Carrington','HTA','unk'),('Tamir Blatt','HTA','unk'),
 ('Daulton Hommes','PBB','unk'),('Lucas Mari','VBC','out'),('Marek Blazevic','ZAL','unk'),
]
APPLIES = {'Usman Garuba': 'Rest of the season', 'Mike James': 'Rest of the season', 'Joffrey Lauvergne': 'Length unknown', 'Bruno Fernando': ''}

def toks(s):
    return frozenset(t for t in re.split(r'[^a-z0-9]+', s.lower().replace("'", '')) if t)

PHOTOS = {toks(f[2:-4]): f for f in os.listdir(IMG) if f.startswith('p-')}
MAN = json.load(open(os.path.join(IMG, 'manifest.json')))['players']
for _k, _v in MAN.items():
    if _v.get('img') and os.path.exists(os.path.join(OUT, _v['img'])):
        PHOTOS[toks(_k)] = os.path.basename(_v['img'])
MANPOS = {toks(k): (v.get('pos') or '')[:1] for k, v in MAN.items()}
NOPHOTO = set()

def av(name, cls=''):
    t = toks(name)
    f = PHOTOS.get(t)
    if not f:
        # the manifest may carry a middle name or suffix the page leaves out (or the other way round)
        hits = [v for k, v in PHOTOS.items() if (t < k or k < t) and len(t & k) >= 2]
        f = hits[0] if len(hits) == 1 else None
    c = (' ' + cls) if cls else ''
    if not f:
        NOPHOTO.add(name)
    if f:
        return '<img class="av%s" src="img/%s" alt="">' % (c, f)
    parts = [p for p in re.split(r'[\s.]+', name) if p]
    ini = (parts[0][0] + parts[-1][0]).upper()
    return '<span class="av ph%s">%s</span>' % (c, ini)

def crest(abbr, cls=''):
    return '<img class="crest%s" src="img/club-%s.png" alt="">' % ((' ' + cls) if cls else '', CLUBS[abbr][0])

def cname(abbr):
    return CLUBS[abbr][1]

def pill(st):
    return '<span class="pill soft st-%s">%s</span>' % (st, STATUS[st])

def fdr(n, rnd=False):
    return '<span class="fdr%s f%d">%d</span>' % (' round' if rnd else '', n, n)

def fdr_legend(rnd=True):
    return ''.join(fdr(i, rnd) for i in range(1, 6))

def applies(name, st):
    if name in APPLIES:
        return APPLIES[name]
    return 'Expected in round 15' if st == 'exp' else 'Applies to R15'

def absences(abbr):
    """all listed players of a club: (name, pos, status), in display order"""
    rows = [(r[0], r[2], r[4]) for r in INJ if r[1] == abbr] + [(e[0], '', e[2]) for e in EXTRA if e[1] == abbr]
    return sorted(rows, key=lambda r: (ORDER.index(r[2]), r[0]))

def form(s):
    return '<span class="form">' + ''.join('<i class="%s">%s</i>' % (c.lower(), c) for c in s) + '</span>'

HEAD = '''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>%s | Euro Fantasy Hoops</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="site.css">
<style>
%s</style>
</head>
<body>
<div class="page">
  <div id="site-header" data-active="%s"%s></div>

  <main class="stack">
%s
  </main>

  <div id="site-footer"></div>
</div>
<script src="site.js"></script>
%s</body>
</html>
'''

def write(fn, title, active, style, body, script='', bare=False):
    html = HEAD % (title, style.strip() + '\n', active, ' data-bare' if bare else '', body.strip('\n'),
                   ('<script>\n' + script.strip() + '\n</script>\n') if script else '')
    with open(os.path.join(OUT, fn), 'w') as f:
        f.write(html)
    print(fn, len(html), 'no photo:', sorted(NOPHOTO))
