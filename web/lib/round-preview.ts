// The dashboard round preview card's data and wording. The round and its games, in order, come from
// status.json: the round in progress while there is one, else the next round. This module only looks
// the games, scores and clubs up and writes the summary line.
import type { StripGame } from "@/lib/fixtures";
import { formatTipoff } from "@/lib/fixtures";
import type { SiteData } from "@/lib/site-data";
import { t } from "@/lib/text";

export type CardGame = StripGame & {
  /** A game of the round in progress that no longer holds it open (status.json current_round_postponed). */
  postponed: boolean;
};

export type RoundPreviewCardProps = {
  /** The round in progress, else the next round, or null when the season's last round has started. */
  round: number | null;
  /** That round's games, in status.json's order; a game of the round in progress carries its score once its stats are in. */
  games: CardGame[];
  /** Whether `round` is the round in progress. */
  inProgress: boolean;
};

export const NO_GAMES = t("preview.noGames");

/**
 * Everything the card shows, from the checked data. `image` turns a `crest_file` into the address
 * the page shows, or null for the placeholder. Throws, failing the build, when status.json names a
 * game or a game names a club the other files do not hold.
 */
export function roundPreviewProps(data: SiteData, image: (file: string | null) => string | null): RoundPreviewCardProps {
  const games = new Map(data.games.map((g) => [g.id, g]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const side = (code: string) => {
    const club = clubs.get(code);
    if (!club) throw new Error(`games.json names club ${code}, which clubs.json does not hold`);
    return { abbr: club.fantasy_code, crest: image(club.crest_file) };
  };
  const { status } = data;
  const inProgress = status.current_round !== null;
  const withStats = new Set(status.games_with_stats);
  const postponed = new Set(status.current_round_postponed);
  return {
    round: inProgress ? status.current_round : status.next_round,
    games: (inProgress ? status.current_round_games : status.next_round_games).map((id): CardGame => {
      const g = games.get(id);
      if (!g) throw new Error(`status.json names game ${id}, which games.json does not hold`);
      const score: StripGame["score"] =
        withStats.has(id) && g.home_score !== null && g.away_score !== null ? [g.home_score, g.away_score] : null;
      return { id: g.id, home: side(g.home), away: side(g.away), date: g.date, score, postponed: postponed.has(id) };
    }),
    inProgress,
  };
}

/**
 * The line under "Round preview" while the section is closed on a phone, with the earliest known
 * tip-off in `timeZone` (the runtime's own zone when not given).
 */
export function roundPreviewSummary({ round, games: all, inProgress }: RoundPreviewCardProps, timeZone?: string): string {
  if (round === null) return NO_GAMES;
  // In progress the line is about what is still to come, not the games already over.
  const left = inProgress ? all.filter((g) => g.score === null && !g.postponed) : all;
  const games = left.length > 0 ? left : all;
  const known = games.flatMap((g) => (g.date === null ? [] : [g.date]));
  if (known.length === 0) return t("preview.games", { count: games.length });
  const first = known.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a));
  return t("preview.gamesFirst", { count: games.length, time: formatTipoff(first, timeZone) });
}
