// The dashboard round preview card's data and wording. The round and its games, in order, come from
// status.json; this module only looks the games and clubs up and writes the summary line.
import type { StripGame } from "@/lib/fixtures";
import { formatTipoff } from "@/lib/fixtures";
import type { SiteData } from "@/lib/site-data";
import { t } from "@/lib/text";

export type RoundPreviewCardProps = {
  /** The next round, or null when the season's last round has started. */
  round: number | null;
  /** The next round's games, in status.json's order. */
  games: StripGame[];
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
  return {
    round: data.status.next_round,
    games: data.status.next_round_games.map((id): StripGame => {
      const g = games.get(id);
      if (!g) throw new Error(`status.json names game ${id}, which games.json does not hold`);
      return { id: g.id, home: side(g.home), away: side(g.away), date: g.date, score: null };
    }),
  };
}

/**
 * The line under "Round preview" while the section is closed on a phone, with the earliest known
 * tip-off in `timeZone` (the runtime's own zone when not given).
 */
export function roundPreviewSummary({ round, games }: RoundPreviewCardProps, timeZone?: string): string {
  if (round === null) return NO_GAMES;
  const known = games.flatMap((g) => (g.date === null ? [] : [g.date]));
  if (known.length === 0) return t("preview.games", { count: games.length });
  const first = known.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a));
  return t("preview.gamesFirst", { count: games.length, time: formatTipoff(first, timeZone) });
}
