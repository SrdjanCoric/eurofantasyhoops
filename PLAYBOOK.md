# Round playbook

How to pick a EuroLeague Fantasy Challenge squad each round, and what to
check after it. Every rule here comes from data we checked, with the
evidence next to it. Update this file when a new round teaches something.

## The game, in short

- **Squad:** 4 guards, 4 forwards, 2 centers and 1 coach. At most 6 players
  from one club. A new team gets 100 credits, plus 0.3 for every round
  already played.
- **Points:** a player's PIR (the EuroLeague's efficiency rating), plus 10%
  when his team wins.
- **Lineup:** 5 starters and a 6th man score in full. The 4 bench players
  score half. The captain scores double and must be a starter.
- **Formations** (guards-forwards-centers): 2-2-1, 1-2-2, 2-1-2, 1-3-1, 3-1-1.
- **Coach:** scores only on the result. A win is +10, +20 or +25 (by up to
  10, up to 20, or more). A loss is -5, -10 or -20.
- **Game days:** a round is played over several days. Between days you can
  swap starters and bench, change the formation and move the captain. The
  player coming in must not have played yet.
- **Trades:** up to 4 per round, and a coach change counts as one. Some
  rounds have unlimited trades. In 2026-27 the first is 16-21 October,
  after Round 6.

Rules source: <https://fantaking.gitbook.io/euroleague-fantasy-challenge-rules/>

## What predicts a big game

Checked on every game of 2025-26 (7,392 player lines). A 30+ PIR game
happens about 4 times per round across the whole league.

| Before the game | 30+ games, with it | without it |
| --- | --- | --- |
| Averaged 15+ PIR so far | 5.7% | 1.0% |
| Starter | 2.9% | 0.7% |
| Averaged 26+ minutes recently | 5.0% | 1.2% |
| High PIR per minute (0.70+) | 4.2% | 1.4% |
| Team won | 2.4% | 1.0% |
| Opponent gives up a lot of PIR | 2.3% | 1.5% |
| Home game | 1.8% | 1.7% |

- **Minutes come first.** A player who ends up playing 28+ minutes is about
  11 times more likely to score 30+.
- **Home court and a weak opponent barely matter.** Do not pick a player for
  either reason alone.
- **A win helps a little.** Regular players score about 1.3 above their own
  average in a win and 0.8 below it in a close loss. In a loss by 15+ they
  score 3.4 below. In a win by 15+ they still score 1.7 above, even though
  they play about 2 fewer minutes.
- **Players on opposite sides of the same game do not hurt each other.**
  Their scores are not linked, and neither are teammates' scores. Last
  season, the 10 best scorers included both sides of one game in 9 of the
  first 10 rounds.

## What the round winners did

The winning lineups of 2025-26 Rounds 1-10 (Round 4 not found) were checked
against the box scores, and each round was back-tested using only data
from before it.

1. **About half of each round's top 10 can be predicted.** The other half
   come from a sudden jump in minutes or a hot shooting night.
2. **The captain decides the round.** In all 8 rounds checked against the
   box scores, the winner's captain finished in that round's top 6. In 7 of
   them he was #1 or #2.
3. **Captaining the same star every week is not enough.** Vezenkov, the
   obvious pick, averaged about 23 points as captain over Rounds 2-10. That
   is good, but rarely the round's best.
4. **The cheap players who won rounds were backups whose minutes had just
   jumped because a starter was injured:** Spagnolo (two Baskonia guards
   out), Kamenjas (Kabengele out), Smits (Papagiannis out).
5. **Chasing last week's hot game was the worst method tested.**
6. **Proven stars who start slowly come back.** Shengelia, Campazzo and
   Tavares started 2025-26 slowly, then were in the Round 8 winning lineup.

## Before each round

1. **Refresh the data:** `./refresh.sh`, then check prices against the game.
   Coach prices are not refreshed by the tool (see "Known gaps").
2. **Rank players by expected minutes × PIR per minute.** Weight the last two
   games most. Treat the win chance as a small bonus, about +5%, not a full
   multiplier.
3. **Drop anyone who missed his team's last game,** unless a dated source says
   he is back.
4. **Pick the captain:** 27+ recent minutes, high PIR per minute, on the team
   more likely to win, and confirmed playing.
5. **Pick the coach on win chance and price together.** He scores only on the
   result, so a cheap coach on a likely winner often beats an expensive one.
6. **Fill the 6th man and bench with cheap players whose minutes just rose:**
   a first start, or a starter at their position ruled out.
7. **Put the earliest game day's players on the court and the later days'
   players on the bench.** After each day, swap out anyone who scored less
   than his replacement is expected to. Move the captain the same way.
8. **Read the injury news the day before each game day.** The official
   EuroLeague report comes out about two days before the round.

## Where to read injury news

**The last word before tip-off is the club's own X account.** Most clubs
post the 12-man squad, or a medical note naming who is out, 30-75 minutes
before the game. Read them with:

    .venv/bin/python scripts/x_posts.py BAR MUN      # those clubs, last 6 hours
    .venv/bin/python scripts/x_posts.py --hours 24    # every club

x.com needs a login, so the script reads the fxtwitter mirror
(`api.fxtwitter.com/2/profile/<handle>/statuses`, the latest ~20 posts).
The mirror is flaky; the script retries. Club handles are in the script.

What each club posted before Round 14 (24 Nov), minutes before tip-off:

| Club | Account | Squad or injury post | Starting five |
| --- | --- | --- | --- |
| Barcelona | @FCBbasket | medical note, -28 (Hayes out, Martin cleared) | — |
| Bayern | @FCBBasketball | "#FCBB LINE UP", 12 names in text, -38 | -5 |
| Besiktas | @BJK_Basketbol | "maç kadromuz" squad image, -30 | -7 |
| Fenerbahce | @FBBasketbol | "maç kadromuz" squad image, -48 | at tip |
| Milan | @OlimpiaMI1936 | "Bolmaro not available tonight", -48 | -5 |
| Panathinaikos | @Paobcgr | "Our LINEUP for tonight" image, -61 | — |
| Virtus | @VirtusBo | squad image -75, injury note -71 | — |
| Maccabi | @MaccabiTLVBC | "ℹ️" image, -42 | — |
| Crvena Zvezda | @kkcrvenazvezda | none | -3 |
| Valencia | @valenciabasket | none | -5 |
| ASVEL | @LDLCASVEL | none | at tip |
| Paris | @ParisBasketball | none | none |

Not playing that night, handles found but timing not yet seen: Real Madrid
@RMBaloncesto, Olympiacos @Olympiacos_BC, Efes @AnadoluEfesSK, Baskonia
@Baskonia, Zalgiris @bczalgiris, Partizan @PartizanBC, Hapoel
@HapoelTLVBC, Dubai @dubaibasket.

**@We_The_South_GR** (Greek fantasy account) posts "X out tonight" and
reposts club notes. Round 14: "Omoruyi (ankle) out" 42 minutes before
tip-off, when the official report still did not list him.

**Rotowire Daily Lineups**
(<https://www.rotowire.com/euro/daily-lineups.php>, `?date=tomorrow` for the
next day): each game's starting five, "Expected" or "Confirmed", and every
player OUT or GTD (game-time decision). WebFetch works. Rotowire's own X
account only posts betting articles; skip it.

The rest, in the order to check:

1. **Basketballsphere:** <https://basketballsphere.com/en/injuries/euroleague/>.
   The best injury list. WebFetch works. It shows an "Updated" time, a
   "Recent updates" table at the top and a status per player (out, day to
   day, doubtful, cleared). On 2 Dec 2026 it was updated that morning and
   had Mitoglou (out 2-3 weeks), Tubelis (knee, day to day), Sloukas and
   the players cleared to return, while FantaSheet and Rotowire still
   showed nothing newer than 25 Nov. Its game previews say who is
   "doubtful" and who takes the minutes.
2. **Official EuroLeague injury report.** Search "injury report round N
   euroleague". Out about two days before the round, updated until tip-off.
   The site answers 429 to WebFetch and curl; open it in Chrome and read
   `document.querySelector('main').innerText`.
3. **FantaSheet:** <https://euroleague.fantasheet.com/injuries>. WebFetch
   works. Status per player (out, day to day, game-time) and flags
   conflicting reports.
4. **Rotowire news:** <https://www.rotowire.com/euro/news.php>. Quotes
   EuroLeague TV and local press, often first with a late "out".
5. **Sportando daily injury report** (search "EuroLeague Injury Report
   sportando <date>"). One post per game day, all games. Eurohoops posts
   the same on game morning; its English RSS is
   <https://www.eurohoops.net/en/feed/>.
6. **Club game previews** on the club's own site, e.g. fcbayern.com
   basketball previews name who is ruled out or back.
7. **After tip-off, the live box score is the truth.** A player missing
   from it did not dress. `elfantasy.gamelog._live_url(season, game_code)`
   reads it while the game is on.

**Check every game since the last round, not only EuroLeague.** That means
domestic-league games and, in FIBA windows (late November, February, July),
national-team qualifiers. Injury lists lag them: Mitoglou hurt his hamstring
for Greece on 26 Nov 2026 and Kamenjas was ruled out for Bosnia on 29 Nov,
and neither was on FantaSheet or Rotowire three days later. Search
"<player> injury" for every player in the squads, and read the
national-team previews (Basketnews lists every EuroLeague player per
country before each window).

A domestic-league weekend miss (Bundesliga, ACB, ABA, BSL) is the earliest
warning. The official report says "did not play in the domestic league".

The official report can lag: on Round 14 game day it still did not list
Omoruyi, while Rotowire and Dunkest had him out.

## Who gets the minutes when a player is out

`data/minutes-shift.md` lists, for every rotation player, which teammates
played more in the games he missed, with minutes and PIR before and after
and how many games that rests on.

- Rebuild after each round: `.venv/bin/python scripts/minutes_shift.py`.
- One player: `.venv/bin/python scripts/minutes_shift.py --player nebo`.
- It covers this season and last. Last season's club may differ; the team
  code is in each heading.
- One or two games is a hint, not a rule. Other players were often out in
  the same games.
- A new signing's games before he arrived count as "out" too.

## After each round

1. **Script:** list the round's top 20 scorers. For each, was he in our
   pre-round top 30, and did his minutes or role change?
2. **Agents:** for each top-10 scorer we missed, find out why: an injured
   teammate, a new role, a coach's comment, or a hot night.
3. **Write down what was learned in this file,** and what it means for the
   next round.

## Known gaps

- **Reading a squad from the game:** in
  `/fantasy-teams/<id>/matchdays/<md>/roster`, the current squad is
  `data.players` (with `is_captain` and `court_position`). Do not use
  `data.latest_snapshot`: that is the squad as last saved and can be a round
  old. On 2 Dec 2026 it still showed Maledon in all three squads after he
  had been traded out.

- `elfantasy prices` updates player prices but not coach prices. Read coach
  prices from the game's own round list.
- Some players have no price because their name did not match the game's
  list. Check `unmatched` in `data/fantasy-positions.json` before trusting a
  squad search.
- The win chances use an Elo rating (a team-strength score) that still leans
  on last season. Early in the season it can rate a team too high or too
  low.
- **To test:** the projection pulls a new player's PIR per minute toward his
  position's average. The back-tests suggest pulling it toward his own
  last-season rate instead. An earlier test said the opposite, so run it on
  2025-26 before changing anything.
