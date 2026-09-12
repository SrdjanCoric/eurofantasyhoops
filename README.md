# EuroLeague Fantasy Analyzer

Pulls every EuroLeague club, roster, fixture and statistic, joins it to a daily
injury report and preseason results, and projects a fantasy score (PIR) for each
player in the next round — with the reasoning shown.

```
elfantasy project --explain
elfantasy player "Kendrick Nunn"
elfantasy injuries --team PAN
```

## Where the data comes from

| Data | Source | Notes |
| --- | --- | --- |
| Clubs, rosters, schedule | `api-live.euroleague.net/v2` | Official, public, no API key |
| Player statistics | `api-live.euroleague.net/v3` | Season totals, divided per game here |
| Injuries | BasketNews injury report | All 20 clubs, updated daily, scraped |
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

### Known gap: preseason minutes

Per-player preseason minutes are **not obtainable**. The official API has no
preseason phase at all, and BasketNews — the only source with complete
preseason coverage — publishes its box scores as **JPEG images**. SofaScore and
Proballers block automated access; Flashscore requires signed requests.

So preseason contributes team-level information only: results, win rate and a
small tilt on win probability. The per-player baseline comes from last
completed season until the new one has enough games, at which point the
analyser switches over on its own. `PreseasonGame` is the seam where a
per-player source would plug in if one appears.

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
| `elfantasy injuries [--team X]` | Injury report, joined to rosters |
| `elfantasy preseason` | Preseason records and form |
| `elfantasy schedule [--limit N] [--team X]` | Fixtures with win probability |
| `elfantasy project [--round N] [--team X] [--top N] [--explain]` | Projected PIR rankings |
| `elfantasy player NAME` | One player's baseline, status and next fixture |

Global flags: `--season E2026`, `--no-cache`, `-v`.

## Install

```sh
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/pytest
```

Responses are cached on disk for six hours (`ELFANTASY_CACHE`,
`ELFANTASY_CACHE_TTL`); a stale entry is served if a source is down.

## Layout

```
src/elfantasy/
  api.py       official EuroLeague API client
  scrape.py    BasketNews injury and preseason parsers
  names.py     matching player names across sources
  ratings.py   Elo and win probability
  fantasy.py   PIR projection model
  analyze.py   assembles everything into one league state
  cli.py       command line interface
```

Tests cover the parsers, the name matching, the rating maths and the projection
model against fixtures — no network access required.
