import { POSSESSION_TITLES } from "@/lib/possessions";
import { t } from "@/lib/text";

/**
 * The hover (long-press on a phone) text of each team number, by its team-advanced.json key: the
 * headings of the club page's rebounds, fouls and free throws table and of the match page's advanced stats.
 */
export const TEAM_STAT_TITLES = {
  ...POSSESSION_TITLES,
  efg_pct: t("teamStat.efgPct"),
  oreb_pct: t("teamStat.orebPct"),
  dreb_pct: t("teamStat.drebPct"),
  opp_oreb: t("teamStat.oppOreb"),
  opp_oreb_pct: t("teamStat.oppOrebPct"),
  fouls: t("teamStat.fouls"),
  fouls_drawn: t("teamStat.foulsDrawn"),
  ft_rate: t("teamStat.ftRate"),
  opp_ft_rate: t("teamStat.oppFtRate"),
} as const;

/** The hover text of `key`, or undefined for a number without one. */
export function teamStatTitle(key: string): string | undefined {
  return (TEAM_STAT_TITLES as Record<string, string>)[key];
}
