// Each page's title, description and one true address, and the tags search engines and social
// networks read from them. Imported by the check:html build script, which Node runs directly, so
// this module imports only Node-safe modules.
import type { Metadata } from "next";
import { CET_ZONE } from "./fixtures.ts";
import { ordinal } from "./ordinal.ts";
import { SHOW_PREDICTIONS } from "./predictions.ts";
import type { InjuryStatus, SiteData } from "./site-data.ts";
import { t } from "./text.ts";

/** The site's address: a fixed constant, not a setting, because there is one site. */
export const SITE_URL = "https://eurofantasyhoops.com";
export const SITE_NAME = "Euro Fantasy Hoops";
/** The one site-wide share picture, 1200 by 630, committed in public/. */
const SHARE_IMAGE = { url: `${SITE_URL}/share.png`, width: 1200, height: 630 };

/** What a page says about itself: its title without the site name, its description and its route. */
export type PageMeta = { title: string; description: string; path: string };

const titled = (title: string) => t("meta.titled", { title, site: SITE_NAME });

/** Title, description, canonical address and the seven social-share tags of one page. */
export function pageMetadata({ title, description, path }: PageMeta): Metadata {
  const full = titled(title);
  const url = `${SITE_URL}${path}`;
  return {
    title: full,
    description,
    alternates: { canonical: url },
    openGraph: { title: full, description, url, type: "website", siteName: SITE_NAME, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image" },
  };
}

/** The not-found page: a title and a "do not index" tag, nothing for sharing. */
export const NOT_FOUND_METADATA: Metadata = { title: titled("Page not found"), robots: { index: false } };

/** The owner's Team Card Maker under /admin/: a title and a "do not index" tag, nothing for sharing. */
export const TEAM_CARD_METADATA: Metadata = { title: titled("Team Card Maker"), robots: { index: false } };

export const DASHBOARD: PageMeta = {
  title: t("dashboard.title"),
  description: t("dashboard.description"),
  path: "/",
};
export const INJURIES: PageMeta = {
  title: "EuroLeague injury report",
  description: "Who is out, doubtful or back for every EuroLeague club, with sources.",
  path: "/injuries/",
};
export const COMPARE: PageMeta = {
  title: "Player Comparison",
  description: "Compare EuroLeague players side by side on fantasy points, price and form.",
  path: "/compare/",
};
export const PROJECTIONS: PageMeta = {
  title: "Expected Points",
  description: "Expected fantasy points for the next three EuroLeague rounds.",
  path: "/projections/",
};
export const PRICES: PageMeta = {
  title: "Price Radar",
  description: SHOW_PREDICTIONS
    ? "Which EuroLeague fantasy prices are likely to rise or fall after the round."
    : "EuroLeague fantasy prices now, their real changes this season, and the score each player needs to hold his price.",
  path: "/prices/",
};
export const ABOUT: PageMeta = {
  title: "About the numbers",
  description: "Where the numbers on Euro Fantasy Hoops come from and how our own ratings are worked out, in plain English.",
  path: "/about/",
};
export const PRIVACY: PageMeta = {
  title: "Privacy",
  description: "What Euro Fantasy Hoops stores about you, where it is kept and how to delete it.",
  path: "/privacy/",
};

export const LOGIN: PageMeta = {
  title: "Sign In",
  description: "Sign in to Euro Fantasy Hoops with Google or a link sent to your email. Free account, no password.",
  path: "/login/",
};

export const ACCOUNT: PageMeta = {
  title: "Your Account",
  description: "Your Euro Fantasy Hoops account: sign-in details, followed players, theme, signing out and deleting the account.",
  path: "/account/",
};

/** The statuses a player's description names, as the player tables tag them; the others name none. */
const STATUS_WORDS: Partial<Record<InjuryStatus, string>> = {
  out: t("injury.out"),
  doubtful: t("injury.doubtful"),
  gtd: t("injury.gtd"),
  unknown: t("injury.unknown"),
};

/** /player/<slug>/, or null when no player has the slug. The description states his current facts in one line. */
export function playerMeta(data: SiteData, slug: string): PageMeta | null {
  const player = data.players.find((p) => p.slug === slug);
  const club = player && data.clubs.find((c) => c.code === player.club);
  if (!player || !club) return null;
  const where = player.left_club_on !== null ? `left ${club.name}` : club.name;
  const about = player.position === null ? where : `${where}, ${player.position}`;
  const entry = data.injuries.entries.find((e) => e.player_code === player.code);
  const word = entry && STATUS_WORDS[entry.status];
  const status = word ? ` — ${word}${entry.injury_type === null ? "" : ` (${entry.injury_type.toLowerCase()})`}` : "";
  const average = data.allPlayers.players.find((r) => r.code === player.code)?.fantasy_points ?? null;
  const numbers = [
    player.credits === null ? null : `${player.credits.toFixed(1)} credits`,
    average === null ? null : `${average.toFixed(1)} fantasy pts per game`,
  ].filter((part) => part !== null);
  const facts = numbers.length > 0 ? ` ${numbers.join(", ")}.` : "";
  return {
    title: `${player.name} fantasy stats, price and form`,
    description: `${player.name} (${about})${status}.${facts} EuroLeague fantasy stats.`,
    path: `/player/${player.slug}/`,
  };
}

/** /club/<code>/ for a league club code, or null when no club has it. */
export function clubMeta(data: SiteData, code: string): PageMeta | null {
  const club = data.clubs.find((c) => c.code === code);
  if (!club) return null;
  const page = data.clubPages.clubs[club.code];
  const title = `${club.short_name}: EuroLeague club profile`;
  const path = `/club/${club.code.toLowerCase()}/`;
  if (page && page.place !== null) {
    const { wins, losses } = page.record;
    const record = `${wins} ${wins === 1 ? "win" : "wins"} and ${losses} ${losses === 1 ? "loss" : "losses"}`;
    return {
      title,
      description: `${club.name}: ${ordinal(page.place)} in the EuroLeague standings, ${record}. Roster, fantasy numbers, schedule and injuries.`,
      path,
    };
  }
  return {
    title,
    description: SHOW_PREDICTIONS
      ? `${club.name}: roster, fantasy numbers, schedule difficulty, standings and injuries.`
      : `${club.name}: roster, fantasy numbers, schedule, standings and injuries.`,
    path,
  };
}

/** "24 September 2026": the day of a UTC time (or of a plain YYYY-MM-DD day) in Central European time. */
function matchDay(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: CET_ZONE }).format(new Date(iso));
}

/** "10 December 2026", "10–11 December 2026" or "30 December 2026 – 2 January 2027": the days from the first to the last time. */
function dayRange(times: string[]): string {
  const sorted = [...times].sort();
  const first = matchDay(sorted[0]);
  const last = matchDay(sorted[sorted.length - 1]);
  if (first === last) return first;
  const [day, ...monthYear] = first.split(" ");
  return monthYear.join(" ") === last.split(" ").slice(1).join(" ") ? `${day}–${last}` : `${first} – ${last}`;
}

/** The injury report, naming the next round and the day of the latest injury news when the data has them. */
export function injuriesMeta(data: SiteData): PageMeta {
  const round = data.status.next_round;
  const updated = data.injuries.updated_at;
  const before = round === null ? "" : ` before round ${round}`;
  return {
    title: round === null ? INJURIES.title : `${INJURIES.title} for round ${round}`,
    description: `Who is out, doubtful or back for every EuroLeague club${before}, with sources.${updated === null ? "" : ` Updated ${matchDay(updated)}.`}`,
    path: INJURIES.path,
  };
}

/** /match/<id>/, or null when no game has the id. A game with no date yet leaves the date out. */
export function matchMeta(data: SiteData, id: string): PageMeta | null {
  const game = data.games.find((g) => g.id === id);
  const home = game && data.clubs.find((c) => c.code === game.home);
  const away = game && data.clubs.find((c) => c.code === game.away);
  if (!game || !home || !away) return null;
  const clubs = `${home.short_name} v ${away.short_name}`;
  const when = game.date === null ? "" : `, ${matchDay(game.date)}`;
  return {
    title: `${clubs}: Round ${game.round}`,
    description: `${clubs}, EuroLeague round ${game.round}${when}: line-ups, injuries, head to head and fantasy picks.`,
    path: `/match/${game.id}/`,
  };
}

/** The round preview, as /round-preview/ and /round/<n>/ both show it; its own address while no round is scheduled. */
export function roundMeta(data: SiteData): PageMeta {
  const { round } = data.roundPreview;
  if (round === null) {
    return {
      title: "Round preview",
      description: SHOW_PREDICTIONS
        ? "The next EuroLeague round's games, difficulty and fantasy picks, once a round is scheduled."
        : "The next EuroLeague round's games, tip-off times and absences, once a round is scheduled.",
      path: "/round-preview/",
    };
  }
  const times = data.roundPreview.games.map((g) => g.date).filter((d) => d !== null);
  const when = times.length === 0 ? "" : `, ${dayRange(times)}`;
  return {
    title: `Round ${round} preview: EuroLeague fantasy`,
    description: SHOW_PREDICTIONS
      ? `EuroLeague round ${round}${when}: games, difficulty for every club, fantasy picks and absences.`
      : `EuroLeague round ${round}${when}: games, tip-off times and absences.`,
    path: `/round/${round}/`,
  };
}

/** /round/<n>/ for a finished round other than the preview round, or null for any other round. */
export function pastRoundMeta(data: SiteData, round: number): PageMeta | null {
  if (round === data.roundPreview.round || !data.roundPages.rounds.some((r) => r.round === round)) return null;
  return {
    title: `Round ${round} results: EuroLeague fantasy`,
    description: `EuroLeague round ${round} results: every final score, the top fantasy scorers, the round awards and fantasy points per credit.`,
    path: `/round/${round}/`,
  };
}
