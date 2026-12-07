// The player page's cards "Season records form vs average", "Per-game averages all stats" and
// "Form trend per round". The records, averages and trend blocks of players/<slug>.json hold every
// number; this module only rounds, formats and colours them.
import { signedOneDecimal, type ChartProps, type Kpi } from "@/lib/player-season";
import type { ChartPoint } from "@/lib/line-chart";
import { numberText, whole as signedWhole } from "@/lib/minus";
import { t } from "@/lib/text";

export type FormRow = { season: number | null; last5: number | null; change: number | null };
export type FormStat = "pir" | "points" | "rebounds" | "assists" | "minutes";
export type RecordsBlock = {
  double_doubles: number;
  max_pir: number | null;
  max_points: number | null;
  max_rebounds: number | null;
  max_assists: number | null;
  form: Record<FormStat, FormRow>;
};
export type AveragesBlock = {
  games: number;
  points: number | null;
  rebounds: number | null;
  off_rebounds: number | null;
  def_rebounds: number | null;
  assists: number | null;
  steals: number | null;
  blocks: number | null;
  turnovers: number | null;
  fouls: number | null;
  minutes: number | null;
  pir: number | null;
  assists_per_turnover: number | null;
  two_pct: number | null;
  three_pct: number | null;
  ft_pct: number | null;
  effective_fg_pct: number | null;
};
export type TrendStat = "pir" | "points" | "rebounds" | "assists" | "steals" | "blocks" | "turnovers" | "minutes" | "threes_made";
export type TrendPoint = { round: number; missed: boolean } & Record<TrendStat, number | null>;

export type FormTableRow = { stat: string; season: string; last5: string; change: string; tone: "up" | "down" | null };
export type RecordsCardProps = { chip: string; kpis: Kpi[]; rows: FormTableRow[]; summary: string };
export type AveragesCardProps = { chip: string; tiles: Kpi[]; summary: string };
export type TrendChart = { name: string; chart: ChartProps };
/** `charts` is null for a player with no game; the first chart (PIR) is the one shown at first. */
export type TrendCardProps = { charts: TrendChart[] | null; summary: string };

const MISSING = "—";
const NONE = t("player.noGamesShort");

const decimals = (value: number | null, places: number) => (value === null ? MISSING : numberText(value, places));
const oneDecimal = (value: number | null) => decimals(value, 1);
const whole = (value: number) => signedWhole(Math.round(value));
const wholeOrMissing = (value: number | null) => (value === null ? MISSING : whole(value));

// ---- Season records form vs average ----

const FORM_ROWS: [FormStat, string][] = [
  ["pir", "PIR"],
  ["points", "PTS"],
  ["rebounds", "REB"],
  ["assists", "AST"],
  ["minutes", "MIN"],
];

/** Green above 0.0 and red below it, by the value rounded to one decimal; none at 0.0. */
function tone(change: number | null): FormTableRow["tone"] {
  const sign = change === null ? 0 : Math.sign(Number(change.toFixed(1)));
  return sign > 0 ? "up" : sign < 0 ? "down" : null;
}

export function recordsCardProps(block: RecordsBlock): RecordsCardProps {
  const rows = FORM_ROWS.map(([key, stat]) => {
    const row = block.form[key];
    return { stat, season: oneDecimal(row.season), last5: oneDecimal(row.last5), change: signedOneDecimal(row.change), tone: tone(row.change) };
  });
  const maxPir = wholeOrMissing(block.max_pir);
  return {
    chip: t("records.doubleDoubles", { count: block.double_doubles }),
    kpis: [
      { label: t("about.consistency.max"), value: maxPir },
      { label: t("records.maxPoints"), value: wholeOrMissing(block.max_points) },
      { label: t("records.maxRebounds"), value: wholeOrMissing(block.max_rebounds) },
      { label: t("records.maxAssists"), value: wholeOrMissing(block.max_assists) },
    ],
    rows,
    summary: block.max_pir === null ? NONE : t("records.summary", { max: maxPir, count: 5, last: rows[0].last5, change: rows[0].change }),
  };
}

// ---- Per-game averages all stats ----

const AVERAGE_TILES: [Exclude<keyof AveragesBlock, "games">, string, number][] = [
  ["points", "PTS", 1],
  ["rebounds", "REB", 1],
  ["off_rebounds", t("avg.oreb"), 1],
  ["def_rebounds", t("avg.dreb"), 1],
  ["assists", "AST", 1],
  ["steals", "STL", 1],
  ["blocks", "BLK", 1],
  ["turnovers", t("avg.tov"), 1],
  ["fouls", t("records.fouls"), 1],
  ["minutes", "MIN", 1],
  ["pir", "PIR", 1],
  ["assists_per_turnover", "AST/TO", 2],
  ["two_pct", t("col.p2"), 1],
  ["three_pct", "3P%", 1],
  ["ft_pct", "FT%", 1],
  ["effective_fg_pct", t("teamStat.col.efgPct"), 1],
];

export function averagesCardProps(block: AveragesBlock): AveragesCardProps {
  const tiles = AVERAGE_TILES.map(([key, label, places]) => ({ label, value: decimals(block[key], places) }));
  const shown = (key: keyof AveragesBlock) => tiles[AVERAGE_TILES.findIndex(([k]) => k === key)].value;
  return {
    chip: t("club.games", { count: block.games }),
    tiles,
    summary:
      block.games === 0
        ? NONE
        : t("records.averagesSummary", { pts: shown("points"), reb: shown("rebounds"), ast: shown("assists"), min: shown("minutes") }),
  };
}

// ---- Form trend per round ----

const TREND_STATS: [TrendStat, string][] = [
  ["pir", "PIR"],
  ["points", "PTS"],
  ["rebounds", "REB"],
  ["assists", "AST"],
  ["steals", "STL"],
  ["blocks", "BLK"],
  ["turnovers", t("avg.tov")],
  ["minutes", "MIN"],
  ["threes_made", t("player.col.threeMade")],
];

/** Lower than the fantasy points chart, as in the mock-up. */
const TREND_HEIGHT = 170;

function trendChart(points: TrendPoint[], key: TrendStat, name: string): ChartProps {
  const chartPoints: ChartPoint[] = points.map((p) => {
    const value = p[key];
    if (p.missed || value === null) return { label: t("round.short", { round: p.round }), value: null, text: "", color: "var(--accent)" };
    const rounded = Math.round(value);
    return { label: t("round.short", { round: p.round }), value: rounded, text: signedWhole(rounded), color: "var(--accent)" };
  });
  return {
    label: t("records.trendChart", { name, first: points[0].round, last: points[points.length - 1].round }),
    points: chartPoints,
    height: TREND_HEIGHT,
  };
}

export function trendCardProps(points: TrendPoint[]): TrendCardProps {
  const played = points.filter((p) => !p.missed);
  if (played.length === 0) return { charts: null, summary: NONE };
  const last = played.slice(-3).map((p) => whole(p.pir!));
  return {
    charts: TREND_STATS.map(([key, name]) => ({ name, chart: trendChart(points, key, name) })),
    summary: t("records.trendSummary", { count: last.length, values: last.join(", ") }),
  };
}
