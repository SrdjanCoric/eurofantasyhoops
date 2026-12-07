import { newsRss } from "@/lib/news-rss";
import { readSiteData } from "@/lib/site-data";

/** A static export renders a route handler to a file only when it is marked static. */
export const dynamic = "force-static";

/** /news.xml: the RSS feed of injury status changes, written by the build. */
export function GET(): Response {
  return new Response(newsRss(readSiteData()), { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
