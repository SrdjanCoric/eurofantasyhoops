// /news.xml: the news.json feed of injury status changes as RSS 2.0, built with the site. Between
// full builds it is as old as the last build; the hourly light refresh uploads only news.json.
import { sentencesText } from "@/lib/injury-note";
import { SITE_URL } from "@/lib/page-meta";
import { CHANGES_HREF, newsLookups, stripItem } from "@/lib/news-strip";
import type { SiteData } from "@/lib/site-data";

/** Where the built site serves the feed; every site page links to it. */
export const RSS_PATH = "/news.xml";
export const RSS_TITLE = "Euro Fantasy Hoops: injury status changes";
const RSS_DESCRIPTION = "Every change to a EuroLeague player's injury status, newest first, with its source.";

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const element = (tag: string, text: string) => `<${tag}>${escapeXml(text)}</${tag}>`;

/** The feed of every news.json item, newest first. RSS needs full addresses, so links carry the site's. */
export function newsRss(data: Pick<SiteData, "news" | "players" | "clubs">): string {
  const lookups = newsLookups(data, () => null);
  const items = [...data.news.items]
    .sort((a, b) => Date.parse(b.seen_at) - Date.parse(a.seen_at))
    .map((item) => {
      const shown = stripItem(item, lookups);
      // The stored name, so a player who has left players.json keeps his.
      const title = `${item.player_name} (${shown.club.code}): ${shown.to.label}${item.round === null ? "" : ` — round ${item.round}`}`;
      const description = [shown.note && sentencesText(shown.note), shown.source && `Source: ${shown.source.name}`].filter(Boolean).join(" ");
      return [
        "<item>",
        element("title", title),
        element("link", `${SITE_URL}${shown.href ?? CHANGES_HREF}`),
        description === "" ? "" : element("description", description),
        `<guid isPermaLink="false">${escapeXml(item.id)}</guid>`,
        element("pubDate", new Date(item.seen_at).toUTCString()),
        "</item>",
      ].join("");
    });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0"><channel>',
    element("title", RSS_TITLE),
    element("link", `${SITE_URL}${CHANGES_HREF}`),
    element("description", RSS_DESCRIPTION),
    ...items,
    "</channel></rss>",
    "",
  ].join("\n");
}
