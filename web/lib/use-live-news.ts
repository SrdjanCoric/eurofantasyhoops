"use client";

import { useEffect, useState } from "react";
import { NEWS_URL, newerFeed, type NewsFeed } from "@/lib/news-strip";

/**
 * The news feed a page shows: the built one, replaced by /data/news.json when that is newer (a news
 * refresh between full builds); a failed fetch keeps the built one. `now` is null in the built page
 * and the visitor's clock once loaded.
 */
export function useLiveNews(feed: NewsFeed): { shown: NewsFeed; now: number | null } {
  const [shown, setShown] = useState(feed);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    let live = true;
    fetch(NEWS_URL, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        const newer = newerFeed(value, feed.generated_at);
        if (newer && live) {
          setShown(newer);
          setNow(Date.now());
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [feed.generated_at]);

  return { shown, now };
}
