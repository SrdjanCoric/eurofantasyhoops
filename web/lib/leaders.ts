// The season leaders card's data and wording. Every list comes from leaders.json as `elfantasy
// site-data` ranked it, with names, clubs and slugs from players.json and clubs.json; this module
// only looks them up and writes them out.
import { smallPhoto } from "@/lib/player-image";
import { oneDecimal, playerHref } from "@/lib/round-cards";
import type { LeaderKey, SiteData } from "@/lib/site-data";

/** The picker's statistics, in its order. */
export const LEADER_STATS: { key: LeaderKey; label: string }[] = [
  { key: "pir", label: "PIR" },
  { key: "pts", label: "Points" },
  { key: "reb", label: "Rebounds" },
  { key: "oreb", label: "Offensive rebounds" },
  { key: "dreb", label: "Defensive rebounds" },
  { key: "ast", label: "Assists" },
  { key: "stl", label: "Steals" },
  { key: "blk", label: "Blocks" },
  { key: "min", label: "Minutes" },
  { key: "fpt", label: "Fantasy points" },
];

/** The statistic chosen when the page loads, as in the mock-up. */
export const FIRST_STAT: LeaderKey = "reb";

export type LeaderRow = {
  name: string;
  href: string;
  photo: string | null;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  /** The figure with one decimal. */
  value: string;
};

export type LeaderStat = {
  key: LeaderKey;
  label: string;
  rows: LeaderRow[];
  /** The line under "Season leaders" while the section is closed on a phone. */
  summary: string;
};

export type LeadersProps = {
  stats: LeaderStat[];
  /** Shown in place of the rows when nobody has the minimum games. */
  empty: string;
};

/** Where "Full list →" goes: the all-players table, sorted by this statistic. */
export const fullListHref = (key: LeaderKey) => `/?sort=${key}#all-players`;

/**
 * Everything the card shows, from the checked data. `photo` turns a player's `photo_file` into
 * the address the page shows, or null for the placeholder.
 */
export function leadersProps(data: SiteData, photo: (file: string | null) => string | null): LeadersProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const minGames = data.leaders.min_games;

  const stats = LEADER_STATS.map(({ key, label }) => {
    const listed = data.leaders.stats[key].map((r) => {
      const p = players.get(r.player_code);
      if (!p) throw new Error(`The season leaders name player ${r.player_code}, which players.json does not hold`);
      const club = clubs.get(p.club);
      if (!club) throw new Error(`Player ${p.code} has club ${p.club}, which clubs.json does not hold`);
      const row: LeaderRow = { name: p.name, href: playerHref(p.slug), photo: smallPhoto(p, photo), abbr: club.fantasy_code, value: oneDecimal(r.value) };
      return { row, surname: p.surname };
    });
    const first = listed[0];
    return {
      key,
      label,
      rows: listed.map((l) => l.row),
      summary: first ? `${label} · ${first.surname} ${first.row.value}` : `${label} · no player has ${minGames} games yet`,
    };
  });
  return { stats, empty: `No player has played ${minGames} games yet.` };
}
