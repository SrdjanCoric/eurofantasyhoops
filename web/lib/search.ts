// The header search: the index the build writes to /search-index.json, and the matching the box
// runs on it in the browser.
import { smallPhoto } from "./player-image";
import type { SiteData } from "./site-data";
import { localPath } from "./language";
import { t } from "./text";

/** The address parameter of a search started from outside the site, /?q=<text>: the site's search action for search engines. */
export const SEARCH_PARAM = "q";

export type SearchEntry = {
  kind: "player" | "club";
  /** As the player page shows it, or the club's full name. */
  name: string;
  /** "<club abbreviation> · <position letter>" for a player, the abbreviation for a club. */
  sub: string;
  href: string;
  image: string | null;
};

/**
 * One entry per player page and per club page. `image` turns a `photo_file` or `crest_file` into
 * its site address (`imageSrc` in lib/images), as the pages themselves do.
 */
export function buildSearchIndex(data: SiteData, image: (file: string | null) => string | null): SearchEntry[] {
  const abbreviation = new Map(data.clubs.map((c) => [c.code, c.fantasy_code]));
  const players = data.players.map<SearchEntry>((p) => ({
    kind: "player",
    name: p.name,
    // A player who has left his club (players.json `left_club_on`) is marked, as the players table does.
    sub: [abbreviation.get(p.club)!, p.position?.[0], p.left_club_on !== null && t("players.left")].filter(Boolean).join(" · "),
    href: localPath(`/player/${p.slug}/`),
    image: smallPhoto(p, image),
  }));
  const clubs = data.clubs.map<SearchEntry>((c) => ({
    kind: "club",
    name: c.name,
    sub: c.fantasy_code,
    href: localPath(`/club/${c.code.toLowerCase()}/`),
    image: image(c.crest_file),
  }));
  return [...players, ...clubs];
}

export const PLAYER_LIMIT = 8;
export const CLUB_LIMIT = 5;

/** Lower case with the accents taken off, so "Gudurić" and "guduric" compare equal. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** 0: the name starts with the query; 1: a later word does; 2: it is somewhere else. */
function place(name: string, query: string): number {
  if (name.startsWith(query)) return 0;
  return name.split(/[\s-]+/).slice(1).some((word) => word.startsWith(query)) ? 1 : 2;
}

function group(entries: SearchEntry[], query: string, limit: number): SearchEntry[] {
  return entries
    .map((entry) => ({ entry, name: fold(entry.name) }))
    .filter(({ entry, name }) => name.includes(query) || fold(entry.sub).includes(query))
    .map((hit) => ({ ...hit, place: place(hit.name, query) }))
    .sort((a, b) => a.place - b.place || compare(a.name, b.name) || compare(a.entry.name, b.entry.name) || compare(a.entry.href, b.entry.href))
    .slice(0, limit)
    .map(({ entry }) => entry);
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The players and clubs whose name or small line holds the query, ignoring case, accents and the
 * spaces around it; best first, at most 8 players and 5 clubs. A blank query finds nothing.
 */
/**
 * Whether the Clubs group goes first: the query starts a found club's code ("oly"), its name or a
 * word of it ("real", "madrid"). Otherwise players come first. The first row is what Enter opens.
 */
export function clubsFirst(query: string, clubs: SearchEntry[]): boolean {
  const q = fold(query.trim());
  return q !== "" && clubs.some((c) => fold(c.sub).startsWith(q) || place(fold(c.name), q) < 2);
}

export function matchSearch(query: string, index: SearchEntry[]): { players: SearchEntry[]; clubs: SearchEntry[] } {
  const q = fold(query.trim());
  if (!q) return { players: [], clubs: [] };
  return {
    players: group(index.filter((e) => e.kind === "player"), q, PLAYER_LIMIT),
    clubs: group(index.filter((e) => e.kind === "club"), q, CLUB_LIMIT),
  };
}
