// The schema.org JSON-LD blocks of the dashboard, player, club and injury pages, built from the site
// data at build time. Each states only measured facts and is dated with the data's update time.
import { STATUSES } from "@/lib/injury-card";
import { numberText } from "@/lib/minus";
import { SITE_LANG } from "@/lib/language";
import { clubMeta, DASHBOARD, injuriesMeta, INJURIES, injuryWords, pageUrl, playerMeta, SITE_NAME } from "@/lib/page-meta";
import { SEARCH_PARAM } from "@/lib/search";
import type { Club, Player, SiteData } from "@/lib/site-data";
import { t } from "@/lib/text";
import { seasonLabelText } from "@/lib/format-language";
import { X_URL, YOUTUBE_URL } from "@/lib/social";

const CONTEXT = "https://schema.org";
const HOME = pageUrl("/");
const SITE = { "@type": "WebSite", name: SITE_NAME, url: HOME };

const playerUrl = (player: Player) => pageUrl(`/player/${player.slug}/`);
const clubUrl = (club: Club) => pageUrl(`/club/${club.code.toLowerCase()}/`);
const team = (club: Club) => ({ "@type": "SportsTeam", name: club.name, url: clubUrl(club), sport: "Basketball" });

/** The page around a main entity: its address, title, date and the site it belongs to. */
function webPage(data: SiteData, type: string, meta: { title: string; path: string }, mainEntity: object) {
  return {
    "@context": CONTEXT,
    "@type": type,
    url: pageUrl(meta.path),
    name: meta.title,
    dateModified: data.meta.generated_at,
    isPartOf: SITE,
    mainEntity,
  };
}

/** The dashboard's WebSite, with the site's X and YouTube accounts and a search action that opens the
 * header search (/?q=<text>). */
export function websiteJsonLd(data: SiteData) {
  return {
    "@context": CONTEXT,
    "@type": "WebSite",
    name: SITE_NAME,
    url: HOME,
    description: DASHBOARD.description,
    inLanguage: SITE_LANG,
    dateModified: data.meta.generated_at,
    sameAs: [X_URL, YOUTUBE_URL],
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${HOME}?${SEARCH_PARAM}={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

/** "2026-27 EuroLeague season: 15 games, 18.0 fantasy pts, … per game. 15.5 credits.", leaving out what the data does not give. */
function seasonLine(data: SiteData, player: Player): string | null {
  const row = data.allPlayers.players.find((r) => r.code === player.code);
  const parts: string[] = [];
  if (row && row.games > 0) {
    const averages: [number | null, "ld.fantasyPts" | "ld.pir" | "ld.points" | "ld.rebounds" | "ld.assists"][] = [
      [row.fantasy_points, "ld.fantasyPts"],
      [row.pir, "ld.pir"],
      [row.points, "ld.points"],
      [row.rebounds, "ld.rebounds"],
      [row.assists, "ld.assists"],
    ];
    const shown = averages.flatMap(([value, key]) => (value === null ? [] : [t(key, { value: numberText(value) })]));
    if (shown.length > 0) {
      const listed = shown.length === 1 ? shown[0] : t("ld.and", { list: shown.slice(0, -1).join(", "), last: shown[shown.length - 1] });
      parts.push(t("ld.season", { season: seasonLabelText(data.meta.season_label), games: t("ld.games", { count: row.games }), averages: listed }));
    }
  }
  if (player.credits !== null) parts.push(t("ld.credits", { credits: numberText(player.credits, 1) }));
  return parts.length > 0 ? parts.join(" ") : null;
}

/** A player page's ProfilePage and Person: his club while he is there, and a few season numbers; null for an unknown slug. */
export function playerJsonLd(data: SiteData, slug: string) {
  const meta = playerMeta(data, slug);
  const player = data.players.find((p) => p.slug === slug);
  const club = player && data.clubs.find((c) => c.code === player.club);
  if (!meta || !player || !club) return null;
  const description = seasonLine(data, player);
  return webPage(data, "ProfilePage", meta, {
    "@type": "Person",
    name: player.name,
    url: playerUrl(player),
    ...(player.left_club_on === null ? { memberOf: team(club) } : {}),
    ...(description === null ? {} : { description }),
  });
}

/** A club page's SportsTeam with its current players; null for an unknown club code. */
export function clubJsonLd(data: SiteData, code: string) {
  const meta = clubMeta(data, code);
  const club = data.clubs.find((c) => c.code === code);
  if (!meta || !club) return null;
  const players = data.players.filter((p) => p.club === club.code && p.left_club_on === null);
  return webPage(data, "WebPage", meta, {
    ...team(club),
    alternateName: club.short_name,
    athlete: players.map((p) => ({ "@type": "Person", name: p.name, url: playerUrl(p) })),
  });
}

const STATUS_LABEL = new Map(STATUSES.map((s) => [s.key, s.label]));

/** The injury report's list: every listed player with a page, in injuries.json's order, with status, injury and club. */
export function injuriesJsonLd(data: SiteData) {
  const items = data.injuries.entries.flatMap((entry) => {
    const player = data.players.find((p) => p.code === entry.player_code);
    const club = data.clubs.find((c) => c.code === entry.club);
    if (!player) return [];
    const words = injuryWords(entry);
    const injury = words === null ? "" : ` (${words})`;
    const description = [`${STATUS_LABEL.get(entry.status)}${injury}`, club?.name].filter(Boolean).join(", ");
    return [{ name: player.name, url: playerUrl(player), description }];
  });
  return webPage(data, "WebPage", injuriesMeta(data), {
    "@type": "ItemList",
    name: INJURIES.title,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, ...item })),
  });
}
