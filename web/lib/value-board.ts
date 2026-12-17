// The value board card's data and wording. The rows of both lists (Season and Last 5) come from
// value-board.json in the order `elfantasy site-data` ranked them, without the players the injury
// list has as out, cut to the fifty best ranks, with how many rows each opens on and how many players
// qualify, and with names, clubs and slugs from players.json and clubs.json; this module only looks
// them up and writes them out.
import { smallPhoto } from "@/lib/player-image";
import { oneDecimal, playerHref } from "@/lib/round-cards";
import { showMore, type ShowMore } from "@/lib/show-more";
import type { SiteData, ValueBoardData } from "@/lib/site-data";
import { decimalText } from "@/lib/format-language";
import { t } from "@/lib/text";

export type ValueRow = {
  name: string;
  href: string;
  photo: string | null;
  /** Credits with one decimal. */
  credits: string;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  /** Fantasy points per credit with two decimals. */
  ratio: string;
};

/**
 * One of the card's two lists: its rows, how the box opens and grows ("Show 10 more"), and the line
 * under "Value board" while the section is closed on a phone.
 */
export type ValueList = { rows: ValueRow[]; more: ShowMore; summary: string };

export type ValueBoardProps = {
  /** Fantasy points per credit over the season (value-board.json `rows`). */
  season: ValueList;
  /** The same over each player's last 5 games played (value-board.json `last5_rows`). */
  last5: ValueList;
  /** Shown in place of the rows, and as the summary, when a list is empty. */
  empty: string;
  /** Who can be listed, stated on the card: "min 9 games · players out left off". */
  rule: string;
};

/** How many rows the phone summary names. */
const SUMMARY_ROWS = 3;
/** How many rows a press of "Show 10 more" adds. */
const STEP = 10;

const EMPTY = t("value.empty");

/**
 * Everything the card shows, from the checked data. `photo` turns a player's `photo_file` into
 * the address the page shows, or null for the placeholder.
 */
export function valueBoardProps(data: SiteData, photo: (file: string | null) => string | null): ValueBoardProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const board = data.valueBoard;
  const list = (rows: ValueBoardData["rows"], first: number, qualifying: number): ValueList => {
    const listed = rows.map((r) => {
      const p = players.get(r.player_code);
      if (!p) throw new Error(`The value board names player ${r.player_code}, which players.json does not hold`);
      const club = clubs.get(p.club);
      if (!club) throw new Error(`Player ${p.code} has club ${p.club}, which clubs.json does not hold`);
      const row: ValueRow = {
        name: p.name,
        href: playerHref(p.slug),
        photo: smallPhoto(p, photo),
        credits: oneDecimal(r.credits),
        abbr: club.fantasy_code,
        ratio: decimalText(r.ratio, 2),
      };
      return { row, surname: p.surname };
    });
    const summary =
      listed.length === 0
        ? EMPTY
        : listed
            .slice(0, SUMMARY_ROWS)
            .map((l) => `${l.surname} ${l.row.ratio}`)
            .join(" · ");
    const more = showMore(rows.length, { first, qualifying, maxPlaces: board.max_places, step: STEP, ranks: rows.map((r) => r.rank) });
    return { rows: listed.map((l) => l.row), more, summary };
  };
  const min = board.min_games;
  return {
    season: list(board.rows, board.rows_first, board.rows_qualifying),
    last5: list(board.last5_rows, board.last5_rows_first, board.last5_rows_qualifying),
    empty: EMPTY,
    rule: t("value.rule", { minimum: t("games.min", { count: min }) }),
  };
}
