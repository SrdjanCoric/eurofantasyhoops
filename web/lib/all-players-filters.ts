// The all-players filter bar's choices and rules. Everything runs in the browser on the table's
// rows; nothing is exported and nothing is kept across a reload.
import type { ColumnKey, GamesWindow, Sort, TableRow } from "@/lib/all-players";
import { t } from "@/lib/text";

/** Each picker's value is "" for its first ("all") choice. */
export type Filters = {
  query: string;
  position: string;
  club: string;
  minGames: string;
  maxPrice: string;
  followedOnly: boolean;
};

export const NO_FILTERS: Filters = { query: "", position: "", club: "", minGames: "", maxPrice: "", followedOnly: false };

type Choice = { value: string; label: string };

export const POSITIONS: Choice[] = [
  { value: "G", label: t("filters.guard") },
  { value: "F", label: t("filters.forward") },
  { value: "C", label: t("filters.center") },
];

export const MIN_GAMES: Choice[] = [5, 10].map((n) => ({ value: String(n), label: t("filters.minGamesChoice", { count: n }) }));

export const MAX_PRICES: Choice[] = [8, 10, 12, 14, 16, 18, 20, 22].map((n) => ({ value: String(n), label: t("filters.maxPriceChoice", { price: n }) }));

/** The fantasy analysis view's sorts: season numbers only. */
const ANALYSIS_SORTS = new Set<ColumnKey>(["dl3", "fpi", "usg", "odb"]);

/**
 * The Sort by picker's columns, in its order; each sorts its column high to low. `phone` is the
 * label in a phone's half-width box: still "Sort: …", so it reads as a sort, but short enough to fit.
 * `analysis` marks the fantasy analysis view's season-only sorts, which Last 5 / Last 3 leave out.
 */
export const SORT_CHOICES: { key: ColumnKey; label: string; phone: string; analysis: boolean }[] = (
  ["fpt", "reb", "ast", "min", "fd", "dl3", "fpi", "usg", "odb", "pir", "pts", "ts", "val", "cr"] as const
).map((key) => ({ key, label: t(`sort.${key}`), phone: t(`sort.${key}.phone`), analysis: ANALYSIS_SORTS.has(key) }));

/** The Sort by picker's choices on `window`: on Last 5 / Last 3 without the season-only ones. */
export const sortChoices = (window: GamesWindow) => SORT_CHOICES.filter((c) => window === "season" || !c.analysis);

/** The Sort by picker's value for `sort`: its column when high to low and listed on `window`, otherwise "" ("Sort by"). */
export function sortChoice(sort: Sort, window: GamesWindow = "season"): string {
  return sort.direction === "descending" && sortChoices(window).some((c) => c.key === sort.key) ? sort.key : "";
}

/** The clubs in the table by their shown abbreviation, A to Z, once each. */
export const clubChoices = (rows: TableRow[]) => [...new Set(rows.map((r) => r.abbr))].sort();

/**
 * Whether `row` passes every chosen filter. A missing position or price never matches a
 * chosen one; the followed filter keeps only the codes in `followed`.
 */
export function passes(row: TableRow, f: Filters, followed: ReadonlySet<string>): boolean {
  const query = f.query.trim().toLowerCase();
  if (query && !row.name.toLowerCase().includes(query)) return false;
  if (f.position && row.position !== f.position) return false;
  if (f.club && row.abbr !== f.club) return false;
  if (f.minGames && row.data.games < Number(f.minGames)) return false;
  if (f.maxPrice && (row.data.credits === null || row.data.credits > Number(f.maxPrice))) return false;
  if (f.followedOnly && !followed.has(row.code)) return false;
  return true;
}

/** How many of the folded filters are in use: the four pickers and the followed filter. */
export function foldedInUse(f: Filters): number {
  return [f.position, f.club, f.minGames, f.maxPrice].filter(Boolean).length + Number(f.followedOnly);
}

/** Whether any filter is in use, the search box and the followed filter included. */
export const anyInUse = (f: Filters) => f.query !== "" || foldedInUse(f) > 0;
