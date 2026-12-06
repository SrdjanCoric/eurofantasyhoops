// The player page's "Shot choice · by zone" card: the zones block of member/shots/<slug>.json turned
// into its lines. Every count, rate and rank comes from the Python export; this module only formats.
import type { ShotZoneRow, ShotZones } from "@/lib/site-data";
import { numberText } from "@/lib/minus";

const ZONE_NAMES: Record<ShotZoneRow["zone"], string> = {
  at_the_rim: "At the rim",
  paint: "Paint",
  mid_range: "Mid-range",
  long_two: "Long two",
  three: "Three",
};

/** The export ranks a zone only from this many of his attempts there (shot_zones.MIN_ATTEMPTS). */
const MIN_ATTEMPTS = 20;

export const TOO_FEW_ATTEMPTS = "Too few attempts for a league rank.";
export const POOL_TOO_SMALL = "Not enough players for a league rank yet.";
export const NO_SHOTS_SEASON = "No shots recorded this season.";
export const ZONES_NOTE =
  "The big number is points per shot from that zone. The bars rank him (0–100) against players with 20 or more shots from there. Payoff ranks are pulled toward the league average when the sample is small.";

export type ZoneBlock = {
  name: string;
  /** "29 shots · 24.8% of his shots · 96.6% made", or "0 shots". */
  line: string;
  /** His points per shot with two decimals, or "—" with no shots there. */
  pointsPerShot: string;
  /** "league 1.89", or "league —" when no player has shot from there. */
  league: string;
  tone: "up" | "down" | null;
  /** The two percentiles, or null with the line that says why there are none. */
  ranks: { often: number; payoff: number } | null;
  noRank: string | null;
};

export type ShotZonesProps = {
  /** True with no shots this season: the card shows its header and one line. */
  empty: boolean;
  /** "1.21 points per shot" on the right of the header, or null with no shots. */
  headline: string | null;
  intro: string;
  zones: ZoneBlock[];
  /** The closed phone section's line. */
  foldSummary: string;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const twoDecimals = (value: number | null) => (value === null ? "—" : numberText(value, 2));

function zoneBlock(row: ShotZoneRow): ZoneBlock {
  const shots = plural(row.shots, "shot", "shots");
  const ranked = row.frequency_percentile !== null && row.payoff_percentile !== null;
  return {
    name: ZONE_NAMES[row.zone],
    line: row.shots === 0 ? shots : `${shots} · ${row.share}% of his shots · ${row.made_pct}% made`,
    pointsPerShot: twoDecimals(row.points_per_shot),
    league: `league ${twoDecimals(row.league_points_per_shot)}`,
    tone: row.versus_league === "above" ? "up" : row.versus_league === "below" ? "down" : null,
    ranks: ranked ? { often: row.frequency_percentile!, payoff: row.payoff_percentile! } : null,
    noRank: ranked ? null : row.shots < MIN_ATTEMPTS ? TOO_FEW_ATTEMPTS : POOL_TOO_SMALL,
  };
}

/** "<points per shot> points per shot · <biggest zone> <share>% of shots"; the zone listed first wins a tie. */
function foldSummary(zones: ShotZones): string {
  if (zones.total_shots === 0) return "No shots recorded";
  const head = `${twoDecimals(zones.points_per_shot)} points per shot`;
  let biggest: ShotZoneRow | null = null;
  for (const row of zones.by_zone) {
    if (row.share !== null && (biggest === null || row.share > biggest.share!)) biggest = row;
  }
  if (biggest === null) return head;
  return `${head} · ${ZONE_NAMES[biggest.zone].toLowerCase()} ${Math.round(biggest.share!)}% of shots`;
}

export function shotZonesProps(zones: ShotZones): ShotZonesProps {
  const pps = twoDecimals(zones.points_per_shot);
  const unplaced = zones.total_shots - zones.placed_shots;
  const cover =
    unplaced === 0
      ? "The zones cover all of them."
      : `The zones cover ${zones.placed_shots} of them; ${unplaced} had no court position recorded.`;
  return {
    empty: zones.total_shots === 0,
    headline: zones.total_shots === 0 ? null : `${pps} points per shot`,
    intro: `${plural(zones.total_shots, "shot", "shots")} this season at ${pps} points each. ${cover} Free throws are left out.`,
    zones: zones.by_zone.map(zoneBlock),
    foldSummary: foldSummary(zones),
  };
}
