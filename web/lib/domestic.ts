// Props for the three "Domestic league" cards (player page, club page, dashboard), from
// domestic.json. Every average and the gap come from the export; this module picks, orders and
// words them. Dates stay UTC strings: the components write them in the site's time rule. A club
// whose league is not one of domestic.json's `leagues` gets no card at all, rather than an empty one.
import { nameKey } from "@/lib/all-players";
import type { DomesticClub, DomesticGame, Player, SiteData } from "@/lib/site-data";
import { numberText } from "@/lib/minus";

export const NO_GAME_READ = "No domestic game read yet this season.";
export const NOT_PLAYED = "He has not played a domestic game this season.";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const tenth = (n: number) => numberText(n, 1);
const href = (slug: string) => `/player/${slug}/`;
const byName = (a: { name: string }, b: { name: string }) => {
  const [x, y] = [nameKey(a.name), nameKey(b.name)];
  return x < y ? -1 : x > y ? 1 : 0;
};

/** A linked player name. */
export type DomesticName = { code: string; name: string; href: string };
/** The club's gap between EuroLeague games, UTC. */
export type GapTimes = { nextRound: number; from: string; to: string };
/** One game in a club's gap, with who played (most minutes first) and who did not (A to Z). */
export type GapGame = {
  round: number;
  home: boolean;
  opponent: string;
  date: string;
  result: "W" | "L";
  clubScore: number;
  opponentScore: number;
  played: (DomesticName & { minutes: number; pir: number })[];
  didNotPlay: DomesticName[];
};

function leagueName(data: SiteData, club: DomesticClub | undefined): string | null {
  if (!club || club.league === null) return null;
  return data.domestic.leagues.find((l) => l.code === club.league)?.name ?? null;
}

const gapTimes = (club: DomesticClub): GapTimes | null =>
  club.gap === null ? null : { nextRound: club.gap.next_round, from: club.gap.from, to: club.gap.to };

/** The club's games in its gap, oldest first, each with the played and "Did not play" lists of its roster. */
function gapGames(data: SiteData, code: string, club: DomesticClub): GapGame[] {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const named = (player: Player): DomesticName => ({ code: player.code, name: player.name, href: href(player.slug) });
  const roster = (data.clubPages.clubs[code]?.roster ?? []).map((r) => players.get(r.player_code)).filter((p): p is Player => p !== undefined);
  return club.games
    .filter((g) => g.in_gap)
    .map((g) => {
      const lines = new Map(g.lines.map((l) => [l.player_code, l]));
      const played = g.lines
        .filter((l) => players.has(l.player_code))
        .map((l) => ({ ...named(players.get(l.player_code)!), minutes: l.minutes, pir: l.pir }))
        .sort((a, b) => b.minutes - a.minutes || byName(a, b));
      const didNotPlay = roster
        .filter((p) => !lines.has(p.code) && !g.unsure.includes(p.code))
        .map(named)
        .sort(byName);
      return {
        round: g.round,
        home: g.home,
        opponent: g.opponent,
        date: g.date,
        result: g.club_score > g.opponent_score ? "W" : "L",
        clubScore: g.club_score,
        opponentScore: g.opponent_score,
        played,
        didNotPlay,
      };
    });
}

// --- Player page ---------------------------------------------------------------------------------

/** One of his domestic games played. */
export type PlayerGameRow = { round: number; opponent: string; date: string; minutes: number; pir: number; points: number; rebounds: number; assists: number };
/** One game in his club's gap: his minutes and PIR, or null when he did not play. */
export type PlayerGapRow = { round: number; opponent: string; date: string; played: { minutes: number; pir: number } | null };

export type PlayerDomesticProps = {
  summary: string;
  /** The one sentence shown in place of the card's body, when no game is read. */
  empty: string | null;
  league: string;
  leagueCount: number;
  /** His season line; null when he has played no domestic game. */
  season: { games: number; pir: number; minutes: number } | null;
  last5: PlayerGameRow[];
  footnote: string | null;
  /** The between-rounds part; null when the club has no gap. */
  gap: (GapTimes & { club: string; clubPlayed: boolean; games: PlayerGapRow[] }) | null;
};

/** His card's props; null when his club's league is not covered, so the page shows no card. */
export function playerDomesticProps(data: SiteData, player: Player): PlayerDomesticProps | null {
  const club = data.domestic.clubs[player.club];
  const league = leagueName(data, club);
  if (!club || league === null) return null;
  const base = { league, leagueCount: data.domestic.leagues.length, season: null, last5: [], footnote: null, gap: null };
  if (club.games.length === 0) return { ...base, summary: "No domestic game played", empty: NO_GAME_READ };

  const stats = data.domestic.players[player.code] ?? null;
  const own = (g: DomesticGame) => g.lines.find((l) => l.player_code === player.code) ?? null;
  const last5 = club.games
    .filter((g) => own(g) !== null)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 5)
    .map((g) => {
      const l = own(g)!;
      return { round: g.round, opponent: g.opponent, date: g.date, minutes: l.minutes, pir: l.pir, points: l.points, rebounds: l.rebounds, assists: l.assists };
    });
  const times = gapTimes(club);
  const onRoster = (data.clubPages.clubs[player.club]?.roster ?? []).some((r) => r.player_code === player.code);
  const shortName = data.clubs.find((c) => c.code === player.club)?.short_name ?? player.club;
  return {
    ...base,
    summary: stats ? `${league} · ${tenth(stats.pir)} PIR in ${plural(stats.games, "game", "games")}` : "No domestic game played",
    empty: null,
    season: stats ? { games: stats.games, pir: stats.pir, minutes: stats.minutes } : null,
    last5,
    footnote:
      stats && stats.euroleague_minutes !== null
        ? `He plays ${tenth(stats.minutes)} minutes a game in ${league} and ${tenth(stats.euroleague_minutes)} in the EuroLeague.`
        : null,
    gap:
      times === null
        ? null
        : {
            ...times,
            club: shortName,
            clubPlayed: club.games.some((g) => g.in_gap),
            // The club and dashboard cards list "did not play" for roster rows only, so a non-roster player gets his played games alone.
            games: club.games
              .filter((g) => g.in_gap && !g.unsure.includes(player.code) && (onRoster || own(g) !== null))
              .map((g) => {
                const l = own(g);
                return { round: g.round, opponent: g.opponent, date: g.date, played: l ? { minutes: l.minutes, pir: l.pir } : null };
              }),
          },
  };
}

// --- Club page -----------------------------------------------------------------------------------

export type ClubPlayerRow = DomesticName & { games: number; minutes: number; pir: number; points: number };

export type ClubDomesticProps = {
  summary: string;
  /** Shown on the right of the heading. */
  league: string;
  empty: string | null;
  players: ClubPlayerRow[];
  /** The "Between rounds" part; null when the club has no gap. */
  gap: (GapTimes & { games: GapGame[] }) | null;
};

/** The club's card props; null when its league is not covered, so the page shows no card. */
export function clubDomesticProps(data: SiteData, code: string): ClubDomesticProps | null {
  const club = data.domestic.clubs[code];
  const league = leagueName(data, club);
  if (!club || league === null) return null;
  if (club.games.length === 0) return { summary: "No domestic game read yet", league, empty: NO_GAME_READ, players: [], gap: null };

  const players = new Map(data.players.map((p) => [p.code, p]));
  const rows = (data.clubPages.clubs[code]?.roster ?? [])
    .flatMap((r) => {
      const p = players.get(r.player_code);
      const stats = data.domestic.players[r.player_code];
      if (!p || !stats) return [];
      return [{ code: p.code, name: p.name, href: href(p.slug), games: stats.games, minutes: stats.minutes, pir: stats.pir, points: stats.points }];
    })
    .sort((a, b) => b.pir - a.pir || b.minutes - a.minutes || byName(a, b));
  const times = gapTimes(club);
  const games = times === null ? [] : gapGames(data, code, club);
  const count = plural(rows.length, "player", "players");
  const summary =
    times === null
      ? count
      : games.length > 0
        ? `${count} · ${plural(games.length, "game", "games")} before R${times.nextRound}`
        : `${count} · no game since R${times.nextRound - 1}`;
  return { summary, league, empty: null, players: rows, gap: times === null ? null : { ...times, games } };
}

// --- Dashboard -----------------------------------------------------------------------------------

export type DashboardClubBlock = {
  code: string;
  name: string;
  abbreviation: string;
  crest: string | null;
  league: string;
  games: GapGame[];
};

export type DomesticDashboardProps = {
  summary: string;
  /** The EuroLeague's next round (status.json); null when none is scheduled. */
  nextRound: number | null;
  blocks: DashboardClubBlock[];
  /** The sentence shown in place of the blocks when there are none. */
  empty: string | null;
  coverage: string;
};

function listed(names: string[]): string {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The dashboard card's props; null when no club has a covered league, so the dashboard shows no card. */
export function dashboardDomesticProps(data: SiteData, crest: (file: string | null) => string | null): DomesticDashboardProps | null {
  if (data.clubs.every((c) => leagueName(data, data.domestic.clubs[c.code]) === null)) return null;
  const coverage = `Domestic data covers ${listed(data.domestic.leagues.map((l) => l.name))}.`;
  const next = data.status.next_round;
  if (next === null) return { summary: "No round is scheduled", nextRound: null, blocks: [], empty: "No round is scheduled.", coverage };

  const blocks = data.clubs
    .flatMap((c) => {
      const club = data.domestic.clubs[c.code];
      const league = leagueName(data, club);
      if (!club || league === null) return [];
      const games = gapGames(data, c.code, club);
      if (games.length === 0) return [];
      return [{ code: c.code, name: c.short_name, abbreviation: c.fantasy_code, crest: crest(c.crest_file), league, games }];
    })
    .sort((a, b) => (a.games[0].date < b.games[0].date ? -1 : a.games[0].date > b.games[0].date ? 1 : byName(a, b)));
  const since = next === 1 ? "before round 1" : `since round ${next - 1}`;
  return {
    summary: blocks.length > 0 ? `${plural(blocks.length, "club", "clubs")} played before R${next}` : `No domestic games ${since}`,
    nextRound: next,
    blocks,
    empty: blocks.length > 0 ? null : `No club played a domestic game ${since}.`,
    coverage,
  };
}
