// The player page's two cards of percentile bars: "Role what he does on court" and "Player
// statistics". The role_profile and stat_percentiles blocks of players/<slug>.json hold every
// score, percentile and grade; this module only labels, formats and colours them.
import type { CardStat } from "@/lib/player-page";
import { NO_GAMES, signedOneDecimal } from "@/lib/player-season";
import type { Player } from "@/lib/site-data";
import { numberText } from "@/lib/minus";

const PROFILES = [
  { key: "inside_scorer", label: "Inside scorer", defence: false },
  { key: "go_to_scorer", label: "Go-to scorer", defence: false },
  { key: "creator", label: "Creator", defence: false },
  { key: "shooter", label: "Shooter", defence: false },
  { key: "shot_blocker", label: "Shot blocker", defence: true },
  { key: "defensive_rebounder", label: "Defensive rebounder", defence: true },
  { key: "ball_thief", label: "Ball thief", defence: true },
] as const;

export type ProfileKey = (typeof PROFILES)[number]["key"];
export type RoleProfileBlock = { ranked: boolean; scores: Record<ProfileKey, number | null>; chips: ProfileKey[] };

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

// ---- Role what he does on court ----

export const NOT_RANKED_TEXT = "Not enough games for percentiles yet (needs five games and ten minutes a game).";
export const DEFENCE_BARS_NOTE =
  "Box scores only record blocks, steals and rebounds, so the defence bars show what he puts on the sheet, not how well he guards.";
/** The footnote's example number when he has no score. */
const EXAMPLE_SCORE = 87;

export type RoleBar = { label: string; score: number | null; text: string };
export type RoleCardProps = {
  ranked: boolean;
  chips: { label: string; defence: boolean }[];
  offence: RoleBar[];
  defence: RoleBar[];
  footnote: string;
  summary: string;
};

export function roleCardProps(block: RoleProfileBlock): RoleCardProps {
  const bars = PROFILES.map((p) => {
    const score = block.scores[p.key];
    return { ...p, score, text: score === null ? "—" : String(score) };
  });
  const scored = bars.filter((b): b is (typeof bars)[number] & { score: number } => b.score !== null);
  // A stable sort keeps the profile table's order among equal scores.
  const top = [...scored].sort((a, b) => b.score - a.score).slice(0, 2);
  const best = top.length === 0 ? EXAMPLE_SCORE : top[0].score;
  const bar = ({ label, score, text }: RoleBar) => ({ label, score, text });
  return {
    ranked: block.ranked,
    chips: block.chips.map((key) => {
      const p = PROFILES.find((profile) => profile.key === key)!;
      return { label: p.label, defence: p.defence };
    }),
    offence: bars.filter((b) => !b.defence).map(bar),
    defence: bars.filter((b) => b.defence).map(bar),
    footnote: block.ranked
      ? `A percentile of ${best} means he beats ${best}% of players with at least five games and ten minutes a game. ${DEFENCE_BARS_NOTE}`
      : DEFENCE_BARS_NOTE,
    summary:
      !block.ranked || top.length === 0
        ? NOT_RANKED_TEXT.replace(/ \(.*$/, "")
        : top.map((b, i) => `${i === 0 ? b.label : b.label.toLowerCase()} ${b.score}`).join(" · "),
  };
}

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
