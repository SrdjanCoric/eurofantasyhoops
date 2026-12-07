// The player page's "Player statistics" card of percentile bars. The stat_percentiles block of
// players/<slug>.json holds every percentile and grade; this module only labels, formats and
// colours them.
import type { CardStat } from "@/lib/player-page";
import { NO_GAMES, signedOneDecimal } from "@/lib/player-season";
import type { Player } from "@/lib/site-data";
import { numberText } from "@/lib/minus";

export type Grade = "league_best" | "very_good" | "average" | "weak";
export type StatEntry = { value: number | null; percentile: number | null; grade: Grade | null };

type Format = "one" | "two" | "signed";
const GROUPS = [
  {
    id: "attack",
    label: "Attack",
    rows: [
      { key: "points", label: "Points" },
      { key: "threes_made", label: "Threes made" },
      { key: "free_throws_made", label: "Free throws made" },
      { key: "three_pct", label: "Three-point %" },
    ],
  },
  {
    id: "rebounding",
    label: "Rebounding",
    rows: [
      { key: "rebounds", label: "Rebounds" },
      { key: "off_rebounds", label: "Offensive" },
      { key: "def_rebounds", label: "Defensive" },
    ],
  },
  {
    id: "playmaking",
    label: "Playmaking",
    rows: [
      { key: "assists", label: "Assists" },
      { key: "assists_per_turnover", label: "Assists per turnover", format: "two" },
    ],
  },
  {
    id: "defence",
    label: "Defence",
    rows: [
      { key: "steals", label: "Steals" },
      { key: "blocks", label: "Blocks" },
    ],
  },
  {
    id: "efficiency",
    label: "Efficiency",
    rows: [
      { key: "pir", label: "PIR" },
      { key: "true_shooting_pct", label: "TS%" },
      { key: "effective_fg_pct", label: "eFG%" },
      { key: "plus_minus", label: "+/-", format: "signed" },
    ],
  },
] as const satisfies readonly { id: string; label: string; rows: readonly { key: string; label: string; format?: Format }[] }[];

export type StatKey = (typeof GROUPS)[number]["rows"][number]["key"];
export type StatPercentilesBlock = Record<StatKey, StatEntry>;

// ---- Player statistics ----

const GRADES: Record<Grade, { text: string; tag: string; bar: string }> = {
  league_best: { text: "league best", tag: "tag-best", bar: "g-best" },
  very_good: { text: "very good", tag: "tag-safe", bar: "g-good" },
  average: { text: "average", tag: "tag-bal", bar: "g-mid" },
  weak: { text: "weak", tag: "tag-boom", bar: "g-weak" },
};
export const NOT_RANKED_TAG = "not ranked";

/** The legend, weakest first, with each grade's colour token. */
export const GRADE_LEGEND = [
  { text: "Weak", color: "var(--red)" },
  { text: "Average", color: "var(--amber)" },
  { text: "Very good", color: "var(--green2)" },
  { text: "League best", color: "var(--accent)" },
];

const PLURAL: Record<NonNullable<Player["position"]>, string> = { Guard: "guards", Forward: "forwards", Center: "centers" };

export type StatRow = {
  label: string;
  value: string;
  /** The track's fill in per cent; null leaves the track empty. */
  width: number | null;
  grade: { text: string; tag: string; bar: string } | null;
};
export type StatGroup = { id: string; label: string; rows: StatRow[] };
export type StatsCardProps = { perGame: CardStat[]; groups: StatGroup[]; vs: string; summary: string };

function formatted(value: number | null, format: Format) {
  if (value === null) return "—";
  if (format === "signed") return signedOneDecimal(value);
  return numberText(value, format === "two" ? 2 : 1);
}

/** `perGame` is the header band's PIR, PTS, REB, AST, MIN, GP; `position` is his players.json position. */
export function statsCardProps(block: StatPercentilesBlock, perGame: CardStat[], position: Player["position"], games: number): StatsCardProps {
  const tile = (label: string) => perGame.find((t) => t.label === label)!.value;
  return {
    perGame,
    groups: GROUPS.map((g) => ({
      id: g.id,
      label: g.label,
      rows: g.rows.map((r) => {
        const stat = block[r.key];
        return {
          label: r.label,
          value: formatted(stat.value, "format" in r ? r.format : "one"),
          width: stat.grade === null ? null : stat.percentile,
          grade: stat.grade === null ? null : GRADES[stat.grade],
        };
      }),
    })),
    vs: `Percentile vs ${position === null ? "all players" : PLURAL[position]}`,
    summary: games === 0 ? NO_GAMES.replace(/\.$/, "") : `${tile("PIR")} PIR · ${tile("PTS")} PTS · ${tile("REB")} REB`,
  };
}
