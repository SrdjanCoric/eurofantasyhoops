// The all-players table's data, columns and sorting. Every number comes from all-players.json as
// `elfantasy site-data` computed it, with names and slugs from players.json and the shown club
// abbreviation and crest from clubs.json; this module only looks them up, rounds them for display
// and orders the rows.
import { defenceProps, type DefenceProps } from "@/lib/defence-vs-position";
import { playerHref } from "@/lib/round-cards";
import type { AllPlayersRow, SiteData } from "@/lib/site-data";

type NumberField = {
  [F in keyof AllPlayersRow]: AllPlayersRow[F] extends number | null ? F : never;
}[keyof AllPlayersRow];

type TextColumn = { key: "name" | "pos" | "club"; label: string; title?: string };
type NumberColumn = {
  key: string;
  label: string;
  title: string;
  field: NumberField;
  decimals: number;
  /** "hi": the emphasised Pts cell; "bold": PIR in bold, as in the mock-up. */
  look?: "hi" | "bold";
};
export type Column = TextColumn | NumberColumn;
export type ColumnKey = Column["key"];

export const isNumberColumn = (c: Column): c is NumberColumn => "field" in c;

const avg = (key: string, label: string, title: string, field: NumberField, decimals = 1): NumberColumn => ({
  key,
  label,
  title,
  field,
  decimals,
});

/** The columns in their desktop order, with the mock-up's keys, headers and hover texts. */
export const COLUMNS: Column[] = [
  { key: "name", label: "Player" },
  { key: "pos", label: "Pos", title: "G guard, F forward, C center" },
  { key: "club", label: "Club" },
  avg("cr", "Credits", "Price in the fantasy game", "credits"),
  { ...avg("fpt", "Pts", "Fantasy points per game", "fantasy_points"), look: "hi" },
  avg("f3", "Last 3", "Fantasy points, last 3 games played", "last3"),
  avg("f5", "Last 5", "Fantasy points, last 5 games played", "last5"),
  avg("val", "Pts/cr", "Fantasy points per credit", "points_per_credit", 2),
  avg("own", "Own %", "Share of fantasy squads holding him", "ownership_pct"),
  avg("gp", "GP", "Games played", "games", 0),
  avg("min", "Min", "Minutes per game", "minutes"),
  { ...avg("pir", "PIR", "Performance index rating per game", "pir"), look: "bold" },
  avg("pts", "Points", "Points per game", "points"),
  avg("reb", "Reb", "Rebounds per game", "rebounds"),
  avg("oreb", "OReb", "Offensive rebounds per game", "off_rebounds"),
  avg("dreb", "DReb", "Defensive rebounds per game", "def_rebounds"),
  avg("ast", "Ast", "Assists per game", "assists"),
  avg("stl", "Stl", "Steals per game", "steals"),
  avg("blk", "Blk", "Blocks per game", "blocks"),
  avg("to", "TO", "Turnovers per game", "turnovers"),
  avg("pf", "PF", "Fouls committed per game", "fouls"),
  avg("fd", "FD", "Fouls drawn per game", "fouls_drawn"),
  avg("pps", "PPS", "Points per shot from the field", "points_per_shot", 2),
  avg("m2", "2PM", "Two-pointers made per game", "two_made"),
  avg("a2", "2PA", "Two-pointers tried per game", "two_attempted"),
  avg("p2", "2P%", "Two-point percentage", "two_pct"),
  avg("m3", "3PM", "Three-pointers made per game", "three_made"),
  avg("a3", "3PA", "Three-pointers tried per game", "three_attempted"),
  avg("p3", "3P%", "Three-point percentage", "three_pct"),
  avg("ftm", "FTM", "Free throws made per game", "ft_made"),
  avg("fta", "FTA", "Free throws tried per game", "ft_attempted"),
  avg("ftp", "FT%", "Free-throw percentage", "ft_pct"),
  avg("ts", "TS%", "True shooting percentage", "true_shooting_pct"),
  avg("efg", "eFG%", "Effective field-goal percentage", "effective_fg_pct"),
];

/** On a phone these columns lead, in this order; the rest follow in the desktop order. */
const PHONE_LEAD: ColumnKey[] = ["name", "cr", "fpt", "f5", "val", "f3", "pos", "club"];

export function phoneColumns(): Column[] {
  const lead = PHONE_LEAD.map((key) => COLUMNS.find((c) => c.key === key)!);
  return [...lead, ...COLUMNS.filter((c) => !PHONE_LEAD.includes(c.key))];
}

/** The columns sorted A to Z on the first click; every other column goes high to low first. */
const A_TO_Z_FIRST: ColumnKey[] = ["name", "pos", "club"];

export type Direction = "descending" | "ascending";
export type Sort = { key: ColumnKey; direction: Direction };

/** The first-load order: Pts high to low (the file's own order). */
export const FIRST_SORT: Sort = { key: "fpt", direction: "descending" };

export const firstDirection = (key: ColumnKey): Direction => (A_TO_Z_FIRST.includes(key) ? "ascending" : "descending");

/** The `?sort=` values the season leaders card links with; each sorts the column of the same key. */
const ADDRESS_SORT = new Set<ColumnKey>(["pir", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "min", "fpt"]);

/** The column `?sort=<key>` in `search` asks for, high to low; null when it names none. */
export function sortFromAddress(search: string): Sort | null {
  const value = new URLSearchParams(search).get("sort");
  if (!value || !ADDRESS_SORT.has(value)) return null;
  return { key: value, direction: "descending" };
}

export type TableRow = {
  code: string;
  name: string;
  /** The name without capitals or accents, for sorting. */
  nameKey: string;
  href: string;
  photo: string | null;
  position: string | null;
  /** His role in all-players.json, or null when he has too few games or minutes for one. */
  role: string | null;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  crest: string | null;
  status: "out" | "doubtful" | null;
  nextTipoff: string | null;
  data: AllPlayersRow;
};

/** `defence`: the clubs table the section switches to with its "Defence vs position" button. */
export type AllPlayersProps = { rows: TableRow[]; defence: DefenceProps };

/** A name compared without capitals or accents. */
export const nameKey = (name: string) => name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Everything the table shows, from the checked data, in the file's order. `image` turns a
 * `photo_file` or `crest_file` into the address the page shows, or null for the placeholder.
 */
export function allPlayersProps(data: SiteData, image: (file: string | null) => string | null): AllPlayersProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const rows = data.allPlayers.players.map((r): TableRow => {
    const p = players.get(r.code);
    if (!p) throw new Error(`all-players.json lists player ${r.code}, which players.json does not hold`);
    const club = clubs.get(r.club);
    if (!club) throw new Error(`all-players.json puts player ${r.code} at club ${r.club}, which clubs.json does not hold`);
    return {
      code: r.code,
      name: p.name,
      nameKey: nameKey(p.name),
      href: playerHref(p.slug),
      photo: image(p.photo_file),
      position: r.position,
      role: r.role,
      abbr: club.fantasy_code,
      crest: image(club.crest_file),
      status: r.status,
      nextTipoff: r.next_tipoff,
      data: r,
    };
  });
  return { rows, defence: defenceProps(data, image) };
}

/** A number cell as shown: rounded to the column's decimals, or a dash when there is no value. */
export function cellText(column: NumberColumn, row: TableRow): string {
  const value = row.data[column.field];
  return value === null ? "–" : value.toFixed(column.decimals);
}

function sortValue(row: TableRow, key: ColumnKey): number | string | null {
  if (key === "name") return row.nameKey;
  if (key === "pos") return row.position;
  if (key === "club") return row.abbr;
  const column = COLUMNS.find((c) => c.key === key);
  return column && isNumberColumn(column) ? row.data[column.field] : null;
}

/** `rows` sorted by `sort`, unrounded; rows with no value go last either way, ties keep their order. */
export function sortRows(rows: TableRow[], sort: Sort): TableRow[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return sign * (x < y ? -1 : x > y ? 1 : 0);
  });
}
