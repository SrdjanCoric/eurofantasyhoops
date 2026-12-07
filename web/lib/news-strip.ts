// The dashboard's "Latest news" strip: the news.json items of the last 48 hours. Every item is
// written by `elfantasy site-data`; this module only picks the recent ones, looks up the player's
// page, photo and the club's crest, and labels the tags.
import { statusPill } from "@/lib/injury-card";
import { itemNote, type NoteSentence } from "@/lib/injury-note";
import { smallPhoto } from "@/lib/player-image";
import { playerHref } from "@/lib/round-cards";
import type { Club, NewsData, NewsItem, NewsStatus, Player } from "@/lib/site-data";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** How far back the strip looks, from the build's time in the built page and the visitor's clock once loaded. */
export const NEWS_WINDOW_MS = 48 * 3_600_000;
/** The most items the desktop row shows; a last card counts the rest. */
export const STRIP_MAX = 5;
/** The injury report's list of every change. */
export const CHANGES_HREF = localPath("/injuries/#changes");
/** Where the built site serves news.json (lib/news.ts publishes it there). */
export const NEWS_URL = "/data/news.json";

/** The part of news.json the strip reads. */
export type NewsFeed = Pick<NewsData, "generated_at" | "items">;

/** Player code → his name, page and small photo; league club code → its shown code, crest and short name. */
export type NewsLookups = {
  players: Record<string, { name: string; href: string; photo: string | null }>;
  clubs: Record<string, NewsClub>;
};

/** `name` is the club's short name; null for a club clubs.json does not hold. */
export type NewsClub = { code: string; crest: string | null; name: string | null };

export function newsLookups(data: { players: Player[]; clubs: Club[] }, image: (file: string | null) => string | null): NewsLookups {
  return {
    players: Object.fromEntries(data.players.map((p) => [p.code, { name: p.name, href: playerHref(p.slug), photo: smallPhoto(p, image) }])),
    clubs: Object.fromEntries(data.clubs.map((c) => [c.code, { code: c.fantasy_code, crest: image(c.crest_file), name: c.short_name }])),
  };
}

/** The items seen within 48 hours before `now`, newest first. */
export function recentItems(items: NewsItem[], now: number): NewsItem[] {
  return items
    .filter((item) => now - Date.parse(item.seen_at) <= NEWS_WINDOW_MS)
    .sort((a, b) => Date.parse(b.seen_at) - Date.parse(a.seen_at));
}

export type Tag = { label: string; style: string };

/** The old status's tag: the injury report's own, and "Available" for no entry (as in the mock-up). */
function oldTag(status: NewsStatus): Tag {
  return status === "fit" ? { label: t("news.available"), style: "st-avail" } : statusPill(status);
}

const BACK_TAG: Tag = { label: t("news.back"), style: "st-back" };
const BACK_NOTE = t("news.backNote");

export type StripItem = {
  id: string;
  seenAt: string;
  /** "R16"; null when the item has no round. */
  round: string | null;
  name: string;
  /** His page; null when he is no longer in players.json. */
  href: string | null;
  photo: string | null;
  club: NewsClub;
  from: Tag;
  to: Tag;
  note: NoteSentence[] | null;
  source: { name: string; url: string | null } | null;
  /** "alert": a big item going to Out, Doubtful or Game-time decision; "back": a big Back item; null: plain. */
  tone: "alert" | "back" | null;
};

export function stripItem(item: NewsItem, lookups: NewsLookups): StripItem {
  const player = lookups.players[item.player_code];
  const back = item.kind === "back";
  return {
    id: item.id,
    seenAt: item.seen_at,
    round: item.round === null ? null : t("round.short", { round: item.round }),
    name: player?.name ?? item.player_name,
    href: player?.href ?? null,
    photo: player?.photo ?? null,
    club: lookups.clubs[item.club] ?? { code: item.club, crest: null, name: null },
    from: oldTag(item.from),
    to: back ? BACK_TAG : statusPill(item.to as Exclude<NewsStatus, "fit">),
    note: itemNote(item) ?? (back ? [[BACK_NOTE]] : null),
    source: item.source,
    tone: item.big ? (back ? "back" : "alert") : null,
  };
}

/** "3 status changes", "1 status change". */
export const changesCount = (count: number) => t("news.changes", { count });

/**
 * The fetched news.json when it is newer than the one the page was built with, else null (also for
 * anything that is not a feed: the strip then keeps its built items).
 */
export function newerFeed(value: unknown, builtGeneratedAt: string): NewsFeed | null {
  if (typeof value !== "object" || value === null) return null;
  const { generated_at, items } = value as Partial<NewsFeed>;
  if (typeof generated_at !== "string" || !Array.isArray(items)) return null;
  return Date.parse(generated_at) > Date.parse(builtGeneratedAt) ? { generated_at, items } : null;
}
