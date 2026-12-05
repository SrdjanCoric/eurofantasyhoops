# Site data files

`elfantasy site-data --out <dir>` writes the JSON files the public site is built from. Each file
has a schema in this folder that fixes its shape. The command checks every file against its schema
before it writes anything, and the site checks what it reads against the same schemas. A mismatch
on either side stops the build.

| File | Holds | Schema |
| --- | --- | --- |
| `meta.json` | the season and when the data was built | `meta.schema.json` |
| `clubs.json` | every club of the season | `clubs.schema.json` |
| `players.json` | every player, with identity | `players.schema.json` |
| `games.json` | every game of the season, played or not | `games.schema.json` |
| `status.json` | the latest and next round with their games, Avg PIR and the PIR leaders | `status.schema.json` |
| `standings.json` | the league table after the latest round: overall, home and away | `standings.schema.json` |
| `round-cards.json` | player of the round, the round's top five and surprise, and the highest PIR per game this season | `round-cards.schema.json` |
| `round-awards.json` | the six round awards (MVP of the round, On fire, Guardian, Conductor, Rebounder, Best value) of every finished round: each award's winners and winning value | `round-awards.schema.json` |
| `leaders.json` | the season leaders card: the top five per game for each of its ten statistics | `leaders.schema.json` |
| `value-board.json` | the value board: the twelve players with the most fantasy points per credit | `value-board.schema.json` |
| `injuries.json` | the injury list: one entry per listed player, and a report row per source | `injuries.schema.json` |
| `injury-page.json` | the injury page: for each player on the injury list, his list, position, price, season PIR, Return, Misses and next game | `injury-page.schema.json` |
| `all-players.json` | the all-players table: one row per player who has played this season, with his season numbers | `all-players.schema.json` |
| `difficulty.json` | how hard each club's unplayed games are: team difficulty with win chance and margin, and per-position difficulty | `difficulty.schema.json` |
| `player-difficulty.json` | how hard each player's next five games are for him: level, per cent and fantasy points against his average | `player-difficulty.schema.json` |
| `round-preview.json` | the round preview page: the next round's games with tip-off, arena and city, each playing club's opponent, difficulty, win chance and expected margin, the key games, and each playing club's absences | `round-preview.schema.json` |
| `round-picks.json` | the round preview page's three pick lists (best player difficulty, softest defence vs position, value for credits), apart from the public round data so they can be locked | `round-picks.schema.json` |
| `defence-vs-position.json` | fantasy points each club gives up per game to guards, forwards and centers, with each club's rank | `defence-vs-position.schema.json` |
| `club-pages.json` | each club page's header band and tabs, by club code: city, website, arena and capacity, head coaches, record, place in the table and season point difference, the next six games with their team difficulty, the last ten results, the four club leaders, the club's injury entries with the round each applies to, and the roster rows with per-game averages | `club-pages.schema.json` |
| `matches.json` | each match page's facts beyond `games.json`, by game id: state (final or scheduled), round or phase label, hour-confirmed flag, arena and referees, a final game's points per period for each club (null when they do not add up to the final score) and its overtime flag, and per side the form before tip-off, team difficulty, whole-percent win chance, expected margin and, on the club's next game, its absences with the round each applies to; and the injury list's `updated_at` | `matches.schema.json` |
| `match-clubs.json` | the match page's Comparison and Fantasy tabs, once per club by club code: home and away records with each one's rank by share won, the last five results as letters, the fantasy points a regular player of each position scores against the club (the `conceded` number of `difficulty.json`) with its rank both ways, and the Fantasy rows (current-roster players who have played or have a price: price, fantasy points over the last five games and the season, injury status) in their first order | `match-clubs.schema.json` |
| `head-to-head.json` | the match page's Head to head tab, once per pair of this season's clubs keyed `<code>-<code>` in alphabetical order: the first and last loaded season, the number of played meetings in the loaded seasons, per club its wins, average points and average margin and the players on its current roster who have played against the other club (games, PIR and fantasy points per game), and the meetings newest first with season, date, round, phase, stage, home, away and scores | `head-to-head.schema.json` |
| `domestic.json` | what EuroLeague clubs did in their national league: the leagues read (code and name), per club by club code its league code or null when not covered, its gap between EuroLeague games (next round, from two hours after its latest played tip-off to its next tip-off) or null, and its domestic games read oldest first (matchday, UTC tip-off, opponent as the league prints it, home flag, both scores, whether in the gap, one whole-number line per roster player who played, and the codes of roster players whose line was dropped as ambiguous); and per roster player with a domestic game played, by code, his games and one-decimal averages of minutes, points, rebounds, assists and PIR, with his minutes per EuroLeague game | `domestic.schema.json` |
| `team-ratings.json` | offence, defence, net and pace for every club, unrounded, with each one's rank among the clubs | `team-ratings.schema.json` |
| `team-advanced.json` | per-possession and share numbers for every club and its opponents (ratings, eFG%, turnover and rebound shares, fouls, free-throw rates), unrounded, with each one's rank among the clubs | `team-advanced.schema.json` |
| `member/compare.json` | the player comparison page, apart from the public files so it can be locked: the number of ranked players, and per all-players row by code his name parts, height and weight, his all-players season values, his club's next game with his own difficulty, his fantasy points in each of the last 12 rounds with a played game, and seven league percentiles against every ranked player | `member/compare.schema.json` |
| `member/prices.json` | the expected next price change, apart from the public price files so it can be locked: the season, round N, the price list's date and round and whether it is for round N, the price rule fitted on this build (slope, k, played moves used, exact share, first and last round) or why it is not available (`too_few_moves`, `poor_fit`), and per priced player by code his fantasy id, credits, Out flag, projected fantasy points for round N, expected change (rounded and raw) and break-even score, or the flag that any score keeps his price at 4.0, his change since his first priced round and since the last round, his average fantasy points over his last four games and whether he played in one of his club's last two games; the likely risers and fallers (at most five each) and the featured player with his price series | `member/prices.schema.json` |
| `member/projections.json` | projected fantasy points for the next three rounds, apart from the public files so they can be locked: the season, the rounds covered (N, the round of the next unplayed game, and the two after it where the schedule has them), and per rostered player by code his status for round N, his mean fantasy points and minutes over his last five games, the total and count of rounds with a number, and per round the opponent, home flag, his difficulty level, projected points and minutes, or the reason there is no number (`out`, `unknown`, `no_game`, `played`) | `member/projections.schema.json` |
| `member/shots/<slug>.json` | one file per player in `players.json`, apart from the public player files so it can be locked: every field-goal attempt he took this season for any club, as the league's scoring events record it (free throws never): each attempt with a court position (`x`, `y` in whole centimetres from the centre of the basket, made, three), how many had no position, his made field goals by situation (half court, fast break, second chance, off turnovers) with baskets and points, and his shot choice by zone: total and placed attempts, overall points per shot, and per zone (at the rim, paint, mid-range, long two, three) his attempts, makes, share, made percent, points per shot, the league's points per shot, whether he is above, below or level with it, and two league percentiles (how often, payoff) against players with 20 or more attempts there | `member/shots.schema.json` |
| `member/onoff/<slug>.json` | one file per player in `players.json`, apart from the public player files so it can be locked: his numbers per 40 minutes with and without each teammate on the court, from the play-by-play of the games he played for his current club: the games used and left out, one row per teammate with 40 or more minutes on each side (whole minutes together and without, points, rebounds, assists and PIR per 40 on each side, and the PIR change) in the reader's order, and every other player on his club's current roster with the club's played games he missed | `member/onoff.schema.json` |
| `players/<slug>.json` | one file per player in `players.json`, as named blocks for his page: `profile` (header band and trading card: name parts, age, height, weight, country, games, season averages and price), `fantasy_points` (fantasy points KPIs and the last 12 played or missed games), `price` (price KPIs and the last 12 rounds of his price history), `games` (each game played, newest first), `minutes_trend` (minutes, starts and plus-minus), `consistency` (captain score and the spread of his PIR), `shooting` (six shooting numbers from season totals), `splits` (home, away, wins and losses), `role_profile` (seven profile percentiles against all ranked players, and the role chips), `stat_percentiles` (fifteen statistics with his percentile and grade against ranked players at his position), `records` (double-doubles, single-game highs and the form table of season against last 5), `averages` (sixteen per-game averages and season shooting numbers), `trend` (every game played or missed this season with nine numbers each), `career` (one row per season and club from the first career season on, with totals and career averages) and `opponents` (one row per club he has played in those seasons, the next opponent marked) | `player.schema.json` |
| `box-scores/<game id>.json` | one file per final game (`box-scores/E2026-141.json`): per club, every player with minutes above zero (player code, starter flag, seconds played, points, two-point, three-point and free-throw makes and attempts, rebounds, assists, steals, turnovers, blocks, PIR and fantasy points) in the page's first order, and the "Team" sums of those rows; a club's players and sums are null when no box score has been read for it yet | `box-score.schema.json` |

## Rules for every file, now and later

1. **One file per concern.** A file is named for what it holds. Its top level is always an object,
   never a bare list, so fields can be added.
2. **One schema per file**, with the same base name, in this folder, written as JSON Schema draft
   2020-12. The schemas are the only description of the shape. The Python command checks what it
   writes against them, and the site checks what it reads against the same files.
3. **Strict.** A schema allows no field it does not list and requires every field it lists. A value
   that can be missing is written as `null`, and the schema says so. A missing value is never left
   out, and never written as 0 or as empty text.
   An object keyed by codes (the clubs of `difficulty.json`) lists no fields: its keys are
   checked by `propertyNames` and every value by one schema.
4. **Adding data.** A task that shows a new number adds the field to the export, to the schema and
   to the page component in the same task. A new concern gets a new file and a new schema.
5. **References.** Players are referred to by league `code`, clubs by league `code`, and games by
   `id`. Other files carry these codes, not copies of names.
6. **Shared files first; per-player files only when size requires it.** A task may add
   `players/<slug>.json` (one schema, `player.schema.json`, for all of them) only for data used on
   that one player's page that would push a shared file past about 1 MB. Data that lists or tables
   need stays in shared files. Box scores follow the same rule per game: `box-scores/<game id>.json`,
   one schema (`box-score.schema.json`) for all of them.
7. **Stable output.** Lists are in a stated order, object keys are written in a fixed order, times
   are UTC ending in `Z`, and text is UTF-8 with real characters (not `\u` escapes). Two runs on the
   same inputs differ only in `meta.json` `generated_at`.
8. **Nothing private.** The files hold only what the public site may show. The user's own fantasy
   squads and the fantasy-game token never appear in them.
