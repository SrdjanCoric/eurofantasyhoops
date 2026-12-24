# Collecting preseason box scores

Instructions for whoever — person or agent — picks this up next. The point is to
continue from where the last pass stopped, not to rediscover the same sources.

Read `data/preseason/SCHEMA.md` for the file format before writing anything.

## Where things stand

**Initial cutoff: 13 September 2026.** The first collection pass covered
everything played up to and including **11 September** that could be read.

**Update: 18 September 2026.** The app now also carries verified transcripts
for Baskonia-Valencia (12 Sep), Besiktas-Partizan de Fuenlabrada (12 Sep),
Anadolu Efes-U-BT Cluj-Napoca (13 Sep), Virtus-Maxima Roma (16 Sep), and both
sides of Olympiacos-Fenerbahce (18 Sep). The app also corrects the tracker's
temporary `TBD` rows for Crvena Zvezda-Aris (FIBA LiveStats) and Dubai-Real
Madrid (SuperCup API) through `data/fixture-overrides.json`. The existing
machine-readable adapters pick up the newly published Olympiacos-Maccabi,
Bayern-ASVEL, ASVEL-Maxima Roma, and Zalgiris-Gargzdai sheets when
`refresh.sh` runs. The current tracker is still
the source of truth for team-level fixture rows; the JSON files are only for
sources that publish no machine-readable feed.

**Update: 20 September 2026.** Two things changed. First, five more
statistics systems are read automatically by `elfantasy.boxscores`, so the
Supercup and league-cup games of 19-20 September need no transcription:
`live.acb.com` (ACB, `Val`), `legabasket.it` (Lega Basket JSON, `val_lega`),
`easycredit-bbl.de` (BBL embedded JSON, PIR computed), `lnb.fr/fr/match-center`
(the Sportradar embed behind the French Supercoupe, `efficiency`) and
`basketnews.com/games/view/<id>` (mapped to the Lithuanian page). The tracker's
`statssupercup.euroleague.net/?game=N` links are now mapped to the API's
`gamecode`; before that the API answered every such link with game 1, which is
why Olympiacos-Real Madrid and Fenerbahce-Dubai were showing up as rejected.
Second, eight games were transcribed by hand: Valencia-Baskonia (12 Sep, the
Valencia side), Baskonia-Bilbao (15 Sep, Euskal Kopa PDF), Partizan-Besiktas
(13 Sep, both sides), Dubai-Efes (11 Sep, both sides), Efes-Lokomotiv (9 Sep)
and Efes-UNICS (19 Sep). **One correction:** the TBF-format sheets Efes and
Dubai play under print an `EF` column that is NBA-style efficiency (no fouls
either way), not PIR. The six files from 4-9 September that had copied it into
`pir` now carry components only, so the tool computes PIR; the 13 and 18
September Efes files (Cluj, Zenit) still hold `pir` values read from such a
sheet and could not be recomputed without re-reading the images. The X mirror
moved as well: `api.vxtwitter.com` now answers with a Cloudflare challenge, and
`api.fxtwitter.com/x/status/<id>` returns the same JSON.

**Update: 5 December 2026.** Liga ACB regular-season games of the four Spanish
EuroLeague clubs (Real Madrid, Barcelona, Baskonia, Valencia) are now read
automatically by `elfantasy.domestic` from the ACB season calendar and each
game's `live.acb.com` statistics page; `elfantasy domestic` shows what was read
and rejected. Nothing needs transcribing for them. Other domestic leagues are
not read yet.

The inventory below is the **13 September handoff snapshot**; the current
checked-in directory contains 59 manual game files after the updates above.

| | |
| --- | --- |
| Preseason games with per-player numbers | **52 of 79** |
| Transcribed by hand into `data/preseason/` | **37** |
| Players with a preseason PIR | **249 of 388** |
| Clubs with nothing at all | **PAN** (Panathinaikos) |

Run `elfantasy missing` for the live worklist — it lists every played fixture
with no per-player numbers and skips everything already collected, so it shrinks
as work lands rather than starting over.

## How the first 37 were found

In the order worth trying, with what each actually yielded:

**1. A parser already handles it — check first.** `elfantasy.boxscores` reads
FIBA LiveStats, the Crete tournament, basketnews.lt, the LNB French preseason
site and SegevStats. If `boxscores.supported(url)` is true, do nothing by hand.

**2. FIBA LiveStats JSON (the best source there is).**
`https://fibalivestats.dcd.shared.geniussports.com/data/<gameId>/data.json`
carries per-player minutes, every component and an `eff_1` rating. The
`/u/<ORG>/<gameId>/` segment in the human URL is cosmetic — the JSON needs only
the id. Org codes seen: `LKL` Lithuania, `ESAKE` Greece, `KOK` Cyprus, `KLSRS`
Serbia, `KZS` Slovenia, `FFBB` France. There is no formula for game ids; find
one by searching `<club> <opponent> fibalivestats`.

**3. Box-score screenshots — 22 of the first 37 came this way.** Most hosts publish a
picture of the FIBA sheet, usually mirrored at
`https://basketnews.com/image-<id>-orig.jpg`. Download it and open it with the
**Read** tool, which shows you the image; transcribe the rows. Crop and zoom
row by row when the print is small — several games only added up after a second
pass at higher zoom. This is not OCR, and tesseract should not be used: it
merges digits in the dense numeric columns.

**4. X/Twitter graphics — 6 came this way, then 4 more.** `x.com` answers
HTTP 402 to everything, but the post's media is reachable through a mirror:
fetch `https://api.fxtwitter.com/x/status/<id>` (`api.vxtwitter.com` worked
until mid-September and now answers with a Cloudflare challenge), take the
`pbs.twimg.com` URL under `tweet.media.all[].url` — it already ends in
`?name=orig`, so do not append it again — and read it as an image. Recorded in
`data/preseason/sources-tweets.json`. The account `@We_The_South_GR` posts these
routinely. Check what the sheet's rating column actually is before copying it:
the VTB and Serbian sheets print PIR (`EF`, `Ind`), the Turkish TBF sheets
print NBA-style efficiency under the same `EF` heading.

**5. The LNB French preseason site — 4 came this way.**
`https://presaison.lnb.info/game/gamebox.phtml?lea=fra_pre&year=x2627&code=<NN>`
is a real box score with minutes and an `Eval` column. Codes are small integers,
not contiguous and not chronological; walk them. The code-to-fixture mapping
worked out so far is in `sources-ASV.json` and `sources-PRS.json` — use it
before walking anything. Its layout is awkward: cells merge mid-row, so minutes
sit near the front of a row and `Eval` is always the last cell.

**6. The club's own site.** Worked for `maccabi.co.il` (box-score images on its
game pages, `gameID` in the URL), `tofasspor.com` and
`casademontzaragoza.es` (a FIBA PDF). Most other club sites are JS shells or
block fetching — see the dead ends below.

Always send a browser User-Agent:
`curl -s -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" -L <url>`.
An HTTP 200 with `content-type: text/html` from an `/api/...` path is a
single-page-app fallback, not data.

## The rules that matter more than coverage

These exist because a published source was once wrong in a way that silently
fabricated data: two SegevStats pages were live-stat pages nobody ever filled
in, all zeros, which would have credited ten Maccabi players with scoreless
games that never happened.

- **The club's players' points must sum to its score, within 1.** If they do not,
  something was misread. Re-read it, or do not write the file. This is what
  makes reading screenshots safe.
- **Points alone are not a box score.** PIR needs rebounds, assists, turnovers,
  missed shots and fouls both ways. A recap saying "Vezenkov scored 22" cannot
  become a line, and turning it into one is worse than leaving the player blank.
- **Never estimate, interpolate or infer a number.** Every value comes from a
  source actually read.
- **One club per file**, and only that club's players.
- A game that has not been played yet is not missing data. Check the date before
  hunting.

`elfantasy audit` runs these checks over everything, transcribed and parsed
alike.

## Recording what you find

Two files per pass:

- The game itself, `data/preseason/<CLUB>-<YYYY-MM-DD>-<opponent-slug>.json`.
  The date in the name is what lets the next pass skip it.
- The route, in `data/preseason/sources-<CLUB>.json`. Add every source tried,
  including the failures, with `works: false` and the reason. `works: null` means
  a lead nobody has followed yet. **This is the part that compounds** — the games
  expire, the routes do not.

A route that belongs to no single club (the X mirror, for instance) goes in
`sources-<technique>.json`.

## Known dead ends — do not spend time here again

Recorded per club in the `sources-*.json` files. The recurring ones:

- **Prose recaps**: Sportando, Eurohoops, BasketballSphere, and nearly all
  national press. They name three or four top scorers and no minutes.
- **Blocked or JS-only**: `euroleaguebasketball.net` (403/429), `proballers.com`,
  `realmadrid.com`, `baskonia.com`, `bjk.com.tr`, `fcbayern.com`, `ldlcasvel.com`,
  `sofascore`, `flashscore`, `basquetcatala.cat` (captcha).
- **SegevStats preseason pages**: published but empty. Do not transcribe.
- **Panathinaikos**: its friendlies are outside the Greek federation and Greek
  media publish points only. Nothing exists to find; this is not an oversight.

## What is left, as of 20 September

18 played fixtures have no per-player numbers. By kind:

- **Nothing published anywhere** — PAN ×2 (Marousi, AEK), MUN ×3 (Levice,
  Bamberg 6 Sep, Hapoel), RED (Mladost), ULK (Balkan), BES (Karsiyaka 18 Sep),
  IST (Lokomotiv 20 Sep), OLY (Promitheas). Worth a fresh search only if a new
  source appears.
- **Blocked from this machine** — MAD vs Unicaja (12 Sep): the tracker links
  `i.ibb.co`, which resolves to `0.0.0.0` here inside and outside the sandbox.
  Try from another network; the image itself may be fine.
- **Not published yet** — PAN vs PAOK (19 Sep): `live.euroleague.net`
  gamecode 669 returns an empty body while 666-668 (the other games of that
  tournament) read fine. Re-run `refresh.sh` later.
- **Known dead ends** — BAR vs Lleida (basquetcatala captcha), PAN vs Spartak
  (text-only post), the four Olimpia Milan club recaps, and `PAR-2026-09-05`
  vs Hapoel, whose sheet has the minutes column physically obscured.

Everything the tracker linked for 19-20 September is read automatically now.
The next round of friendlies (Fenerbahce-Besiktas 22 Sep, and whatever lands
before tip-off on 24 September) should be checked with `elfantasy missing`
first — the odds are the link is one of the ten systems already parsed.

# Fantasy prices

**GitHub's scheduled `credits` job commits a new round's prices.** Its HTTP 403 (17 to 24 December 2026)
came from our own `/status.json`: Cloudflare refuses Python's default User-Agent, so name one.
The owner's Mac also checks every hour and uploads the site with the new prices when GitHub has not.
If both fail, run `.venv/bin/elfantasy prices` locally, commit the four changed `data/` files as
`data: fantasy prices for round N`, and push only with the owner's yes.
Fetching needs no permission: run it as soon as a round ends (owner, 19 December 2026).
