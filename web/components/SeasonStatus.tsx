import StatusBar, { type LeaderChip } from "@/components/StatusBar";
import { imageSrc } from "@/lib/images";
import { smallPhoto } from "@/lib/player-image";
import { readSiteData, type Player } from "@/lib/site-data";

function lookup<T>(items: T[], key: (item: T) => string, what: string) {
  const byKey = new Map(items.map((item) => [key(item), item]));
  return (code: string): T => {
    const found = byKey.get(code);
    if (!found) throw new Error(`status.json names ${what} ${code}, which the data does not hold`);
    return found;
  };
}

/**
 * The status bar, built from the site data. A page that shows it includes this once, under the
 * header. No fixtures strip follows it: the dashboard's round preview card already lists the next
 * round's games. Runs at build time only: image paths are read from the data folder.
 */
export default function SeasonStatus() {
  const { status, players } = readSiteData();
  const player = lookup(players, (p: Player) => p.code, "player");

  const leaders: LeaderChip[] = status.leaders.map((l) => {
    const p = player(l.code);
    return { slug: p.slug, name: p.name, surname: p.surname, avgPir: l.avg_pir, photo: smallPhoto(p, imageSrc) };
  });

  return (
    <StatusBar
      latestRound={status.latest_round}
      nextRound={status.next_round}
      firstTipoff={status.next_round_first_tipoff}
      avgPir={status.avg_pir}
      leaders={leaders}
      minGames={status.min_games}
    />
  );
}
