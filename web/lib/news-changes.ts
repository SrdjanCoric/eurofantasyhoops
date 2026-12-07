// The injury report's Changes tab: every news.json item, newest first, in day groups, with the
// filter kinds and their counts. The items themselves are labelled by lib/news-strip.
import { formatDay } from "@/lib/fixtures";
import type { NewsItem } from "@/lib/site-data";
import { t } from "@/lib/text";

export const CHANGES_KEY = t("changes.key");
export const NO_CHANGES = t("changes.none", { days: 30 });

export type ChangeKind = "newout" | "back" | "other";
export type ChangeFilter = "all" | ChangeKind;

export const FILTERS: { value: ChangeFilter; label: string }[] = [
  { value: "all", label: t("changes.filter.all") },
  { value: "newout", label: t("changes.filter.newOut") },
  { value: "back", label: t("news.back") },
  { value: "other", label: t("changes.filter.other") },
];

/** Back: every Back item; New Out: every other item whose new status is Out; Other: the rest. */
export function changeKind(item: NewsItem): ChangeKind {
  if (item.kind === "back") return "back";
  return item.to === "out" ? "newout" : "other";
}

export function filterCounts(items: NewsItem[]): Record<ChangeFilter, number> {
  const counts = { all: items.length, newout: 0, back: 0, other: 0 };
  for (const item of items) counts[changeKind(item)] += 1;
  return counts;
}

export const passesFilter = (item: NewsItem, filter: ChangeFilter) => filter === "all" || changeKind(item) === filter;

/** "2026-12-06": the calendar day of `iso` in `timeZone`, or the runtime's own zone when not given. */
export function dayKey(iso: string | number, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** The day before a `dayKey`, counted on the calendar so a day with a clock change cannot skip it. */
function dayBefore(key: string): string {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export type DayGroup = {
  key: string;
  /** "Sat 5 Dec". */
  date: string;
  /** "Today" or "Yesterday" for the two days before `now`; null otherwise and in the built page. */
  name: "Today" | "Yesterday" | null;
  items: NewsItem[];
};

/**
 * The items newest first, grouped by their day in `timeZone` (the runtime's own zone when not
 * given). With `now`, the day holding it is "Today" and the one before "Yesterday".
 */
export function dayGroups(items: NewsItem[], timeZone?: string, now?: number): DayGroup[] {
  const today = now === undefined ? null : dayKey(now, timeZone);
  const yesterday = today === null ? null : dayBefore(today);
  const groups: DayGroup[] = [];
  const sorted = [...items].sort((a, b) => Date.parse(b.seen_at) - Date.parse(a.seen_at));
  for (const item of sorted) {
    const key = dayKey(item.seen_at, timeZone);
    let group = groups.at(-1);
    if (group?.key !== key) {
      group = { key, date: formatDay(item.seen_at, timeZone), name: key === today ? "Today" : key === yesterday ? "Yesterday" : null, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** "20 min ago", "3 h ago": short enough for the time column of a change from today. */
export function shortAgo(iso: string, now: number): string {
  const minutes = Math.max(1, Math.floor((now - Date.parse(iso)) / 60_000));
  return minutes < 60 ? t("changes.minutesAgo", { count: minutes }) : t("changes.hoursAgo", { count: Math.floor(minutes / 60) });
}

/** "1 change", "3 changes". */
export const changesText = (n: number) => t("changes.count", { count: n });
