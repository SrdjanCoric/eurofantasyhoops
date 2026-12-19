// The all-players filter bar's choices and rules. Everything runs in the browser on the table's
// rows; nothing is exported and nothing is kept across a reload.
import type { ColumnKey, GamesWindow, Sort, TableRow } from "@/lib/all-players";
import { decimalText } from "@/lib/format-language";
import { t } from "@/lib/text";

/** Each picker's value is "" for its first ("all") choice. `maxPrice` is a preset or a typed price, written with a dot ("6.8"). */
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

export const MAX_PRICES: Choice[] = [6, 8, 10, 12, 14, 16, 18, 20].map((n) => ({ value: String(n), label: t("filters.maxPriceChoice", { price: n }) }));

/** The lowest and the highest price in the table; null when no row has one. */
export type PriceRange = { low: number; high: number } | null;

export function priceRange(rows: TableRow[]): PriceRange {
  const prices = rows.map((r) => r.data.credits).filter((c): c is number => c !== null);
  return prices.length === 0 ? null : { low: Math.min(...prices), high: Math.max(...prices) };
}

/** A price as the site writes it: whole numbers plainly ("10"), others with one decimal in the language's own way ("6,8"). */
export const priceText = (price: number) => (Number.isInteger(price) ? String(price) : decimalText(price, 1));

/** The Max. price button's text: "Max. price" with nothing chosen, otherwise "≤ 10" or "≤ 6.8". */
export const maxPriceText = (maxPrice: string) =>
  maxPrice === "" ? t("filters.maxPrice") : t("filters.maxPriceChoice", { price: priceText(Number(maxPrice)) });

/** "6.8" or "6,8" (or "7") as tenths of a credit, 68; null when it is not a number with at most one decimal. */
export function priceTenths(text: string): number | null {
  const m = /^(\d{1,2})(?:[.,](\d))?$/.exec(text.trim());
  return m ? Number(m[1]) * 10 + Number(m[2] ?? 0) : null;
}

/** What a typed price gives: the filter's value, nothing (an empty box), or the message saying why it is refused. */
export type TypedPrice = { value: string } | { empty: true } | { message: string };

/**
 * Checks a typed price against the format (digits, then at most one decimal after a dot or a
 * comma) and the table's price range, compared in tenths so 6.8 is never a rounding question.
 */
export function readPrice(text: string, range: PriceRange): TypedPrice {
  if (text.trim() === "") return { empty: true };
  const tenths = priceTenths(text);
  if (tenths === null) return { message: t("filters.priceFormat", { example: decimalText(6.8, 1) }) };
  if (range && tenths < Math.round(range.low * 10)) return { message: t("filters.priceTooLow", { low: decimalText(range.low, 1) }) };
  if (range && tenths > Math.round(range.high * 10)) return { message: t("filters.priceTooHigh", { high: decimalText(range.high, 1) }) };
  return { value: String(tenths / 10) };
}

/** The line under the price box: the range it accepts. */
export const priceHint = (range: PriceRange) =>
  range ? t("filters.priceRange", { low: decimalText(range.low, 1), high: decimalText(range.high, 1) }) : "";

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
