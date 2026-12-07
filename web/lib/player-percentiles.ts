// The player page's "Player statistics" card of percentile bars. The stat_percentiles block of
// players/<slug>.json holds every percentile and grade; this module only labels, formats and
// colours them.
import type { CardStat } from "@/lib/player-page";
import { signedOneDecimal } from "@/lib/player-season";
import type { Player } from "@/lib/site-data";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";

export type Grade = "league_best" | "very_good" | "average" | "weak";
export type StatEntry = { value: number | null; percentile: number | null; grade: Grade | null };

type Format = "one" | "two" | "signed";
const GROUPS = [
  {
    id: "attack",
    label: t("pct.attack"),
    rows: [
      { key: "points", label: t("stat.points") },
      { key: "threes_made", label: t("pct.threesMade") },
      { key: "free_throws_made", label: t("pct.ftMade") },
      { key: "three_pct", label: t("pct.threePct") },
    ],
  },
  {
    id: "rebounding",
    label: t("pct.rebounding"),
    rows: [
      { key: "rebounds", label: t("stat.rebounds") },
      { key: "off_rebounds", label: t("pct.offensive") },
      { key: "def_rebounds", label: t("pct.defensive") },
    ],
  },
  {
    id: "playmaking",
    label: t("pct.playmaking"),
    rows: [
      { key: "assists", label: t("stat.assists") },
      { key: "assists_per_turnover", label: t("pct.astPerTov"), format: "two" },
    ],
  },
  {
    id: "defence",
    label: t("pct.defence"),
    rows: [
      { key: "steals", label: t("pct.steals") },
      { key: "blocks", label: t("pct.blocks") },
    ],
  },
  {
    id: "efficiency",
    label: t("pct.efficiency"),
    rows: [
      { key: "pir", label: "PIR" },
      { key: "true_shooting_pct", label: t("club.col.ts") },
      { key: "effective_fg_pct", label: t("teamStat.col.efgPct") },
      { key: "plus_minus", label: "+/-", format: "signed" },
    ],
  },
] as const satisfies readonly { id: string; label: string; rows: readonly { key: string; label: string; format?: Format }[] }[];

export type StatKey = (typeof GROUPS)[number]["rows"][number]["key"];
export type StatPercentilesBlock = Record<StatKey, StatEntry>;

// ---- Player statistics ----

const GRADES: Record<Grade, { text: string; tag: string; bar: string }> = {
  league_best: { text: t("pct.grade.best"), tag: "tag-best", bar: "g-best" },
  very_good: { text: t("pct.grade.veryGood"), tag: "tag-safe", bar: "g-good" },
  average: { text: t("pct.grade.average"), tag: "tag-bal", bar: "g-mid" },
  weak: { text: t("pct.grade.weak"), tag: "tag-boom", bar: "g-weak" },
};
export const NOT_RANKED_TAG = t("pct.notRanked");

/** The legend, weakest first, with each grade's colour token. */
export const GRADE_LEGEND = [
  { text: t("pct.legend.weak"), color: "var(--red)" },
  { text: t("pct.legend.average"), color: "var(--amber)" },
  { text: t("pct.legend.veryGood"), color: "var(--green2)" },
  { text: t("pct.legend.best"), color: "var(--accent)" },
];

const VS: Record<NonNullable<Player["position"]>, string> = { Guard: t("pct.vsGuards"), Forward: t("pct.vsForwards"), Center: t("pct.vsCenters") };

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
  // The band starts PIR, PTS, REB.
  const [pir, pts, reb] = perGame.map((stat) => stat.value);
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
    vs: position === null ? t("pct.vsAll") : VS[position],
    summary: games === 0 ? t("player.noGamesShort") : t("pct.summary", { pir, pts, reb }),
  };
}
