# EuroLeague Fantasy Analyzer

Pulls every EuroLeague club, roster, fixture and statistic, joins it to a daily
injury report and preseason results, and projects a fantasy score (PIR) for each
player in the next round — with the reasoning shown.

```
elfantasy project --explain
elfantasy player "Kendrick Nunn"
elfantasy injuries --team PAN
```

**Collecting the next round of preseason box scores?** Read
[AGENTS.md](AGENTS.md) first. It carries the cutoff date, what has already been
read, the routes that work, and the dead ends not worth walking again.

## How a projection is built

Expected PIR is the player's recent minutes times his PIR per minute:

- **Minutes** come from every game the player was in the squad for, newest
  weighted most (each older game counts 0.7 of the next). Sitting in the squad
  without playing is 0 minutes. The result is scaled by the chance he dresses,
  read from his club's last five games: dressed in all five is 93%, four of
  five 82%, three of five 75%. Games missed through a reported injury (the
  injury report or `data/absences.json`) do not count against him.
- **PIR per minute** is this season's, pulled toward last season's own rate by
  150 imaginary minutes — or, for a player with no EuroLeague season behind
  him, toward this season's position average by 30 — so a hot start is not
  taken as skill.
- Then injuries (out = 0, doubtful = 60%), home or away, and the side's chance
  of winning. The opponent's defence is ignored.

Last season's numbers alone are used for a player who has not appeared yet.
Replaying every round of 2025-26 with only what was known beforehand, the
dress chance and last season's rate together picked a better top 30 through
about round 20 and were neutral after; the dress chance alone removed most of
the overestimate at the top. Splitting the opponent's defence by guard,
forward and center predicted nothing in either 2024-25 or 2025-26 — it mostly
counts how many minutes opponents played at the position — so the matchup
cards show only each club's overall PIR allowed, which is a small nudge.

Every report run saves the next round's projections to
`data/projections/<season>-R<round>.json`, rewriting games that have not tipped
off and leaving started ones alone, so each round can later be scored against
what the report actually showed.

Preseason friendlies are **off by default**. Replayed against Round 1 of
2026-27, projections driven by preseason picked a top 30 that averaged 10.9
PIR; last season's numbers alone picked one that averaged 13.4. Friendlies can
still be switched on with the report's **Include preseason** box. On the
command line they are used unless `--no-preseason` is passed. Either way they
only stand in for players with no EuroLeague history.

```
./refresh.sh                    # report with a preseason switch, off when opened
./refresh.sh --no-preseason     # skip preseason collection entirely
elfantasy --no-preseason project --explain
```

## Where the data comes from

| Data | Source | Notes |
| --- | --- | --- |
| Clubs, rosters, schedule | `api-live.euroleague.net/v2` | Official, public, no API key |
| Player statistics | `api-live.euroleague.net/v3` | Box score of every game; the season table lags a round |
| Injuries | BasketNews injury report | All 20 clubs, updated daily, scraped |
| Injuries (site list) | Basketballsphere injury table | One request per build, facts only, scraped |
| Preseason results | BasketNews preseason tracker | Team level only, scraped |
| Win probability | Computed | Elo fitted on completed games |

No account, key or paid feed is needed.

### Two findings worth knowing

**The `perGame` statistics mode hides players.** Asking the API for per-game
averages returned 208 players for 2025-26; asking for season totals returned
335. The missing 127 are below some qualification threshold — which includes
regulars who missed time through injury, exactly the players whose baseline a
fantasy manager needs. This project therefore requests totals and divides them
itself.

**Transfers leave players on two rosters.** Twenty-three players currently
appear under two clubs for 2026-27: the old entry closed and flagged
`active: false`, the new one open. Shane Larkin shows under both Anadolu Efes
and Fenerbahce. Taking the roster at face value double-counts them and can
project a player for a club they have left, so entries are deduplicated on the
`active` flag.

### Preseason PIR, and how far it reaches

Preseason friendlies are played under whichever federation or tournament hosts
them, so there is no single feed. Each host runs its own statistics system, and
`boxscores.py` reads the six that publish machine-readable data:

| Source | Games | PIR |
| --- | --- | --- |
| FIBA LiveStats / Genius Sports | JSON per game | computed from components |
| Crete international tournament | HTML tables | computed from components |
| BasketNews Lithuania | `EFF` column | published |
| LNB French preseason | `Eval` column | published |
| SegevStats (Israeli games) | `PIR` column | published |
| SuperCup Abu Dhabi | JSON `Valuation` column | published |
| ACB live statistics (live.acb.com) | `Val` column | published |
| Lega Basket (legabasket.it) | JSON `val_lega` column | published |
| easyCredit BBL (easycredit-bbl.de) | embedded JSON components | computed |
| LNB match-center (lnb.fr) | Sportradar embed `efficiency` | published |

That reads the games whose host runs one of those five systems. The rest publish
their box score as a JPEG screenshot, as a tweet, or not at all — and for those
there is a second route.

### Games nobody publishes as data: `data/preseason/`

A screenshot of a FIBA box sheet contains everything PIR needs; it simply is not
machine-readable. Those games are transcribed once into version-controlled JSON
under `data/preseason/`, one file per game, and merged by `elfantasy.collected`
as if they had come from a parser. `data/preseason/SCHEMA.md` is the contract.

Each file records the exact `source` URL and a `found_via` note saying how that
source was reached, because the same route has to be walked again for the next
round of fixtures. The filename carries the date
(`MAD-2026-08-29-rio-breogan.json`), so a later pass can see at a glance which
games are already covered and skip them — and two meetings with the same
opponent stay distinct.

Alongside them, `sources-<CLUB>.json` is the reusable registry of where a club's
box scores actually live: the URL shape, whether it carries minutes and a rating
column, and the dead ends marked `"works": false` so nobody walks them twice.
That registry is the durable part — the games expire, the routes do not.

When the tracker temporarily leaves a completed game as `TBD`, verified final
scores and alternate stats URLs are recorded in `data/fixture-overrides.json`.
This currently covers official federation or tournament feeds that were ahead
of the tracker on 18 September 2026.

Transcribed games face exactly the same checks as parsed ones, and appear in
`elfantasy audit` beside them. A transcript is the more fallible of the two, so
it is audited the harder: a file whose collector could not make the points add
up records `"verified": false` and is refused on load.

### Nothing is trusted without a cross-check

A readable box score is not automatically a correct one. Two published
SegevStats pages were live-stat pages nobody ever filled in — every minute and
every rating zero — which would have handed ten Maccabi players a fabricated
run of scoreless games. Every side now has to pass two checks before its
numbers count:

* **total player-minutes near 200**, which a regulation game spends. This
  rejects pages published before the statisticians finished;
* **points equal to the score on the fixture list**, wherever the source gives
  scoring components. This rejects reading the wrong game, or the wrong half of
  the right one.

`elfantasy audit` prints both checks for every game, and rejected games are
named on the report rather than quietly dropped.

Two things the checks deliberately tolerate. The Crete tournament truncates
minutes to whole numbers, so its sides total ~175 rather than 200 — its points
match the official score exactly, so the games are right and the minutes are
merely coarse. And a player recorded under a different given name (box scores
list Maozinha Pereira as "Joao PEREIRA") is recovered by a surname match, but
only when exactly one player in that club's squad could possibly be meant.

**Those images are not OCR'd.** Tesseract transcribes the names well but merges
and drops digits in the dense numeric columns — exactly the figures a lineup
decision turns on. They are read by vision instead, and the points check is what
makes that safe: a misread digit almost always breaks the sum against the
official score, and a game that breaks it is not written.

Where no source exists at all — a friendly covered only by a prose recap naming
the top scorers — the game stays uncovered. "Vezenkov scored 22" cannot become a
PIR, because PIR also needs his rebounds, turnovers, missed shots and fouls both
ways. Uncovered games are reported as uncovered, per club, in both the CLI and
the report, and the report says which of the two kinds of blank a player has:
absent from the games that were read, or a club with no readable games at all.

## What the model does

**Minutes.** Baseline per-game minutes from completed games. A player with
fewer than 10 games has their average shrunk toward a squad-filler assumption,
because a three-game average is not a rotation. Injury status then cuts
minutes: `out` → zero, `doubtful` → 60%, `expected` (returning) → 85%.

**Fantasy score.** EuroLeague Fantasy scores on PIR, which the API already
serves, so PIR is projected directly rather than rebuilt from components:

```
projected PIR = PIR per minute x projected minutes
              x opponent factor x home factor x availability
```

Every factor is kept separate and reported, so `--explain` shows exactly why a
number came out where it did.

- **opponent factor** — points the opponent concedes per game, relative to the
  league, clamped to ±15%
- **home factor** — ±3%
- **availability** — probability the player appears at all

**Win probability.** Elo fitted on completed games, with margin-of-victory
scaling damped by a logarithm so blowouts cannot dominate. Between seasons,
ratings regress 25% toward the mean, because European rosters turn over hard.
Clubs new to the competition start at the current field's average rather than
at zero.

Preseason friendlies are deliberately **kept out of Elo**: opponents come from
outside the competition, rotations are experimental and starters rest. They
enter only as a ±25 Elo tilt — about three percentage points — so weak evidence
cannot outweigh a season of real games.

## Commands

| Command | Shows |
| --- | --- |
| `elfantasy teams` | Clubs, roster sizes, Elo ratings |
| `elfantasy form [--team X] [--top N] [--min-games N] [--by-minute]` | Preseason minutes and PIR per player |
| `elfantasy injuries [--team X]` | Injury report, joined to rosters |
| `elfantasy preseason` | Preseason records and form |
| `elfantasy schedule [--limit N] [--team X]` | Fixtures with win probability |
| `elfantasy project [--round N] [--team X] [--top N] [--explain]` | Projected PIR rankings |
| `elfantasy player NAME` | One player's baseline, status and next fixture |
| `elfantasy onoff NAME` | How the player does with and without each current teammate on the court; changes no tracked file (see below) |
| `elfantasy domestic` | Per club: its domestic league or "no domestic data", Liga ACB regular-season games read and rejected, unmatched and ambiguous player lines, and the latest game read; then each rejected game and why; changes no tracked file (see below) |
| `elfantasy report [--out F]` | Standalone HTML report |
| `elfantasy export [--out F]` | JSON snapshot behind the report |
| `elfantasy audit` | Cross-check every box score that was read |
| `elfantasy missing [--team X]` | Played fixtures still without per-player numbers |
| `elfantasy identity-check` | Players missing from `data/player-identity.json`, and any mistake in it; changes no file. With `--write`, first writes the links the site export makes by itself into that file |
| `elfantasy round-points [--cached-only]` | Writes the fantasy game's own points per round for every linked player and head coach to `data/fantasy-round-points.json`, which a build with no token (the deploy) reads; from the cache, then the game when a token is set. `--cached-only` uses only the cached answers and never reads the token |
| `elfantasy site-data --out <dir>` | Writes the public site's data files (`meta`, `clubs`, `players`, `games`) into `<dir>`, each checked against its schema in `schemas/site-data/`, and downloads player photos and club crests into `<dir>/images/`; runs the accuracy checks (see **Accuracy checks** under Site) and writes their warnings to `accuracy-warnings.json`; writes nothing when a check fails; changes no tracked file; ends, also after a failure, with `network: <n> requests, <m> answered from kept copies` on its error output (requests really sent, images and retries included, and reads answered from the cache) |
| `elfantasy site-data --out <dir> --previous-news <path or https URL>` | The same, and the news feed `news.json` lists the injury status changes since the `news.json` given (the one the site published last time, `https://eurofantasyhoops.com/data/news.json`); without it, or when it cannot be read, the feed starts a new baseline with no items (see **The news feed** under The site's injury list) |
| `elfantasy due [--status <https URL or path>] [--now <UTC time>]` | The hourly check: reads the league's fixture list fresh (never from the cache) and the live site's status file (default `https://eurofantasyhoops.com/status.json`), and prints one JSON object saying whether each refresh (`injuries`, `stats`, `credits`) is due, with one plain sentence why; `--now` decides for another moment, for dry runs. At most 3 requests; needs no token; exits 0 whether or not anything is due, and 1 with no decision when the fixture list cannot be read (see **Updates**) |
| `elfantasy injury-changes --built <dir> [--live <https URL or path>]` | The injury check's comparison: reads the `injuries.json` that `site-data --out <dir>` wrote and the live site's (default `https://eurofantasyhoops.com/data/injuries.json`), and prints one JSON object, `changed` (`true` or `false`) and a one-line `summary` (see **The injury check** under Updates). Needs no token; always exits 0 |
| `elfantasy site-data --out <dir> --refresh injuries` | The same for a scheduled refresh: the two injury press pages (BasketNews and Basketballsphere) are downloaded even when a fresh copy is kept, a page that cannot be downloaded is a source not read (never answered from a kept copy), and every other read is answered from a kept copy however old, as with `ELFANTASY_CACHE_ANY_AGE=1`. Like every `site-data` run, it prints the injury per-source report, one `Injury source · ...` line per source. Exits 1 and writes nothing when neither press page could be read; the manual file and the fantasy game's flags do not count. An unknown part is refused before anything is read |
| `elfantasy site-data --out <dir> --refresh stats` | The same for the stats job: the fixture list, the clubs and their rosters, the box scores of the played games not yet settled (both feeds), their shot positions and play-by-play, and the Liga ACB games are downloaded even when a fresh copy is kept; everything else comes from kept copies however old. Exits 1 and writes nothing when the fixture list, the clubs or a roster cannot be read. A played game whose box score cannot be read, is empty or does not add up is printed as one `Box score problem · <game id> · <reason>` line and its lines are left out; that does not change the exit code. Every `site-data` run prints those lines and leaves those games' lines out. Parts combine: `--refresh injuries,stats` |
| `elfantasy earlier-seasons` | Loads the box scores of the earlier seasons into the cache and prints, per season, games, games played, box scores read and missing, and player lines; changes no tracked file. Run it once before the first `elfantasy site-data`, which needs the earlier seasons |

Global flags: `--season E2026`, `--no-cache`, `-v`.

**Earlier seasons.** A player's career on the site starts in 2023-24. Every season from
`FIRST_CAREER_SEASON` (`E2023`, in `src/elfantasy/config.py`, next to the current and baseline
season) up to the season before the current one is an earlier season: today `E2023`, `E2024` and
`E2025`, every phase. They are read only on request, by `elfantasy earlier-seasons` and by
`elfantasy site-data`, which needs them for the player page's career and versus-opponent tables;
no other command reads them. Run `elfantasy earlier-seasons` once before the first
`elfantasy site-data`: it fills the cache, so the site-data run asks the league nothing for them.
If a season's schedule cannot be read, `elfantasy site-data` stops with that message and writes
nothing. A finished season does not change, so its schedule,
club list and box scores stay in the disk cache for a year, also with `--no-cache`. A box score
the league answers empty in both its feeds is recorded as missing in the cache and not asked for
again within the year; a request that got no answer is asked again next time. Measured on
5 December 2026 from an empty cache: 1,069 requests in about nine minutes (333 for `E2023`, 332
for `E2024`, 404 for `E2025`) and 52 MB of cache for the three seasons. With the cache that
the everyday commands have already filled, which holds `E2025`, the first run asks about 665
times; a second run asks nothing and takes under a second.

**With and without teammates (`onoff`).** `elfantasy onoff "Moses Wright"` reads the league's
play-by-play feed (every event of a game, in order) for each game the player played for his current
club, one request per game; a game more than two days old is kept in the cache for a year. Each
club starts with the five players its box score marks as starters, and the feed's substitutions
move players on and off from there. For each teammate on the current roster the table shows the
minutes they were on the court together, the minutes the player was on without him (a game the
teammate missed counts fully here), and points, rebounds, assists and PIR per 40 minutes on each
side, plus the PIR change between the two. A teammate needs at least 40 minutes on both sides to
get a row; rows run by minutes together. The last line says how many games were used and how many
were **left out**. A game is left out whole, never repaired, when the feed cannot be read or is
empty (`no-play-by-play`), a club does not have exactly five starters in the box score
(`no-starters`), a substitution brings on a player already on or takes off one who is not
(`bad-substitution`), a club does not have five on the court at the end of a period (`not-five`),
anyone's rebuilt time is more than 90 seconds off his box-score minutes (`minutes-mismatch`), or
anyone's points, rebounds or assists counted from the events differ from his box score, or his PIR
by more than 1 (`stats-mismatch`). Only left-out games the player played in are listed.

**Domestic league games (`domestic`).** The Spanish EuroLeague clubs (Real Madrid, Barcelona,
Baskonia, Valencia) also play the Liga ACB, and `elfantasy domestic` reads their finished
regular-season games there; every other club shows "no domestic data". It asks for the ACB season
calendar (`acb.com/es/liga/calendario`) once, then each finished game's statistics page on
`live.acb.com` once, about four a week; a game more than two days old is kept in the cache for a
year. Cup, Supercup and play-off games are not read. For each game a club keeps one line per
player (minutes, points, rebounds, assists and PIR, the page's own `Val` column) under his league
code, matched to the club's current EuroLeague roster by surname and first initial or first name,
ignoring accents, case, dots, hyphens and a suffix such as "Jr". A line that fits no roster player
(a domestic-only squad member) is dropped and counted as **unmatched**; a line that fits two is
dropped and counted as **ambiguous**, and both players are kept as "unsure" for that game. A
zero-minute line is a player who did not play. A game is **rejected** for a club, and listed under
the table with its reason, when its statistics page cannot be read, has no table for the club, or
the club's lines do not add up to its calendar score within 1 point. If one of the four clubs is
missing from the calendar, the command stops with a message naming it.

**New signings.** `data/player-identity.json` ties each league player code to his
fantasy-game id and page slug. A player signed mid-season does not wait for that file:
every `elfantasy site-data` run links a fantasy player the file does not hold to his league
player when the linking rules (same club; full name, then surname and shirt number, then the
only player with that surname) find exactly one league player with no fantasy id yet. He
then shows his price, ownership and fantasy points, and gets a page slug made from his name
(with his league code appended when that slug is taken). A league player the file does not
hold gets an entry with no fantasy id, so the build never stops for a new name. Every case
the rules cannot settle is a warning in `accuracy-warnings.json` under the check
`Fantasy link`: `fantasy id conflict` (the league player already has another fantasy id, or
two new fantasy players match him), `needs a person: tie`, `no league player` (nobody at
that club matches, often a player the league has not registered yet), `unknown club` (the
fantasy club is not in `data/club-codes.json`) and `no fantasy id` (a league player with
games and no fantasy id). A warning never stops the build.

The build does not write these links back. To keep them, run
`elfantasy identity-check --write`: it writes the links and new entries into
`data/player-identity.json`, prints them, then checks the file as usual. Review the diff
and commit it. For a warning, edit the file by hand (code, fantasy id or `null`, slug,
league name, in code order). Never remove or re-slug an entry.

## Site

The public site lives in `web/`. It is a Next.js project that only reads the data files written by
`elfantasy site-data` and builds plain HTML pages from them. It never fetches anything itself.

The site pins its own Node and pnpm versions in `web/package.json`. pnpm fetches that Node version
on first install and uses it for every command below.

```sh
pnpm --dir web install     # install the packages
pnpm --dir web test        # run all site tests once
pnpm --dir web typecheck   # check the TypeScript types; writes nothing
pnpm --dir web build       # check the data files, pack the member files, write the site to web/out/, copy its images
pnpm --dir web dev         # serve the site locally while you work
pnpm --dir web preview     # serve the last build with the locked-data function at http://localhost:8788
```

To look at a finished build, run `pnpm --dir web preview`: it serves `web/out/` and the function
that hands out locked numbers (see "Locked data" below) with Cloudflare's own local runner
(`wrangler`). A plain file server such as `python3 -m http.server 4173 --directory web/out` shows
the pages, but every locked block then shows "Couldn't load", because there is no function.

**The check on built pages.** The last step of every build is `check:html`. It reads each HTML file
in `web/out/` as plain text, without running any script, so it sees what a search engine or a link
preview sees. It fails the build and names the file and the rule when a page breaks one of these:

- it has a title, and no other page has the same one;
- it has a description of at most 160 characters, and no other page has the same one;
- it names its address on `https://eurofantasyhoops.com`, ending in a slash;
- it has the seven share tags (`og:title`, `og:description`, `og:url`, `og:type`, `og:site_name`,
  `og:image`, `twitter:card`);
- it has exactly one top-level heading with text, and `lang="en"`;
- it shows the footer's "Unofficial fan site…" line word for word;
- it is listed in `sitemap.xml`, and the sitemap lists only pages that were built;
- its main content is in the HTML: a player's name and a game row (or "No games played this
  season."), five roster names on a club page, both club names on a match page, a standings row and
  a player row on the dashboard, a data row or card on the other pages. A block marked
  `data-access="member"` or `data-access="paid"` counts as main content.

The same step also fails when `web/out/` holds a member file, or a copy of one under any name (see
[Access levels](#access-levels)).

`/round-preview/` may share its title and description with the round page it mirrors. The
not-found page (`404.html`) needs only a title, the heading, the language and the footer line. A
page under `/admin/` needs only a title, the heading, the language and a "do not index" tag, and must
not be in the sitemap. A
page type the check does not know fails, so a new page must teach `web/lib/check-html.ts` its rules.
To run the check alone on an existing build:

```sh
pnpm --dir web check:html
```

The build also writes `sitemap.xml`, `robots.txt` and `404.html`. The share picture,
`web/public/share.png`, is made from `design/share-image.html`; that file says how to remake it.

**The support link.** Every page has a "Buy me a coffee" button in the header (the cup alone on a
phone) and a small card at the top of the footer. Both open the Ko-fi page in a new tab. The address
is one setting, `SUPPORT_URL` in `web/lib/social.ts`, next to the X link's. It is a plain link: the
site loads no Ko-fi script or widget.

**Which data the site reads.** By default the site reads the sample data committed in
`web/sample-data/`, so tests and builds work with no network and no secrets. Set `SITE_DATA_DIR` to
build from another folder, for example fresh output of `elfantasy site-data`:

```sh
.venv/bin/elfantasy earlier-seasons     # once: fills the cache with the earlier seasons
.venv/bin/elfantasy site-data --out /tmp/site-data
env SITE_DATA_DIR=/tmp/site-data pnpm --dir web build
```

Give an absolute path; a relative one is read from inside `web/`. Every build first checks each
data file against its schema in `schemas/site-data/`. If a file is missing, is not valid JSON, or
does not match, the build stops before writing any page and names the file and the first fault.

**Accuracy checks.** Before it writes anything, `elfantasy site-data` checks the numbers the site
will show against their sources and against each other. Each check recomputes a value from the
official box-score lines and compares it with the file:

* every number comes from one source: box-score rows and player game rows equal the official
  lines, the "Team" row the official team total;
* a box score adds up: the players' points, the team row's points and the score are one number;
* the fantasy game's own score is shown where it has one, and a line it has not scored is marked
  `fantasy_points_computed`;
* PIR follows its formula, blocks against included; a computed fantasy figure is PIR plus 10% of
  it in a win;
* averages, points per credit, defence by position and the standings are their game lines'
  recomputation;
* no field holds a default where the source has nothing (a price, a height, a plus-minus, the
  score of an unfinished game): it is null;
* a player whose registration with a club has ended is shown as having left it;
* every ranked list shares ranks between exactly level entries, keeps everyone level with the last
  one shown, works from exact values before rounding, and states the minimum it applies;
* an injury's reason and expected return are kept only when the source's own words say them
  (`evidence` in `injuries.json`).
* every news item a run finds says the status the run gives the player (`news.json`; this check
  runs once the feed is built from the checked injury list, and a failing item is left out).

A failing value is fixed the safe way: it is hidden (null, shown as "–"), a box score is rebuilt
from the official lines, a list is republished from the recomputation, or a player is marked as
having left. Each failure is written to `accuracy-warnings.json` (an empty list when every check
passes) and printed. When more than 2% of the lines a check covers fail, the fault is in the
export rather than the data: the command stops, names the check and its first failure, and writes
nothing. A game the league itself publishes wrong can be let through one check by an entry in
`data/accuracy-exceptions.json`: `{"game": <game code>, "check": "<check name>", "reason": "…"}`.

When the export changes what it writes, refresh the sample in the same change, with images off so
the sample stays free of pictures: `env EFH_IMAGES=off .venv/bin/elfantasy site-data --out web/sample-data`.

**Photos and crests.** `elfantasy site-data` downloads each player's photo and each club's crest from
the address the league feed gives, into `<dir>/images/players/<player code>.<ext>` and
`<dir>/images/clubs/<club code in lower case>.<ext>`. It keeps only `https://` addresses and PNG,
JPEG or WebP files up to 10 MB. Each image is tried once. A failed image is a warning line naming the
player or club, never an error, and the closing line counts the images saved and failed. The data
then names each saved file in `photo_file` or `crest_file`, or holds `null`. Each saved photo also gets
a small square head-and-shoulders thumbnail in `<dir>/images/players/thumbs/<player code>.webp`, named
in `thumb_file`. A photo that cannot be turned into a thumbnail gives one "Thumbnail not made for
player ..." warning (not counted in the closing line) and a `null` `thumb_file`; small pictures then
use the full photo. The site build never
downloads anything: it copies into `web/out/images/` exactly the files the data names, and every
place without a file shows an initials placeholder. Images are never committed: they exist only in a
data folder made by a run and in `web/out/`.

One setting, `EFH_IMAGES`, is read by both the export and the site build:

| `EFH_IMAGES` | `elfantasy site-data` | `pnpm --dir web build` |
| --- | --- | --- |
| not set, or `on` | downloads photos and crests | shows pictures where a file exists |
| `off` | downloads nothing and writes `null` everywhere | shows placeholders everywhere and copies no image |
| anything else | stops and names the two allowed values | stops the same way |

### The admin page: Team Card Maker

`/admin/team-card/` is the owner's tool for making team pictures for X posts. Pick a starting five,
a sixth man, four bench players and a head coach by name; club, shirt number, position, credits and
next game fill in from the site data, and every field stays editable. The page draws a 1080 by 1350
picture to download as a PNG or copy straight into a post, and keeps the form in the browser between
visits. Its look is the approved reference in `design/team-card/team-card-maker.html`.

The page reads the same data files as every other page, at build time, so its prices and next
games are those of the last build; the note under the form gives that date. It has a frame of its
own (`web/app/(admin)/layout.tsx`): dark, no site header, footer or menu. The site pages sit in
`web/app/(site)/`, and `web/app/global-not-found.tsx` wraps the 404 page in the site layout.

The page is hidden, not secret: no link points to it, it is not in the sitemap, it carries a "do
not index" tag and `robots.txt` disallows `/admin/`. Access is enforced at the edge: Cloudflare
Access guards `/admin/*` on the live domain, with an allow-list holding only the owner's email
address and a one-time PIN sign-in. The site code adds no sign-in check of its own; everything on
the page is public data anyway.

### Accounts are switched off

The site has no sign-in for now, and every number is open to everyone. The header and footer have
no sign-in or account link, `/login/` and `/account/` are not built, and no page talks to Supabase
or to the locked-data function. The pages read the export's `member/` files at build time
(`web/lib/open-data.ts`) and draw them into the HTML. Followed players stay in the visitor's
browser only (`useFollowed()` with no argument).

The account code is hidden, not deleted, so it can come back. Everything below this section
describes how it works when it is on. To switch accounts back on:

1. rename `web/app/(site)/_login` and `web/app/(site)/_account` back to `login` and `account`;
2. put `<AccountButton />` back as the header's last item (`web/components/SiteHeader.tsx`), add
   one `auto` column to each `.masthead` grid in `web/app/site.css`, and put the "Sign in" and
   "Your account" links back in the footer;
3. put `<FollowSync />` back in `web/app/(site)/layout.tsx`, and give the stars the account sync
   (`ACCOUNT_SYNC` from `web/lib/follow-sync.ts`) through a client component;
4. in each route that shows a block of `access-levels.json`, stop reading its `member/` file and
   hand the block its `lock` again, with the browser fetch of `web/components/MemberBlocks.tsx`;
5. put `/login/` and `/account/` back in `web/lib/robots.ts`, and rewrite `/privacy/` for accounts.

The Supabase project, the email sender and the Google sign-in client stay set up but unused.

### Access levels

Some parts of the site need an account. Every page or block has one of three **levels**:

- `public`: anyone sees it;
- `member`: any signed-in visitor sees it (a free account is enough);
- `paid`: only a visitor whose account has the paid plan sees it.

Every account has a **plan**: `free` (what everyone gets at launch) or `paid`. Plan `free` reaches
`member`; plan `paid` reaches `member` and `paid`. A signed-out visitor, or an account with no plan
or a plan the site does not know, sees only `public` parts. This rule lives in one place,
`web/lib/access.ts`.

**The settings file** is `access-levels.json` at the top of the repository, checked by
`schemas/access-levels.schema.json`. It lists the locked blocks; anything it does not list is
`public`. Each block has a `level` (`member` or `paid`), a `label` (the words after "Sign in to
see") and `files`: the exported files under `member/` that hold its numbers (`*` stands for any
file name, as in `member/shots/*.json`). The site build and the function that serves locked
numbers read this same file. The eight locked blocks are the player comparison, projections, the
price radar, the round preview's picks, the player page's shot map, shot choice and on/off numbers,
and a match page's game projection.

The first step of every build checks the file with the export and stops, naming the problem, when:
a file under `member/` is claimed by no block; a block's file or pattern matches nothing; a level is
not `member` or `paid`, or a field is missing or unknown; or one of the eight blocks is missing
(deleting a block's entry cannot make it public). Two blocks may claim the same file; the file then
needs the higher of their levels.

The locked numbers are never in the public site. The pages of the eight blocks are built without
reading the member files, so the built HTML always holds the locked state: a blurred placeholder with
"Sign in to see …". The build's last step, `check:html`, fails if `web/out/` holds a member file or a
copy of one. A signed-in visitor's browser then asks the locked-data function for the numbers.

### Locked data

The member files are served by one small server function (a Cloudflare Pages Function: code
Cloudflare runs for one address of the site), at `GET /api/locked/<path>`, where `<path>` is the
file's path under the export's `member/` folder: `/api/locked/projections.json`,
`/api/locked/shots/<page slug>.json`, `/api/locked/onoff/<page slug>.json`. The caller sends his
Supabase session token as `Authorization: Bearer <token>`.

The function trusts nothing the caller says about himself. It asks Supabase for the caller's own
`accounts` row with his token and the public key, on every request, and reads the plan only from
that answer. It holds no secret and never has the service role key. Its answers, checked in this
order:

| Case | Status | Body |
| --- | --- | --- |
| not GET or HEAD | 405 | `{"error":"method_not_allowed"}` |
| no `Authorization: Bearer <token>` header | 401 | `{"error":"sign_in_required"}` |
| Supabase rejects the token | 401 | `{"error":"sign_in_required"}` |
| Supabase unreachable, slower than 5 seconds, a server error, or the settings missing | 503 | `{"error":"try_again"}` |
| the token is fine but there is no account row | 403 | `{"error":"plan_required"}` |
| no block of `access-levels.json` claims the path | 404 | `{"error":"not_found"}` |
| the plan does not reach the file's level | 403 | `{"error":"plan_required"}` |
| a claimed file not in this build | 404 | `{"error":"not_found"}` |
| otherwise | 200 | the file, byte for byte as exported |

Every answer carries `Cache-Control: private, no-store`, `Vary: Authorization`,
`X-Content-Type-Options: nosniff` and `Content-Type: application/json; charset=utf-8`, and no
`Access-Control-…` header, so scripts on other sites cannot read it.

**Where the files are.** `pnpm --dir web build` packs every file under `member/` into
`web/.locked-data/index.js` (git-ignored), which the function's source in
`web/functions/api/locked/[[path]].ts` imports, so Cloudflare's tool bundles them into the function
on upload. They are never written to `web/out/`. The build bundles the function the way Cloudflare
does and fails, naming the size, when it is over Cloudflare's limit for one function (64 MiB
uncompressed, the same on the free plan), and warns from 80% of it.

**The function's two settings**, set where Cloudflare runs it and, for `pnpm --dir web preview`, in
`web/.dev.vars` (the local settings file Cloudflare's local runner reads; git-ignored), one
`NAME=value` per line:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | the project's address, the same value as `NEXT_PUBLIC_SUPABASE_URL` |
| `SUPABASE_ANON_KEY` | the project's public key, the same value as `NEXT_PUBLIC_SUPABASE_ANON_KEY` |

Without them the function answers 503 to every request that gets as far as asking Supabase.
`pnpm --dir web dev` does not run the function; there the locked blocks of a signed-in visitor show
"Couldn't load".

**What a locked block shows.** Signed out: the locked block with "Sign in to see …". While the plan
is read or the file fetched: "Loading…" on the placeholder. A plan that does not reach the level, or
a 403: "Not included in your plan". 200: the numbers. 401: the session is refreshed once and the
request repeated once; a second 401 shows "Your session has ended" with "Sign in". 404: the block's
own "no data" line. Anything else: "Couldn't load …" with a "Try again" button. Two blocks that
need the same file (the shot map and shot choice) make one request.

**Adding payments later** takes three steps; no payment code exists today:

1. add a checkout where a visitor buys the paid plan;
2. add one webhook that sets the account's plan to `paid` when a payment goes through;
3. change the `level` of the blocks that should need it to `paid` in `access-levels.json`.

### Sign-in setup

Visitors sign in on `/login/` with Google or with a link sent to their email. There are no
passwords. The sign-in service is a Supabase project (a hosted sign-in and database service) used
only by this site.

**The two settings.** The build reads them and writes them into the site's scripts. Both are public
by design: anyone can read them in the page source.

| Name | What it is |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | the project's address, `https://<project ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the project's public key (Supabase calls it "anon" or "publishable") |

Locally they go in `web/.env.local`, which git ignores. Without them the build still passes:
`/login/` then shows "Sign-in is not set up on this build." and the header keeps "Sign in".

**Where each secret lives.** None of these is ever written to the repository, to
`web/.env.local`, to GitHub or to Cloudflare.

| Secret | Lives only in |
| --- | --- |
| Supabase "service role" (or "secret") key | the Supabase dashboard; no code uses it |
| Supabase database password | the password manager |
| Google OAuth client secret | the Google Cloud console and Supabase's Google provider form |
| Email sender (SMTP) password | Supabase's email settings |

**How the sign-in works.** Both ways send the visitor back to `/login/?next=<page>` on the site he
started from. The sign-in uses Supabase's PKCE flow (a proof-key exchange): the returned address
carries only a one-time code, never a session, and the client library turns that code into a
session using a secret the same browser kept. So the emailed link works only in the browser that
asked for it; the same email carries a 6-digit code that works in any browser. `next` must be a
path on this site; anything else lands on `/`.

**Redirect addresses.** In Supabase, "Authentication → URL Configuration": Site URL
`https://eurofantasyhoops.com`; the redirect allow-list is exactly `https://eurofantasyhoops.com/**`,
`http://localhost:3000/**` (`pnpm --dir web dev`) and `http://localhost:8788/**` (the local
preview). Google's only authorised redirect address is
`https://<project ref>.supabase.co/auth/v1/callback`.

**Set-up checklist.** Each step is done by hand, once:

- Create the Supabase project: a new one, in an EU region, with the database password saved in the
  password manager. Copy the project address and the public key into `web/.env.local`. Copy the
  service role key nowhere.
- Create the Google sign-in client: a Google Cloud project; an external consent screen named "Euro
  Fantasy Hoops" with only the email, profile and openid scopes, published; a "Web application"
  OAuth client whose redirect address is the Supabase callback above. Paste its client ID and secret
  into Supabase's Google provider and switch the provider on.
- Set Supabase's URL Configuration as above, and the "Magic Link" email template: subject "Your Euro
  Fantasy Hoops sign-in", with the link (`{{ .ConfirmationURL }}`) and the 6-digit code
  (`{{ .Token }}`) in the body.
- Check by hand: run `pnpm --dir web dev`, open `/login/?next=/projections/`, and sign in with
  Google, with an emailed link in the same browser, and with the 6-digit code after opening the
  link in another browser. Each ends on `/projections/` with "Account" in the header; a link used
  twice shows "That sign-in link has expired or was already used."
- Compare `/login/` with `design/mockup/login.html` at full width and at 390px, dark and light.

**Accounts and plans.** Each person who signs in has one row in the table `accounts`: his Supabase
user id, his plan (`free` or `paid`, `free` at launch) and when the row was made. The database adds
the row itself when the user is created; the site never adds or changes one. A signed-in visitor
can read only his own row; the public key alone reads nothing. The site asks once per page load
(`web/lib/account-plan.ts`); signed out or no row counts as no plan, which keeps member blocks
locked, and a failed read shows "Couldn't load" with "Try again" on them.

The table comes from `supabase/migrations/20261205120000_accounts.sql`. It is applied by hand, once:
Supabase dashboard → the `eurofantasyhoops` project (check the name) → "SQL Editor" → paste the
whole file → "Run". Running it again changes nothing. Afterwards "Table Editor → accounts" shows
one `free` row per existing user. No database password or service role key is needed on this
machine for it.

**Followed players and deleting an account.** A signed-in visitor's followed players live in the
table `followed_players`: one row per user and league player code, with the time it was added. He
can read, add and delete only his own rows; nobody can change a row, and the public key alone can
do nothing. Signed out, the list stays in the browser (`efh-follow`) as before. When a sign-in
completes on `/login/`, the browser's list is added to the account once; after that, every page
load copies the account's list into the browser, so the account is the truth and the list is the
same on every device (`web/lib/follow-sync.ts`). Signing out on `/account/` ends the session in that
browser only and empties its list.

Deleting an account on `/account/` calls the database function `delete_my_account()`. It takes no
argument, removes only the user whose session called it, and refuses a call with no signed-in user.
Removing the user removes his Google and email sign-in links, his `accounts` row and his
`followed_players` rows with him. No service role key is used for this.

Both come from the second migration, `supabase/migrations/20261205201500_followed_players.sql`,
applied the same way as the first, after it: SQL Editor → paste the whole file → "Run". Running it
again changes nothing.

An account may follow at most 100 players. The third migration,
`supabase/migrations/20261205213000_followed_players_limit.sql`, enforces it in the database and
is applied the same way, after the second. Past the cap the site shows "You can follow up to 100
players." and the star goes back.

Adding payments later takes three steps; none is built:

1. A checkout page or link at a payment provider.
2. One webhook (a small server function the provider calls after a payment) that runs with the
   service role key and sets `plan` to `paid` for the paying user's id. This project does not give
   new tables to the data API automatically, so the same change grants the service role the right
   to update `accounts`.
3. Raising the right blocks to `paid` in `access-levels.json`.

#### Email sender

Sign-in emails are sent by an email-sending service on the site's own domain, not by Supabase's
built-in sender. The built-in sender allows only a few emails an hour for the whole project and is
meant for testing. With the service, a link arrives from
`Euro Fantasy Hoops <login@eurofantasyhoops.com>`, quickly and outside the spam folder, and up to
100 links an hour can go out.

No code reads these settings. Supabase uses them when it sends an email. Every step is done by
hand, once, in three dashboards: the email service, Cloudflare and Supabase.

| Setting | Value | Where it goes |
| --- | --- | --- |
| Email service | Resend (recommended) or Postmark | — |
| Sending domain | `eurofantasyhoops.com` | the email service's "Domains" page |
| Sender email | `login@eurofantasyhoops.com` | Supabase SMTP settings, "Sender email" |
| Sender name | `Euro Fantasy Hoops` | Supabase SMTP settings, "Sender name" |
| Host, port, username | Resend: `smtp.resend.com`, `465`, `resend` | Supabase SMTP settings |
| Sending key | made in the email service in step 6 | Supabase SMTP settings, "Password" field only |
| Emails sent per hour | `100` | Supabase "Authentication → Rate Limits" |

Nobody reads the `login@` mailbox. Replies are not expected, and the domain does not receive mail
through this service.

**The eight steps.**

1. **Choose the service.** Resend is recommended: a hosted email-sending service with plain SMTP
   (the standard way to hand an email to a mail server), a free tier large enough for sign-in
   links, and a written Supabase guide. Postmark works the same way; only some field names differ.
2. **Create the account** with your own email address. Turn on two-step sign-in for it.
3. **Add the domain** `eurofantasyhoops.com` ("Domains → Add domain"; pick an EU region if offered;
   this site uses eu-west-1, Ireland). The service then lists the DNS records it needs: SPF (says
   which servers may send for the domain) and DKIM (a signature key, such as `resend._domainkey`).
4. **Add the DNS records** in Cloudflare, "DNS → Records". Copy each record's type, name and value
   exactly as the service shows them, and set each one to "DNS only" (grey cloud). Resend can add
   them for you on Cloudflare. A domain may have only one SPF record: if a record the service asks
   for is a second SPF record on the same name, merge its `include:` part into the existing one
   instead. Cloudflare Email Routing already has an SPF record on the root domain
   (`v=spf1 include:_spf.mx.cloudflare.net ~all`) and its own DKIM record
   (`cf2024-1._domainkey`); leave both in place. If the domain has no DMARC record, add one: type
   TXT, name `_dmarc`, value `v=DMARC1; p=none;` (report only, so a mistake elsewhere cannot block
   sign-in emails; it can be tightened later).
5. **Wait for verification.** Press "Verify" in the service until every record shows as verified.
   This takes minutes to a few hours.
6. **Create the sending key** (Resend: an API key with "Sending access", limited to this one
   domain). It is the SMTP password. Copy it once, straight into step 7, and do not save it
   anywhere else.
7. **Paste into Supabase.** The project from the set-up checklist → "Authentication → Emails →
   SMTP Settings" → turn on custom SMTP. Fill in the sender email, sender name, host, port and
   username from the table above, and paste the key from step 6 into the "Password" field. Save.
8. **Raise the rate limit.** Supabase "Authentication → Rate Limits" → emails sent per hour, `100`.
   Leave the other limits as they are, including the 60-second wait between two link emails to
   the same address.

**What a visitor sees.** A visitor who asks again for the same address within 60 seconds sees "Too
many tries. Wait a minute and try again." Spaced requests, and requests from other visitors, go
through, up to 100 emails an hour for the whole site.

**Where the sending key lives.** Only in the email service and in Supabase's SMTP settings. It is
never written to the repository, `web/.env.local`, GitHub, Cloudflare settings, this README, logs
or chat. If it leaks, delete it in the email service, make a new one, and paste the new one into
Supabase.

**Check by hand.** Run `pnpm --dir web dev` and ask for a link on `/login/` with a Gmail address
and one at another provider. Each email should arrive within two minutes, in the inbox, from
"Euro Fantasy Hoops <login@eurofantasyhoops.com>", and its headers should show SPF, DKIM and DMARC
as "pass".

### The site's injury list

`elfantasy site-data` writes `injuries.json`: one list of injured or missing players, with each
player at most once. It is separate from the injury handling the projections use, which keeps its
own rules.

**The six statuses.** Out (`out`), Doubtful (`doubtful`), Game-time decision (`gtd`), Expected
(`expected`), Not in squad (`not_in_squad`) and Unknown (`unknown`). A source may also say a player
is fit; a fit player is not listed.

**The sources and their ranks.** A lower rank is trusted more. For each player the best-ranked
source that says anything decides. Between two sources of the same rank, the one with newer facts
decides, then the more serious status.

| Rank | Source | What it gives |
| --- | --- | --- |
| 1 | The manual file `data/injury-overrides.json` | its own status, note, injury and return date |
| 2 | Daily press reports: the BasketNews injury report | a status word, a round and a comment |
| 2 | Daily press reports: the [Basketballsphere injury table](https://basketballsphere.com/en/injuries/euroleague/) | a status, an injury label and an expected return |
| 3 | The fantasy game's flags in `data/game-injuries.json` | a chance of playing |
| 4 | The squad rule | "not in squad" for a rostered player missing from his club's last box score |

Two more rules: when a report says doubtful, game-time decision or unknown but the fantasy game
says out, and the fantasy game's flags were read after the report's facts, the player is listed
as out and the note says the fantasy game lists him as out; when the report is newer, its own
status stands. A claim for rounds that have already
passed is dropped before any of this.

The note is built from facts by fixed sentences ("Ankle injury. Out of round 16."), never copied
from a source. The injury it names is the one the row's linked source names, never one borrowed
from another source. From a BasketNews comment, one body part gives that injury; two give the one
in the first bracket, where the report puts the reason a game was missed ("(right hamstring
tendinosis), also dealing with recurring knee problems" is a hamstring injury); a word such as
"tendonitis" or "bruise" with no body part gives "Injury.". A reason in brackets counts only for
the rounds it follows: in "Not included for Round 15 following DNP in Round 14 (national team
duties) and in Rounds 8-13 (coach's decision)" neither reason is for round 15, the latest round
named, so the note gives none. The latest absence is the later of the latest round a comment names
and the club's last played round: "Not included in 12-man roster after DNP in Rounds 1-14 (coach's
decision)", read after round 15, gives no reason either. "No details given" is said only when
the source wrote nothing about the player. A source that cannot be read (the page is down, a file is missing or broken) gives
nothing this build; the command prints one line naming it, records it in the file's `sources`
list, and builds the list from the rest. A name that matches no player, or more than one, is
printed and skipped. The command never calls the fantasy game and never needs its token.

**Basketballsphere.** Each build downloads the page once, through the package's disk cache, and
reads its league-wide table and every club table (a player in both keeps the league-wide row).
Only facts are kept: the player, the club, the status, the injury label and the expected return,
dated by the page's "Updated" line, with a link back to the page. Its statuses map as Out → Out,
Doubtful → Doubtful, Day to day → Game-time decision, Cleared → Expected; any other label is
Unknown and is printed. An Out row covers the club's games before its return round or date, in
the order the club plays them (no return given: no end); any other status covers the club's next
round only. A month ("Late January
2027", "February") is a range of days: early is the 1st to the 10th, mid the 11th to the 20th,
late and "end of" the 21st to the month's end. A club table's "2-3 weeks" or "Six months" stays a
length in the note: the page does not say what day it counts from, so it gives no date and no
round. "Reassessment in two weeks" is no return. Rows whose club is no league club, whose player
matches no one at that club, or that have no player or status are skipped and counted.

**When he is back.** The return shown is only what the row's linked source says, never one read
from another source and never counted from the day a page was updated. From a BasketNews comment
the rules read, in this order: "Out for season"; a return round or range ("Estimated return is
Round 19-21"); "until Round 18" (with "at least": that round or later); a month ("until the end of
April", "not ... before February"); a length of absence, counted from the comment's one
month.day date ("(11.26). Out for 2-3 weeks" gives 10 to 17 December). A length with no such date,
or with two, stays a length in the note, and so does one whose comment puts the injury before its
date ("in a national team game last week (12.02)"): that date is when the news was written, and the
source does not say when the absence starts. The same holds for a date beside a surgery
("Underwent knee surgery after an injury ... (12.04). Will miss about five months"): it dates the
operation, not the start of the absence. "Up to three months" gives only the latest day; "about"
keeps the single day. The injury page shows a range as a range ("R19–R21", Misses "3–5"), an
earliest return only as "R21+" and "5+", a latest only as "By R28" and "Up to 12", and a return
after the club's last game as "After last game"; "Season over" is shown only when the source says
he is out for the season. Rounds out and Misses follow the club's own game dates, not round numbers:
when a game is moved, a club can play round 24 before round 23, and Misses counts the games before
the return game in the order they are played.

When the page cannot be read, the build still finishes from the other sources and prints one of:

- `Basketballsphere: not read: the page could not be fetched: …` (no answer or an error code);
- `Basketballsphere: not read: no injury table was found: the layout changed, or a challenge or sign-in page came back`;
- `Basketballsphere: not read: the layout changed: none of the N rows could be read`;
- `Basketballsphere: not read: the page is larger than 2 MB` or `the page took too long to read` (a page over 2 MB, or one that takes over 5 seconds to read, is not read);
- `Basketballsphere: not read: the page could not be read: …` (any other error while reading the page or its rows).

An empty table is no failure: the source is read and lists nobody.

**The manual file.** Each entry in `data/injury-overrides.json` has these fields:

| Field | Required | Meaning |
| --- | --- | --- |
| `player` | yes | The player's name, as "Mike James" |
| `club` | yes | League club code, as `IST` |
| `status` | yes | `out`, `doubtful`, `gtd`, `expected`, `unknown` or `available` (fit) |
| `until` | yes | `YYYY-MM-DD`: the entry stops counting after this day |
| `source` | yes | Who says so and when, as "club statement (3 Dec)" |
| `source_url` | while in date | The page it was checked against |
| `checked` | while in date | `YYYY-MM-DD`: the day the entry was last checked |
| `round` | no | "Round 16", "Round 16-17" or "Out indefinitely"; none means the club's next round |
| `note` | no | Our own wording, shown as written in place of the built status sentence |
| `body_part` | no | A short injury label such as "Hamstring" |
| `return_date` | no | `YYYY-MM-DD`: the day he is expected back |

A test checks the file: an entry with an unknown status, a malformed date, or (while still in
date) no `source_url` or `checked` fails it, naming the entry. At build time a file that fails the
check counts as unreadable. For the projections, `gtd` counts as doubtful, and there the daily
report still wins over the manual file.

**The news feed.** Each `elfantasy site-data` run compares the injury list it just built with the
statuses in the `news.json` given by `--previous-news`, and writes the changes to `news.json`. The
site build publishes that file at `/data/news.json`, where the next run and the owner's X agent
read it. A player's status is his status on the list, or fit when the list does not name him; only
Out, Doubtful and Game-time decision make news. A move onto one of them from fit, expected, unknown
or not in squad is New; a move between them is Now; a move from one of them to fit or expected is
Back. New, Now Out and Back from Out are marked big. A move to unknown or not in squad, a change
of note, round or return date alone, a player new to `players.json`, and a player whose club
changed give no item. Items keep the name, club and note they were written with and are dropped
30 days after they were seen. Without `--previous-news`, or when the file cannot be fetched, read
or matched to `schemas/site-data/news.schema.json`, the run prints why and starts a new baseline:
this run's statuses and no items. Every run prints how many new items it found. A run without the
live file's address drops the feed's history, so every deploy that runs the export passes
`--previous-news https://eurofantasyhoops.com/data/news.json`.

**Automated checks.** The tests run on your own machine before every push, not on GitHub.
`.github/workflows/checks.yml` still holds the same checks (the Python tests, the site type-check,
the site tests, and a site build from the committed sample data), but GitHub no longer starts it on
a push or a pull request. The repository is private and a full run takes about 40 of its monthly
Actions minutes, so running the same tests twice was not worth it.

To run it on GitHub anyway: the repository's "Actions" tab, then "checks", then "Run workflow". A
start by hand always runs everything. It uses no secrets and calls neither the league nor the
fantasy game.

To run the same four checks locally:

```sh
.venv/bin/python -m pytest -q
pnpm --dir web install --frozen-lockfile
pnpm --dir web typecheck
pnpm --dir web test
pnpm --dir web build             # with SITE_DATA_DIR unset
```

### Going live

The live site is `https://eurofantasyhoops.com`, hosted on Cloudflare Pages (Cloudflare's hosting
for static sites with small functions). `.github/workflows/deploy.yml` builds it on GitHub and
uploads the finished files. Cloudflare is not connected to the repository, so it never sees the
code.

**When a deploy runs:**

- **On every push to `main`.** It builds the commit that was pushed. Pull requests and other
  branches start nothing. A push that changes only documentation (a `.md` file anywhere, or
  anything under `design/mockup-generators/`, `.claude/` or `handoffs/`, or
  `design/share-image.html`) deploys nothing.
- **When another workflow of this repository calls it** (the scheduled jobs). The caller may name
  a commit in the input `ref`; empty means the commit the caller started on. The input `refresh`
  is passed to `elfantasy site-data --refresh` (see **The injury job** and **The stats job** under Updates); empty
  refreshes nothing. The caller passes the four secrets below by name, never `secrets: inherit`,
  and its job ends green only when the deploy did. The calling job must set `permissions:
  contents: read`, `issues: write` and `actions: write`; without the last two, GitHub refuses to
  start the calling workflow.
- **By hand**: the repository's "Actions" tab → "deploy" → "Run workflow" on `main`. It builds the
  current `main`.

Every run first checks that it runs on `main` and that the commit is on `main`'s history; if not,
it builds nothing. One deploy runs at a time: a second waits, and a running upload is never
cancelled. When a third arrives while one waits, GitHub cancels the waiting one and keeps the
newest, so a burst of pushes costs one or two deploys.

**What a run does**, stopping at the first step that fails:

1. checks out the commit;
2. runs `elfantasy site-data` into a folder of the run, reading the league's public data and the
   committed data files (no fantasy-game token). It stops, and nothing is uploaded, when any played
   game's box score still cannot be read after waiting out the league feed's rate limit;
3. builds the site from that folder, with the two public Supabase settings; the build ends with
   the HTML check, `pnpm --dir web check:html`;
4. runs `pnpm --dir web check:deploy`, the last look: the main pages, `sitemap.xml` and
   `robots.txt` exist; there are at least 100 player pages, 20 club pages and one match page; no
   public file is a member file; the function's packed files include `projections.json`,
   `compare.json` and `prices.json`; and no HTML page says "Sign-in is not set up on this build."
   (the Supabase settings were missing);
5. uploads `web/out/` and the function to the Pages project `eurofantasyhoops` as the production
   version.

Cloudflare switches the live site only after a complete upload, so a failed run leaves the site as
it was. The run's summary page names the commit, how long each step took and, on success, the
address Cloudflare gave the new version. The run has a 60-minute limit and does not run the
tests: they run on your own machine before every push.

**The league cache.** Between runs the deploy keeps the package's download folder, with every
league answer, player photo and club crest it read, in a GitHub Actions cache (`league-cache-…`).
If GitHub drops it, nothing breaks: the next run reads everything again and is only slow. Each run
starts from the newest one and saves what it read at the end, also when it failed or ran out of
time, so the next run carries on from there; a small third job then deletes the older ones, so the
repository stays under GitHub's 10 GB cache limit. It holds only public pages and images: the
deploy has no fantasy-game token, and the run refuses to save a folder holding a `dunkest-token`
file. The data build follows the normal freshness rules for kept answers, so the injury
reports, the schedule and new games are read again once their kept copies are old. Its last output line,
`network: <n> requests, <m> answered from kept copies`, is repeated on the run's summary page.
The build asks the feed at most every 2 seconds, under its rate limit, so the **first deploy is
slow, about 30 minutes**; later ones reuse the cache and take a few minutes. To start from an
empty cache, delete the `league-cache-…` entries on the repository's "Actions" tab → "Caches"
page. When the data build writes accuracy
warnings, the summary lists them and a small second job opens or updates one GitHub issue,
"Accuracy warnings". The deploy goes ahead either way.

The fantasy game's own points per round come from `data/fantasy-round-points.json`, since the deploy
has no fantasy-game token. Refresh it after `elfantasy prices` with `elfantasy round-points` (add
`--cached-only` to use only the cached answers and never the token), then commit it.

To run the last look locally after a build from real data:

```sh
env SITE_DATA_DIR=/tmp/site-data pnpm --dir web check:deploy
```

**Secrets and settings** (names only; no value is ever written to the repository or printed):

| Name | Kind | Stored in | Given to |
| --- | --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | secret | GitHub Actions secrets | step 5 only |
| `CLOUDFLARE_ACCOUNT_ID` | not secret, kept with the secrets | GitHub Actions secrets | step 5 only |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public values, kept with the secrets | GitHub Actions secrets | step 3 only |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | public values, stored encrypted | the Pages project's production settings | the function at run time |
| `ELFANTASY_DUNKEST_TOKEN` (the fantasy-game token) | secret | GitHub Actions secrets | no step of the deploy; kept for the credits job |

The run's own GitHub token may only read the repository. The one exception is the small job that
files the accuracy warnings, which may write issues and nothing else.

**Rolling back.** In the Cloudflare dashboard: "Workers & Pages" → `eurofantasyhoops` →
"Deployments", pick an earlier production version, "…" → "Rollback to this deployment". The next
deploy replaces it again, so fix or revert the cause on `main` too.

**One-time setup** (done for this site; repeat only for a new account):

1. **Pages project.** Cloudflare dashboard → "Workers & Pages" → "Create" → "Pages" → the
   direct-upload option (not "Connect to Git") → project name `eurofantasyhoops`, production
   branch `main`. In the project's "Settings → Variables and secrets", for Production, add
   `SUPABASE_URL` and `SUPABASE_ANON_KEY`, stored encrypted.
2. **API token.** "My Profile → API Tokens → Create Token → Custom token", name
   "eurofantasyhoops deploy", exactly one permission, "Account → Cloudflare Pages → Edit", on your
   own account only, no zone. Copy the token (it is shown once) and the Account ID from the
   "Workers & Pages" overview.
3. **GitHub secrets.** Repository → "Settings → Secrets and variables → Actions → New repository
   secret", one each for `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `ELFANTASY_DUNKEST_TOKEN`.
4. **Domain.** Add `eurofantasyhoops.com` as a site in Cloudflare and switch the registrar's
   nameservers to the two Cloudflare shows. In the Pages project → "Custom domains", add
   `eurofantasyhoops.com` and `www.eurofantasyhoops.com`. In "Rules → Redirect Rules", add one rule
   sending `www.eurofantasyhoops.com/*` to `https://eurofantasyhoops.com/$1` with a 301. In
   "SSL/TLS → Edge Certificates", switch on "Always Use HTTPS".

## Updates

Once an hour, at minute 17 from 06:17 to 23:17 UTC (07:17 to 00:17 Belgrade time in winter, 08:17 to
01:17 in summer, so a game day's late games are still caught; nothing overnight), the GitHub
workflow "scheduled" (`.github/workflows/scheduled.yml`) runs one small job, "check". It runs
`elfantasy due`, writes the decision to the run's summary page, and gives four answers, `injuries`,
`stats`, `credits` and `injury_check` (`true` or `false`), that the jobs after it read. It can also be started by hand from the "Actions" tab. It reads only the repository and
uses no secret; only the refresh job below passes the deploy's secrets on.

The check keeps no record of its own. It compares the league's fixture list with what the live site
already has, the four fields at the end of `/status.json`: `built_at` (when the data was built),
`injuries_updated_at` (when the injury press pages in use were downloaded), `games_with_stats` (the
played games whose box scores are on the site) and `price_round` (the highest round with prices). A
refresh whose upload failed leaves that file as it was, so the next check finds the same thing due.
When the file cannot be read, it counts as empty.

All times are UTC. "Now" is when the check really starts; GitHub starts scheduled runs 5 to 30
minutes late.

| Refresh | Due when |
| --- | --- |
| `injuries`, slot `daily` | now is 06:00 to 08:59, and the injuries were last downloaded before 06:00 today |
| `injuries`, slot `before-6h` | now is from 6h30 to 2h30 before the next round's first tip-off, and the injuries were last downloaded before the 6h30 mark |
| `injuries`, slot `before-2h` | now is from 2h30 before the next round's first tip-off up to the tip-off, and the injuries were last downloaded before the 2h30 mark |
| `stats` | a game is marked played, its box score is not on the site, and its game day (all games tipping off on that UTC date) is complete: every game is marked played or tipped off more than 4 hours ago |
| `credits` | round R, the highest round whose games are all marked played, is followed by round R + 1 in the fixture list, and the site has no prices for round R + 1 yet. A game moved more than 4 days after its round's first tip-off does not hold the round open |
| `injury_check` | no `injuries` slot is due, and the Belgrade time (Europe/Belgrade) is 10:00 to 22:59: every hour on a game day, only the even hours (10, 12, ... 22) on other days. A game day is a Belgrade date on which a game of the fixture list tips off |

The first injury slot that is due is the one reported; each opens half an hour early to absorb
the hourly rhythm and late starts. A stats or credits refresh that has been due for more than 24
hours is tried only at 00, 06, 12 and 18 UTC; the schedule has no 00 UTC run, so one that keeps
failing costs three scheduled runs a day. A game with no tip-off time is left out until the league sets one.

A due `injuries` refresh starts the injury job below, and a due `stats` refresh the stats job below;
when both are due, one deploy run does both. A due `injury_check` starts the injury check below,
which starts the injury job only when the injury list changed. A due `credits` refresh is only
reported until its job exists.

The repository is public, so its Actions minutes cost nothing. The check has a time limit of 3
minutes and normally ends within one. What runs when, in Belgrade time:

| What | When |
| --- | --- |
| The check | every hour, at minute 17, from 07:17 to 00:17 (08:17 to 01:17 in summer) |
| The injury check | every hour from 10:00 to 22:00 on a game day; at 10, 12, 14, 16, 18, 20 and 22 on other days |
| The injury job | once a day in the morning, about 6 and 2 hours before each round's first game, and after an injury check that found a change |
| The stats job | in the first check after a game day's games are all marked played, never while one is in progress |

### The injury check

When the check reports `injury_check` due, the "scheduled" run's "injury-check" job, builds
the site data the way the injury job would: it restores the newest league cache a deploy saved
(read only, never saved back) and runs `elfantasy site-data --refresh injuries` with images off
(`EFH_IMAGES=off`) into a temporary folder. Nothing is uploaded. Then `elfantasy injury-changes`
compares that folder's `injuries.json` with the live site's `/data/injuries.json`, writes its one
line to the run's summary page under "Injury check", and the injury job starts only when it says
`changed`. The job has a time limit of 15 minutes and normally ends within two. The site build
publishes the export's `injuries.json` at `/data/injuries.json` (build step `publish-injuries.ts`);
until the first deploy after that step was added, the address answers 404 and every check counts
as changed.

| What the comparison finds | Summary line | Injury job |
| --- | --- | --- |
| A player added or removed, or a changed status, expected return or note | `Injury changes for N players: <name> (<what>), ...` | starts |
| Nothing else differs (the sources' own words, times and row counts do not count) | `No injury changes` | does not start |
| A press source could not be read: every player whose live or new entry came from it is left out of the comparison | `No injury changes (BasketNews was not read; its players were left out)`, or the changes among the other players | starts only on those changes |
| No league cache was found, or the build failed (no press page read, a timeout) | `No injury changes: the injury list was not built (...)` | does not start |
| The live `injuries.json` could not be read or does not match its schema | `Injury refresh started: the live injury list could not be compared (...)` | starts |

A check that could not build or read a source does not fail the run; the next check tries again.

### The injury job

When the check reports `injuries` due, or the injury check found a change, the "scheduled" run's
last job, "refresh", calls the deploy workflow once with its input `refresh` set to `injuries`
(`injuries,stats` when stats are due too) and its input `ref` set to `main`,
so it builds main's newest commit at the moment the deploy runs, never an older one (a push deploy
may go up while the refresh waits for its turn). That is once a day, about 6 and 2 hours before
each round's first game, and after an injury check that found a change. The deploy passes the input to `elfantasy site-data
--refresh injuries`, rebuilds the whole site and uploads it, as every deploy does. The job passes
the four deploy secrets by name and has no fantasy-game token. It commits nothing.

What it refreshes: the two injury press pages, BasketNews and Basketballsphere ("the press
sources"). They are downloaded even when a fresh copy is kept, and a page that cannot be downloaded
is a source not read: it is never answered from a kept copy.

What it leaves alone: the fantasy game's injury flags (`data/game-injuries.json`, which only the
credits job updates, since it needs the token), the manual file `data/injury-overrides.json`, and
league games, rosters, box scores and prices. Those come from kept copies however old, and are
downloaded only when no copy is kept.

The run's summary shows the `refresh` value and the per-source report: each source, read or
failed, the reason, rows read and rows skipped.

| Press sources this run | Site | The run |
| --- | --- | --- |
| Every source was read | rebuilt and uploaded with the fresh list | ends green |
| At least one read, at least one failed (blocked, timed out, layout changed) | rebuilt and uploaded from the sources that were read | ends **failed** after the upload: its last step, "7. Check the injury sources", names each failed source and the reason |
| None was read | **nothing is uploaded**; the live site keeps its last good list, and its "Updated" time keeps counting from the last good download | ends **failed** at "2. Build the site data" |
| Sources were read but the build or upload failed for another reason | nothing is uploaded | ends failed |

A failed run is how the owner finds out: GitHub emails him. `/status.json` moves only when a press
page was really downloaded and the upload worked, so after a failure the next hourly check reports
`injuries` due again within the same slot. The manual file and the fantasy game's flags never count
as read or failed here. A run whose `refresh` does not contain `injuries` (a push, a hand start)
never fails on an injury source.

### The stats job

When the check reports `stats` due, after the last game of a game day is final, the same "refresh"
job calls the deploy workflow once with `refresh` set to `stats` (`injuries,stats` when the injuries
are due too) and `ref` set to `main`. The deploy runs `elfantasy site-data --refresh stats`, rebuilds
the whole site and uploads it. It passes the four deploy secrets by name, has no fantasy-game token
and commits nothing.

What it refreshes, downloaded even when a fresh copy is kept, and never answered from a kept copy
when the download fails:

- the fixture list with results, the clubs and their rosters;
- the box score of every played game not yet kept as settled (a game more than two days old keeps
  its box score; newer ones are downloaded again, because the league corrects them), from both the
  league's box-score feed and its live feed;
- for the same games, the shot positions and the play-by-play record;
- the Liga ACB calendar and the pages of its games not yet settled.

It does not refresh the injury press pages or the prices: they come from kept copies however old.

What visibly changes: results and standings, the status bar and round cards, the players table and
leaders, every player page, club pages, the played games' match pages, difficulty, projections and
the next round's preview.

The run takes the games from the fixture list it downloads itself:

| Game in the fresh fixture list | Result |
| --- | --- |
| Played, box score present, and each club's players' points add up to its score within 1 | its lines are on the site; its id is in `games_with_stats` |
| Played, but the box score is missing, empty, or does not add up | shown as played with its score and **no player lines**; its id is not in `games_with_stats`; it is a problem game |
| In progress, or not started | shown as not played, as before |

A box score counts as present when the league's box-score feed has lines for the game, or, when that
feed cannot give them, the live feed has the finished game. Lines from either pass the same check.
The points check is not only for this job: every `site-data` build leaves out the lines of a league
game that does not add up, so no run ever publishes one. Only points are checked, not minutes.

| Case | Site | The run |
| --- | --- | --- |
| Every played game the site lacked now has good lines | rebuilt and uploaded | ends green |
| Some have good lines, at least one is a problem game | rebuilt and uploaded with the good ones | ends **failed** after the upload: its last step, "8. Check the box scores", fails; the summary names each problem game and why |
| The fixture list, the clubs or a roster cannot be read | **nothing is uploaded**; the live site keeps its last good numbers | ends **failed** at "2. Build the site data", which says what could not be read |
| One game's box score cannot be read from either feed | that game is a problem game, named with the reason; the others go on | as the row above it with a problem game |
| Shot positions, the play-by-play record or a Liga ACB page cannot be read | each follows its own missing-data rule (the shot map or on/off numbers are left out for that game; the Liga ACB game is left out). A Liga ACB calendar that cannot be downloaded leaves every club with no Liga ACB games in this build | not a problem game; no change to the result |
| The download worked but the build, a check or the upload failed | nothing is uploaded | ends failed |

Because `games_with_stats` only lists a game whose lines are really on the uploaded site, the next
check reports `stats` due again for a problem game, hourly for a day and then four times a day.

Every run's summary lists the games added (in the new `/status.json`'s `games_with_stats` and not in
the live one's, read before the upload), the problem games, and the `network:` line. A normal run
sends well under 120 requests.

## Keeping it current

```sh
./refresh.sh
```

Re-reads every source past the cache and rebuilds `report.html`. Run it after a
round of games.

The report shows whichever evidence is current: preseason friendlies now, and
the real season's minutes and PIR once games are being played. That switch is
automatic — the page relabels itself and nothing needs editing when the season
tips off.

## Install

```sh
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/pytest
```

Responses are cached on disk for six hours (`ELFANTASY_CACHE`,
`ELFANTASY_CACHE_TTL`); a stale entry is served if a source is down.
`ELFANTASY_CACHE_ANY_AGE=1` uses every cached response however old and fetches only what is
missing (`0` or not set: the normal lifetimes). Player photos and club crests are kept in the same
folder under their address and downloaded again only when the address changes.

## Layout

```
src/elfantasy/
  api.py       official EuroLeague API client
  scrape.py    BasketNews injury and preseason parsers
  boxscores.py per-game preseason box scores from ten statistics systems
  preseason.py aggregates box scores into per-player minutes and PIR
  export.py    JSON snapshot and HTML report rendering
  names.py     matching player names across sources
  ratings.py   Elo and win probability
  fantasy.py   PIR projection model
  playbyplay.py who was on the court, rebuilt from the play-by-play feed
  onoff.py     a player's numbers with and without each teammate
  domestic.py  Liga ACB regular-season games of the Spanish clubs
  analyze.py   assembles everything into one league state
  cli.py       command line interface
```

Tests cover the parsers, the name matching, the rating maths and the projection
model against fixtures — no network access required.
