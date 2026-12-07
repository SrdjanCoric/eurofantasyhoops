// The player page's cards "Career season by season" and "Against each opponent". The career and
// opponents blocks of players/<slug>.json hold every number and the default row order; this module
// looks up clubs, formats, and sorts on a header click.
import type { Kpi } from "@/lib/player-season";
import type { Club } from "@/lib/site-data";
import { numberText, whole as signedWhole } from "@/lib/minus";
import { t } from "@/lib/text";
import { seasonLabelText } from "@/lib/format-language";

type Image = (file: string | null) => string | null;

export type CareerAverage = { minutes: number | null; pir: number | null; points: number | null; rebounds: number | null; assists: number | null };
export type CareerRowEntry = {
  season: string;
  season_label: string;
  current: boolean;
  club: string;
  club_name: string | null;
  games: number;
  minutes: number;
  pir: number;
  points: number;
  rebounds: number;
  assists: number;
};
export type CareerBlock = {
  first_season: string;
  first_season_label: string;
  seasons: number;
  clubs: number;
  totals: { games: number; points: number; rebounds: number; assists: number };
  average: CareerAverage;
  rows: CareerRowEntry[];
};
export type OpponentRowEntry = {
  club: string;
  club_name: string | null;
  next: boolean;
  games: number;
  minutes: number;
  points: number;
  rebounds: number;
  assists: number;
  max_pir: number;
  pir: number;
};
export type OpponentsBlock = { season_labels: string[]; rows: OpponentRowEntry[] };

/** How a club is shown: a current club by its crest, abbreviation and short name; any other by the placeholder, its code and its name. */
export type ShownClub = { code: string; abbreviation: string; name: string; crest: string | null };

export type CareerRow = {
  key: string;
  season: string;
  /** The season code, which sorts by time. */
  seasonCode: string;
  current: boolean;
  club: ShownClub;
  games: number;
  minutes: number;
  pir: number;
  points: number;
  rebounds: number;
  assists: number;
};
export type CareerTotalRow = { games: string; minutes: string; pir: string; points: string; rebounds: string; assists: string };
export type CareerCardProps = {
  /** null when there is nothing to show. */
  chip: string | null;
  kpis: Kpi[];
  rows: CareerRow[];
  total: CareerTotalRow | null;
  note: string;
  /** The text shown instead of the numbers and the table; null when he has games. */
  empty: string | null;
  summary: string;
};

export type OpponentRow = {
  club: ShownClub;
  next: boolean;
  games: number;
  minutes: number;
  points: number;
  rebounds: number;
  assists: number;
  maxPir: number;
  pir: number;
};
export type OpponentsCardProps = { line: string | null; rows: OpponentRow[]; empty: string | null; summary: string };

const noStop = (line: string) => line.replace(/\.$/, "");
export const oneDecimal = (value: number | null) => (value === null ? "—" : numberText(value, 1));
export const whole = (value: number) => signedWhole(Math.round(value));

export const noGamesSince = (firstSeason: string) => t("career.noGamesSince", { season: seasonLabelText(firstSeason) });

function shownClub(code: string, formerName: string | null, clubs: Club[], image: Image): ShownClub {
  const club = clubs.find((c) => c.code === code);
  if (club) return { code, abbreviation: club.fantasy_code, name: club.short_name, crest: image(club.crest_file) };
  return { code, abbreviation: code, name: formerName ?? code, crest: null };
}

export function careerCardProps(block: CareerBlock, clubs: Club[], image: Image): CareerCardProps {
  const note = t("career.note");
  if (block.rows.length === 0) {
    const empty = noGamesSince(block.first_season_label);
    return { chip: null, kpis: [], rows: [], total: null, note, empty, summary: noStop(empty) };
  }
  const careerPir = oneDecimal(block.average.pir);
  return {
    chip: t("career.chip", { seasons: t("career.seasons", { count: block.seasons }), clubs: t("career.clubs", { count: block.clubs }) }),
    kpis: [
      { label: t("career.games"), value: whole(block.totals.games) },
      { label: t("stat.points"), value: whole(block.totals.points) },
      { label: t("stat.rebounds"), value: whole(block.totals.rebounds) },
      { label: t("stat.assists"), value: whole(block.totals.assists) },
      { label: t("career.pir"), value: careerPir },
    ],
    rows: block.rows.map((r) => ({
      key: `${r.season}-${r.club}`,
      season: seasonLabelText(r.season_label),
      seasonCode: r.season,
      current: r.current,
      club: shownClub(r.club, r.club_name, clubs, image),
      games: r.games,
      minutes: r.minutes,
      pir: r.pir,
      points: r.points,
      rebounds: r.rebounds,
      assists: r.assists,
    })),
    total: {
      games: whole(block.totals.games),
      minutes: oneDecimal(block.average.minutes),
      pir: careerPir,
      points: oneDecimal(block.average.points),
      rebounds: oneDecimal(block.average.rebounds),
      assists: oneDecimal(block.average.assists),
    },
    note,
    empty: null,
    summary: t("career.summary", { seasons: t("career.seasons", { count: block.seasons }), games: t("club.games", { count: block.totals.games }), pir: careerPir }),
  };
}

export function opponentsCardProps(block: OpponentsBlock, firstSeason: string, clubs: Club[], image: Image): OpponentsCardProps {
  if (block.rows.length === 0) {
    const empty = noGamesSince(firstSeason);
    return { line: null, rows: [], empty, summary: noStop(empty) };
  }
  const rows = block.rows.map((r) => ({
    club: shownClub(r.club, r.club_name, clubs, image),
    next: r.next,
    games: r.games,
    minutes: r.minutes,
    points: r.points,
    rebounds: r.rebounds,
    assists: r.assists,
    maxPir: r.max_pir,
    pir: r.pir,
  }));
  const count = t("career.opponents", { count: rows.length });
  const next = rows.find((r) => r.next);
  return {
    line: t("career.opponentsLine", { opponents: count, count: block.season_labels.length, seasons: block.season_labels.map((label) => seasonLabelText(label)).join(", ") }),
    rows,
    empty: null,
    summary: next ? t("career.opponentsNext", { opponents: count, club: next.club.name, points: oneDecimal(next.points) }) : count,
  };
}

// ---- sorting ----

export type SortDirection = "descending" | "ascending";
export type Sort<K extends string> = { key: K; direction: SortDirection } | null;

/** The first click sorts highest first (A to Z for a name column), the next click the other way. */
export function nextSort<K extends string>(sort: Sort<K>, key: K, nameKey: K): Sort<K> {
  const first: SortDirection = key === nameKey ? "ascending" : "descending";
  if (sort === null || sort.key !== key) return { key, direction: first };
  return { key, direction: sort.direction === "descending" ? "ascending" : "descending" };
}

const collator = new Intl.Collator("en", { sensitivity: "base" });

/** The rows in the sort's order; ties keep the default order. */
function sortRows<R, K extends string>(rows: R[], sort: Sort<K>, value: (row: R, key: K) => number | string): R[] {
  if (sort === null) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a, sort.key);
    const y = value(b, sort.key);
    const order = typeof x === "string" && typeof y === "string" ? collator.compare(x, y) : x < y ? -1 : x > y ? 1 : 0;
    return sign * order;
  });
}

export type CareerKey = "season" | "club" | "games" | "minutes" | "pir" | "points" | "rebounds" | "assists";
export type OpponentKey = "opponent" | "games" | "minutes" | "points" | "rebounds" | "assists" | "maxPir" | "pir";

export const CAREER_COLUMNS: { key: CareerKey; label: string }[] = [
  { key: "season", label: t("career.col.season") },
  { key: "club", label: t("injuries.col.club") },
  { key: "games", label: t("club.col.gp") },
  { key: "minutes", label: t("club.col.min") },
  { key: "pir", label: "PIR" },
  { key: "points", label: "PTS" },
  { key: "rebounds", label: "REB" },
  { key: "assists", label: "AST" },
];
export const CAREER_PHONE_ORDER: CareerKey[] = ["season", "club", "games", "pir", "points", "minutes", "rebounds", "assists"];

export const OPPONENT_COLUMNS: { key: OpponentKey; label: string }[] = [
  { key: "opponent", label: t("roundPreview.col.opponent") },
  { key: "games", label: t("club.col.gp") },
  { key: "minutes", label: t("club.col.min") },
  { key: "points", label: "PTS" },
  { key: "rebounds", label: "REB" },
  { key: "assists", label: "AST" },
  { key: "maxPir", label: t("career.col.max") },
  { key: "pir", label: "PIR" },
];
export const OPPONENT_PHONE_ORDER: OpponentKey[] = ["opponent", "games", "pir", "points", "minutes", "rebounds", "assists", "maxPir"];

/** The columns in the order a phone or a wider screen shows them. */
export function ordered<K extends string, C extends { key: K; label: string }>(columns: C[], phoneOrder: K[], phone: boolean): C[] {
  return phone ? phoneOrder.map((key) => columns.find((c) => c.key === key)!) : columns;
}

export const sortCareer = (rows: CareerRow[], sort: Sort<CareerKey>) =>
  sortRows(rows, sort, (row, key) => (key === "season" ? row.seasonCode : key === "club" ? row.club.abbreviation : row[key]));

export const sortOpponents = (rows: OpponentRow[], sort: Sort<OpponentKey>) =>
  sortRows(rows, sort, (row, key) => (key === "opponent" ? row.club.name : row[key]));
