"""Static configuration: competition codes, endpoints and tuning constants."""

from __future__ import annotations

import os
from pathlib import Path

COMPETITION = "E"  # E = EuroLeague, U = EuroCup

#: Season currently being projected. Seasons are coded ``<competition><start year>``.
CURRENT_SEASON = "E2026"
#: Season used as the statistical baseline until the current one has enough games.
BASELINE_SEASON = "E2025"

API_BASE = "https://api-live.euroleague.net"
LIVE_BASE = "https://live.euroleague.net/api"

BASKETNEWS_INJURY_URL = (
    "https://basketnews.com/news-212393-euroleague-injury-report-updated.html"
)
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
