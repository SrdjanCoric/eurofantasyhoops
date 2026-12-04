import FixturesStrip, { type StripGame } from "@/components/FixturesStrip";
import StatusBar, { type LeaderChip } from "@/components/StatusBar";
import { imageSrc } from "@/lib/images";
import { readSiteData, type Club, type Game, type Player } from "@/lib/site-data";

function lookup<T>(items: T[], key: (item: T) => string, what: string) {
  const byKey = new Map(items.map((item) => [key(item), item]));
  return (code: string): T => {
    const found = byKey.get(code);
    if (!found) throw new Error(`status.json names ${what} ${code}, which the data does not hold`);
    return found;
  };
}

/**
 * The status bar and the fixtures strip, built from the site data. A page that shows them includes
 * this once, under the header. Runs at build time only: image paths are read from the data folder.
 */
export default function SeasonStatus() {
  const { status, players, clubs, games } = readSiteData();
  const player = lookup(players, (p: Player) => p.code, "player");
  const club = lookup(clubs, (c: Club) => c.code, "club");
  const game = lookup(games, (g: Game) => g.id, "game");

  const leaders: LeaderChip[] = status.leaders.map((l) => {
    const p = player(l.code);
    return { slug: p.slug, name: p.name, avgPir: l.avg_pir, photo: imageSrc(p.photo_file) };
  });
  const side = (code: string) => {
    const c = club(code);
    return { abbr: c.fantasy_code, crest: imageSrc(c.crest_file) };
  };
  const strip = (ids: string[]): StripGame[] =>
    ids.map(game).map((g) => ({
      id: g.id,
      home: side(g.home),
      away: side(g.away),
      date: g.date,
      score: g.played && g.home_score !== null && g.away_score !== null ? [g.home_score, g.away_score] : null,
    }));

  return (
    <>
      <StatusBar
        latestRound={status.latest_round}
        nextRound={status.next_round}
        firstTipoff={status.next_round_first_tipoff}
        avgPir={status.avg_pir}
        leaders={leaders}
      />
      <FixturesStrip
        latestRound={status.latest_round}
        nextRound={status.next_round}
        results={strip(status.latest_round_games)}
        next={strip(status.next_round_games)}
      />
    </>
  );
}
