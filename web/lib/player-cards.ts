// The player page's four small cards: "Role minutes trend", "Consistency captain", "Shooting
// percentages" and "Splits". The minutes_trend, consistency, shooting and splits blocks of
// players/<slug>.json hold every number; this module only rounds, formats and colours them.
import type { AllPlayersRow } from "@/lib/site-data";
import { NO_GAMES, signedOneDecimal } from "@/lib/player-season";

export type MinutesTrendBlock = {
  last5: number | null;
  season: number | null;
  started_pct: number | null;
  plus_minus: number | null;
  trend: number | null;
};
export type ConsistencyBlock = {
  captain_score: number | null;
  min_pir: number | null;
  max_pir: number | null;
  spread: number | null;
  above_average_pct: number | null;
};
export type ShootingBlock = {
  points_per_shot: number | null;
  two_pct: number | null;
  three_pct: number | null;
  ft_pct: number | null;
  true_shooting_pct: number | null;
  effective_fg_pct: number | null;
};
export type Split = { games: number; pir: number | null; points: number | null };
export type SplitsBlock = { home: Split; away: Split; wins: Split; losses: Split };

export type Tile = { label: string; value: string; tone?: "pos" | "neg"; wide?: boolean };
export type TrendChip = { text: string; tone: "up" | "down" | null };
export type MinutesCardProps = { tiles: Tile[]; chip: TrendChip | null; summary: string };
export type Tag = AllPlayersRow["consistency"];
export type ConsistencyCardProps = { tag: { text: string; className: string } | null; tiles: Tile[]; summary: string };
export type ShootingCardProps = { tiles: Tile[]; summary: string };
export type SplitRow = { label: string; games: string; pir: string | null; points: string };
export type SplitsCardProps = { rows: SplitRow[]; summary: string };

const MISSING = "—";
const NONE = NO_GAMES.replace(/\.$/, "");

const decimals = (value: number | null, places: number) => (value === null ? MISSING : value.toFixed(places));
const oneDecimal = (value: number | null) => decimals(value, 1);
const whole = (value: number | null) => (value === null ? MISSING : String(Math.round(value)));
const percent = (value: number | null) => (value === null ? MISSING : `${Math.round(value)}%`);
/** The sign of a value once rounded to one decimal: 0 for "0.0". */
const roundedSign = (value: number) => Math.sign(Number(value.toFixed(1)));

// ---- Role minutes trend ----

export function minutesCardProps(block: MinutesTrendBlock): MinutesCardProps {
  const pm = block.plus_minus;
  const pmSign = pm === null ? 0 : roundedSign(pm);
  const plusMinus: Tile = { label: "+/- per game", value: signedOneDecimal(pm) };
  if (pmSign !== 0) plusMinus.tone = pmSign > 0 ? "pos" : "neg";
  const tiles: Tile[] = [
    { label: "Min · last 5", value: oneDecimal(block.last5) },
    { label: "Min · season", value: oneDecimal(block.season) },
    { label: "Games started", value: percent(block.started_pct) },
    plusMinus,
  ];
  if (block.trend === null) return { tiles, chip: null, summary: NONE };
  const sign = roundedSign(block.trend);
  const size = Math.abs(block.trend).toFixed(1);
  return {
    tiles,
    chip: { text: `● ${signedOneDecimal(block.trend)}`, tone: sign > 0 ? "up" : sign < 0 ? "down" : null },
    summary: `${tiles[0].value} min over the last 5 · ${sign > 0 ? `up ${size}` : sign < 0 ? `down ${size}` : "no change"}`,
  };
}

// ---- Consistency captain ----

const TAG_WORDS: Record<Tag, string> = { safe: "Safe", bal: "Balanced", boom: "Boom" };

/** `tag` is the consistency value of his all-players.json row; null when he has no row. */
export function consistencyCardProps(block: ConsistencyBlock, tag: Tag | null): ConsistencyCardProps {
  const score = oneDecimal(block.captain_score);
  const parts = [
    ...(tag === null ? [] : [TAG_WORDS[tag]]),
    ...(block.captain_score === null ? [] : [`captain score ${score}`]),
  ];
  const summary = parts.length === 0 ? NONE : parts.join(" · ");
  return {
    tag: tag === null ? null : { text: tag.toUpperCase(), className: `tag tag-${tag}` },
    tiles: [
      { label: "Captain score", value: score },
      { label: "Min PIR", value: whole(block.min_pir) },
      { label: "Max PIR", value: whole(block.max_pir) },
      { label: "Spread", value: block.spread === null ? MISSING : `±${block.spread.toFixed(1)}` },
      { label: "Above average", value: percent(block.above_average_pct), wide: true },
    ],
    summary: summary[0].toUpperCase() + summary.slice(1),
  };
}

export const CAPTAIN_NOTE = "Captain score is our own: average fantasy points minus half the spread.";

// ---- Shooting percentages ----

export function shootingCardProps(block: ShootingBlock): ShootingCardProps {
  const tiles = [
    { label: "Points per shot", value: decimals(block.points_per_shot, 2) },
    { label: "2P%", value: oneDecimal(block.two_pct) },
    { label: "3P%", value: oneDecimal(block.three_pct) },
    { label: "FT%", value: oneDecimal(block.ft_pct) },
    { label: "TS%", value: oneDecimal(block.true_shooting_pct) },
    { label: "eFG%", value: oneDecimal(block.effective_fg_pct) },
  ];
  return {
    tiles,
    summary: block.true_shooting_pct === null ? NONE : `TS% ${tiles[4].value} · ${tiles[0].value} points per shot`,
  };
}

// ---- Splits ----

const SPLIT_ROWS: { key: keyof SplitsBlock; label: string }[] = [
  { key: "home", label: "Home" },
  { key: "away", label: "Away" },
  { key: "wins", label: "In wins" },
  { key: "losses", label: "In losses" },
];

/** Four fixed rows; the summary puts home and away with the higher PIR first, home first on a tie. */
export function splitsCardProps(block: SplitsBlock): SplitsCardProps {
  const rows = SPLIT_ROWS.map(({ key, label }) => {
    const split = block[key];
    return {
      label,
      games: String(split.games),
      pir: split.pir === null ? null : split.pir.toFixed(1),
      points: oneDecimal(split.points),
    };
  });
  const sides = rows
    .slice(0, 2)
    .map((row, i) => ({ row, pir: block[SPLIT_ROWS[i].key].pir }))
    .filter((side): side is { row: SplitRow; pir: number } => side.pir !== null)
    .sort((a, b) => b.pir - a.pir);
  const summary =
    sides.length === 0
      ? NONE
      : sides.map(({ row }, i) => (i === 0 ? `${row.label} ${row.pir} PIR` : `${row.label.toLowerCase()} ${row.pir}`)).join(" · ");
  return { rows, summary };
}
