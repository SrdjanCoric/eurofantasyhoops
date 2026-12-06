// The all-players filter bar's choices and rules. Everything runs in the browser on the table's
// rows; nothing is exported and nothing is kept across a reload.
import type { ColumnKey, Sort, TableRow } from "@/lib/all-players";

/** Each picker's value is "" for its first ("all") choice. */
export type Filters = {
  query: string;
  position: string;
  role: string;
  club: string;
  minGames: string;
  maxPrice: string;
  followedOnly: boolean;
};

export const NO_FILTERS: Filters = { query: "", position: "", role: "", club: "", minGames: "", maxPrice: "", followedOnly: false };

type Choice = { value: string; label: string };

export const POSITIONS: Choice[] = [
  { value: "G", label: "Guard" },
  { value: "F", label: "Forward" },
  { value: "C", label: "Center" },
];

/** The role values all-players.json may carry, with the mock-up's names. */
export const ROLES: Choice[] = [
  { value: "creator", label: "Creator" },
  { value: "scorer", label: "Go-to scorer" },
  { value: "shooter", label: "Shooter" },
  { value: "inside", label: "Inside scorer" },
  { value: "helper", label: "Role player" },
];

export const MIN_GAMES: Choice[] = [5, 10].map((n) => ({ value: String(n), label: `${n}+` }));

export const MAX_PRICES: Choice[] = [8, 10, 12, 14, 16, 18, 20, 22].map((n) => ({ value: String(n), label: `≤ ${n}` }));

/**
 * The Sort by picker's columns, in its order; each sorts its column high to low. `phone` is the
 * label in a phone's half-width box: still "Sort: …", so it reads as a sort, but short enough to fit.
 */
export const SORT_CHOICES: { key: ColumnKey; label: string; phone: string }[] = [
  { key: "fpt", label: "Sort: fantasy points", phone: "Sort: fantasy pts" },
  { key: "f3", label: "Sort: last 3", phone: "Sort: last 3" },
  { key: "f5", label: "Sort: last 5", phone: "Sort: last 5" },
  { key: "dl3", label: "Sort: heating up (Δ L3)", phone: "Sort: Δ L3" },
  { key: "fpi", label: "Sort: top-fifth score (FPI)", phone: "Sort: FPI" },
  { key: "usg", label: "Sort: usage (USG%)", phone: "Sort: USG%" },
  { key: "odb", label: "Sort: easier next opponent", phone: "Sort: easier opp." },
  { key: "pir", label: "Sort: PIR", phone: "Sort: PIR" },
  { key: "pts", label: "Sort: points", phone: "Sort: points" },
  { key: "reb", label: "Sort: rebounds", phone: "Sort: rebounds" },
  { key: "ast", label: "Sort: assists", phone: "Sort: assists" },
  { key: "min", label: "Sort: minutes", phone: "Sort: minutes" },
  { key: "ts", label: "Sort: TS%", phone: "Sort: TS%" },
  { key: "val", label: "Sort: points per credit", phone: "Sort: pts/credit" },
  { key: "cr", label: "Sort: price", phone: "Sort: price" },
];

/** The Sort by picker's value for `sort`: its column when high to low and listed, otherwise "" ("Sort by"). */
export function sortChoice(sort: Sort): string {
  return sort.direction === "descending" && SORT_CHOICES.some((c) => c.key === sort.key) ? sort.key : "";
}

/** The clubs in the table by their shown abbreviation, A to Z, once each. */
export const clubChoices = (rows: TableRow[]) => [...new Set(rows.map((r) => r.abbr))].sort();

export const hasRoles = (rows: TableRow[]) => rows.some((r) => r.role !== null);

/**
 * Whether `row` passes every chosen filter. A missing position, role or price never matches a
 * chosen one; the followed filter keeps only the codes in `followed`.
 */
export function passes(row: TableRow, f: Filters, followed: ReadonlySet<string>): boolean {
  const query = f.query.trim().toLowerCase();
  if (query && !row.name.toLowerCase().includes(query)) return false;
  if (f.position && row.position !== f.position) return false;
  if (f.role && row.role !== f.role) return false;
  if (f.club && row.abbr !== f.club) return false;
  if (f.minGames && row.data.games < Number(f.minGames)) return false;
  if (f.maxPrice && (row.data.credits === null || row.data.credits > Number(f.maxPrice))) return false;
  if (f.followedOnly && !followed.has(row.code)) return false;
  return true;
}

/** How many of the folded filters are in use: the five pickers and the followed filter. */
export function foldedInUse(f: Filters): number {
  return [f.position, f.role, f.club, f.minGames, f.maxPrice].filter(Boolean).length + Number(f.followedOnly);
}

/** Whether any filter is in use, the search box and the followed filter included. */
export const anyInUse = (f: Filters) => f.query !== "" || foldedInUse(f) > 0;
