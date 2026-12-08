// The injury page's quick views, filters and column sorting. Everything here works on the rows
// already on the page; the state lives only while the page is open.
import { nameKey } from "@/lib/all-players";
import { sentencesText } from "@/lib/injury-note";
import { COLUMN_LABELS, COLUMNS, OUT_NEXT_ROUND, QUESTIONABLE, type InjuryPageRow } from "@/lib/injury-page";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import type { InjuryStatus } from "@/lib/site-data";
import { shownValue } from "@/lib/minus";
import { t } from "@/lib/text";
import { SITE_LANG } from "@/lib/language";

export type QuickView = "" | "next" | "q" | "long";
export type PriceBand = "" | "lo" | "mid" | "hi";

export const QUICK_VIEWS: { value: QuickView; label: string }[] = [
  { value: "", label: t("injuries.view.all") },
  { value: "next", label: t("injuries.view.next") },
  { value: "q", label: t("injuries.questionable") },
  { value: "long", label: t("injuries.view.long") },
];
export const POSITIONS = ["G", "F", "C"];
export const PRICE_BANDS: { value: Exclude<PriceBand, "">; label: string }[] = [
  { value: "lo", label: t("injuries.price.low", { most: 7 }) },
  { value: "mid", label: t("injuries.price.mid", { least: 7, most: 10 }) },
  { value: "hi", label: t("injuries.price.high", { least: 10 }) },
];
export const NO_MATCH = t("injuries.noMatch");

export type InjuryFilters = {
  view: QuickView;
  /** A club's league code, or "" for every club. */
  club: string;
  position: string;
  statuses: InjuryStatus[];
  price: PriceBand;
  outNext: boolean;
  query: string;
};

export const NO_FILTERS: InjuryFilters = { view: "", club: "", position: "", statuses: [], price: "", outNext: false, query: "" };

const DASH = "—";

/** A shown number, or null for "—" and "?". Price filters on the shown number, as the visitor reads it. */
function shownNumber(text: string): number | null {
  return text === DASH || text === "?" ? null : shownValue(text);
}

function inBand(price: number | null, band: PriceBand): boolean {
  if (band === "") return true;
  if (price === null) return false;
  if (band === "lo") return price < 7;
  if (band === "mid") return price >= 7 && price < 10;
  return price >= 10;
}

/** Whether a row passes the quick view and every filter. */
export function passes(row: InjuryPageRow, f: InjuryFilters): boolean {
  const query = f.query.trim().toLowerCase();
  if (f.view === "next" && !OUT_NEXT_ROUND.has(row.status)) return false;
  if (f.view === "q" && !QUESTIONABLE.has(row.status)) return false;
  if (f.view === "long" && row.status !== "out") return false;
  if (f.club && row.club !== f.club) return false;
  if (f.position && row.position !== f.position) return false;
  if (f.statuses.length > 0 && !f.statuses.includes(row.status)) return false;
  if (!inBand(shownNumber(row.price), f.price)) return false;
  if (f.outNext && !OUT_NEXT_ROUND.has(row.status)) return false;
  if (query && !row.name.toLowerCase().includes(query)) return false;
  return true;
}

/** True while "Reset filters" has something to put back. */
export function inUse(f: InjuryFilters): boolean {
  return f.view !== "" || f.club !== "" || f.position !== "" || f.statuses.length > 0 || f.price !== "" || f.outNext || f.query !== "";
}

/** The number on the phone's Filters button: club, position, each status, price and "Likely to miss next round". */
export function foldedCount(f: InjuryFilters): number {
  return Number(f.club !== "") + Number(f.position !== "") + f.statuses.length + Number(f.price !== "") + Number(f.outNext);
}

export type SortDirection = "descending" | "ascending";
/** A column index into COLUMNS and its direction; null keeps the club groups. */
export type InjurySort = { col: number; dir: SortDirection } | null;

/** The columns of words, which sort A to Z first; the rest sort high to low first. */
const TEXT_COLUMNS = ["Player", "Club", "Pos", "Injury"];
const isText = (col: number) => TEXT_COLUMNS.includes(COLUMNS[col]);

/**
 * First click high to low (A to Z on a column of words), second the other way, third back to the
 * club groups; a new column starts again.
 */
export function nextSort(sort: InjurySort, col: number): InjurySort {
  const first: SortDirection = isText(col) ? "ascending" : "descending";
  if (sort === null || sort.col !== col) return { col, dir: first };
  return sort.dir === first ? { col, dir: first === "ascending" ? "descending" : "ascending" } : null;
}

/** Status seriousness, lowest first. */
const SERIOUSNESS: InjuryStatus[] = ["out", "doubtful", "not_in_squad", "gtd", "unknown", "expected"];

const text = (value: string) => (value === DASH || value === "?" || value === "" ? null : nameKey(value));

/** What a column sorts by; null for a missing value, which comes last in both directions. */
export function sortValue(row: InjuryPageRow, col: number): string | number | null {
  switch (COLUMNS[col]) {
    case "Player":
      return text(row.name);
    case "Club":
      return text(row.clubAbbr);
    case "Pos":
      return text(row.position);
    case "Price":
      return shownNumber(row.price);
    case "Status":
      return SERIOUSNESS.indexOf(row.status);
    case "Injury":
      return text(sentencesText(row.note));
    case "Return":
      return text(row.back);
    case "Misses":
      return row.missesValue;
    case "Next game":
      // By difficulty while predictions are shown, otherwise by tip-off (ISO times sort as text).
      return SHOW_PREDICTIONS ? (row.next?.level ?? null) : (row.next?.date ?? null);
    case "PIR":
      return shownNumber(row.pir);
    default:
      throw new Error(`no sort for column ${col}`);
  }
}

/** The rows in the sort's order; rows with equal values keep their given order. */
export function sortRows(rows: InjuryPageRow[], sort: Exclude<InjurySort, null>): InjuryPageRow[] {
  const sign = sort.dir === "ascending" ? 1 : -1;
  const keyed = rows.map((row) => ({ row, v: sortValue(row, sort.col) }));
  keyed.sort((a, b) => {
    if (a.v === null || b.v === null) return Number(a.v === null) - Number(b.v === null);
    return (a.v > b.v ? 1 : a.v < b.v ? -1 : 0) * sign;
  });
  return keyed.map((k) => k.row);
}

/**
 * "Sorted by price (high to low)", "player (A to Z)": English writes the column's heading in lower
 * case as in the mock-up; other languages quote the heading as the table writes it («Price»).
 */
export function sortLabel(sort: Exclude<InjurySort, null>): string {
  const way = isText(sort.col)
    ? t(sort.dir === "ascending" ? "sort.aToZ" : "sort.zToA")
    : t(sort.dir === "ascending" ? "sort.lowToHigh" : "sort.highToLow");
  return t("injuries.sortLabel", { column: SITE_LANG === "en" ? COLUMN_LABELS[COLUMNS[sort.col]].toLowerCase() : COLUMN_LABELS[COLUMNS[sort.col]], way });
}

const col = (name: (typeof COLUMNS)[number]) => COLUMNS.indexOf(name);

/** The phone's Sort menu: "" keeps the club groups. */
export const PHONE_SORTS: { value: string; label: string; sort: InjurySort }[] = [
  { value: "", label: t("injuries.sort.club"), sort: null },
  { value: "status", label: t("injuries.sort.status"), sort: { col: col("Status"), dir: "ascending" } },
  { value: "price-down", label: t("injuries.sort.priceDown"), sort: { col: col("Price"), dir: "descending" } },
  { value: "price-up", label: t("injuries.sort.priceUp"), sort: { col: col("Price"), dir: "ascending" } },
  { value: "pir-down", label: t("injuries.sort.pirDown"), sort: { col: col("PIR"), dir: "descending" } },
  { value: "next-up", label: SHOW_PREDICTIONS ? t("injuries.sort.easiest") : t("injuries.sort.next"), sort: { col: col("Next game"), dir: "ascending" } },
];

/** The Sort menu's choice for a sort, or "" when the menu has no such choice. */
export function phoneSortValue(sort: InjurySort): string {
  return PHONE_SORTS.find((s) => s.sort?.col === sort?.col && s.sort?.dir === sort?.dir)?.value ?? "";
}
