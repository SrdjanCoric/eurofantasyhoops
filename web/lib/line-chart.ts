// The site's line chart: one point per round, drawn at build time as SVG. This module holds the
// rules that need no browser: where each point sits and which labels a phone keeps.

/** One round of a chart. A gap (value null) has no dot and no value, and breaks the line. */
export type ChartPoint = {
  /** The round under the axis, "R14". */
  label: string;
  value: number | null;
  /** The value as printed above the dot. */
  text: string;
  /** The dot's colour, a design token: "var(--green)". */
  color: string;
  /** A ring around the dot. */
  ring?: boolean;
};

/** Pixels above the plot (room for a value label) and below it (room for the round labels). */
export const TOP = 26;
export const BOTTOM = 28;

/** With more round labels than this, a phone labels every second round. */
export const PHONE_ROUND_LABELS = 8;

/** Each point's x as a share of the plot width, 0 to 1; a single point sits at the left. */
export function xShares(count: number): number[] {
  return Array.from({ length: count }, (_, i) => (count === 1 ? 0 : i / (count - 1)));
}

/** Each point's y in pixels for a chart `height` tall; null for a gap. */
export function yPixels(values: (number | null)[], height: number): (number | null)[] {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) return values.map(() => null);
  let lo = Math.min(...known);
  let hi = Math.max(...known);
  const pad = (hi - lo) * 0.18 || 1;
  lo -= pad;
  hi += pad;
  return values.map((v) => (v === null ? null : TOP + ((hi - v) / (hi - lo)) * (height - TOP - BOTTOM)));
}

/** The runs of consecutive points with a value: the line is drawn per run, so a gap breaks it. */
export function runs(values: (number | null)[]): number[][] {
  const out: number[][] = [];
  let run: number[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (run.length) out.push(run);
      run = [];
    } else run.push(i);
  });
  if (run.length) out.push(run);
  return out;
}

/**
 * Which value labels a phone shows. The points are walked highest, lowest, last, first, then the
 * rest oldest to newest; a label is kept only when no kept label sits on the point right before or
 * right after it. Gaps have no label.
 */
export function phoneValueLabels(values: (number | null)[]): boolean[] {
  const valued = values.flatMap((v, i) => (v === null ? [] : [i]));
  const kept = values.map(() => false);
  if (valued.length === 0) return kept;
  const known = valued.map((i) => values[i] as number);
  const order = [
    valued[known.indexOf(Math.max(...known))],
    valued[known.indexOf(Math.min(...known))],
    valued[valued.length - 1],
    valued[0],
    ...valued,
  ];
  for (const i of new Set(order)) {
    if (!kept[i - 1] && !kept[i + 1]) kept[i] = true;
  }
  return kept;
}

/** Which round labels a phone shows: all up to 8 points; beyond that every second, counting back from the last. */
export function phoneRoundLabels(count: number): boolean[] {
  return Array.from({ length: count }, (_, i) => count <= PHONE_ROUND_LABELS || (count - 1 - i) % 2 === 0);
}
