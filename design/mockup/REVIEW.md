**Overall: the mock-up is a close copy on five of six pages. The dashboard is the weak one: its big table is cut down and most of its controls do nothing.** No files were edited. Mode is back on dark; my tabs are closed.

How I checked: both sites side by side at about 1600px wide, every tab clicked. The window would not resize, so the 400px check was done by loading each mock-up page in a 400px frame. The reference session was already signed in; I did not log in or submit anything.

## dashboard.html — noticeable differences

- `[Missing]` Player table columns: reference has OREB, DREB, PPS, 2PM, 2PA, 2P%, 3PM, 3PA, 3P%, FTM, FTA, TS%, EFG%. Mock-up stops at FT%.
- `[Missing]` Player table rows: reference lists 306 players. Mock-up shows 16 and says "292 players".
- `[Broken]` Player table sort: clicking a column header does nothing. The standings table does sort.
- `[Broken]` All 8 dropdowns do nothing: season-leaders stat, injury status, injury club, position, consistency, club, min. games, max. price.
- `[Broken]` Results / Next round and standings All / Home / Away only change the highlighted button. Content stays the same.
- `[Broken]` Follow stars and the header search do nothing (search is dead on every page).
- `[Missing]` "Fantazi analiza" button: reference swaps the stat columns for Raspored 5 (next five opponents as coloured chips), ODB, MIN L3, ΔL3, FPI, USG%, DIFF and two hit-rate columns, with a legend. Mock-up has no such view.
- `[Missing]` "Uloga" (role) filter: Kreator, Nosilac napada, Šuter, Igra pod košem, Pomoćni. Mock-up has "Consistency" instead.
- `[Missing]` "Sortiraj" (sort by) dropdown.
- `[Missing]` "POJMOVNIK" glossary under the table (collapsible, explains every column). Mock-up has a one-line footnote.
- `[Missing]` Standings card: reference has Tabela / Raspored tabs (Raspored is the fixture list with a round picker R10–R16) and a "Detaljna tabela" button. Mock-up has All / Home / Away instead.
- `[Wrong data]` Standings order among tied teams:
  - Reference: 2 Valencia, 3 Panathinaikos, 4 Fenerbahce, 5 Dubai, 6 Real Madrid, 7 Crvena Zvezda, 8 Barcelona, 9 Partizan, 10 Zalgiris, 11 Paris.
  - Mock-up: 2 Panathinaikos, 3 Valencia, 4 Dubai, 5 Fenerbahce, 6 Crvena Zvezda, 7 Zalgiris, 8 Real Madrid, 9 Barcelona, 10 Paris, 11 Partizan.
  - This puts Real Madrid outside the play-off line and swaps Partizan and Paris at the play-in line. The bottom is also reordered.
  - The mock-up's own club.html Standings tab has the correct order.
- `[Wrong data]` Value board: reference top is Diarra 1.67, Maledon 1.58, Jekiri 1.54, Feliz 1.53, Stevens 1.41. Mock-up leads with Rogkavopoulos 2.11 and Mantzoukas 1.74, and adds Montero 1.60 and Diop 1.57.
- `[Wrong data]` Round in numbers: reference 5th is Evan Fournier (23 PTS, 11 AST, 27). Mock-up has Aliou Diarra (13 PTS, 27).
- `[Wrong data]` Season leaders, rebounds: reference 5th is Walter Tavares (RMB) 6.9. Mock-up has Kenneth Faried (KBA) 6.9.
- `[Wrong data]` Perrin's consistency tag: reference BAL. Mock-up shows none.
- `[Missing]` Season-leaders dropdown lacks offensive rebounds and defensive rebounds.
- `[Missing]` Injury dropdown lists 3 clubs (ASV, BAR, RMB); reference lists all 20. The card shows 7 players; reference scrolls all 100.
- `[Missing]` PIR-leaders ticker has 9 names and stands still; reference has 12 and scrolls. The fixtures strip also scrolls on its own in the reference.
- `[Layout]` "Domestic leagues between rounds": reference puts it above the player table. Mock-up puts it below.
- `[Layout]` "Defence vs position": reference has an outlined pill beside the table title. Mock-up has a switch in the filter bar.
- `[Layout]` Round-preview and season-leaders cards stretch to the height of the tall injury card, leaving a large empty area.
- `[Component shape]` Initials circles instead of photos for Bruno Fernando, Begarin, Lighty, Rogkavopoulos, Mantzoukas, Diop. Reference has a photo for every player. Same on injuries, preview and match pages.
- `[Broken]` ASVEL crest is invisible in dark mode (dark logo on dark card), on every page. Reference puts dark crests on a white tile.

## player.html — close match

- `[Broken]` Trading card: clicking it does nothing. Reference flips it (see A).
- `[Missing]` Sort arrows (↕) on table headers. Sorting itself works in the mock-up.
- `[Component shape]` Shot map: reference is a wood-coloured half court at full card width. Mock-up is a narrower dark striped court.
- `[Component shape]` Club crest next to the name: reference has a white rounded tile. Mock-up shows the bare crest.
- `[Component shape]` Initials instead of photos for RJ Cole, Garrison Mathews, Jason Burnell, and for Monaco ("MC") and ALBA ("AB") crests.
- `[Broken]` "When injured" teammate dropdown does nothing (it sits under the blurred block).
- `[Translation]` "Best defender" for "Čuvar" overclaims; "Guardian" or "Stopper" is closer (see B).
- Note: "forwards" shown for a center is copied from the reference, which says "krila" too.

## preview.html — close match

- `[Component shape]` Absences: reference shows status as plain coloured text. Mock-up uses outlined capital pills.
- `[Component shape]` Difficulty badge in the table and "For players": reference is a circle. Mock-up is a rounded square.
- `[Component shape]` "For players" lists: reference shows the club crest. Mock-up shows a player photo, with initials for Tyrique Jones and Jared Rhoden.
- `[Layout]` Game rows are about 20% shorter than the reference.
- `[Translation]` "vs average" under the +29% is fine. "Arena Botevgrad, Tel Aviv" is copied from the reference as is.

## injuries.html — close match

- `[Missing]` Status filter "Van sastava" (Not in squad) and the "Ne igra sledeće kolo" (out next round) chip.
- `[Broken]` Every "source" link points to `#`.
- `[Component shape]` Status pills: reference is filled, sentence case. Mock-up is outlined capitals.
- `[Component shape]` Initials instead of photos for many players (Begarin, Hollatz, Gabriel, Reuvers, Rivero, Casarin, Klintman, Williams-Goss and more).
- `[Layout]` "What each status means" and "About this report": reference stacks them full width. Mock-up puts them side by side.
- `[Missing]` Sort arrows on headers.
- Filters, club dropdown, name search and quick views all work.

## club.html — close match

- `[Missing]` Domestic-league block on the Standings tab. Reference shows it under every tab.
- `[Component shape]` Season record: reference has three small inline chips ("2 W", "12 L", ".143 %"). Mock-up has larger stacked tiles.
- `[Layout]` Club leaders: reference has no avatars. Mock-up adds them.
- Overview, Standings and Ratings tabs all work, and the data matches.

## match.html — close match

- `[Layout]` Head to head, "Players against this opponent": reference stacks two full-width tables. Mock-up puts them side by side.
- `[Component shape]` Same tables: reference bolds PIR and has no avatars. Mock-up bolds FPT and adds avatars.
- `[Component shape]` Comparison, "Form (last 5)": reference is plain letters. Mock-up is coloured squares.
- `[Layout]` Comparison: reference keeps the right team's values near the centre label. Mock-up pushes them to the far right edge.
- `[Component shape]` Fantasy tab difficulty badge: circle in the reference, rounded square in the mock-up.
- `[Layout]` Header nav highlights "Dashboard" on this page.
- All four tabs work, and the data matches.

## Pages with no reference

They look like the same product. Light mode and 400px both render with no horizontal scroll on all 11 pages.

- `[Wrong data]` projections.html and prices.html contradict the dashboard on price:

  | Player | Dashboard | Projections / prices |
  |---|---|---|
  | Valanciunas | 16.6 | 17.4 |
  | Nunn | 14.9 | 17.8 |
  | Campazzo | 13.1 | 15.9 |
  | Punter | 13.3 | 15.2 |
  | Lessort | 15.3 | 13.4 |
  | Bryant | 17.0 | 16.2 |

- `[Wrong data]` Faried and Punter get R15 projections, and Faried is a "likely riser", though both are OUT for R15.
- `[Wrong data]` Fixtures disagree: projections has Milan R16 vs MTA and R17 at BAR; player.html has Bayern and Besiktas. Projections has Baskonia R16 at DUB; club.html has Zalgiris.
- `[Broken]` account.html says "Signed in" but the header still shows "Sign in".
- `[Broken]` Light mode: muted grey text (#8B929D on #F3F4F6) is about 2.8:1 contrast, hard to read. Most common on preview.html.
- `[Layout]` At 400px the header, nav pills and status bar fill the whole first screen (about 620px) before any content. The nav wraps to three lines.
- `[Layout]` compare, projections, prices and account: the page title sits tight under the header.

## A. Player trading card

- **What happens:** a click flips the card on its vertical axis in 3D. It takes 0.62s with an ease curve of `cubic-bezier(0.45, 0, 0.1, 1)`. A second click flips it back.
- **Element:** the card is a `<button>` with `aria-pressed`. The label changes to "Kartica igrača Moses Wright — okreni na lice" (turn to front).
- **Hover:** the card tilts slightly toward the pointer and grows about 2.5%.
- **Size and skin:** 146 × 204px, 14px corners, 12px 10px 10px padding. The back has the same orange gradient and light border as the front. No photo, crest or number.
- **Back, top to bottom, left-aligned:**
  1. "SEZONA 2026-27": 11px, bold, capitals, letter-spaced.
  2. "Moses Wright": 13px, extra bold.
  3. "Armani Olimpia Milan - United States of America": 11px, semi-bold, slightly faded; wraps to 3 lines.
  4. A 2-column grid of small translucent rounded tiles. Each has the value on top (14px extra bold) and a capital label under it.
- **Tile order:** PIR 16.6, PTS 13.4, REB 5.9, AST 1.1, MIN 23.5, GP 14.
- **Reference bug:** only the first four tiles show for Wright. The long club line pushes MIN and GP below the card edge and they are clipped. Give the rebuild room for all six.

## B. Round awards

**The site gives one definition for all of them and nothing per award.** No tooltip, no legend, no glossary entry. The only text is the footnote: "Vodeći u kolu po jednoj kategoriji, iz zapisnika." (leader of the round in one category, from the box score).

I found seven award names across 27 player pages. Tavares and Cory Joseph have no awards block. Meanings below are inferred from each player's game-by-game row.

| Award | Likely meaning | Evidence |
|---|---|---|
| MVP kola | Highest PIR of the round | Wright R13 (36), R14 (35); Vezenkov R6 (38), R12 (41); Hifi R10 (39); Valanciunas R11 (36) |
| Zapaljen ("on fire") | Most points | Wright R14 (29); Nunn R10 (33, over Hifi's 28); Bacon R6 (29); Vezenkov R12 (37); Shorts R1 (26 pts on only 20 PIR) |
| Čuvar ("guardian") | Most steals plus blocks | Wright R12 (4 stl + 1 blk), R14 (3 + 1); Diarra R5 (0 + 4); Lessort R1 (2 + 3) |
| Dirigent ("conductor") | Most assists | Bryant R8 (12); Fournier R14 (11); Shorts R2, R11 (10); Campazzo R9 (10); Jones R1 (10) |
| Skakač ("rebounder") | Most rebounds | Valanciunas R11 (20); Kabengele R12 (18), R8 (13); Faried R10 (15); Diarra R3 (14) |
| Najisplativiji ("best value") | Best return for price | Vezenkov R1 with 30 PIR while Jones had 33 that round; Diarra R14 (27 PIR at 12.1 credits). Exact formula not shown |
| Debitant kola ("debutant") | Unclear | Often the same player as the MVP (Jones R1, Bryant R2 and R3, Lessort R4, Montero R5, Walker R9). Nunn won it in R8 (26 PIR) and R10 (31 PIR) when someone else was MVP. It looks like best PIR within some subset of players; the site does not say which |

## Top 10 fixes

1. Dashboard table: make sorting and the filters work, and add the missing shooting and rebound columns.
2. Dashboard standings: fix the tie order to match the reference and the mock-up's own club page.
3. Player card: add the flip with the six-stat back.
4. Dashboard: add the "Fantasy analysis" column view, the role filter, the sort dropdown and the glossary.
5. Dashboard: wire up Results / Next round, standings tabs, season-leaders and injury dropdowns, follow stars and search.
6. Dashboard data: correct the value board, the round's fifth player, the rebounds leader and Perrin's tag.
7. Replace initials circles with photos, and put dark crests (ASVEL) on a light tile.
8. Projections and price radar: use the same prices, fixtures and injury status as the other pages.
9. Injuries: add the "Not in squad" and "Out next round" filters, and give "source" links real targets.
10. Narrow screens: collapse the nav and status bar so content appears on the first screen. Also raise muted-text contrast in light mode.
