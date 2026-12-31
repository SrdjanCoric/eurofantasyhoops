// /llms.txt: a short plain-text guide for AI tools, in the llmstxt.org layout (a title, a one-line
// summary, then sections of links), written from the site data at build time.
import { ABOUT, COMPARE, DASHBOARD, INJURIES, PRICES, roundMeta, SITE_NAME, SITE_URL } from "./page-meta.ts";
import { RSS_PATH } from "./news-rss.ts";
import type { SiteData } from "./site-data.ts";

/** "5 December 2026, 08:00 UTC". */
function updated(iso: string): string {
  const at = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(at);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }).format(at);
  return `${day}, ${time} UTC`;
}

export function llmsTxt(data: SiteData): string {
  const url = (path: string) => `${SITE_URL}${path}`;
  const round = roundMeta(data);
  const roundName = data.roundPreview.round === null ? "Round preview" : `Round ${data.roundPreview.round} preview`;
  const player = data.players[0];
  const clubPath = (code: string) => `/club/${code.toLowerCase()}/`;
  const example = player ? `, e.g. [${player.name}](${url(`/player/${player.slug}/`)})` : "";
  return [
    `# ${SITE_NAME}`,
    "",
    `> Free EuroLeague fantasy basketball stats for the ${data.meta.season_label} season: injuries, prices, form and games for every player and club. Only measured numbers, no predictions.`,
    "",
    `Data last updated: ${updated(data.meta.generated_at)}. Updated after every game.`,
    "",
    "## Main pages",
    "",
    `- [Dashboard](${url(DASHBOARD.path)}): the standings, the value board (fantasy points per credit), the season leaders, rising minutes and the latest injury news.`,
    `- [Injury report](${url(INJURIES.path)}): who is out, doubtful or a game-time decision at every club, when each is expected back, and the source of each entry.`,
    `- [Price radar](${url(PRICES.path)}): every player's fantasy price in credits, its real changes this season, and his break-even: the score he needs to hold his price.`,
    `- [${roundName}](${url(round.path)}): the next round's games, tip-off times and absences.`,
    `- [Player comparison](${url(COMPARE.path)}): two or more players side by side on fantasy points, price and form.`,
    `- [About the numbers](${url(ABOUT.path)}): where the numbers come from and how the site's own ratings are worked out.`,
    `- [Injury news feed](${url(RSS_PATH)}): every injury status change, as RSS.`,
    "",
    "## Player, club, match and round pages",
    "",
    `- ${url("/player/<slug>/")}: one player's fantasy points, price, form, game log and injury status${example}.`,
    `- ${url("/club/<code>/")}: one club's roster, fantasy numbers, schedule, standings and injuries; every club is listed below.`,
    `- ${url("/match/<id>/")}: one game's line-ups, injuries, head to head and box score.`,
    `- ${url("/round/<n>/")}: a finished round's results, top fantasy scorers and awards, the next round's preview, or a later round's games.`,
    "",
    "## Clubs",
    "",
    ...data.clubs.map((club) => `- [${club.name}](${url(clubPath(club.code))})`),
    "",
    "## Where the numbers come from",
    "",
    "- Games, box scores, players and clubs: the EuroLeague's public data feed.",
    "- Fantasy prices, fantasy points and ownership: the EuroLeague Fantasy Challenge.",
    "- Injury news: the sources each injury entry links to.",
    "",
  ].join("\n");
}
