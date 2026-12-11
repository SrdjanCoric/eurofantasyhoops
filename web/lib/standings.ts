// The standings card's data and wording. Every number comes from standings.json, games.json and
// status.json as `elfantasy site-data` wrote them; this module only arranges and writes them out.
import type { StripGame } from "@/lib/fixtures";
import { formatDay } from "@/lib/fixtures";
import type { Club, GameResult, OverallRow, SiteData, VenueRow, WinLoss } from "@/lib/site-data";
import { MISSING, decimalText, winShareText } from "@/lib/format-language";
import { t } from "@/lib/text";
import { clubInSentence } from "@/lib/club-in-sentence";
import { localPath } from "@/lib/language";

export type Team = { code: string; name: string; abbr: string; crest: string | null; href: string };
export type CardRow<R extends VenueRow = VenueRow> = R & { team: Team };
export type ScheduleRound = { round: number; games: StripGame[] };
export type Venue = "all" | "home" | "away";

export type StandingsCardProps = {
  afterRound: number | null;
  tables: { all: CardRow<OverallRow>[]; home: CardRow[]; away: CardRow[] };
  /** Every round of the season's game list, in order, each with its games by tip-off. */
  rounds: ScheduleRound[];
  /** The round the Schedule tab shows first. */
  firstRound: number | null;
  /** The line under the title while the section is closed on a phone. */
  summary: string;
};

/** The club's page address: the league code in lower case. */
export const clubHref = (code: string) => localPath(`/club/${code.toLowerCase()}/`);

const byTipoff = (a: StripGame & { code: number }, b: StripGame & { code: number }) =>
  a.date === b.date ? a.code - b.code : a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? -1 : 1;

/**
 * Everything the card shows, from the checked data. `crest` turns a club's `crest_file` into the
 * address the page shows, or null for the placeholder.
 */
export function standingsCardProps(data: SiteData, crest: (file: string | null) => string | null): StandingsCardProps {
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const club = (code: string): Club => {
    const found = clubs.get(code);
    if (!found) throw new Error(`The standings name club ${code}, which clubs.json does not hold`);
    return found;
  };
  const team = (code: string): Team => {
    const c = club(code);
    return { code, name: c.short_name, abbr: c.fantasy_code, crest: crest(c.crest_file), href: clubHref(code) };
  };
  const side = (code: string) => {
    const c = club(code);
    return { abbr: c.fantasy_code, crest: crest(c.crest_file) };
  };
  const withTeam = <R extends VenueRow>(rows: R[]): CardRow<R>[] => rows.map((r) => ({ ...r, team: team(r.club) }));

  const byRound = new Map<number, (StripGame & { code: number })[]>();
  for (const g of data.games) {
    const list = byRound.get(g.round) ?? [];
    list.push({
      id: g.id,
      code: g.game_code,
      home: side(g.home),
      away: side(g.away),
      date: g.date,
      score: g.played && g.home_score !== null && g.away_score !== null ? [g.home_score, g.away_score] : null,
    });
    byRound.set(g.round, list);
  }
  const rounds = [...byRound.keys()]
    .sort((a, b) => a - b)
    .map((round) => ({ round, games: byRound.get(round)!.sort(byTipoff).map(({ code: _, ...game }) => game) }));

  const { after_round: afterRound, tables } = data.standings;
  const all = withTeam(tables.all);
  const leader = all[0];
  return {
    afterRound,
    tables: { all, home: withTeam(tables.home), away: withTeam(tables.away) },
    rounds,
    firstRound: data.status.current_round ?? data.status.next_round ?? rounds.at(-1)?.round ?? null,
    summary:
      afterRound === null || !leader
        ? t("standings.none")
        : t("standings.lead", { team: clubInSentence(leader.team.name, true), wins: countText(leader.wins), losses: countText(leader.losses) }),
  };
}

/** ".714", "1.000", and ".000" when there are no games; "0,714", "1,000" in Serbian. */
export const pctText = (pct: number | null) => winShareText(pct);

/** "+9.1", "−6.2", "0.0", or the missing-value dash when there are no games. */
export function diffText(diff: number | null): string {
  if (diff === null) return MISSING;
  return diff > 0 ? `+${decimalText(diff, 1)}` : decimalText(diff, 1);
}

/** A win or loss count, or the missing-value dash when the build's accuracy checks hid it. */
export const countText = (n: number | null) => (n === null ? MISSING : String(n));

/** A win–loss record with an en dash, as every other record on the site writes it: "12–3". */
export const recordText = (r: WinLoss) => `${countText(r.wins)}–${countText(r.losses)}`;

/** "W3": the result letter as the page writes it, then the length; the missing-value dash with none. */
export const streakText = (s: OverallRow["streak"]) => (s === null ? MISSING : `${resultLetter(s.result)}${s.length}`);

/** A game result as the page writes it: W or L. */
export const resultLetter = (result: GameResult) => t(result === "W" ? "form.win" : "form.loss");

/** The playoff marker for places 1 to 6 and the play-in marker for 7 to 10. */
export function zoneClass(position: number): "z1" | "z2" | undefined {
  if (position <= 6) return "z1";
  if (position <= 10) return "z2";
  return undefined;
}

export type FullColumn = "team" | "w" | "l" | "pct" | "home" | "away" | "pf" | "pa" | "diff" | "streak" | "form";

// A per-game number a club with no games does not have, or a hidden count, sorts below every real one.
const orLowest = (n: number | null) => (n === null ? -Infinity : n);
const share = (r: WinLoss) =>
  r.wins === null || r.losses === null ? -Infinity : r.wins + r.losses === 0 ? 0 : r.wins / (r.wins + r.losses);

/** The value a Full table column sorts by; the highest goes on top at the first click. */
export function sortValue(row: OverallRow, column: FullColumn): number {
  switch (column) {
    case "team":
      return -row.position;
    case "w":
      return orLowest(row.wins);
    case "l":
      return orLowest(row.losses);
    case "pct":
      return row.pct ?? 0;
    case "home":
      return share(row.home_record);
    case "away":
      return share(row.away_record);
    case "pf":
      return orLowest(row.points_for_avg);
    case "pa":
      return orLowest(row.points_against_avg);
    case "diff":
      return orLowest(row.diff_avg);
    case "streak":
      return row.streak === null ? 0 : (row.streak.result === "W" ? 1 : -1) * row.streak.length;
    case "form":
      return row.form.filter((r) => r === "W").length;
  }
}

/** Rows sorted by `column`, highest first or, with "ascending", lowest first; ties keep table order. */
export function sortRows<R extends OverallRow>(rows: R[], column: FullColumn, direction: "descending" | "ascending"): R[] {
  const sign = direction === "descending" ? -1 : 1;
  return [...rows].sort(
    (a, b) => sign * (sortValue(a, column) - sortValue(b, column)) || a.position - b.position,
  );
}

export type ScheduleDay = { day: string; games: StripGame[] };

export const UNDATED = t("standings.undated");

/** A round's games under day headings in `timeZone`; games with no tip-off last, under their own heading. */
export function scheduleDays(games: StripGame[], timeZone?: string): ScheduleDay[] {
  const days: ScheduleDay[] = [];
  for (const game of games.filter((g) => g.date !== null)) {
    const day = formatDay(game.date!, timeZone);
    const last = days.at(-1);
    if (last && last.day === day) last.games.push(game);
    else days.push({ day, games: [game] });
  }
  const undated = games.filter((g) => g.date === null);
  return undated.length ? [...days, { day: UNDATED, games: undated }] : days;
}
