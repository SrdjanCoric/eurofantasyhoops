// The player page's four small cards: "Minutes", "Consistency", "Shooting
// percentages" and "Splits". The minutes_trend, consistency, shooting and splits blocks of
// players/<slug>.json hold every number; this module only rounds, formats and colours them.
import { NO_GAMES, signedOneDecimal } from "@/lib/player-season";
import { numberText, whole as signedWhole } from "@/lib/minus";
import type { Standings } from "@/lib/site-data";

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
export type Split = { games: number; pir: number | null; points: number | null; fantasy_points: number | null };
export type SplitsBlock = {
  home: Split;
  away: Split;
  wins: Split;
  losses: Split;
  starter: Split;
  bench: Split;
  top_half: Split;
  bottom_half: Split;
};

export type Tile = { label: string; value: string; tone?: "pos" | "neg"; wide?: boolean };
export type TrendChip = { text: string; tone: "up" | "down" | null };
export type MinutesCardProps = { tiles: Tile[]; chip: TrendChip | null; summary: string };
export type ConsistencyCardProps = { tiles: Tile[]; summary: string };
export type ShootingCardProps = { tiles: Tile[]; summary: string };
export type SplitRow = { label: string; games: string; pir: string | null; points: string; fantasyPoints: string; smallSample: boolean };
/** `standings` is the line naming the table the half rows use; null, with no half rows, before any game is played. */
export type SplitsCardProps = { rows: SplitRow[]; summary: string; standings: string | null };

const MISSING = "—";
const NONE = NO_GAMES.replace(/\.$/, "");

const decimals = (value: number | null, places: number) => (value === null ? MISSING : numberText(value, places));
const oneDecimal = (value: number | null) => decimals(value, 1);
const whole = (value: number | null) => (value === null ? MISSING : signedWhole(Math.round(value)));
const percent = (value: number | null) => (value === null ? MISSING : `${Math.round(value)}%`);
/** The sign of a value once rounded to one decimal: 0 for "0.0". */
const roundedSign = (value: number) => Math.sign(Number(value.toFixed(1)));

// ---- Minutes ----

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
    chip: { text: `● ${signedOneDecimal(block.trend)} min vs season`, tone: sign > 0 ? "up" : sign < 0 ? "down" : null },
    summary: `${tiles[0].value} min over the last 5 · ${sign > 0 ? `up ${size}` : sign < 0 ? `down ${size}` : "no change"}`,
  };
}

// ---- Consistency ----

/** Only measured numbers; the spread and the above-average share need 5 games, so a shorter season sums up by its range. */
export function consistencyCardProps(block: ConsistencyBlock): ConsistencyCardProps {
  const tiles: Tile[] = [
    { label: "Min PIR", value: whole(block.min_pir) },
    { label: "Max PIR", value: whole(block.max_pir) },
    { label: "Spread", value: block.spread === null ? MISSING : `±${numberText(block.spread, 1)}` },
    { label: "Above average", value: percent(block.above_average_pct) },
  ];
  const [min, max, spread, above] = tiles.map((t) => t.value);
  const summary =
    block.spread !== null
      ? `Spread ${spread} · ${above} above average`
      : block.min_pir !== null && block.max_pir !== null
        ? `Min PIR ${min} · max PIR ${max}`
        : NONE;
  return { tiles, summary };
}

// ---- Shooting percentages ----

/** `games` is his games played: a player who played but never shot has no percentages, which is not the same as no game. */
export function shootingCardProps(block: ShootingBlock, games: number): ShootingCardProps {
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
    summary:
      games === 0
        ? NONE
        : block.true_shooting_pct === null
          ? "No shot tried this season"
          : `TS% ${tiles[4].value} · ${tiles[0].value} points per shot`,
  };
}

// ---- Splits ----

const SPLIT_ROWS: { key: keyof SplitsBlock; label: string }[] = [
  { key: "home", label: "Home" },
  { key: "away", label: "Away" },
  { key: "wins", label: "In wins" },
  { key: "losses", label: "In losses" },
  { key: "starter", label: "As starter" },
  { key: "bench", label: "Off the bench" },
  { key: "top_half", label: "Vs top half" },
  { key: "bottom_half", label: "Vs bottom half" },
];
const HALVES: (keyof SplitsBlock)[] = ["top_half", "bottom_half"];
/** A split of 1 or 2 games carries a "small sample" note. */
const SMALL_SAMPLE_BELOW = 3;

/**
 * Fixed rows, the half rows only once the standings have a table; the summary puts home and away
 * with the higher PIR first, home first on a tie.
 */
export function splitsCardProps(block: SplitsBlock, standings: Standings): SplitsCardProps {
  const played = standings.after_round !== null;
  const shown = SPLIT_ROWS.filter(({ key }) => played || !HALVES.includes(key));
  const rows = shown.map(({ key, label }) => {
    const split = block[key];
    return {
      label,
      games: String(split.games),
      pir: split.pir === null ? null : numberText(split.pir, 1),
      points: oneDecimal(split.points),
      fantasyPoints: oneDecimal(split.fantasy_points),
      smallSample: split.games > 0 && split.games < SMALL_SAMPLE_BELOW,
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
  const half = Math.floor(standings.tables.all.length / 2);
  return { rows, summary, standings: played ? `Top half: places 1–${half} after round ${standings.after_round}.` : null };
}
