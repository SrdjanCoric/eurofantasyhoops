// The Rising minutes card's data and wording. Both lists come from rising-minutes.json in the order
// `elfantasy site-data` ranked them, with names, clubs and slugs from players.json and clubs.json;
// this module only looks them up, leaves out players injuries.json has as Out, keeps the first five
// and writes them out.
import { smallPhoto } from "@/lib/player-image";
import { oneDecimal, playerHref } from "@/lib/round-cards";
import type { SiteData } from "@/lib/site-data";

export type RisingRow = {
  name: string;
  href: string;
  photo: string | null;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  /** "24.1 min last 3 · +6.3 vs season" or "Started 3 of last 3 · 1 of 9 before". */
  line: string;
};

export type RisingMinutesProps = {
  /** "Minutes up": rising-minutes.json `rising`. */
  up: RisingRow[];
  /** "New starters": rising-minutes.json `new_starters`. */
  starters: RisingRow[];
  /** The line under the title while the section is closed on a phone. */
  summary: string;
  /** Shown in place of an empty list. */
  empty: string;
  /** The card's rule, in one line. */
  rule: string;
};

/** Rows each list shows. */
const SHOWN = 5;
/** How many rows the phone summary names. */
const SUMMARY_ROWS = 3;
const EMPTY = "No player this round.";

/**
 * Everything the card shows, from the checked data, without the players who are Out: the card
 * points at players to pick, so it never names someone who cannot play. `photo` turns a player's
 * `photo_file` into the address the page shows, or null for the placeholder.
 */
export function risingMinutesProps(data: SiteData, photo: (file: string | null) => string | null): RisingMinutesProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const out = new Set(data.injuries.entries.filter((e) => e.status === "out").map((e) => e.player_code));
  const list = <T extends { player_code: string }>(rows: T[], line: (row: T) => string) =>
    rows
      .filter((r) => !out.has(r.player_code))
      .slice(0, SHOWN)
      .map((r) => {
        const p = players.get(r.player_code);
        if (!p) throw new Error(`rising-minutes.json names player ${r.player_code}, which players.json does not hold`);
        const club = clubs.get(p.club);
        if (!club) throw new Error(`Player ${p.code} has club ${p.club}, which clubs.json does not hold`);
        const row: RisingRow = { name: p.name, href: playerHref(p.slug), photo: smallPhoto(p, photo), abbr: club.fantasy_code, line: line(r) };
        return { row, surname: p.surname, source: r };
      });

  const up = list(data.risingMinutes.rising, (r) => `${oneDecimal(r.minutes_last3)} min last 3 · +${oneDecimal(r.change)} vs season`);
  const starters = list(
    data.risingMinutes.new_starters,
    (r) => `Started ${r.starts_last3} of last 3 · ${r.starts_before} of ${r.games_before} before`,
  );
  const summary =
    up.length > 0
      ? up.slice(0, SUMMARY_ROWS).map((l) => `${l.surname} +${oneDecimal(l.source.change)}`).join(" · ")
      : starters.length > 0
        ? `Starters: ${starters.slice(0, SUMMARY_ROWS).map((l) => l.surname).join(" · ")}`
        : EMPTY;
  return {
    up: up.map((l) => l.row),
    starters: starters.map((l) => l.row),
    summary,
    empty: EMPTY,
    rule: `Last 3 games against the season, at least ${data.risingMinutes.min_games} games played`,
  };
}
