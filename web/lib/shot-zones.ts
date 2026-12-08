// The player page's "Shot choice · by zone" card: the zones block of member/shots/<slug>.json turned
// into its lines. Every count, rate and rank comes from the Python export; this module only formats.
import type { ShotZoneRow, ShotZones } from "@/lib/site-data";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";
import { percentText } from "@/lib/format-language";

const ZONE_NAMES: Record<ShotZoneRow["zone"], string> = {
  at_the_rim: t("zones.rim"),
  paint: t("zones.paint"),
  mid_range: t("zones.midRange"),
  long_two: t("zones.longTwo"),
  three: t("zones.three"),
};

/** The export ranks a zone only from this many of his attempts there (shot_zones.MIN_ATTEMPTS). */
const MIN_ATTEMPTS = 20;

export const TOO_FEW_ATTEMPTS = t("zones.tooFew");
export const POOL_TOO_SMALL = t("zones.poolSmall");
export const NO_SHOTS_SEASON = t("shots.noneSeason");
export const ZONES_NOTE = t("zones.note");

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

const twoDecimals = (value: number | null) => (value === null ? "—" : numberText(value, 2));
// Every share and success rate in the zone list has one decimal, so "50.0%" sits next to "87.9%", never "50%".
const oneDecimal = (value: number | null) => (value === null ? "—" : numberText(value, 1));

function zoneBlock(row: ShotZoneRow): ZoneBlock {
  const shots = t("shots.count", { count: row.shots });
  const ranked = row.frequency_percentile !== null && row.payoff_percentile !== null;
  return {
    name: ZONE_NAMES[row.zone],
    line: row.shots === 0 ? shots : t("zones.line", { shots, share: oneDecimal(row.share), made: oneDecimal(row.made_pct) }),
    pointsPerShot: twoDecimals(row.points_per_shot),
    league: t("zones.league", { value: twoDecimals(row.league_points_per_shot) }),
    tone: row.versus_league === "above" ? "up" : row.versus_league === "below" ? "down" : null,
    ranks: ranked ? { often: row.frequency_percentile!, payoff: row.payoff_percentile! } : null,
    noRank: ranked ? null : row.shots < MIN_ATTEMPTS ? TOO_FEW_ATTEMPTS : POOL_TOO_SMALL,
  };
}

/** "<points per shot> points per shot · <biggest zone> <share>% of shots"; the zone listed first wins a tie. */
function foldSummary(zones: ShotZones): string {
  if (zones.total_shots === 0) return t("shots.noneRecorded");
  const head = t("zones.perShot", { value: twoDecimals(zones.points_per_shot) });
  let biggest: ShotZoneRow | null = null;
  for (const row of zones.by_zone) {
    if (row.share !== null && (biggest === null || row.share > biggest.share!)) biggest = row;
  }
  if (biggest === null) return head;
  return t("zones.fold", { head, zone: ZONE_NAMES[biggest.zone].toLowerCase(), share: percentText(Math.round(biggest.share!)) });
}

export function shotZonesProps(zones: ShotZones): ShotZonesProps {
  const pps = twoDecimals(zones.points_per_shot);
  return {
    empty: zones.total_shots === 0,
    headline: zones.total_shots === 0 ? null : t("zones.perShot", { value: pps }),
    intro: t("zones.intro", { shots: t("shots.count", { count: zones.total_shots }), value: pps }),
    zones: zones.by_zone.map(zoneBlock),
    foldSummary: foldSummary(zones),
  };
}
