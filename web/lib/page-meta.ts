// Each page's title, description and one true address, and the tags search engines and social
// networks read from them. Imported by the check:html build script, which Node runs directly, so
// this module imports only Node-safe modules.
import { futureRounds } from "./future-rounds.ts";
import { LOCALE, localPath, SITE_LANG, SITE_LANGS, type Lang } from "./language.ts";
import type { Metadata } from "next";
import { CET_ZONE } from "./fixtures.ts";
import { decimalText, longDateText, ordinalText } from "./format-language.ts";
import { translatedPhrase } from "./injury-phrases-sr.ts";
import { SHOW_PREDICTIONS } from "./predictions.ts";
import type { InjuryEntry, InjuryStatus, SiteData } from "./site-data.ts";
import { t } from "./text.ts";
import { clubInSentence } from "./club-in-sentence.ts";

/** The site's address: a fixed constant, not a setting, because there is one site. */
export const SITE_URL = "https://eurofantasyhoops.com";
export const SITE_NAME = "Euro Fantasy Hoops";
/** The longest description search engines show whole; the build's HTML check fails a longer one. */
export const MAX_DESCRIPTION = 160;
/** The one site-wide share picture, 1200 by 630, committed in public/. */
const SHARE_IMAGE = { url: `${SITE_URL}/share.png`, width: 1200, height: 630 };

/** What a page says about itself: its title without the site name, its description and its route. */
export type PageMeta = { title: string; description: string; path: string };

const titled = (title: string) => t("meta.titled", { title, site: SITE_NAME });

/** The full address of a site path ("/injuries/") in `lang`, by default this build's language. */
export const pageUrl = (path: string, lang: Lang = SITE_LANG) => `${SITE_URL}${localPath(path, lang)}`;

/** The same page in every finished language, and English as the choice for any other language. */
export function languageAlternates(path: string): Record<string, string> {
  return { ...Object.fromEntries(SITE_LANGS.map((lang) => [lang, pageUrl(path, lang)])), "x-default": pageUrl(path, "en") };
}

/**
 * Title, description, canonical address, the address of the page in every other language and the
 * seven social-share tags of one page. `path` is the page's path in English; each language's page
 * lives at its own prefix.
 */
export function pageMetadata({ title, description, path }: PageMeta): Metadata {
  const full = titled(title);
  const url = pageUrl(path);
  return {
    title: full,
    description,
    alternates: { canonical: url, languages: languageAlternates(path) },
    openGraph: { title: full, description, url, type: "website", siteName: SITE_NAME, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image" },
  };
}

/** The not-found page: a title and a "do not index" tag, nothing for sharing. */
export const NOT_FOUND_METADATA: Metadata = { title: titled(t("notFound.title")), robots: { index: false } };

/** The owner's Team Card Maker under /admin/: a title and a "do not index" tag, nothing for sharing. */
export const TEAM_CARD_METADATA: Metadata = { title: titled("Team Card Maker"), robots: { index: false } };

export const DASHBOARD: PageMeta = {
  title: t("dashboard.title"),
  description: t("dashboard.description"),
  path: "/",
};
export const INJURIES: PageMeta = {
  title: t("meta.injuries.title"),
  description: t("meta.injuries.description"),
  path: "/injuries/",
};
export const COMPARE: PageMeta = {
  title: t("meta.compare.title"),
  description: t("meta.compare.description"),
  path: "/compare/",
};
export const PROJECTIONS: PageMeta = {
  title: t("meta.projections.title"),
  description: t("meta.projections.description"),
  path: "/projections/",
};
export const PRICES: PageMeta = {
  title: t("meta.prices.title"),
  description: SHOW_PREDICTIONS ? t("meta.prices.descriptionPredicted") : t("meta.prices.description"),
  path: "/prices/",
};
export const ABOUT: PageMeta = {
  title: t("meta.about.title"),
  description: t("meta.about.description"),
  path: "/about/",
};
export const PRIVACY: PageMeta = {
  title: t("meta.privacy.title"),
  description: t("meta.privacy.description"),
  path: "/privacy/",
};

export const LOGIN: PageMeta = {
  title: t("meta.login.title"),
  description: t("meta.login.description"),
  path: "/login/",
};

export const ACCOUNT: PageMeta = {
  title: t("meta.account.title"),
  description: t("meta.account.description"),
  path: "/account/",
};

/** The statuses a player's description names, as the player tables tag them; the others name none. */
const STATUS_WORDS: Partial<Record<InjuryStatus, string>> = {
  out: t("injury.out"),
  doubtful: t("injury.doubtful"),
  gtd: t("injury.gtd"),
  unknown: t("injury.unknown"),
};

/**
 * A label (a status, a position) inside a player's description: English capitalises it as the tables
 * do ("Forward", "Out"); other languages write a common word in lower case mid-sentence ("krilo", "ne igra").
 */
const inSentence = (label: string) => (SITE_LANG === "en" ? label : label.charAt(0).toLocaleLowerCase(LOCALE[SITE_LANG]) + label.slice(1));

/**
 * The injury a player's description (and the injury report's list for search engines) names in
 * brackets, lower case: the source's short label in English ("knee"); other languages take the list's
 * own words for the body part or named injury ("koleno", "povreda meniskusa") or the reviewed phrase
 * list's for the source's own words ("tegobe sa kolenom"), and name none for words the list lacks.
 */
export function injuryWords(entry: InjuryEntry): string | null {
  if (entry.injury_type === null) return null;
  if (SITE_LANG === "en") return entry.injury_type.toLowerCase();
  const reason = entry.note_parts.reason;
  const words =
    (reason?.kind === "part" || reason?.kind === "injury") && reason.part !== null
      ? t(`note.part.${reason.part}`)
      : reason?.kind === "named"
        ? t(`note.named.${reason.injury}`)
        : reason?.kind === "written"
          ? translatedPhrase(reason.text, SITE_LANG)
          : null;
  if (words === null) return null;
  const bare = words.replace(/\.$/, "");
  // A word made from a name keeps its capital ("Ahilova tetiva").
  return /^Ahil/.test(bare) ? bare : inSentence(bare);
}

/** A position as players.json gives it, in words: "Guard", "Forward", "Center". */
export const positionName = (position: "Guard" | "Forward" | "Center") => t(`position.${position}`);

/** /player/<slug>/, or null when no player has the slug. The description states his current facts in one line. */
export function playerMeta(data: SiteData, slug: string): PageMeta | null {
  const player = data.players.find((p) => p.slug === slug);
  const club = player && data.clubs.find((c) => c.code === player.club);
  if (!player || !club) return null;
  const where = player.left_club_on !== null ? t("meta.player.left", { club: clubInSentence(club.name) }) : club.name;
  const about = player.position === null ? where : t("meta.player.wherePosition", { where, position: inSentence(positionName(player.position)) });
  const entry = data.injuries.entries.find((e) => e.player_code === player.code);
  const label = entry && STATUS_WORDS[entry.status];
  const word = label && inSentence(label);
  const who = t("meta.player.who", { name: player.name, about });
  const injury = entry ? injuryWords(entry) : null;
  const status = !word ? null : injury === null ? word : t("meta.player.statusType", { status: word, type: injury });
  const said = status === null ? who : t("meta.player.withStatus", { who, status });
  const average = data.allPlayers.players.find((r) => r.code === player.code)?.fantasy_points ?? null;
  const credits = player.credits === null ? null : t("meta.player.credits", { credits: decimalText(player.credits) });
  const points = average === null ? null : t("meta.player.average", { average: decimalText(average) });
  const facts = credits !== null && points !== null ? t("meta.player.facts", { credits, points }) : (credits ?? points);
  const plain = t("meta.player.description", { said });
  const withFacts = facts === null ? null : t("meta.player.descriptionFacts", { said, facts });
  return {
    title: t("meta.player.title", { name: player.name }),
    // A long name, club and injury leave no room for the price and average in some languages.
    description: withFacts !== null && withFacts.length <= MAX_DESCRIPTION ? withFacts : plain,
    path: `/player/${player.slug}/`,
  };
}

/** /club/<code>/ for a league club code, or null when no club has it. */
export function clubMeta(data: SiteData, code: string): PageMeta | null {
  const club = data.clubs.find((c) => c.code === code);
  if (!club) return null;
  const page = data.clubPages.clubs[club.code];
  const title = t("meta.club.title", { club: club.short_name });
  const path = `/club/${club.code.toLowerCase()}/`;
  if (page && page.place !== null) {
    const { wins, losses } = page.record;
    const record = t("meta.club.record", { wins: t("meta.club.wins", { count: wins }), losses: t("meta.club.losses", { count: losses }) });
    return {
      title,
      description: t("meta.club.descriptionPlace", { club: club.name, place: ordinalText(page.place), record }),
      path,
    };
  }
  return {
    title,
    description: SHOW_PREDICTIONS ? t("meta.club.descriptionPredicted", { club: club.name }) : t("meta.club.description", { club: club.name }),
    path,
  };
}

/** "24 September 2026": the day of a UTC time (or of a plain YYYY-MM-DD day) in Central European time. */
const matchDay = (iso: string) => longDateText(iso, SITE_LANG, CET_ZONE);

/** "10 December 2026", "10–11 December 2026" or "30 December 2026 – 2 January 2027": the days from the first to the last time. */
function dayRange(times: string[]): string {
  const sorted = [...times].sort();
  const first = matchDay(sorted[0]);
  const last = matchDay(sorted[sorted.length - 1]);
  if (first === last) return first;
  const [day, ...monthYear] = first.split(" ");
  // Serbian's ordinal dot stays only on the last day: "10–11. decembra 2026".
  return monthYear.join(" ") === last.split(" ").slice(1).join(" ") ? `${day.replace(/\.$/, "")}–${last}` : `${first} – ${last}`;
}

/** The injury report, naming the round in progress (else the next round) and the day of the latest injury news when the data has them. */
export function injuriesMeta(data: SiteData): PageMeta {
  const round = data.status.current_round ?? data.status.next_round;
  const updated = data.injuries.updated_at;
  const description = round === null ? INJURIES.description : t("meta.injuries.descriptionRound", { round });
  return {
    title: round === null ? INJURIES.title : t("meta.injuries.titleRound", { round }),
    description: updated === null ? description : t("meta.injuries.updated", { description, day: matchDay(updated) }),
    path: INJURIES.path,
  };
}

/** /match/<id>/, or null when no game has the id. A game with no date yet leaves the date out. */
export function matchMeta(data: SiteData, id: string): PageMeta | null {
  const game = data.games.find((g) => g.id === id);
  const home = game && data.clubs.find((c) => c.code === game.home);
  const away = game && data.clubs.find((c) => c.code === game.away);
  if (!game || !home || !away) return null;
  const clubs = t("meta.match.clubs", { home: home.short_name, away: away.short_name });
  const day = game.date === null ? null : matchDay(game.date);
  return {
    title: t("meta.match.title", { clubs, round: game.round }),
    description:
      day === null ? t("meta.match.description", { clubs, round: game.round }) : t("meta.match.descriptionDay", { clubs, round: game.round, day }),
    path: `/match/${game.id}/`,
  };
}

/** The round preview, as /round-preview/ and /round/<n>/ both show it; its own address while no round is scheduled. */
export function roundMeta(data: SiteData): PageMeta {
  const { round } = data.roundPreview;
  if (round === null) {
    return {
      title: t("meta.preview.title"),
      description: SHOW_PREDICTIONS ? t("meta.preview.descriptionPredicted") : t("meta.preview.description"),
      path: "/round-preview/",
    };
  }
  const times = data.roundPreview.games.map((g) => g.date).filter((d) => d !== null);
  const when = times.length === 0 ? null : dayRange(times);
  return {
    title: t("meta.preview.roundTitle", { round }),
    description: when === null
      ? SHOW_PREDICTIONS ? t("meta.preview.roundDescriptionPredicted", { round }) : t("meta.preview.roundDescription", { round })
      : SHOW_PREDICTIONS ? t("meta.preview.roundDaysDescriptionPredicted", { round, days: when }) : t("meta.preview.roundDaysDescription", { round, days: when }),
    path: `/round/${round}/`,
  };
}

/** /round/<n>/ for a round after the preview round, or null for any other round. */
export function futureRoundMeta(data: SiteData, round: number): PageMeta | null {
  if (!futureRounds(data).includes(round)) return null;
  const times = data.games.filter((g) => g.round === round).flatMap((g) => g.date ?? []);
  return {
    title: t("meta.preview.roundTitle", { round }),
    description: times.length === 0 ? t("meta.future.description", { round }) : t("meta.future.daysDescription", { round, days: dayRange(times) }),
    path: `/round/${round}/`,
  };
}

/** /round/<n>/ for a finished round other than the preview round, or null for any other round. */
export function pastRoundMeta(data: SiteData, round: number): PageMeta | null {
  if (round === data.roundPreview.round || !data.roundPages.rounds.some((r) => r.round === round)) return null;
  return {
    title: t("meta.past.title", { round }),
    description: t("meta.past.description", { round }),
    path: `/round/${round}/`,
  };
}
