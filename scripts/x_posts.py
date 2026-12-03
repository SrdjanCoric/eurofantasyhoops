"""Recent X posts from the clubs and the news accounts that break game-day injury calls.

x.com itself cannot be read without a login, but the fxtwitter mirror serves an
account's latest ~20 posts as JSON. Clubs post the 12-man squad (or a medical
note) 30-75 minutes before tip-off; that is the last word before the game.

Run:
  .venv/bin/python scripts/x_posts.py BAR MUN        # two clubs + news accounts, last 6 hours
  .venv/bin/python scripts/x_posts.py --hours 24      # every club
"""

from __future__ import annotations

import argparse
import json
import time
import urllib.request
from datetime import datetime, timedelta, timezone

#: Club code (as in the box scores) -> official X account, checked 24 Nov 2026.
CLUBS = {
    "ASV": "LDLCASVEL",
    "BAR": "FCBbasket",
    "BAS": "Baskonia",
    "BES": "BJK_Basketbol",
    "DUB": "dubaibasket",
    "HTA": "HapoelTLVBC",
    "IST": "AnadoluEfesSK",
    "MAD": "RMBaloncesto",
    "MIL": "OlimpiaMI1936",
    "MUN": "FCBBasketball",
    "OLY": "Olympiacos_BC",
    "PAM": "valenciabasket",
    "PAN": "Paobcgr",
    "PAR": "PartizanBC",
    "PRS": "ParisBasketball",
    "RED": "kkcrvenazvezda",
    "TEL": "MaccabiTLVBC",
    "ULK": "FBBasketbol",
    "VIR": "VirtusBo",
    "ZAL": "bczalgiris",
}

#: League-wide accounts that post "X out tonight" and repost club notes.
NEWS = ["We_The_South_GR"]

URL = "https://api.fxtwitter.com/2/profile/{handle}/statuses"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"


def posts(handle: str, tries: int = 4) -> list[dict]:
    """The account's latest posts. The mirror sometimes answers empty or 404; retry."""
    for attempt in range(tries):
        try:
            req = urllib.request.Request(URL.format(handle=handle), headers={"User-Agent": UA})
            body = json.loads(urllib.request.urlopen(req, timeout=20).read())
            if body.get("results"):
                return body["results"]
        except Exception:  # noqa: BLE001 - mirror is flaky; try again
            pass
        time.sleep(2 + 2 * attempt)
    return []


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("clubs", nargs="*", help="club codes, e.g. BAR MUN; default all")
    parser.add_argument("--hours", type=float, default=6)
    args = parser.parse_args()
    handles = [CLUBS[c.upper()] for c in args.clubs] if args.clubs else list(CLUBS.values())
    since = datetime.now(timezone.utc) - timedelta(hours=args.hours)
    for handle in NEWS + handles:
        rows = posts(handle)
        print(f"== @{handle}" + ("  (mirror gave nothing)" if not rows else ""))
        for s in rows:
            at = datetime.strptime(s["created_at"], "%a %b %d %H:%M:%S %z %Y")
            if at < since:
                continue
            images = len((s.get("media") or {}).get("all", []))
            text = s["text"].replace("\n", " ")[:240]
            print(f"  {at.astimezone():%a %H:%M} | {text} | {images} img | {s['url']}")


if __name__ == "__main__":
    main()
