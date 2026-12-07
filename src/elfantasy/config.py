"""Static configuration: competition codes, endpoints and tuning constants."""

from __future__ import annotations

import os
from pathlib import Path

COMPETITION = "E"  # E = EuroLeague, U = EuroCup

#: Season currently being projected. Seasons are coded ``<competition><start year>``.
CURRENT_SEASON = "E2026"
#: Season used as the statistical baseline until the current one has enough games.
BASELINE_SEASON = "E2025"
#: Oldest season of a player's career on the site. Every season from it up to the one before
#: the current season is an "earlier season", loaded only on request (``earlier_seasons``).
FIRST_CAREER_SEASON = "E2023"

API_BASE = "https://api-live.euroleague.net"
LIVE_BASE = "https://live.euroleague.net/api"

BASKETNEWS_INJURY_URL = (
    "https://basketnews.com/news-212393-euroleague-injury-report-updated.html"
)
#: Basketballsphere's EuroLeague injury table: read once per build, and the link the site gives for it.
BASKETBALLSPHERE_INJURY_URL = "https://basketballsphere.com/en/injuries/euroleague/"
#: The official EuroLeague Fantasy Challenge home page: the link the site gives for the game's flags.
FANTASY_GAME_URL = "https://euroleaguefantasy.euroleaguebasketball.net/"
BASKETNEWS_PRESEASON_URL = (
    "https://basketnews.com/news-253911-euroleague-preseason-schedule-scores-stats.html"
)

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
)

CACHE_DIR = Path(os.environ.get("ELFANTASY_CACHE", Path.home() / ".cache" / "elfantasy"))
#: Default cache lifetime in seconds. Rosters and schedules move slowly; the CLI
#: exposes ``--no-cache`` for the cases where they do not.
CACHE_TTL = int(os.environ.get("ELFANTASY_CACHE_TTL", 6 * 3600))

REQUEST_TIMEOUT = 30
MAX_RETRIES = 3
#: Seconds to wait before each new try when a site answers "429 Too Many Requests" without saying
#: how long to wait. The league feed's limit lasts far longer than an ordinary retry's 1 s and 2 s.
RATE_LIMIT_BACKOFF = (15, 30, 60)
#: The longest wait a site's own ``Retry-After`` may ask for.
MAX_RETRY_AFTER = 120
#: The least time, in seconds, between two requests to the same site. Only real requests wait:
#: a read served from the cache asks nothing, so a warm-cache run is as fast as ever.
REQUEST_SPACING = float(os.environ.get("ELFANTASY_REQUEST_SPACING", 0.25))

# --- Win probability -------------------------------------------------------
ELO_START = 1500.0
ELO_K = 20.0
#: Points of Elo awarded to the home side. ~100 matches the historical EuroLeague
#: home win rate of roughly 60%.
ELO_HOME_ADVANTAGE = 100.0
#: Fraction of a team's Elo carried into the next season.
ELO_SEASON_CARRYOVER = 0.75

# --- Minutes projection ----------------------------------------------------
#: A player needs at least this many baseline games before their per-game
#: minutes are treated as a stable rotation signal.
MIN_GAMES_FOR_STABLE_MINUTES = 10
#: Minutes assumed for a player with no EuroLeague baseline at all.
UNKNOWN_PLAYER_MINUTES = 12.0

# --- Blending the current season in ---------------------------------------
#: How many games last season's minutes count for against this season's. At 2,
#: one round played carries a third of the weight and five carry over 70%.
MINUTES_PRIOR_GAMES = 2.0
#: Minutes of last season's PIR rate held against this season's. A rate is
#: noisier than a role, so it takes longer to move: one 25-minute game is ~20%.
RATE_PRIOR_MINUTES = 100.0
#: The same two priors for a player with no EuroLeague history, whose starting
#: guess is only a league-average assumption.
WEAK_PRIOR_GAMES = 0.5
WEAK_RATE_PRIOR_MINUTES = 20.0

# --- Win probability in the projection ------------------------------------
#: PIR multiplier per unit of win probability above even odds. At 0.3 a 75%
#: favourite is scaled by 1.075 and a 25% underdog by 0.925. In Round 1 of
#: 2026-27 players on the winning side averaged 11.2 PIR against 8.7 for the
#: losing side (15+ minutes), but replaying that round with the pre-game chance
#: only nudged the best picks up and barely moved the average error, so the
#: weight stays modest until more rounds confirm it.
WIN_PIR_WEIGHT = 0.3

#: This-season-only model. Recent games count more: each older game weighs
#: this much of the one after it. Tested on 2025-26: 0.7 beat equal weights
#: and beat the last game alone.
RECENT_DECAY = 0.7
#: Imaginary minutes at this season's position average added to a player's
#: own PIR per minute, so a two-game hot streak is not taken as skill.
SEASON_RATE_PRIOR_MINUTES = 30.0
#: The same pull, but toward the player's own rate last season when he has
#: one. Replaying 2025-26 round by round, 150 minutes of last season beat the
#: position average through about round 20 (better top-30 picks, 15-13 rounds)
#: and was neutral after.
SEASON_RATE_LAST_PRIOR_MINUTES = 150.0
#: Minutes of the position average that last season's rate is itself pulled
#: toward, so a 40-minute cameo last season does not set the bar.
LAST_RATE_PRIOR_MINUTES = 100.0

#: Chance a player dresses, by (games dressed, games counted) over his club's
#: last five games — games missed through a reported injury are not counted.
#: Measured on 2025-26; the share of all games dressed overrated players who
#: had just been left out (the model said ~96%, they dressed 13-66%).
DRESS_CHANCE = {
    (5, 5): 0.93, (4, 5): 0.82, (3, 5): 0.75,
    (4, 4): 0.93, (3, 4): 0.67,
    (3, 3): 0.82, (2, 3): 0.78,
    (2, 2): 0.77,
    (1, 1): 0.73,
}
DRESS_CHANCE_DEFAULT = 0.91
DRESS_CHANCE_GAMES = 5

#: Game points per projected PIR by the side's chance of winning, measured on
#: 2025-26 (scripts/backtest_context.py): about 0.95 for a heavy underdog up
#: to 1.15 for a heavy favourite, win bonus included. Home court is inside
#: the win chance, so it is not counted again.
WIN_POINTS_BASE = 0.913
WIN_POINTS_SLOPE = 0.272
#: Extra minutes for each available player at a position when a regular there
#: (15+ recent minutes, in the squad last game) is newly ruled out. Measured
#: +2.04 +/- 0.21 on 2025-26.
TEAMMATE_OUT_MINUTES = 2.0
TEAMMATE_OUT_REGULAR = 15.0
