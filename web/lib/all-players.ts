// The all-players table's data, columns and sorting. Every number comes from all-players.json as
// `elfantasy site-data` computed it, with names and slugs from players.json, the shown club
// abbreviation and crest from clubs.json, the status tag from injuries.json and the next game from
// games.json; this module only looks them up, rounds them for display and orders the rows.
import { defenceProps, type DefenceProps } from "@/lib/defence-vs-position";
import { statusHint, tableStatus, type TableStatus } from "@/lib/injury-card";
import { smallPhoto } from "@/lib/player-image";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { playerHref } from "@/lib/round-cards";
import type { AllPlayersRow, PlayerFixture, SiteData } from "@/lib/site-data";
import { MINUS, numberText } from "@/lib/minus";

type NumberField = {
  [F in keyof AllPlayersRow]: AllPlayersRow[F] extends number | null ? F : never;
}[keyof AllPlayersRow];

/** Which view shows a column: both, the normal (statistics) view, or the fantasy analysis view. */
export type View = "both" | "stats" | "analysis";

type TextColumn = { key: "name" | "pos" | "club"; label: string; title?: string; view: "both" };
type NumberColumn = {
  key: string;
  label: string;
  title: string;
  view: View;
  value: (row: TableRow) => number | null;
  decimals: number;
  /** "bold": Fantasy pts and PIR in bold, as in the mock-up, unless sorted (the sorted column's cells are tinted instead). */
  look?: "bold";
  /** "signed": always with a sign, green or red away from zero; "percent": a whole percent. */
  format?: "signed" | "percent";
};
/** The Next 5 column: a row of difficulty chips. */
type ChipsColumn = { key: "sched"; label: string; title: string; view: "analysis" };
/** The Next game column: his club's next opponent and the day. */
type NextColumn = { key: "next"; label: string; title: string; view: "both" };
export type Column = TextColumn | NumberColumn | ChipsColumn | NextColumn;
export type ColumnKey = Column["key"];

export const isNumberColumn = (c: Column): c is NumberColumn => "value" in c;

/** Whether `column` is on screen in the analysis view (`analysis` true) or the normal view. */
export const inView = (column: Column, analysis: boolean) =>
  column.view === "both" || (column.view === "analysis") === analysis;

const avg = (key: string, label: string, title: string, field: NumberField, decimals = 1, view: View = "both"): NumberColumn => ({
  key,
  label,
  title,
  view,
  value: (row) => row.data[field],
  decimals,
});
const stat = (key: string, label: string, title: string, field: NumberField, decimals = 1) =>
  avg(key, label, title, field, decimals, "stats");
const analysis = (key: string, label: string, title: string, field: NumberField) =>
  avg(key, label, title, field, 1, "analysis");

/** Every column of both views in its desktop order, with the mock-up's keys, headers and hover texts. */
const ALL_COLUMNS: Column[] = [
  { key: "name", label: "Player", view: "both" },
  { key: "pos", label: "Pos", title: "G guard, F forward, C center", view: "both" },
  { key: "club", label: "Club", view: "both" },
  avg("cr", "Credits", "Price in the fantasy game", "credits"),
  { ...avg("fpt", "Fantasy pts", "Fantasy points per game", "fantasy_points"), look: "bold" },
  avg("f3", "Last 3", "Fantasy points, last 3 games played", "last3"),
  avg("f5", "Last 5", "Fantasy points, last 5 games played", "last5"),
  avg("val", "Fantasy pts/cr", "Fantasy points per credit", "points_per_credit", 2),
  stat("v5", "Last 5 pts/cr", "Fantasy points per game over the last 5 games played, per credit", "last5_per_credit", 2),
  stat("f30", "Fantasy pts/30", "Fantasy points per 30 minutes on court this season", "fantasy_points_per_30"),
  avg("own", "Own %", "Share of fantasy squads holding him", "ownership_pct"),
  { key: "next", label: "Next game", title: "His club's next game: the opponent (@ away) and the day", view: "both" },
  { key: "sched", label: "Next 5", title: "Next five opponents. Green is easier, red is harder", view: "analysis" },
  {
    key: "odb",
    label: "Opp D",
    title: "Fantasy points a regular (10+ minutes) at his position scores against the next opponent. Lower is harder",
    view: "analysis",
    value: (row) => row.oppD,
    decimals: 1,
  },
  avg("gp", "GP", "Games played", "games", 0),
  stat("min", "Min", "Minutes per game", "minutes"),
  { ...stat("pir", "PIR", "Performance index rating per game", "pir"), look: "bold" },
  stat("pts", "Points", "Points per game", "points"),
  stat("reb", "Reb", "Rebounds per game", "rebounds"),
  stat("oreb", "OReb", "Offensive rebounds per game", "off_rebounds"),
  stat("dreb", "DReb", "Defensive rebounds per game", "def_rebounds"),
  stat("ast", "Ast", "Assists per game", "assists"),
  stat("stl", "Stl", "Steals per game", "steals"),
  stat("blk", "Blk", "Blocks per game", "blocks"),
  stat("to", "TO", "Turnovers per game", "turnovers"),
  stat("pf", "PF", "Fouls committed per game", "fouls"),
  stat("fd", "FD", "Fouls drawn per game", "fouls_drawn"),
  stat("pps", "PPS", "Points per shot from the field", "points_per_shot", 2),
  stat("m2", "2PM", "Two-pointers made per game", "two_made"),
  stat("a2", "2PA", "Two-pointers tried per game", "two_attempted"),
  stat("p2", "2P%", "Two-point percentage", "two_pct"),
  stat("m3", "3PM", "Three-pointers made per game", "three_made"),
  stat("a3", "3PA", "Three-pointers tried per game", "three_attempted"),
  stat("p3", "3P%", "Three-point percentage", "three_pct"),
  stat("ftm", "FTM", "Free throws made per game", "ft_made"),
  stat("fta", "FTA", "Free throws tried per game", "ft_attempted"),
  stat("ftp", "FT%", "Free-throw percentage", "ft_pct"),
  stat("ts", "TS%", "True shooting percentage", "true_shooting_pct"),
  stat("efg", "eFG%", "Effective field-goal percentage", "effective_fg_pct"),
  // In both views: Fantasy analysis shows it, and the Columns picker offers it in the normal view.
  avg("minl3", "Min L3", "Minutes per game, last 3 games", "minutes_last3"),
  stat("sl3", "Starts L3", "Games started of the last 3 games", "starts_last3", 0),
  { ...analysis("dl3", "Δ L3", "Last 3 minus season fantasy points. Plus means he is heating up", "last3_change"), format: "signed" },
  analysis("fpi", "FPI", "Top-fifth score: he has beaten this in about one game out of five", "ceiling"),
  analysis("usg", "USG%", "Share of his club's attacks he finishes while on court", "usage_pct"),
  { ...analysis("diff", "Diff", "Fantasy points minus price", "price_difference"), format: "signed" },
  { ...analysis("x1", "Hit 1×", "Share of games where his fantasy points reached his price", "hit_rate_1x"), format: "percent" },
  {
    ...analysis("x15", "Hit 1.5×", "Share of games where his fantasy points reached 1.5 times his price", "hit_rate_1_5x"),
    format: "percent",
  },
];

/** The columns the table shows: Next 5 (difficulty chips) only while predictions are shown. */
export const COLUMNS: Column[] = ALL_COLUMNS.filter((column) => SHOW_PREDICTIONS || column.key !== "sched");

/** The normal view's columns before the visitor picks more. */
export const DEFAULT_COLUMNS: ColumnKey[] = ["name", "pos", "club", "cr", "fpt", "f3", "f5", "val", "own", "next"];

/** The normal view's other columns, in table order: the ones the Columns button can add. */
export const PICKABLE_COLUMNS: Column[] = COLUMNS.filter((c) => c.view !== "analysis" && !DEFAULT_COLUMNS.includes(c.key));

/**
 * Whether `column` is on screen. The analysis view shows its own set; the normal view shows the
 * default columns, the ones in `picked`, and the column the table is sorted by, so a sort chosen
 * from the Sort picker or a link is never invisible.
 */
export function isShown(column: Column, analysis: boolean, picked: ReadonlySet<ColumnKey>, sortKey: ColumnKey): boolean {
  // The sorted column always shows, in either view, so a sort never orders rows by a hidden number.
  if (column.key === sortKey) return true;
  if (!inView(column, analysis)) return false;
  return analysis || DEFAULT_COLUMNS.includes(column.key) || picked.has(column.key);
}

/** The browser storage key for the picked columns: a JSON list of column keys. */
export const COLUMNS_KEY = "efh-columns";

/** The picked columns kept in this browser; anything unreadable, or a browser that refuses storage, counts as none. */
export function readPickedColumns(): ColumnKey[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(COLUMNS_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return PICKABLE_COLUMNS.map((c) => c.key).filter((key) => value.includes(key));
  } catch {
    return [];
  }
}

export function writePickedColumns(keys: ColumnKey[]) {
  try {
    window.localStorage.setItem(COLUMNS_KEY, JSON.stringify(keys));
  } catch {
    // No storage: the choice holds until the page is closed.
  }
}

/** On a phone these columns lead, in this order; the rest follow in the desktop order. */
const PHONE_LEAD: ColumnKey[] = ["name", "cr", "fpt", "f5", "val", "f3", "pos", "club"];

export function phoneColumns(): Column[] {
  const lead = PHONE_LEAD.map((key) => COLUMNS.find((c) => c.key === key)!);
  return [...lead, ...COLUMNS.filter((c) => !PHONE_LEAD.includes(c.key))];
}

/** The columns sorted A to Z (Next 5: easiest first; Next game: soonest first) on the first click; every other column goes high to low first. */
const LOW_FIRST: ColumnKey[] = ["name", "pos", "club", "sched", "next"];

export type Direction = "descending" | "ascending";
export type Sort = { key: ColumnKey; direction: Direction };

/** The first-load order: fantasy points high to low (the file's own order). */
export const FIRST_SORT: Sort = { key: "fpt", direction: "descending" };

export const firstDirection = (key: ColumnKey): Direction => (LOW_FIRST.includes(key) ? "ascending" : "descending");

/** The `?sort=` values the season leaders card links with; each sorts the column of the same key. */
const ADDRESS_SORT = new Set<ColumnKey>(["pir", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "min", "fpt", "m3", "fd"]);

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
  /** True when he has left that club (players.json left_club_on): no next game, fixtures or Opp D. */
  left: boolean;
  /** The one tag after his name, from his injuries.json status. */
  status: TableStatus | null;
  /** The tag's hover (long-press) text: an Uncertain tag's reason, else null (see statusHint). */
  statusHint: string | null;
  /** His club's next game, or null when it has none with a tip-off. */
  nextGame: NextGame | null;
  /** His next games from player-difficulty.json, in order; empty when he has none. */
  next5: Chip[];
  /** Opp D: conceded at his position in his club's first upcoming fixture, or null. */
  oppD: number | null;
  data: AllPlayersRow;
};

/** The opponent's shown abbreviation, whether his club is at home, and the tip-off (a UTC time). */
export type NextGame = { opponent: string; home: boolean; tipoff: string };

/** A Next 5 chip: the opponent as shown, the level 1 to 5 (or null for a plain chip) and the hover text. */
export type Chip = { text: string; level: number | null; title: string };

/** The chip for one of his fixtures; `abbr` is the opponent's shown abbreviation. */
export function chip(fixture: PlayerFixture, abbr: string): Chip {
  const venue = fixture.home ? "home" : "away";
  const difficulty = fixture.level === null ? "difficulty not known" : `difficulty ${fixture.level} of 5`;
  return {
    text: fixture.home ? abbr : abbr.toLowerCase(),
    level: fixture.level,
    title: `Round ${fixture.round} · ${venue} v ${abbr} · ${difficulty}`,
  };
}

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
  const fixtures = new Map(data.playerDifficulty.players.map((p) => [p.code, p.fixtures]));
  const listed = new Map(data.injuries.entries.map((e) => [e.player_code, e]));
  const next = nextGames(data);
  const abbr = (code: string) => {
    const club = clubs.get(code);
    if (!club) throw new Error(`player-difficulty.json names opponent ${code}, which clubs.json does not hold`);
    return club.fantasy_code;
  };
  const rows = data.allPlayers.players.map((r): TableRow => {
    const p = players.get(r.code);
    if (!p) throw new Error(`all-players.json lists player ${r.code}, which players.json does not hold`);
    const club = clubs.get(r.club);
    if (!club) throw new Error(`all-players.json puts player ${r.code} at club ${r.club}, which clubs.json does not hold`);
    const left = p.left_club_on !== null;
    return {
      code: r.code,
      name: p.name,
      nameKey: nameKey(p.name),
      href: playerHref(p.slug),
      photo: smallPhoto(p, image),
      position: r.position,
      role: r.role,
      abbr: club.fantasy_code,
      crest: image(club.crest_file),
      left,
      status: tableStatus(listed.get(r.code)?.status),
      statusHint: statusHint(listed.get(r.code)),
      nextGame: left ? null : (next.get(r.club) ?? null),
      next5: SHOW_PREDICTIONS ? (fixtures.get(r.code) ?? []).map((f) => chip(f, abbr(f.opponent))) : [],
      oppD: left || r.position === null ? null : (data.difficulty.clubs[r.club]?.[0]?.positions[r.position].conceded ?? null),
      data: r,
    };
  });
  return { rows, defence: defenceProps(data, image) };
}

/**
 * Each club's next game: its earliest unplayed game that has a tip-off, the rule all-players.json
 * uses for `next_tipoff`. A tie keeps the first in games.json.
 */
function nextGames(data: SiteData): Map<string, NextGame> {
  const abbr = new Map(data.clubs.map((c) => [c.code, c.fantasy_code]));
  const found = new Map<string, NextGame>();
  for (const g of data.games) {
    if (g.played || g.date === null) continue;
    for (const [club, opponent, home] of [[g.home, g.away, true], [g.away, g.home, false]] as const) {
      const known = found.get(club);
      if (known && known.tipoff <= g.date) continue;
      const shown = abbr.get(opponent);
      if (!shown) throw new Error(`games.json names club ${opponent}, which clubs.json does not hold`);
      found.set(club, { opponent: shown, home, tipoff: g.date });
    }
  }
  return found;
}

/** The Next game cell: "vs OLY · Fri" at home, "@ OLY · Fri" away, the day from `weekday`; a dash with none. */
export function nextGameText(game: NextGame | null, weekday: (iso: string) => string): string {
  if (game === null) return "–";
  return `${game.home ? "vs" : "@"} ${game.opponent} · ${weekday(game.tipoff)}`;
}

/**
 * A number cell as shown: rounded to the column's decimals, always signed for a "signed" column,
 * a whole percent for a "percent" column, or a dash when there is no value.
 */
export function cellText(column: NumberColumn, row: TableRow): string {
  const value = column.value(row);
  if (value === null) return "–";
  if (column.format === "percent") return `${numberText(value, 0)}%`;
  const shown = numberText(value, column.decimals);
  return column.format === "signed" && !shown.startsWith(MINUS) ? `+${shown}` : shown;
}

/** The colour of a signed cell: "up-t" above +0.05, "dn-t" below −0.05, "" between or with no value. */
export function tone(column: NumberColumn, row: TableRow): "up-t" | "dn-t" | "" {
  const value = column.value(row);
  if (value === null) return "";
  return value > 0.05 ? "up-t" : value < -0.05 ? "dn-t" : "";
}

/** The Next 5 sort value: the average level of his chips that have one, or null with none. */
function averageLevel(chips: Chip[]): number | null {
  const levels = chips.flatMap((c) => (c.level === null ? [] : [c.level]));
  return levels.length === 0 ? null : levels.reduce((a, b) => a + b, 0) / levels.length;
}

function sortValue(row: TableRow, key: ColumnKey): number | string | null {
  if (key === "name") return row.nameKey;
  if (key === "pos") return row.position;
  if (key === "club") return row.abbr;
  if (key === "sched") return averageLevel(row.next5);
  if (key === "next") return row.nextGame?.tipoff ?? null;
  const column = COLUMNS.find((c) => c.key === key);
  return column && isNumberColumn(column) ? column.value(row) : null;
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
