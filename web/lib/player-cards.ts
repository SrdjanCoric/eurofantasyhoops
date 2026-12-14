// The player page's four small cards: "Minutes", "Consistency", "Shooting
// percentages" and "Splits". The minutes_trend, consistency, shooting and splits blocks of
// players/<slug>.json hold every number; this module only rounds, formats and colours them.
import { signedOneDecimal, type GameRow } from "@/lib/player-season";
import { numberText, whole as signedWhole } from "@/lib/minus";
import type { Standings } from "@/lib/site-data";
import { t } from "@/lib/text";
import { percentText } from "@/lib/format-language";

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
/** One game behind "Min · last 5": `bar` is the share of a 40-minute game, in percent (null without minutes). */
export type MinutesGame = { round: string; opponent: string; minutes: string; bar: number | null; bench: boolean };
/** The games behind "Min · last 5", newest first; `average` places the season-average mark on the bars. */
export type MinutesLast = { games: MinutesGame[]; caption: string; average: { text: string; at: number } | null };
/** `last` is null when he has no game played: the tile is then not a button. */
export type MinutesCardProps = { tiles: Tile[]; chip: TrendChip | null; summary: string; last: MinutesLast | null };
export type ConsistencyCardProps = { tiles: Tile[]; summary: string };
export type ShootingCardProps = { tiles: Tile[]; summary: string };
export type SplitRow = { label: string; games: string; pir: string | null; points: string; fantasyPoints: string; smallSample: boolean };
/** `standings` is the line naming the table the half rows use; null, with no half rows, before any game is played. */
export type SplitsCardProps = { rows: SplitRow[]; summary: string; standings: string | null };

const MISSING = "—";
const NONE = t("player.noGamesShort");

const decimals = (value: number | null, places: number) => (value === null ? MISSING : numberText(value, places));
const oneDecimal = (value: number | null) => decimals(value, 1);
const whole = (value: number | null) => (value === null ? MISSING : signedWhole(Math.round(value)));
const percent = (value: number | null) => (value === null ? MISSING : percentText(value, 0));
/** The sign of a value once rounded to one decimal: 0 for "0.0". */
const roundedSign = (value: number) => Math.sign(Number(value.toFixed(1)));

// ---- Minutes ----

/** The games "Min · last 5" averages: his last 5 games played (the export's games run newest first). */
const LAST = 5;
/** A full bar: a whole game without overtime. */
const FULL_GAME = 40;
const share = (minutes: number) => Math.min(100, Math.max(0, (100 * minutes) / FULL_GAME));

type MinutesRow = Pick<GameRow, "round" | "home" | "abbreviation" | "started"> & { minutes: number | null };

function minutesLast(block: MinutesTrendBlock, games: MinutesRow[]): MinutesLast | null {
  const last = games.slice(0, LAST);
  if (last.length === 0 || block.last5 === null) return null;
  return {
    games: last.map((g) => ({
      round: t("round.short", { round: g.round }),
      opponent: t(g.home ? "game.vsCode" : "game.atCode", { club: g.abbreviation }),
      minutes: oneDecimal(g.minutes),
      bar: g.minutes === null ? null : share(g.minutes),
      bench: g.started === false,
    })),
    caption: t("player.min.lastCaption", { count: last.length }),
    average: block.season === null ? null : { text: t("player.min.average", { value: oneDecimal(block.season) }), at: share(block.season) },
  };
}

/** `games` are the Game by game card's rows, newest first; the first five are the games behind "Min · last 5". */
export function minutesCardProps(block: MinutesTrendBlock, games: MinutesRow[] = []): MinutesCardProps {
  const pm = block.plus_minus;
  const pmSign = pm === null ? 0 : roundedSign(pm);
  const plusMinus: Tile = { label: t("player.min.plusMinus"), value: signedOneDecimal(pm) };
  if (pmSign !== 0) plusMinus.tone = pmSign > 0 ? "pos" : "neg";
  const tiles: Tile[] = [
    { label: t("player.min.last", { count: LAST }), value: oneDecimal(block.last5) },
    { label: t("player.min.season"), value: oneDecimal(block.season) },
    { label: t("player.min.started"), value: percent(block.started_pct) },
    plusMinus,
  ];
  const last = minutesLast(block, games);
  if (block.trend === null) return { tiles, chip: null, summary: NONE, last };
  const sign = roundedSign(block.trend);
  const size = numberText(Math.abs(block.trend), 1);
  return {
    tiles,
    last,
    chip: { text: t("player.min.chip", { change: signedOneDecimal(block.trend) }), tone: sign > 0 ? "up" : sign < 0 ? "down" : null },
    summary: t("player.min.summary", {
      minutes: tiles[0].value,
      count: LAST,
      change: sign > 0 ? t("player.min.up", { size }) : sign < 0 ? t("player.min.down", { size }) : t("player.priceSame"),
    }),
  };
}

// ---- Consistency ----

/** Only measured numbers; the spread and the above-average share need 5 games, so a shorter season sums up by its range. */
export function consistencyCardProps(block: ConsistencyBlock): ConsistencyCardProps {
  const tiles: Tile[] = [
    { label: t("about.consistency.min"), value: whole(block.min_pir) },
    { label: t("about.consistency.max"), value: whole(block.max_pir) },
    { label: t("about.consistency.spread"), value: block.spread === null ? MISSING : t("compare.spread", { value: numberText(block.spread, 1) }) },
    { label: t("about.consistency.above"), value: percent(block.above_average_pct) },
  ];
  const [min, max, spread, above] = tiles.map((tile) => tile.value);
  const summary =
    block.spread !== null
      ? t("player.consistency.summary", { spread, above })
      : block.min_pir !== null && block.max_pir !== null
        ? t("player.consistency.range", { min, max })
        : NONE;
  return { tiles, summary };
}

// ---- Shooting percentages ----

/** `games` is his games played: a player who played but never shot has no percentages, which is not the same as no game. */
export function shootingCardProps(block: ShootingBlock, games: number): ShootingCardProps {
  const tiles = [
    { label: t("player.shooting.perShot"), value: decimals(block.points_per_shot, 2) },
    { label: t("col.p2"), value: oneDecimal(block.two_pct) },
    { label: "3P%", value: oneDecimal(block.three_pct) },
    { label: "FT%", value: oneDecimal(block.ft_pct) },
    { label: t("club.col.ts"), value: oneDecimal(block.true_shooting_pct) },
    { label: t("teamStat.col.efgPct"), value: oneDecimal(block.effective_fg_pct) },
  ];
  return {
    tiles,
    summary:
      games === 0
        ? NONE
        : block.true_shooting_pct === null
          ? t("player.shooting.none")
          : t("player.shooting.summary", { ts: tiles[4].value, perShot: tiles[0].value }),
  };
}

// ---- Splits ----

const SPLIT_ROWS: { key: keyof SplitsBlock; label: string; inLine?: string }[] = [
  // A player plays at home or away; the round preview's "Home"/"Away" name a club as host or guest.
  { key: "home", label: t("player.split.home"), inLine: t("standings.home") },
  { key: "away", label: t("player.split.away"), inLine: t("standings.away") },
  { key: "wins", label: t("player.split.wins") },
  { key: "losses", label: t("player.split.losses") },
  { key: "starter", label: t("player.split.starter") },
  { key: "bench", label: t("player.split.bench") },
  { key: "top_half", label: t("player.split.topHalf") },
  { key: "bottom_half", label: t("player.split.bottomHalf") },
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
      : sides
          .map(({ row }, i) =>
            i === 0
              ? t("player.split.first", { label: row.label, pir: row.pir! })
              : t("player.split.second", { label: SPLIT_ROWS.find((s) => s.label === row.label)!.inLine!, pir: row.pir! }),
          )
          .join(" · ");
  const half = Math.floor(standings.tables.all.length / 2);
  return { rows, summary, standings: played ? t("player.split.topHalfNote", { half, round: standings.after_round! }) : null };
}
