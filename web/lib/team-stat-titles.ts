import { POSSESSION_TITLES } from "@/lib/possessions";

/**
 * The hover (long-press on a phone) text of each team number, by its team-advanced.json key: the
 * headings of the club page's rebounds, fouls and free throws table and of the match page's advanced stats.
 */
export const TEAM_STAT_TITLES = {
  ...POSSESSION_TITLES,
  efg_pct: "Effective field-goal percentage: shooting percentage that gives extra weight to threes",
  oreb_pct: "The share of available offensive rebounds the team gets",
  dreb_pct: "The share of available defensive rebounds the team gets",
  opp_oreb: "Offensive rebounds its opponents get per game",
  opp_oreb_pct: "The share of available offensive rebounds its opponents get",
  fouls: "Fouls the team commits per game",
  fouls_drawn: "Fouls the team draws per game",
  ft_rate: "Free-throw rate: free throws attempted per field-goal attempt",
  opp_ft_rate: "Free throws its opponents attempt per field-goal attempt",
} as const;

/** The hover text of `key`, or undefined for a number without one. */
export function teamStatTitle(key: string): string | undefined {
  return (TEAM_STAT_TITLES as Record<string, string>)[key];
}
