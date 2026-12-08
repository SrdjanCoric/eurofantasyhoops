// The player page's "Shot map" card: member/shots/<slug>.json turned into marks on the mock-up's
// half court, the filters, the summary lines and the situation table. Every count comes from the
// Python export; this module only places, filters and formats.
import type { ShotsFile, ShotSituation } from "@/lib/site-data";
import { t } from "@/lib/text";
import { percentText } from "@/lib/format-language";

/** The court's drawing space: 100 units for the 15 m width, the baseline at the top. */
export const COURT = { width: 100, depth: 78.5, basketAcross: 50, basketDown: 10.5, cmPerUnit: 15 } as const;
const RADIUS = { three: 1.7, two: 1.2 } as const;

export type ShotMark = { cx: number; cy: number; r: number; made: boolean; three: boolean };

export type ShotFilter = "all" | "made" | "miss" | "two" | "three";
export const SHOT_FILTERS: { id: ShotFilter; label: string }[] = [
  { id: "all", label: t("shots.all") },
  { id: "made", label: t("shots.makes") },
  { id: "miss", label: t("shots.misses") },
  { id: "two", label: t("shots.twos") },
  { id: "three", label: t("shots.threes") },
];

const SITUATION_LABELS: Record<ShotSituation["situation"], string> = {
  half_court: t("shots.halfCourt"),
  fast_break: t("shots.fastBreak"),
  second_chance: t("shots.secondChance"),
  off_turnover: t("shots.offTurnover"),
};

export const SHOT_LEGEND_NOTE = t("shots.legendNote");
export const SITUATION_NOTE = t("shots.situationNote");
export const NO_SHOTS_SEASON = t("shots.noneSeason");

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const hundredths = (value: number) => Math.round(value * 100) / 100;

/** Where a shot at (x, y) centimetres from the centre of the basket is drawn; a shot beyond the
 * drawn court goes on its nearest edge. */
export function courtPoint(x: number, y: number): { cx: number; cy: number } {
  return {
    cx: hundredths(clamp(COURT.basketAcross + x / COURT.cmPerUnit, 0, COURT.width)),
    cy: hundredths(clamp(COURT.basketDown + y / COURT.cmPerUnit, 0, COURT.depth)),
  };
}

export function passes(mark: Pick<ShotMark, "made" | "three">, filter: ShotFilter): boolean {
  switch (filter) {
    case "made":
      return mark.made;
    case "miss":
      return !mark.made;
    case "two":
      return !mark.three;
    case "three":
      return mark.three;
    default:
      return true;
  }
}

const percent = (made: number, shots: number) => Math.round((made / shots) * 100);

/** "117 shots · 69 made · 59% · 139 points" for the shots shown, or "No shots". */
export function shotSummary(marks: Pick<ShotMark, "made" | "three">[]): string {
  if (marks.length === 0) return t("shots.none");
  const made = marks.filter((m) => m.made);
  const points = made.reduce((sum, m) => sum + (m.three ? 3 : 2), 0);
  return t("shots.summary", {
    shots: t("shots.mapCount", { count: marks.length }),
    // Its own text, so "1 anotado" agrees with the made shots while the summary agrees with the points ("21 poen").
    made: t("shots.madeCount", { count: made.length }),
    percent: percentText(percent(made.length, marks.length)),
    points,
    count: points,
  });
}

export type ShotMapProps = {
  season: string;
  /** True when he has no shot and every situation row is zero: the card shows only its header and a line. */
  empty: boolean;
  /** The shots with a court position, drawn on the court. */
  marks: ShotMark[];
  /** His shots with no court position: not drawn, but counted in the summary line under every filter. */
  unplaced: Pick<ShotMark, "made" | "three">[];
  situations: { label: string; baskets: number; points: number }[];
  /** "N without a position: counted above, not on the map.", or null when none. */
  unplacedLine: string | null;
  /** The closed phone section's line: all his shots, whatever filter is active. */
  foldSummary: string;
};

export function shotMapProps(file: ShotsFile, season: string): ShotMapProps {
  const marks = file.shots.map((s) => ({
    ...courtPoint(s.x, s.y),
    r: s.three ? RADIUS.three : RADIUS.two,
    made: s.made,
    three: s.three,
  }));
  const unplaced = file.unplaced.map((s) => ({ made: s.made, three: s.three }));
  const all = [...marks, ...unplaced];
  const made = all.filter((m) => m.made).length;
  return {
    season,
    empty: all.length === 0 && file.situations.every((r) => r.baskets === 0 && r.points === 0),
    marks,
    unplaced,
    situations: file.situations.map((r) => ({ label: SITUATION_LABELS[r.situation], baskets: r.baskets, points: r.points })),
    unplacedLine: unplaced.length > 0 ? t("shots.unplaced", { count: unplaced.length }) : null,
    foldSummary:
      all.length === 0
        ? t("shots.noneRecorded")
        : t("shots.fold", { shots: t("shots.mapCount", { count: all.length }), percent: percentText(percent(made, all.length)) }),
  };
}
