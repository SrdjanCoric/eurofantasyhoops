// Hover (long-press on a phone) texts for the numbers built on possessions. The league's box scores
// do not count possessions, so the site calculates them from the official team totals; each heading
// says how, and About gives the same formula.

/** The possessions formula, as the headings state it. */
export const POSSESSIONS_FORMULA =
  "possessions are calculated from the official box-score totals: two- and three-point attempts + 0.44 × free-throw attempts − offensive rebounds + turnovers";

const calculated = (what: string) => `${what}; ${POSSESSIONS_FORMULA}.`;

/** Each possession-based number's heading text, by its team-ratings.json / team-advanced.json key. */
export const POSSESSION_TITLES = {
  pace: calculated("Pace: possessions per game"),
  off_rating: calculated("Points scored per 100 possessions"),
  def_rating: calculated("Points allowed per 100 opponent possessions"),
  net_rating: calculated("Offensive minus defensive rating, per 100 possessions"),
  tov_pct: calculated("The share of possessions that end in a turnover"),
  opp_tov_pct: calculated("The share of opponent possessions that end in a turnover"),
} as const;

/** The heading text of `key`, or undefined for a number not built on possessions. */
export function possessionTitle(key: string): string | undefined {
  return (POSSESSION_TITLES as Record<string, string>)[key];
}
