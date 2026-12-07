// The round cards' data and wording. Every pick comes from round-cards.json as `elfantasy site-data`
// wrote it, with names, clubs and slugs from players.json and clubs.json; this module only looks them
// up and writes them out.
import { smallPhoto } from "@/lib/player-image";
import type { Club, Player, SiteData } from "@/lib/site-data";
import { decimalText } from "@/lib/format-language";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

export type CardPlayer = {
  name: string;
  surname: string;
  href: string;
  photo: string | null;
  /** "Milan · C", or "Milan" when the position is unknown. */
  clubLine: string;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
};

export type RoundCardsProps = {
  round: number | null;
  playerOfRound: (CardPlayer & { pir: number }) | null;
  /** minimum: "min 8 games", the games a player needs, which the card states. */
  seasonBest: (CardPlayer & { pirAvg: number; minimum: string }) | null;
  surprise: (CardPlayer & { pir: number; delta: number; minimum: string }) | null;
  top: (CardPlayer & { rank: number; pir: number; points: number; rebounds: number; assists: number })[];
  /** The line under "Round in numbers" while the section is closed on a phone. */
  summary: string;
};

export const NO_ROUND = t("rounds.noRound");
export const NO_SEASON_BEST = t("rounds.noSeasonBest");

/** The player's page address. */
export const playerHref = (slug: string) => localPath(`/player/${slug}/`);

/** One decimal, as the export rounded it: 24 -> "24.0". */
export const oneDecimal = (n: number) => decimalText(n, 1);

/**
 * Everything the three cards show, from the checked data. `photo` turns a player's `photo_file`
 * into the address the page shows, or null for the placeholder.
 */
export function roundCardsProps(data: SiteData, photo: (file: string | null) => string | null): RoundCardsProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const player = (code: string): CardPlayer => {
    const p: Player | undefined = players.get(code);
    if (!p) throw new Error(`The round cards name player ${code}, which players.json does not hold`);
    const club: Club | undefined = clubs.get(p.club);
    if (!club) throw new Error(`Player ${code} has club ${p.club}, which clubs.json does not hold`);
    return {
      name: p.name,
      surname: p.surname,
      href: playerHref(p.slug),
      photo: smallPhoto(p, photo),
      clubLine: p.position === null ? club.short_name : `${club.short_name} · ${p.position[0]}`,
      abbr: club.fantasy_code,
    };
  };

  const { round, player_of_round: best, top, surprise, season_best: season } = data.roundCards;
  const rows = top.map((r) => ({ ...player(r.player_code), rank: r.rank, pir: r.pir, points: r.points, rebounds: r.rebounds, assists: r.assists }));
  const minimum = (count: number) => t("games.min", { count });
  const surprised = surprise && {
    ...player(surprise.player_code),
    pir: surprise.pir,
    delta: surprise.delta,
    minimum: minimum(surprise.min_games),
  };
  const first = rows[0];
  const lead = first ? t("rounds.lead", { surname: first.surname, pir: first.pir }) : NO_ROUND;
  return {
    round,
    playerOfRound: best && { ...player(best.player_code), pir: best.pir },
    seasonBest: season && { ...player(season.player_code), pirAvg: season.pir_avg, minimum: minimum(season.min_games) },
    surprise: surprised,
    top: rows,
    summary: first && surprised ? t("rounds.summary", { lead, surname: surprised.surname, pir: surprised.pir }) : lead,
  };
}
