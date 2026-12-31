// The round preview page's data, wording and table sorting. The round, its games, their order and
// every difficulty number come from round-preview.json as `elfantasy site-data` computed them; this
// module only looks clubs up, writes values out and reorders the table when a heading is clicked.
import { SITE_LANG } from "@/lib/language";
import { nameKey } from "@/lib/all-players";
import { CET_ZONE, formatTipoff } from "@/lib/fixtures";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { previewCards, type AbsenceClub, type PickList } from "@/lib/round-preview-cards";
import type { RoundPicksData, SiteData } from "@/lib/site-data";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";
import { fullTipoffText, percentText } from "@/lib/format-language";
import { placeName } from "@/lib/place-names";

export type PreviewClub = {
  /** League club code, lower case in /club/<code>/. */
  code: string;
  /** The club's short_name from clubs.json. */
  name: string;
  /** The club's shown abbreviation (clubs.json fantasy_code), for the crest placeholder. */
  abbr: string;
  crest: string | null;
};

export type PreviewGame = {
  /** games.json `id`, the last part of /match/<id>/. */
  id: string;
  home: PreviewClub;
  away: PreviewClub;
  date: string | null;
  /** "<arena>, <city>", either alone, or null with neither. */
  venue: string | null;
  /** False when the schedule has the day but no fixed hour yet: only the day is then shown. */
  hourConfirmed?: boolean;
};

export type DifficultyRow = {
  team: PreviewClub;
  opponent: PreviewClub;
  home: boolean;
  level: number | null;
  winChance: number | null;
  margin: number | null;
};

export type RoundPreviewPageProps = {
  /** The preview round, or null when none is scheduled. */
  round: number | null;
  /** In the file's order: tip-off, then home short_name, games with no tip-off last. */
  games: PreviewGame[];
  /** In the file's starting order: difficulty, then win chance, then short_name. */
  difficulty: DifficultyRow[];
  /** The three lists of "For players", in the page's order; null when the card is drawn locked. */
  picks: PickList[] | null;
  /** One card per club of the round, in the file's order. */
  absences: AbsenceClub[];
  absencesSummary: string;
  /** injuries.json updated_at; the Absences card says how long ago in the browser. */
  injuriesUpdatedAt: string | null;
  /** At most three, in the file's order; the second line replaces the venue. */
  keyGames: { game: PreviewGame; note: string }[];
  /** While `round` is in progress, "Round in progress, 4 of 10 games left"; null between rounds. */
  progress: string | null;
  /** A round after the preview round: only the title card and its games show. */
  future?: boolean;
};

/** What the page shows for a value the model does not give. */
export const DASH = "—";
export const NO_ROUND = t("roundPreview.noRound");

/** Looks a league club code up as the page shows it. */
function clubLookup(data: SiteData, image: (file: string | null) => string | null, file: string): (code: string) => PreviewClub {
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  return (code) => {
    const c = clubs.get(code);
    if (!c) throw new Error(`${file} names club ${code}, which clubs.json does not hold`);
    return { code, name: c.short_name, abbr: c.fantasy_code, crest: image(c.crest_file) };
  };
}

/** The page of a round after the preview round, from games.json and the arenas in matches.json; absences are not known that far ahead. */
export function futureRoundPageProps(data: SiteData, image: (file: string | null) => string | null, round: number): RoundPreviewPageProps {
  const club = clubLookup(data, image, "games.json");
  const games = data.games
    .filter((g) => g.round === round)
    .map((g): PreviewGame => {
      const match = data.matches.matches[g.id];
      return { id: g.id, home: club(g.home), away: club(g.away), date: g.date, venue: match?.arena ?? null, hourConfirmed: match?.hour_confirmed ?? true };
    });
  const time = (g: PreviewGame) => (g.date === null ? Infinity : Date.parse(g.date));
  games.sort((a, b) => (time(a) === time(b) ? 0 : time(a) - time(b)) || nameKey(a.home.name).localeCompare(nameKey(b.home.name)));
  return {
    round,
    games,
    difficulty: [],
    picks: null,
    absences: [],
    absencesSummary: "",
    injuriesUpdatedAt: null,
    keyGames: [],
    progress: null,
    future: true,
  };
}

/** Everything the page shows, from the checked data and `picks` (member/round-picks.json, null at build time). `image` turns a `crest_file` into an address or null. While predictions are hidden there are no picks, key games or difficulty rows. */
export function roundPreviewPageProps(
  data: SiteData,
  image: (file: string | null) => string | null,
  picks: RoundPicksData | null,
): RoundPreviewPageProps {
  const club = clubLookup(data, image, "round-preview.json");
  const { round, games, difficulty } = data.roundPreview;
  const shown = games.map((g) => ({
    id: g.id,
    home: club(g.home),
    away: club(g.away),
    date: g.date,
    venue: [g.arena, g.city === null ? null : placeName(g.city)].filter((part) => part !== null).join(", ") || null,
  }));
  const byId = new Map(shown.map((g) => [g.id, g]));
  const cards = previewCards(data, SHOW_PREDICTIONS ? picks : null, club);
  const { current_round: current, current_round_total: total } = data.status;
  return {
    round,
    // A postponed game is off the page, so not left; the total is every game of the round, as in the status bar.
    progress: round !== null && round === current && total !== null ? t("roundPreview.inProgress", { count: games.length, total }) : null,
    games: shown,
    picks: cards.picks,
    absences: cards.absences,
    absencesSummary: cards.absencesSummary,
    injuriesUpdatedAt: cards.injuriesUpdatedAt,
    keyGames: (SHOW_PREDICTIONS ? cards.keyGames : []).map((k) => {
      const game = byId.get(k.id);
      if (!game) throw new Error(`round-preview.json names key game ${k.id}, which is not one of its games`);
      return { game, note: k.note };
    }),
    difficulty: (SHOW_PREDICTIONS ? difficulty : []).map((r) => ({
      team: club(r.club),
      opponent: club(r.opponent),
      home: r.home,
      level: r.level,
      winChance: r.win_chance,
      margin: r.expected_margin,
    })),
  };
}

/** "Thu 3 Dec 2026, 18:30" in `timeZone` (the runtime's own when not given), only the day without a confirmed hour, or "Date to be confirmed". */
export function formatGameTime(iso: string | null, timeZone?: string, hourConfirmed = true): string {
  if (iso === null) return t("roundPreview.dateTbc");
  const shown = fullTipoffText(iso, SITE_LANG, timeZone);
  return hourConfirmed ? shown : shown.slice(0, shown.lastIndexOf(","));
}

/** The sub-heading: Central European time in the built page, the visitor's zone once loaded. */
export function gamesSubheading(count: number, timeZone: string | undefined): string {
  return t(timeZone === CET_ZONE ? "roundPreview.gamesCet" : "roundPreview.gamesLocal", { count });
}

/** A tip-off inside a range: Spanish drops the comma after the weekday ("del jue 18:45 al vie 20:45"). */
const inRange = (tipoff: string) => (SITE_LANG === "es" ? tipoff.replace(/^(\p{L}+), /u, "$1 ") : tipoff);

/** The phone summary of "Games of the round": the count, then the first to the last tip-off. */
export function gamesSummary(games: PreviewGame[], timeZone?: string): string {
  const known = games.flatMap((g) => (g.date === null ? [] : [g.date])).sort((a, b) => Date.parse(a) - Date.parse(b));
  if (known.length === 0) return t("preview.games", { count: games.length });
  const first = formatTipoff(known[0], timeZone);
  const last = formatTipoff(known[known.length - 1], timeZone);
  if (first === last) return t("roundPreview.gamesSpan", { count: games.length, span: first });
  return t("roundPreview.gamesSpan", { count: games.length, span: t("roundPreview.span", { first: inRange(first), last: inRange(last) }) });
}

/** The phone summary of "Key games": "<home>–<away>" short names joined by " · ". */
export const keyGamesSummary = (keyGames: { game: PreviewGame }[]) =>
  keyGames.map(({ game }) => t("roundPreview.pairing", { home: game.home.name, away: game.away.name })).join(" · ");

/** Clubs a summary names at most. */
const EASIEST = 4;

/** The phone summary of the difficulty card: the clubs at difficulty 1, or the first of the starting order. */
export function difficultySummary(rows: DifficultyRow[]): string {
  const easiest = rows.filter((r) => r.level === 1);
  return t("roundPreview.easiest", { clubs: (easiest.length > 0 ? easiest : rows).slice(0, EASIEST).map((r) => r.team.name).join(", ") });
}

/** "91%", or a dash. */
export const winChanceText = (chance: number | null) => (chance === null ? DASH : percentText(chance));

/** One decimal, always signed except zero: "+13.6", "-0.6", "0.0"; or a dash. */
export function marginText(margin: number | null): string {
  if (margin === null) return DASH;
  return margin > 0 ? `+${numberText(margin, 1)}` : numberText(margin, 1);
}

export type DifficultyKey = "team" | "opponent" | "level" | "winChance" | "margin";
export const DIFFICULTY_COLUMNS: { key: DifficultyKey; label: string }[] = [
  { key: "team", label: t("roundPreview.col.team") },
  { key: "opponent", label: t("roundPreview.col.opponent") },
  { key: "level", label: t("roundPreview.col.level") },
  { key: "winChance", label: t("roundPreview.col.winChance") },
  { key: "margin", label: t("roundPreview.col.margin") },
];

/** A clicked column and its direction; null keeps the starting order. */
export type DifficultySort = { key: DifficultyKey; direction: "descending" | "ascending" } | null;

/** A first click sorts high to low, the next low to high, and so on; a new column starts high to low. */
export function nextDifficultySort(sort: DifficultySort, key: DifficultyKey): DifficultySort {
  if (sort === null || sort.key !== key) return { key, direction: "descending" };
  return { key, direction: sort.direction === "descending" ? "ascending" : "descending" };
}

function sortValue(row: DifficultyRow, key: DifficultyKey): number | string | null {
  if (key === "team") return nameKey(row.team.name);
  if (key === "opponent") return nameKey(row.opponent.name);
  return row[key];
}

/** The rows in the sort's order; rows with a dash go last either way, ties keep their order. */
export function sortDifficulty(rows: DifficultyRow[], sort: DifficultySort): DifficultyRow[] {
  if (sort === null) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return sign * (x < y ? -1 : x > y ? 1 : 0);
  });
}
