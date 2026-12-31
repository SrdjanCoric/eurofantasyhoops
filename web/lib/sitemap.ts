// The routes /sitemap.xml lists: the canonical address of every page the build makes, except pages
// kept out of search engines (sign-in, account, not found) and /round-preview/ while it mirrors a
// round page, and /projections/ while predictions are hidden (the page is then not built).
import { futureRounds } from "./future-rounds";
import { ABOUT, clubMeta, COMPARE, DASHBOARD, futureRoundMeta, INJURIES, matchMeta, pastRoundMeta, PRICES, PRIVACY, PROJECTIONS, playerMeta, roundMeta } from "./page-meta";
import { SHOW_PREDICTIONS } from "./predictions";
import type { SiteData } from "./site-data";

export function sitemapPaths(data: SiteData): string[] {
  return [
    DASHBOARD.path,
    roundMeta(data).path,
    INJURIES.path,
    COMPARE.path,
    ...(SHOW_PREDICTIONS ? [PROJECTIONS.path] : []),
    PRICES.path,
    ABOUT.path,
    PRIVACY.path,
    ...data.players.map((p) => playerMeta(data, p.slug)!.path),
    ...data.clubs.map((c) => clubMeta(data, c.code)!.path),
    ...data.games.map((g) => matchMeta(data, g.id)!.path),
    ...data.roundPages.rounds.flatMap((r) => pastRoundMeta(data, r.round)?.path ?? []),
    ...futureRounds(data).map((n) => futureRoundMeta(data, n)!.path),
  ];
}
