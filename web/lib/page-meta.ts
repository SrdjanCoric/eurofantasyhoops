// Each page's title, description and one true address, and the tags search engines and social
// networks read from them. Imported by the check:html build script, which Node runs directly, so
// this module imports only Node-safe modules.
import type { Metadata } from "next";
import { CET_ZONE } from "./fixtures.ts";
import { SHOW_PREDICTIONS } from "./predictions.ts";
import type { SiteData } from "./site-data.ts";

/** The site's address: a fixed constant, not a setting, because there is one site. */
export const SITE_URL = "https://eurofantasyhoops.com";
export const SITE_NAME = "Euro Fantasy Hoops";
/** The one site-wide share picture, 1200 by 630, committed in public/. */
const SHARE_IMAGE = { url: `${SITE_URL}/share.png`, width: 1200, height: 630 };

/** What a page says about itself: its title without the site name, its description and its route. */
export type PageMeta = { title: string; description: string; path: string };

const titled = (title: string) => `${title} | ${SITE_NAME}`;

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
  title: "EuroLeague Fantasy Dashboard",
  description: "Stats, form, prices and injuries for EuroLeague fantasy managers. Updated after every game.",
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

/** /player/<slug>/, or null when no player has the slug. */
export function playerMeta(data: SiteData, slug: string): PageMeta | null {
  const player = data.players.find((p) => p.slug === slug);
  const club = player && data.clubs.find((c) => c.code === player.club);
  if (!player || !club) return null;
  // A player who has left his club (players.json `left_club_on`) has no upcoming games.
  const left = player.left_club_on !== null;
  const where = left ? `left ${club.name}` : club.name;
  const about = player.position === null ? where : `${where}, ${player.position}`;
  return {
    title: `${player.name} fantasy stats, price and form`,
    description: left
      ? `${player.name} (${about}): fantasy points, price, form and game log in the EuroLeague.`
      : `${player.name} (${about}): fantasy points, price, form, game log and upcoming games in the EuroLeague.`,
    path: `/player/${player.slug}/`,
  };
}

/** /club/<code>/ for a league club code, or null when no club has it. */
export function clubMeta(data: SiteData, code: string): PageMeta | null {
  const club = data.clubs.find((c) => c.code === code);
  if (!club) return null;
  return {
    title: `${club.short_name}: EuroLeague club profile`,
    description: SHOW_PREDICTIONS
      ? `${club.name}: roster, fantasy numbers, schedule difficulty, standings and injuries.`
      : `${club.name}: roster, fantasy numbers, schedule, standings and injuries.`,
    path: `/club/${club.code.toLowerCase()}/`,
  };
}

/** "24 September 2026": the tip-off's date in Central European time. */
function matchDay(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: CET_ZONE }).format(new Date(iso));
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
  return {
    title: `Round ${round} preview: EuroLeague fantasy`,
    description: SHOW_PREDICTIONS
      ? `EuroLeague round ${round}: games, difficulty for every club, fantasy picks and absences.`
      : `EuroLeague round ${round}: games, tip-off times and absences.`,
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
