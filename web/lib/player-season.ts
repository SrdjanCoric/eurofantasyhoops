// The player page's season cards: "Fantasy points per round", "Price through the season" and
// "Game by game". The fantasy_points, price and games blocks of players/<slug>.json hold every
// number; this module only rounds, formats and colours them.
import type { ChartPoint } from "@/lib/line-chart";
import type { Club } from "@/lib/site-data";
import { MINUS, numberText, whole } from "@/lib/minus";
import { t } from "@/lib/text";

export type FantasyChartPoint = { round: number; missed: boolean; fantasy_points: number | null; won: boolean | null };
export type FantasyPointsBlock = {
  average: number | null;
  last3: number | null;
  last5: number | null;
  last10: number | null;
  best: number | null;
  credits: number | null;
  points_per_credit: number | null;
  chart: FantasyChartPoint[];
};
export type PriceMove = "rose" | "fell" | "same";
export type PriceRound = { round: number; price: number | null; move: PriceMove | null };
export type PriceBlock = {
  current: number | null;
  season_change: number | null;
  highest: number | null;
  lowest: number | null;
  rounds: PriceRound[];
};
export type GameEntry = {
  round: number;
  opponent: string;
  home: boolean;
  minutes: number;
  /** Null when the build's accuracy checks hid it. */
  pir: number | null;
  points: number;
  rebounds: number;
  assists: number;
  steals: number;
  blocks: number;
  // Optional: an export from before these fields shows a dash for each.
  /** Null when the build's accuracy checks hid it. */
  fantasy_points?: number | null;
  /** True when the fantasy game has not scored the game and the figure is computed from PIR. */
  fantasy_points_computed?: boolean;
  won?: boolean;
  started?: boolean;
  turnovers?: number;
  fouls?: number;
  fouls_drawn?: number;
  three_made?: number;
  /** Null when the feed did not give it; 0 is a real plus-minus. */
  plus_minus?: number | null;
};

const MISSING = "—";
/** The fantasy points chart and the price chart show this many rounds when the season is that old. */
const CHARTED = 12;

export type Kpi = { label: string; value: string };
export type LegendItem = { text: string; color?: string; ring?: boolean };
export type ChartProps = { label: string; points: ChartPoint[]; height: number };
/** A card with a KPI row and a chart, or a line instead of the chart when there is nothing to draw. */
export type ChartCardProps = { kpis: Kpi[]; chart: ChartProps | null; empty: string | null; legend: LegendItem[]; summary: string };

const decimals = (value: number | null, places: number) => (value === null ? MISSING : numberText(value, places));
const oneDecimal = (value: number | null) => decimals(value, 1);

/** One decimal without a trailing ".0", true minus sign: 19, 18.7, −1.8. */
export const trimmed = (value: number) => numberText(value, 1).replace(/[.,]0$/, "");

/** One decimal with its sign: "+1.1", "−0.4", "0.0". */
export function signedOneDecimal(value: number | null): string {
  if (value === null) return MISSING;
  const rounded = Number(value.toFixed(1));
  if (rounded === 0) return numberText(0, 1);
  return `${rounded > 0 ? "+" : MINUS}${numberText(Math.abs(rounded), 1)}`;
}

// An empty chart keeps the label it had before the text list instead of throwing.
const roundsName = (rounds: number[]) => t("player.roundsName", { first: String(rounds[0]), last: String(rounds[rounds.length - 1]) });

// ---- Fantasy points per round ----

export const NO_GAMES = t("player.noGames");

/** The dot colour of a game's unrounded fantasy points, with its legend text. */
const BANDS: { from: number; text: string; color: string }[] = [
  { from: 25, text: "25+", color: "var(--accent)" },
  { from: 15, text: "15–24", color: "var(--green)" },
  { from: 7, text: "7–14", color: "var(--fdr2)" },
  { from: -Infinity, text: "0–6", color: "var(--ink)" },
];
const band = (points: number) => BANDS.find((b) => points >= b.from)!;
const FANTASY_LEGEND: LegendItem[] = [...[...BANDS].reverse().map((b) => ({ text: b.text, color: b.color })), { text: t("player.legendWin"), ring: true }];

export function fantasyPointsCardProps(block: FantasyPointsBlock): ChartCardProps {
  const kpis = [
    { label: t("player.kpi.average"), value: oneDecimal(block.average) },
    { label: t("player.kpi.last", { count: 3 }), value: oneDecimal(block.last3) },
    { label: t("player.kpi.last", { count: 5 }), value: oneDecimal(block.last5) },
    { label: t("player.kpi.last", { count: 10 }), value: oneDecimal(block.last10) },
    { label: t("player.kpi.best"), value: oneDecimal(block.best) },
    { label: t("player.kpi.price"), value: oneDecimal(block.credits) },
    { label: t("compare.rank.perCredit"), value: decimals(block.points_per_credit, 2) },
  ];
  const points: ChartPoint[] = block.chart.map((p) =>
    p.fantasy_points === null
      ? { label: t("round.short", { round: p.round }), value: null, text: "", color: "var(--ink)" }
      : { label: t("round.short", { round: p.round }), value: p.fantasy_points, text: trimmed(p.fantasy_points), color: band(p.fantasy_points).color, ring: p.won === true },
  );
  const played = block.average !== null;
  return {
    kpis,
    chart: played ? { label: t("player.fantasyChart", { rounds: roundsName(block.chart.map((p) => p.round)) }), points, height: 210 } : null,
    empty: played ? null : NO_GAMES,
    legend: FANTASY_LEGEND,
    summary: played ? t("player.fantasySummary", { average: kpis[0].value, recent: kpis[1].value, count: 3 }) : t("player.noGamesShort"),
  };
}

// ---- Price through the season ----

export const NOT_LISTED = t("player.notListed");
export const NO_HISTORY = t("player.noHistory");

const MOVES: Record<PriceMove, LegendItem> = {
  rose: { text: t("player.priceRose"), color: "var(--green)" },
  fell: { text: t("player.priceFell"), color: "var(--red)" },
  same: { text: t("player.priceSame"), color: "var(--ink)" },
};

/** The price card; `fantasyId` is the player's id from players.json, null when the game does not carry him. */
export function priceCardProps(block: PriceBlock, fantasyId: number | null): ChartCardProps {
  const n = block.rounds.length || CHARTED;
  const kpis = [
    { label: t("player.kpi.current"), value: oneDecimal(block.current) },
    { label: t("player.kpi.season"), value: signedOneDecimal(block.season_change) },
    { label: t("player.kpi.highest", { count: n }), value: oneDecimal(block.highest) },
    { label: t("player.kpi.lowest", { count: n }), value: oneDecimal(block.lowest) },
  ];
  const empty = fantasyId === null ? NOT_LISTED : block.rounds.length === 0 ? NO_HISTORY : null;
  const points: ChartPoint[] = block.rounds.map((r) =>
    r.price === null
      ? { label: t("round.short", { round: r.round }), value: null, text: "", color: "var(--ink)" }
      : { label: t("round.short", { round: r.round }), value: r.price, text: numberText(r.price, 1), color: MOVES[r.move ?? "same"].color! },
  );
  return {
    kpis,
    chart: empty === null ? { label: t("player.priceChart", { rounds: roundsName(block.rounds.map((r) => r.round)) }), points, height: 258 } : null,
    empty,
    legend: [MOVES.rose, MOVES.fell, MOVES.same],
    summary: empty === null ? t("player.priceSummary", { credits: kpis[0].value, season: kpis[1].value }) : empty.replace(/\.$/, ""),
  };
}

// ---- Game by game ----

export type GameRow = GameEntry & { abbreviation: string };
export type GamesCardProps = { rows: GameRow[]; summary: string };

/** Newest first, as the export gives them; `clubs` turns the opponent's code into its shown abbreviation. */
export function gamesCardProps(games: GameEntry[], clubs: Club[]): GamesCardProps {
  const abbreviation = new Map(clubs.map((c) => [c.code, c.fantasy_code]));
  const rows = games.map((g) => ({ ...g, abbreviation: abbreviation.get(g.opponent) ?? g.opponent }));
  const last = rows[0];
  return {
    rows,
    summary: last
      ? t("player.gamesSummary", {
          round: last.round,
          game: t(last.home ? "game.vsCode" : "game.atCode", { club: last.abbreviation }),
          pir: last.pir === null ? MISSING : whole(Math.round(last.pir)),
          points: whole(Math.round(last.points)),
        })
      : t("player.noGamesShort"),
  };
}

export type GameSortKey =
  | "round"
  | "opponent"
  | "minutes"
  | "pir"
  | "points"
  | "rebounds"
  | "assists"
  | "steals"
  | "blocks"
  | "fantasy_points"
  | "won"
  | "started"
  | "turnovers"
  | "fouls"
  | "fouls_drawn"
  | "three_made"
  | "plus_minus";
export type GameSort = { key: GameSortKey; direction: "descending" | "ascending" } | null;

export const GAME_COLUMNS: { key: GameSortKey; label: string }[] = [
  { key: "round", label: t("player.col.round") },
  { key: "opponent", label: t("roundPreview.col.opponent") },
  { key: "minutes", label: t("club.col.min") },
  { key: "pir", label: "PIR" },
  { key: "points", label: "PTS" },
  { key: "rebounds", label: "REB" },
  { key: "assists", label: "AST" },
  { key: "steals", label: "STL" },
  { key: "blocks", label: "BLK" },
  { key: "fantasy_points", label: t("player.col.fpt") },
  { key: "won", label: t("player.col.wl") },
  { key: "started", label: t("player.col.start") },
  { key: "turnovers", label: "TO" },
  { key: "fouls", label: t("box.col.pf") },
  { key: "fouls_drawn", label: t("box.col.fd") },
  { key: "three_made", label: t("player.col.threeMade") },
  { key: "plus_minus", label: "+/−" },
];

/** A first click sorts high to low, the next low to high, and so on; a new column starts high to low. */
export function nextGameSort(sort: GameSort, key: GameSortKey): GameSort {
  if (sort === null || sort.key !== key) return { key, direction: "descending" };
  return { key, direction: sort.direction === "descending" ? "ascending" : "descending" };
}

/** The opponent cell as shown: "ASV (A)". */
export const opponentText = (row: GameRow) => t(row.home ? "game.home" : "game.away", { club: row.abbreviation });

/** The rows in the sort's order; a missing value goes last either way, and ties keep their order (newest first). */
export function sortGames(rows: GameRow[], sort: GameSort): GameRow[] {
  if (sort === null) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  const value = (row: GameRow): string | number | null => {
    if (sort.key === "opponent") return opponentText(row).toLowerCase();
    const v = row[sort.key];
    return v == null ? null : Number(v);
  };
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sign * (x < y ? -1 : x > y ? 1 : 0);
  });
}
