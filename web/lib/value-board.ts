// The value board card's data and wording. The rows of both lists (Season and Last 5) come from
// value-board.json in the order `elfantasy site-data` ranked them, with names, clubs and slugs from
// players.json and clubs.json; this module only looks them up, leaves out players injuries.json has
// as Out, and writes them out.
import { smallPhoto } from "@/lib/player-image";
import { oneDecimal, playerHref } from "@/lib/round-cards";
import type { SiteData, ValueBoardData } from "@/lib/site-data";
import { numberText } from "@/lib/minus";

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

/** One of the card's two lists: its rows and the line under "Value board" while the section is closed on a phone. */
export type ValueList = { rows: ValueRow[]; summary: string };

export type ValueBoardProps = {
  /** Fantasy points per credit over the season (value-board.json `rows`). */
  season: ValueList;
  /** The same over each player's last 5 games played (value-board.json `last5_rows`). */
  last5: ValueList;
  /** Shown in place of the rows, and as the summary, when a list is empty. */
  empty: string;
};

/** How many rows the phone summary names. */
const SUMMARY_ROWS = 3;

const EMPTY = "No player qualifies.";

/**
 * Everything the card shows, from the checked data, without the players who are Out: the board
 * recommends, so it never names someone who cannot play. `photo` turns a player's `photo_file` into
 * the address the page shows, or null for the placeholder.
 */
export function valueBoardProps(data: SiteData, photo: (file: string | null) => string | null): ValueBoardProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const out = new Set(data.injuries.entries.filter((e) => e.status === "out").map((e) => e.player_code));
  const list = (rows: ValueBoardData["rows"]): ValueList => {
    const listed = rows.filter((r) => !out.has(r.player_code)).map((r) => {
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
        ratio: numberText(r.ratio, 2),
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
    return { rows: listed.map((l) => l.row), summary };
  };
  return { season: list(data.valueBoard.rows), last5: list(data.valueBoard.last5_rows), empty: EMPTY };
}
