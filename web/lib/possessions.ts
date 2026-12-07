// Hover (long-press on a phone) texts for the numbers built on possessions. The league's box scores
// do not count possessions, so the site calculates them from the official team totals; each heading
// says how, and About gives the same formula.
import { t } from "./text.ts";

/** The possessions formula, as the headings state it. */
export const POSSESSIONS_FORMULA = t("possessions.formula");

const calculated = (what: string) => t("possessions.calculated", { what, formula: POSSESSIONS_FORMULA });

/** Each possession-based number's heading text, by its team-ratings.json / team-advanced.json key. */
export const POSSESSION_TITLES = {
  pace: calculated(t("possessions.pace")),
  off_rating: calculated(t("possessions.offRating")),
  def_rating: calculated(t("possessions.defRating")),
  net_rating: calculated(t("possessions.netRating")),
  tov_pct: calculated(t("possessions.tovPct")),
  opp_tov_pct: calculated(t("possessions.oppTovPct")),
} as const;

/** The heading text of `key`, or undefined for a number not built on possessions. */
export function possessionTitle(key: string): string | undefined {
  return (POSSESSION_TITLES as Record<string, string>)[key];
}
