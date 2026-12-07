// The season leaders card's data and wording. Every list comes from leaders.json as `elfantasy
// site-data` ranked it, with names, clubs and slugs from players.json and clubs.json; this module
// only looks them up and writes them out.
import { wholeText } from "@/lib/format-language";
import { smallPhoto } from "@/lib/player-image";
import { signedOneDecimal } from "@/lib/player-season";
import { oneDecimal, playerHref } from "@/lib/round-cards";
import type { LeaderKey, SiteData } from "@/lib/site-data";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** How a statistic's figure is written. */
type Format = "decimal" | "whole" | "signed";

/** The picker's statistics, in its order. `qualifies`: with nobody listed it says "No player qualifies yet." rather than naming the games. */
export const LEADER_STATS: { key: LeaderKey; label: string; format: Format; qualifies?: true }[] = [
  { key: "pir", label: t("leaders.pir"), format: "decimal" },
  { key: "pts", label: t("leaders.pts"), format: "decimal" },
  { key: "reb", label: t("leaders.reb"), format: "decimal" },
  { key: "oreb", label: t("leaders.oreb"), format: "decimal" },
  { key: "dreb", label: t("leaders.dreb"), format: "decimal" },
  { key: "ast", label: t("leaders.ast"), format: "decimal" },
  { key: "stl", label: t("leaders.stl"), format: "decimal" },
  { key: "blk", label: t("leaders.blk"), format: "decimal" },
  { key: "min", label: t("leaders.min"), format: "decimal" },
  { key: "fpt", label: t("leaders.fpt"), format: "decimal" },
  { key: "best_game", label: t("leaders.best_game"), format: "decimal", qualifies: true },
  { key: "tpm", label: t("leaders.tpm"), format: "decimal", qualifies: true },
  { key: "fd", label: t("leaders.fd"), format: "decimal", qualifies: true },
  { key: "dd", label: t("leaders.dd"), format: "whole", qualifies: true },
  { key: "pm", label: t("leaders.pm"), format: "signed", qualifies: true },
];

/** The statistic chosen when the page loads, as in the mock-up. */
export const FIRST_STAT: LeaderKey = "reb";

const write = (value: number, format: Format) =>
  format === "whole" ? wholeText(value) : format === "signed" ? signedOneDecimal(value) : oneDecimal(value);

export type LeaderRow = {
  name: string;
  href: string;
  photo: string | null;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  /** The figure as shown: one decimal, a whole count, or one decimal with its sign. */
  value: string;
  /** Place in the list as leaders.json ranked it on the exact figure; players exactly level share it. */
  rank: number;
  /** Best game only: "R7 vs OLY" (home) or "R7 @ OLY" (away), and its match page. */
  game?: { text: string; href: string };
};

export type LeaderStat = {
  key: LeaderKey;
  label: string;
  rows: LeaderRow[];
  /** The line under "Season leaders" while the section is closed on a phone. */
  summary: string;
  /** Shown in place of the rows when nobody is listed. */
  empty: string;
};

export type LeadersProps = {
  stats: LeaderStat[];
  /** "min 5 games": the games a player needs to be listed (leaders.json min_games), stated on the card. */
  minimum: string;
};

/** The all-players column of the same number, where the table has one. */
const TABLE_SORT: Partial<Record<LeaderKey, string>> = {
  pir: "pir", pts: "pts", reb: "reb", oreb: "oreb", dreb: "dreb", ast: "ast", stl: "stl", blk: "blk", min: "min", fpt: "fpt",
  tpm: "m3", fd: "fd",
};

/** Where "Full list →" goes: the all-players table, sorted by this statistic when it has the column. */
export function fullListHref(key: LeaderKey): string {
  const sort = TABLE_SORT[key];
  return localPath(sort ? `/?sort=${sort}#all-players` : "/#all-players");
}

/**
 * Everything the card shows, from the checked data. `photo` turns a player's `photo_file` into
 * the address the page shows, or null for the placeholder.
 */
export function leadersProps(data: SiteData, photo: (file: string | null) => string | null): LeadersProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const minGames = data.leaders.min_games;
  const club = (code: string, whose: string) => {
    const found = clubs.get(code);
    if (!found) throw new Error(`${whose} has club ${code}, which clubs.json does not hold`);
    return found;
  };

  const stats = LEADER_STATS.map(({ key, label, format, qualifies }) => {
    const listed = data.leaders.stats[key].map((r) => {
      const p = players.get(r.player_code);
      if (!p) throw new Error(`The season leaders name player ${r.player_code}, which players.json does not hold`);
      const row: LeaderRow = {
        name: p.name,
        href: playerHref(p.slug),
        photo: smallPhoto(p, photo),
        abbr: club(p.club, `Player ${p.code}`).fantasy_code,
        value: write(r.value, format),
        rank: r.rank,
      };
      if ("game" in r) {
        const opponent = club(r.opponent, `The best game of player ${p.code}`).fantasy_code;
        row.game = { text: t(r.home ? "leaders.gameHome" : "leaders.gameAway", { round: r.round, club: opponent }), href: localPath(`/match/${r.game}/`) };
      }
      return { row, surname: p.surname };
    });
    const first = listed[0];
    const nobody = qualifies ? t("leaders.nobodyQualifies") : t("leaders.nobodyHasGames", { count: minGames });
    return {
      key,
      label,
      rows: listed.map((l) => l.row),
      summary: first ? `${label} · ${first.surname} ${first.row.value}` : `${label} · ${nobody}`,
      empty: qualifies ? t("leaders.emptyQualifies") : t("leaders.emptyGames", { count: minGames }),
    };
  });
  return { stats, minimum: t("games.min", { count: minGames }) };
}
