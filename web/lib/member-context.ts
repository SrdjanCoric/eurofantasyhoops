// What a built page hands its locked blocks so the browser can turn a member file into the block's
// numbers: the member file's path under member/ and the few public facts the block's own props
// function reads (people, clubs, the schedule), with every photo and crest already turned into an
// address. Built on the server from the checked data; never holds anything from a member file.
import type { ComparePublic } from "./compare";
import type { CardClub, PickPerson } from "./round-preview-cards";
import type { PricesPublic } from "./prices";
import type { ProjectionsPublic } from "./projections";
import type { SiteData } from "./site-data";
import { seasonLabelText } from "./format-language";

type Image = (file: string | null) => string | null;

/** Photo and crest files with the address the build gave each (null where it has none). */
export type ImageMap = Record<string, string | null>;

/** Every photo and thumbnail of `players` and crest of `clubs`, as `image` resolves it. */
export function imageMap(
  players: { photo_file: string | null; thumb_file: string | null }[],
  clubs: { crest_file: string | null }[],
  image: Image,
): ImageMap {
  const files = [...players.flatMap((p) => [p.photo_file, p.thumb_file]), ...clubs.map((c) => c.crest_file)].filter(
    (f): f is string => f !== null,
  );
  return Object.fromEntries(files.map((f) => [f, image(f)]));
}

/** `image` for the browser: an address from the map, null for a file the build did not resolve. */
export const imageFrom =
  (map: ImageMap): Image =>
  (file) =>
    file === null ? null : (map[file] ?? null);

export type CompareSource = { data: ComparePublic; images: ImageMap };
export type ProjectionsSource = { data: ProjectionsPublic; images: ImageMap };
export type PricesSource = { data: PricesPublic; images: ImageMap };
export type PicksSource = { people: PickPerson[]; clubs: CardClub[] };
export type ShotsSource = { file: string; season: string };
export type TeammatesSource = { file: string; data: Pick<SiteData, "players" | "meta">; surname: string; images: ImageMap };
export type PlayerSources = { shots: ShotsSource; teammates: TeammatesSource };

export function compareSource(data: SiteData, image: Image): CompareSource {
  const injuries = { entries: data.injuries.entries.map(({ player_code, status, note_parts, reason }) => ({ player_code, status, note_parts, reason })) };
  return { data: { players: data.players, clubs: data.clubs, meta: data.meta, injuries }, images: imageMap(data.players, data.clubs, image) };
}

export function projectionsSource(data: SiteData, image: Image): ProjectionsSource {
  const credits = data.allPlayers.players.map(({ code, credits }) => ({ code, credits }));
  return { data: { players: data.players, clubs: data.clubs, allPlayers: { players: credits } }, images: imageMap(data.players, data.clubs, image) };
}

export function pricesSource(data: SiteData, image: Image): PricesSource {
  return { data: { players: data.players, clubs: data.clubs, games: data.games }, images: imageMap(data.players, data.clubs, image) };
}

/** The pick lists name players by code and clubs as the round preview shows them. */
export function picksSource(data: SiteData, image: Image): PicksSource {
  return {
    people: data.players.map(({ code, slug, name, surname }) => ({ code, slug, name, surname })),
    clubs: data.clubs.map((c) => ({ code: c.code, name: c.short_name, abbr: c.fantasy_code, crest: image(c.crest_file) })),
  };
}

/**
 * The player page's two member files, both named by page slug, and what the on/off card needs: his
 * club's players (the export's teammates are the other players of his club) and his surname.
 */
export function playerSources(data: SiteData, slug: string, surname: string, image: Image): PlayerSources | null {
  const player = data.players.find((p) => p.slug === slug);
  if (!player) return null;
  const mates = data.players.filter((p) => p.club === player.club);
  return {
    shots: { file: `shots/${slug}.json`, season: seasonLabelText(data.meta.season_label) },
    teammates: { file: `onoff/${slug}.json`, data: { players: mates, meta: data.meta }, surname, images: imageMap(mates, [], image) },
  };
}
