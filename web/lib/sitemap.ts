// The routes /sitemap.xml lists: the canonical address of every page the build makes, except pages
// kept out of search engines (sign-in, account, not found) and /round-preview/ while it mirrors a
// round page.
import { ABOUT, clubMeta, COMPARE, DASHBOARD, INJURIES, matchMeta, PRICES, PRIVACY, PROJECTIONS, playerMeta, roundMeta } from "./page-meta";
import type { SiteData } from "./site-data";

export function sitemapPaths(data: SiteData): string[] {
  return [
    DASHBOARD.path,
    roundMeta(data).path,
    INJURIES.path,
    COMPARE.path,
    PROJECTIONS.path,
    PRICES.path,
    ABOUT.path,
    PRIVACY.path,
    ...data.players.map((p) => playerMeta(data, p.slug)!.path),
    ...data.clubs.map((c) => clubMeta(data, c.code)!.path),
    ...data.games.map((g) => matchMeta(data, g.id)!.path),
  ];
}
