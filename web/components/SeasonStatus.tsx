import StatusBar, { type LeaderChip, type StatusBarProps } from "@/components/StatusBar";
import { imageSrc } from "@/lib/images";
import { smallPhoto } from "@/lib/player-image";
import { readSiteData, type Player, type SiteData } from "@/lib/site-data";

function lookup<T>(items: T[], key: (item: T) => string, what: string) {
  const byKey = new Map(items.map((item) => [key(item), item]));
  return (code: string): T => {
    const found = byKey.get(code);
    if (!found) throw new Error(`status.json names ${what} ${code}, which the data does not hold`);
    return found;
  };
}

/** The status bar's props from the site data; throws, failing the build, when a leader is not in players.json. */
export function statusBarProps({ status, players }: Pick<SiteData, "status" | "players">): StatusBarProps {
  const player = lookup(players, (p: Player) => p.code, "player");

  const leaders: LeaderChip[] = status.leaders.map((l) => {
    const p = player(l.code);
    return { slug: p.slug, name: p.name, surname: p.surname, avgPir: l.avg_pir, photo: smallPhoto(p, imageSrc) };
  });

  const { current_round: round, current_round_played: played, current_round_total: total } = status;
  return {
    latestRound: status.latest_round,
    nextRound: status.next_round,
    firstTipoff: status.next_round_first_tipoff,
    inProgress: round === null || played === null || total === null ? null : { round, played, total },
    nextTipoff: status.next_tipoff,
    avgPir: status.avg_pir,
    leaders,
    minGames: status.min_games,
  };
}

/**
 * The status bar, built from the site data. A page that shows it includes this once, under the
 * header. No fixtures strip follows it: the dashboard's round preview card already lists the
 * round's games. Runs at build time only: image paths are read from the data folder.
 */
export default function SeasonStatus() {
  return <StatusBar {...statusBarProps(readSiteData())} />;
}
