// The Rising minutes card's data and wording. Both lists come from rising-minutes.json in the order
// `elfantasy site-data` ranked them, already without the players out and cut to the fifty best
// places (plus anyone level with the fiftieth), with how many rows each opens on and how many players
// qualify, and with names, clubs and slugs from players.json and clubs.json; this module only looks
// them up and writes them out.
import { smallPhoto } from "@/lib/player-image";
import { oneDecimal, playerHref } from "@/lib/round-cards";
import { showMore, type ShowMore } from "@/lib/show-more";
import type { SiteData } from "@/lib/site-data";
import { t } from "@/lib/text";

export type RisingRow = {
  name: string;
  href: string;
  photo: string | null;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  /** "24.1 min last 3 · +6.3 vs season" or "Started 3 of last 3 · 1 of 9 before". */
  line: string;
};

/** One of the card's lists: every row, and how the box opens and grows ("Show all"). */
export type RisingList = { rows: RisingRow[]; more: ShowMore };

export type RisingMinutesProps = {
  /** "Minutes up": rising-minutes.json `rising`. */
  up: RisingList;
  /** "New starters": rising-minutes.json `new_starters`. */
  starters: RisingList;
  /** The line under the title while the section is closed on a phone. */
  summary: string;
  /** Shown in place of an empty list. */
  empty: string;
  /** The card's rule, in one line. */
  rule: string;
};

/** How many rows the phone summary names. */
const SUMMARY_ROWS = 3;
const EMPTY = t("rising.empty");

/**
 * Everything the card shows, from the checked data. `photo` turns a player's `photo_file` into the
 * address the page shows, or null for the placeholder.
 */
export function risingMinutesProps(data: SiteData, photo: (file: string | null) => string | null): RisingMinutesProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const list = <T extends { player_code: string }>(rows: T[], line: (row: T) => string) =>
    rows
      .map((r) => {
        const p = players.get(r.player_code);
        if (!p) throw new Error(`rising-minutes.json names player ${r.player_code}, which players.json does not hold`);
        const club = clubs.get(p.club);
        if (!club) throw new Error(`Player ${p.code} has club ${p.club}, which clubs.json does not hold`);
        const row: RisingRow = { name: p.name, href: playerHref(p.slug), photo: smallPhoto(p, photo), abbr: club.fantasy_code, line: line(r) };
        return { row, surname: p.surname, source: r };
      });

  const up = list(data.risingMinutes.rising, (r) => t("rising.upLine", { minutes: oneDecimal(r.minutes_last3), change: oneDecimal(r.change) }));
  const starters = list(
    data.risingMinutes.new_starters,
    (r) => t("rising.starterLine", { last3: r.starts_last3, before: r.starts_before, games: r.games_before }),
  );
  const summary =
    up.length > 0
      ? up.slice(0, SUMMARY_ROWS).map((l) => `${l.surname} +${oneDecimal(l.source.change)}`).join(" · ")
      : starters.length > 0
        ? t("rising.summaryStarters", { names: starters.slice(0, SUMMARY_ROWS).map((l) => l.surname).join(" · ") })
        : EMPTY;
  const rm = data.risingMinutes;
  const shown = (rows: { row: RisingRow }[], first: number, qualifying: number): RisingList => ({
    rows: rows.map((l) => l.row),
    more: showMore(rows.length, { first, qualifying, maxPlaces: rm.max_places }),
  });
  return {
    up: shown(up, rm.rising_first, rm.rising_qualifying),
    starters: shown(starters, rm.new_starters_first, rm.new_starters_qualifying),
    summary,
    empty: EMPTY,
    rule: t("rising.rule", { count: data.risingMinutes.min_games }),
  };
}
