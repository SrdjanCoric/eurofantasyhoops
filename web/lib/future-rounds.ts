// The rounds after the preview round. Imported by build scripts Node runs directly, so it imports only types.
import type { SiteData } from "./site-data.ts";

/** Every round later than the preview round with games in the schedule, in order; none while no round is scheduled. */
export function futureRounds(data: SiteData): number[] {
  const preview = data.roundPreview.round;
  if (preview === null) return [];
  return [...new Set(data.games.map((g) => g.round))].filter((n) => n > preview).sort((a, b) => a - b);
}
