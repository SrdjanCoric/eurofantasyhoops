// The match page's data: matches.json read with the shared files and turned into what the header
// card and the Overview show. Clubs, tip-off and scores come from games.json, injury statuses from
// injuries.json, names and positions from players.json. Every number is computed by the Python
// package; this module only joins, formats and words it. Times are formatted by the components,
// which know whether the page has loaded.
import { STATUSES } from "@/lib/injury-card";
import { CET_ZONE, centralEuropeanName } from "@/lib/fixtures";
import { formatGameTime } from "@/lib/round-preview-page";
import type { GameResult, MatchSide, SiteData } from "@/lib/site-data";
import { clubHref } from "@/lib/standings";

type Image = (file: string | null) => string | null;

export type MatchClub = {
  /** The club's short_name from clubs.json. */
  name: string;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  crest: string | null;
  href: string;
};

export type MatchHeaderProps = {
  /** "Round 15 · 2026-27" or "Playoffs · 2026-27". */
  title: string;
  /** "Real Madrid v Barcelona", for screen readers. */
  heading: string;
  home: MatchClub & { form: GameResult[] };
  away: MatchClub & { form: GameResult[] };
  /** The final score once the game is final; null before. */
  score: { home: number; away: number } | null;
  date: string | null;
  hourConfirmed: boolean;
  arena: string | null;
  /** "Referees: Robert Lottermoser, Thomas Bissuel", or null with none named. */
  referees: string | null;
};

export type OutlookHalf = { club: MatchClub; level: number | null; winChance: string; margin: string };

export type AbsenceRow = {
  code: string;
  name: string;
  href: string;
  /** The first letter of his position; empty with none. */
  position: string;
  pill: { label: string; style: string };
  applies: string;
};

/** `rows` is null when the game is not the club's next one. */
export type AbsenceHalf = { club: MatchClub; rows: AbsenceRow[] | null };

export type MatchOverviewProps =
  | { state: "final"; finalText: string }
  | {
      state: "scheduled";
      outlook: { home: OutlookHalf; away: OutlookHalf; summary: string };
      absences: { home: AbsenceHalf; away: AbsenceHalf; summary: string };
      /** matches.json updated_at: a UTC time, a plain date, or null. */
      updatedAt: string | null;
    };

export type MatchPageProps = { header: MatchHeaderProps; overview: MatchOverviewProps };

/** What the page shows for a value the model does not give. */
export const DASH = "–";
const MINUS = "−";

const PILLS = new Map(STATUSES.map((s) => [s.key, s]));
const UNKNOWN = PILLS.get("unknown")!;

/** "OLY +6.4", "BAR −6.4", "OLY 0.0", or a dash. */
export function marginText(abbr: string, margin: number | null): string {
  if (margin === null) return DASH;
  const shown = Math.abs(margin).toFixed(1);
  if (shown === "0.0") return `${abbr} 0.0`;
  return `${abbr} ${margin > 0 ? "+" : MINUS}${shown}`;
}

/**
 * The tip-off: "Thu 3 Dec 2026, 20:45" followed by "CET" or "CEST" in the built page (`timeZone` is
 * Central European time), with no label in the visitor's own zone; the date only when the hour is
 * not confirmed; "Date to be confirmed" with no date.
 */
export function matchTime(iso: string | null, hourConfirmed: boolean, timeZone: string | undefined): string {
  if (iso === null) return formatGameTime(null);
  const shown = formatGameTime(iso, timeZone);
  if (!hourConfirmed) return shown.slice(0, shown.indexOf(","));
  return timeZone === CET_ZONE ? `${shown} ${centralEuropeanName(iso)}` : shown;
}

const PLAIN_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The injury list's time: "3 Dec 2026, 18:40" with "CET" or "CEST" in the built page, no label in the
 * visitor's own zone; a plain date as "3 Dec 2026" everywhere; null with none.
 */
export function updatedText(at: string | null, timeZone: string | undefined): string | null {
  if (at === null) return null;
  const plain = at.match(PLAIN_DATE);
  if (plain) return `${Number(plain[3])} ${MONTHS[Number(plain[2]) - 1]} ${plain[1]}`;
  const list = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).formatToParts(new Date(at));
  const part = (type: Intl.DateTimeFormatPartTypes) => list.find((p) => p.type === type)?.value ?? "";
  const shown = `${part("day")} ${part("month")} ${part("year")}, ${part("hour")}:${part("minute")}`;
  return timeZone === CET_ZONE ? `${shown} ${centralEuropeanName(at)}` : shown;
}

/** Everything the page of game `id` shows, or null when games.json has no such game. */
export function matchPageProps(data: SiteData, id: string, image: Image): MatchPageProps | null {
  const game = data.games.find((g) => g.id === id);
  const match = data.matches.matches[id];
  if (!game || !match) return null;
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const club = (code: string): MatchClub => {
    const c = clubs.get(code);
    if (!c) throw new Error(`games.json names club ${code}, which clubs.json does not hold`);
    return { name: c.short_name, abbr: c.fantasy_code, crest: image(c.crest_file), href: clubHref(code) };
  };
  const home = club(game.home);
  const away = club(game.away);
  const final = match.state === "final" && game.home_score !== null && game.away_score !== null;

  const header: MatchHeaderProps = {
    title: `${match.label} · ${data.meta.season_label}`,
    heading: `${home.name} v ${away.name}`,
    home: { ...home, form: match.home.form },
    away: { ...away, form: match.away.form },
    score: final ? { home: game.home_score!, away: game.away_score! } : null,
    date: game.date,
    hourConfirmed: match.hour_confirmed,
    arena: match.arena,
    referees: match.referees === null ? null : `Referees: ${match.referees.join(", ")}`,
  };
  if (final) {
    return {
      header,
      overview: { state: "final", finalText: `Final score: ${home.name} ${game.home_score}, ${away.name} ${game.away_score}.` },
    };
  }

  const outlook = (c: MatchClub, side: MatchSide): OutlookHalf => ({
    club: c,
    level: side.level,
    winChance: side.win_chance === null ? DASH : `${side.win_chance}%`,
    margin: marginText(c.abbr, side.expected_margin),
  });
  const players = new Map(data.players.map((p) => [p.code, p]));
  const entries = new Map(data.injuries.entries.map((e) => [e.player_code, e]));
  const absences = (c: MatchClub, side: MatchSide): AbsenceHalf => ({
    club: c,
    rows:
      side.absences === null
        ? null
        : side.absences.flatMap(({ player_code, applies }): AbsenceRow[] => {
            const p = players.get(player_code);
            const entry = entries.get(player_code);
            if (!p || !entry) return [];
            return [
              {
                code: player_code,
                name: p.name,
                href: `/player/${p.slug}/`,
                position: p.position === null ? "" : p.position[0],
                pill: PILLS.get(entry.status) ?? UNKNOWN,
                applies,
              },
            ];
          }),
  });
  const halves = { home: absences(home, match.home), away: absences(away, match.away) };
  const listed = (h: AbsenceHalf) => (h.rows === null ? `${h.club.name} not yet` : `${h.club.name} ${h.rows.length} listed`);
  const chances = match.home.win_chance === null || match.away.win_chance === null;
  return {
    header,
    overview: {
      state: "scheduled",
      outlook: {
        home: outlook(home, match.home),
        away: outlook(away, match.away),
        summary: chances ? "Not available yet" : `${home.name} ${match.home.win_chance}% · ${away.name} ${match.away.win_chance}%`,
      },
      absences: { ...halves, summary: `${listed(halves.home)} · ${listed(halves.away)}` },
      updatedAt: data.matches.updated_at,
    },
  };
}
