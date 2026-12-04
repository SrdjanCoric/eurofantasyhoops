// The "Defence vs position" clubs table's data, columns and sorting. Every value and rank comes from
// defence-vs-position.json as `elfantasy site-data` computed it, with the shown name and crest from
// clubs.json; this module only looks them up, rounds them for display and orders the rows.
import { nameKey } from "@/lib/all-players";
import type { DefencePosition, SiteData } from "@/lib/site-data";

export type Position = "guards" | "forwards" | "centers";
export const POSITIONS: Position[] = ["guards", "forwards", "centers"];

export type DefenceRow = {
  club: string;
  /** The club's short_name from clubs.json. */
  name: string;
  /** The name without capitals or accents, for sorting. */
  nameKey: string;
  /** The club's shown abbreviation (clubs.json fantasy_code), for the crest placeholder. */
  abbr: string;
  crest: string | null;
  guards: DefencePosition;
  forwards: DefencePosition;
  centers: DefencePosition;
  all: number | null;
};

/** `ranked`: how many clubs hold a rank, which the colour bands are fifths of. */
export type DefenceProps = { rows: DefenceRow[]; ranked: number };

export type DefenceKey = "club" | Position | `${Position}-rank` | "all";
export type DefenceColumn = { key: DefenceKey; label: string };

const LABEL: Record<Position, string> = { guards: "vs Guards", forwards: "vs Forwards", centers: "vs Centers" };

export const DEFENCE_COLUMNS: DefenceColumn[] = [
  { key: "club", label: "Club" },
  ...POSITIONS.flatMap((p): DefenceColumn[] => [
    { key: p, label: LABEL[p] },
    { key: `${p}-rank`, label: "Rank" },
  ]),
  { key: "all", label: "All positions" },
];

export type DefenceSort = { key: DefenceKey; direction: "descending" | "ascending" };

/** The first order: All positions, high to low. */
export const DEFENCE_FIRST_SORT: DefenceSort = { key: "all", direction: "descending" };

/** First click: A to Z for Club, 1 first for a Rank column, high to low for a value column. */
export const defenceFirstDirection = (key: DefenceKey): DefenceSort["direction"] =>
  key === "club" || key.endsWith("-rank") ? "ascending" : "descending";

/** Every club of the checked data, in the file's order. `image` turns a `crest_file` into an address or null. */
export function defenceProps(data: SiteData, image: (file: string | null) => string | null): DefenceProps {
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const rows = data.defenceVsPosition.clubs.map((r): DefenceRow => {
    const club = clubs.get(r.club);
    if (!club) throw new Error(`defence-vs-position.json lists club ${r.club}, which clubs.json does not hold`);
    return {
      club: r.club,
      name: club.short_name,
      nameKey: nameKey(club.short_name),
      abbr: club.fantasy_code,
      crest: image(club.crest_file),
      guards: r.guards,
      forwards: r.forwards,
      centers: r.centers,
      all: r.all,
    };
  });
  return { rows, ranked: rows.filter((r) => r.guards.rank !== null).length };
}

/** The colour band 1 (green, gives up the most) to 5 (red) of a rank: league fifths of the ranked clubs. */
export const rankBand = (rank: number, ranked: number) => Math.ceil((rank * 5) / ranked);

/** A value as shown: one decimal, or a dash when the club has played no game. */
export const valueText = (value: number | null) => (value === null ? "–" : value.toFixed(1));

function sortValue(row: DefenceRow, key: DefenceKey): number | string | null {
  if (key === "club") return row.nameKey;
  if (key === "all") return row.all;
  if (key.endsWith("-rank")) return row[key.slice(0, -"-rank".length) as Position].rank;
  return row[key as Position].value;
}

/** `rows` sorted by `sort`, unrounded; rows with a dash go last either way, ties keep their order. */
export function sortDefence(rows: DefenceRow[], sort: DefenceSort): DefenceRow[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return sign * (x < y ? -1 : x > y ? 1 : 0);
  });
}
