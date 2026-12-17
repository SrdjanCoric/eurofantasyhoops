// A list that opens short and grows inside its own scroll box (the Rising minutes and Value board
// cards). The export decides how many rows open the list, ties included, and how many players
// qualify; this module only turns those numbers into what the box shows.
import { t } from "@/lib/text";

export type ShowMore = {
  /** Rows shown before the first press. */
  first: number;
  /** Rows a press adds; null: one press shows the rest ("Show all"). */
  step: number | null;
  /** Each row's rank, so a press never splits players level on rank; null for a list that shows the rest at once. */
  ranks: number[] | null;
  /** The line after the last row once every row is shown ("All 33 shown", "Top 50 shown"); null when the list never had a button. */
  end: string | null;
};

/**
 * How a list of `rows` rows is shown: it opens on `first` rows (never more than it holds), and
 * after its last row says "Top `maxPlaces` shown" when more players qualify than it holds,
 * "All N shown" otherwise.
 */
export function showMore(
  rows: number,
  { first, qualifying, maxPlaces, step = null, ranks = null }: {
    first: number;
    qualifying: number;
    maxPlaces: number;
    step?: number | null;
    ranks?: number[] | null;
  },
): ShowMore {
  const opens = Math.min(Math.max(first, Math.min(rows, 1)), rows);
  const end = rows <= opens ? null : qualifying > rows ? t("list.topShown", { count: maxPlaces }) : t("list.allShown", { count: rows });
  return { first: opens, step, ranks, end };
}

/** The rows shown after a press when `shown` of `total` are shown: the next step, stretched so players level on rank stay together. */
export function nextShown(shown: number, total: number, { step, ranks }: Pick<ShowMore, "step" | "ranks">): number {
  if (step === null) return total;
  let next = Math.min(shown + step, total);
  while (ranks && next < total && next > 0 && ranks[next] === ranks[next - 1]) next += 1;
  return next;
}
