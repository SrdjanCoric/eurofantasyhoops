// The match page's data: matches.json read with the shared files (and, once the game is final, its
// box-scores/<game id>.json) and turned into what the header card and the Overview show. Clubs, tip-off and scores come from games.json, injury statuses from
// injuries.json, names and positions from players.json. Every number is computed by the Python
// package; this module only joins, formats and words it. Times are formatted by the components,
// which know whether the page has loaded.
import { SITE_LANG } from "@/lib/language";
import { signed } from "@/lib/club-page";
import { STATUSES, statusHint, tableStatus } from "@/lib/injury-card";
import { appliesText } from "@/lib/injury-note";
import { CET_ZONE, centralEuropeanName } from "@/lib/fixtures";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { formatGameTime } from "@/lib/round-preview-page";
import type {
  BoxScoreCounts,
  BoxScoreFile,
  BoxScoreSide,
  GameProjection,
  GameProjectionsData,
  GameResult,
  HeadToHeadPair,
  HeadToHeadPlayer,
  InjuryEntry,
  InjuryStatus,
  MatchData,
  MatchClubEntry,
  MatchClubRecord,
  MatchSide,
  SiteData,
  TeamAdvancedKey,
  TeamRating,
} from "@/lib/site-data";
import { clubHref, resultLetter } from "@/lib/standings";
import { MINUS, numberText, whole as signedWhole } from "@/lib/minus";
import { teamStatTitle } from "@/lib/team-stat-titles";
import { t } from "@/lib/text";
import { clubInSentence } from "@/lib/club-in-sentence";
import { dateYearText, percentText, sentenceDayText, sentenceMomentText, seasonLabelText } from "@/lib/format-language";
import { localPath } from "@/lib/language";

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
  /** "Final" or "Final · after overtime" under the score; null before the game is final. */
  result: string | null;
  date: string | null;
  hourConfirmed: boolean;
  arena: string | null;
  /** "Referees: Robert Lottermoser, Thomas Bissuel", or null with none named. */
  /** The referees' names as the data writes them, or null. */
  referees: string[] | null;
};

export type OutlookHalf = { club: MatchClub; level: number | null; winChance: string; margin: string };

const PHASES = { PI: "phase.PI", PO: "phase.PO", FF: "phase.FF" } as const;

/**
 * A game's stage: "Round 15" (`short`: "R15") in the regular season, else the phase's name (Play-in,
 * Playoffs, Final Four), or its code as the league writes it when the site has no name for it.
 */
export function stageText(phase: string, round: number, short = false): string {
  if (phase === "RS") return short ? t("round.short", { round }) : t("phase.round", { round });
  return phase in PHASES ? t(PHASES[phase as keyof typeof PHASES]) : phase;
}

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

/** A club's row of the "Final score" table; `periods` is null when the table shows totals only. */
export type FinalScoreRow = { club: MatchClub; periods: number[] | null; total: number };

export type FinalScoreProps = {
  /** "Q1" to "Q4", then "OT1", "OT2", ...; null when the data has no period scores for the game. */
  columns: string[] | null;
  home: FinalScoreRow;
  away: FinalScoreRow;
  /** "VIR 83 – 89 PAR", with " · after overtime" after an extra period. */
  summary: string;
};

export type MadeAttempted = { made: number; attempted: number };

/** The numbers a box-score row and the "Team" row share; null where the export has no such number. */
export type BoxCounts = {
  points: number;
  two: MadeAttempted;
  three: MadeAttempted;
  ft: MadeAttempted;
  rebounds: number;
  off_rebounds: number | null;
  def_rebounds: number | null;
  assists: number;
  steals: number;
  turnovers: number;
  blocks: number;
  fouls: number | null;
  fouls_drawn: number | null;
  /** Null on a player row whose PIR the build's accuracy checks hid. */
  pir: number | null;
};

/** `plusMinus` is null when the feed did not give it or the export is older than the field; `fpt` when the build's accuracy checks hid it. */
export type BoxRow = BoxCounts & { code: string; name: string; href: string; starter: boolean; seconds: number; fpt: number | null; plusMinus: number | null };

/** One club's box score; `rows` (in the first order) and `team` are null when it has not arrived yet. */
export type BoxScoreCard = {
  id: string;
  club: MatchClub;
  starts: "open" | "closed";
  summary: string;
  rows: BoxRow[] | null;
  team: BoxCounts | null;
};

export type MatchOverviewProps =
  | { state: "final"; finalScore: FinalScoreProps; boxScores: { home: BoxScoreCard; away: BoxScoreCard } }
  | {
      state: "scheduled";
      /** The tip-off the visitor's clock is compared with; null with no date or an unconfirmed hour. */
      tipoff: string | null;
      /** The "Difficulty and win chance" card; null while predictions are hidden. */
      outlook: { home: OutlookHalf; away: OutlookHalf; summary: string } | null;
      absences: { home: AbsenceHalf; away: AbsenceHalf; summary: string };
      /** matches.json updated_at: a UTC time, a plain date, or null. */
      updatedAt: string | null;
    };

/** A row of "Last meetings": that meeting's home club on the left. */
export type MeetingRow = {
  id: string;
  home: { abbr: string; crest: string | null };
  away: { abbr: string; crest: string | null };
  homeScore: number;
  awayScore: number;
  /** The tip-off in UTC, or null with none; the component writes it as a date. */
  date: string | null;
  /** "2025-26 · R22" or "2023-24 · Final Four". */
  context: string;
  /** The winner's short name and "80–61", for the card's summary line. */
  result: string;
  /** The meeting's match page for a game of this season; null for an earlier season. */
  href: string | null;
};

export type VsRow = { code: string; name: string; surname: string; href: string; games: number; pir: number; fpt: number };

/**
 * Under each "Players against this opponent" table: the fantasy game publishes scores for this
 * season only, so earlier seasons' fantasy points are worked out from the official box score.
 */
export const VS_FANTASY_NOTE = t("match.vsFantasyNote");

/** One "Players against this opponent" card: the players of `club`. */
export type VsCard = { id: string; club: MatchClub; rows: VsRow[]; summary: string };

export type HeadToHeadProps = {
  /** "seasons 2023-24 to 2026-27". */
  span: string;
  /** Null when the clubs have not met in the loaded seasons. */
  record: null | {
    home: MatchClub;
    away: MatchClub;
    /** "22–18": the page's home club's wins first. */
    score: string;
    games: string;
    marginLabel: string;
    margin: string;
    points: string;
  };
  summary: string;
  /** The ten newest meetings, newest first. */
  meetings: MeetingRow[];
  players: { home: VsCard; away: VsCard };
};

/** One side of a comparison row: the shown value, its rank in the league, and whether it is the better one. */
export type CmpValue = { text: string; rank: number | null; best: boolean };
/** `title`: the label's hover (long-press) text, for a number built on possessions. */
export type CmpRow = { label: string; home: CmpValue; away: CmpValue; form: boolean; title?: string };

export type ComparisonProps = {
  home: MatchClub;
  away: MatchClub;
  basics: { rows: CmpRow[]; summary: string };
  advanced: { rows: CmpRow[]; summary: string };
  defence: CmpRow[];
  /**
   * The "Game projection" card of an unplayed game, null on a finished one. Its `numbers` are null
   * when member/game-projections.json is not handed in (a locked card then waits for the browser).
   * A handed-in file with no entry for the game shows no card.
   */
  projection: { numbers: { rows: CmpRow[]; summary: string } | null } | null;
};

/** A Fantasy row, joined and ready to show; numbers stay unrounded so the table can sort on them. */
export type FantasyRow = {
  code: string;
  name: string;
  href: string;
  /**
   * Only Out, Doubtful, Game-time decision or Uncertain, and only when his status covers this game's
   * round; null otherwise. `hint`: the tag's hover (long-press) text (see statusHint).
   */
  pill: { label: string; style: string; hint: string | null } | null;
  /** G, F or C; null with no position. */
  position: string | null;
  price: number | null;
  last5: number | null;
  season: number | null;
  /** His player difficulty for this game; null with none. */
  difficulty: { level: number; pct: number } | null;
  /** What the opponent allows to his position: `rank` of `of`, #1 the weakest defence. */
  dvp: { value: number; rank: number; of: number } | null;
};

/**
 * The coach line under a club's Fantasy table, as shown text: credits and fantasy points null when
 * coaches.json has none, win chance and margin null when difficulty.json has no entry for the game.
 * The whole line is null when the coach has no name.
 */
export type CoachLine = { name: string; credits: string | null; points: string | null; winChance: string | null; margin: string | null } | null;

export type FantasyCard = { id: string; club: MatchClub; starts: "open" | "closed"; summary: string; rows: FantasyRow[]; coach: CoachLine };

export type MatchPageProps = {
  header: MatchHeaderProps;
  overview: MatchOverviewProps;
  headToHead: HeadToHeadProps;
  comparison: ComparisonProps;
  /** Null once the game is final: prices, form and status describe today. */
  fantasy: { home: FantasyCard; away: FantasyCard } | null;
};

/** What the page shows for a value the model does not give. */
export const DASH = "–";

const PILLS = new Map(STATUSES.map((s) => [s.key, s]));
const UNKNOWN = PILLS.get("unknown")!;

/** The tag after a name in a player table: Out, Doubtful, Game-time decision or Uncertain, else none. */
function tablePill(status: InjuryStatus | null, entry: InjuryEntry | undefined) {
  const shown = tableStatus(status ?? undefined);
  if (shown === null) return null;
  const { label, style } = PILLS.get(shown)!;
  return { label, style, hint: entry?.status === status ? statusHint(entry) : null };
}

/** "OLY +6.4", "BAR −6.4", "OLY 0.0", or a dash. */
export function marginText(abbr: string, margin: number | null): string {
  if (margin === null) return DASH;
  const shown = numberText(Math.abs(margin), 1);
  if (shown === numberText(0, 1)) return `${abbr} ${shown}`;
  return `${abbr} ${margin > 0 ? "+" : MINUS}${shown}`;
}

/** Meetings "Last meetings" shows at most. */
export const MEETINGS_SHOWN = 10;

const games = (n: number) => t("club.games", { count: n });

/** "+3.3", "−3.3", or "0.0" when it rounds to nothing. */
export function signedMargin(margin: number): string {
  const shown = numberText(Math.abs(margin), 1);
  if (shown === numberText(0, 1)) return shown;
  return `${margin > 0 ? "+" : MINUS}${shown}`;
}

/** "16 Jan 2026": the day of `iso` in `timeZone`, or the runtime's own zone when not given. */
export function meetingDate(iso: string, timeZone: string | undefined): string {
  return dateYearText(iso, SITE_LANG, timeZone);
}

/** "Robinson 14.3 fantasy pts · Punter 12.8" (the two best fantasy averages), "Tavares 18.1 fantasy pts in 6 games", or a line for none. */
function vsSummary(rows: VsRow[]): string {
  if (rows.length === 0) return t("match.vs.none");
  if (rows.length === 1) return t("match.vs.one", { name: rows[0].surname, points: numberText(rows[0].fpt, 1), games: t("games.object", { count: rows[0].games }) });
  const [a, b] = [...rows].sort((x, y) => y.fpt - x.fpt);
  return t("match.vs.two", { first: a.surname, firstPoints: numberText(a.fpt, 1), second: b.surname, secondPoints: numberText(b.fpt, 1) });
}

/** The Head to head tab of the game between `home` and `away`; the pair is the same on both clubs' pages. */
function headToHeadProps(data: SiteData, codes: { home: string; away: string }, clubOf: (code: string) => MatchClub): HeadToHeadProps {
  const h2h = data.headToHead;
  const home = clubOf(codes.home);
  const away = clubOf(codes.away);
  const key = [codes.home, codes.away].sort().join("-");
  const pair: HeadToHeadPair | undefined = h2h.pairs[key];
  if (!pair) throw new Error(`head-to-head.json has no pair ${key}`);
  const side = (code: string) => pair.clubs.find((c) => c.club === code)!;
  const ours = side(codes.home);
  const theirs = side(codes.away);
  const players = new Map(data.players.map((p) => [p.code, p]));
  const vsRows = (list: HeadToHeadPlayer[]): VsRow[] =>
    list.flatMap((r) => {
      const p = players.get(r.player);
      if (!p) return [];
      return [{ code: r.player, name: p.name, surname: p.surname, href: localPath(`/player/${p.slug}/`), games: r.games, pir: r.pir, fpt: r.fantasy_points }];
    });
  const card = (club: MatchClub, list: HeadToHeadPlayer[]): VsCard => {
    const rows = vsRows(list);
    return { id: `mt-vs-${club.abbr.toLowerCase()}`, club, rows, summary: vsSummary(rows) };
  };
  const meetings = pair.meetings.slice(0, MEETINGS_SHOWN).map((m): MeetingRow => {
    const mHome = clubOf(m.home);
    const mAway = clubOf(m.away);
    const homeWon = m.home_score > m.away_score;
    const [winner, high, low] = homeWon ? [mHome, m.home_score, m.away_score] : [mAway, m.away_score, m.home_score];
    return {
      id: m.id,
      home: { abbr: mHome.abbr, crest: mHome.crest },
      away: { abbr: mAway.abbr, crest: mAway.crest },
      homeScore: m.home_score,
      awayScore: m.away_score,
      date: m.date,
      context: t("match.meetingContext", { season: seasonLabelText(m.season_label), stage: stageText(m.phase, m.round, true) }),
      result: t("match.meetingResult", { club: winner.name, high, low }),
      href: m.season === data.meta.season ? localPath(`/match/${m.id}/`) : null,
    };
  });
  const [leader, won, lost] = ours.wins >= theirs.wins ? [home.name, ours.wins, theirs.wins] : [away.name, theirs.wins, ours.wins];
  const met = pair.games > 0 && ours.average_points !== null && theirs.average_points !== null && ours.average_margin !== null;
  return {
    span: t("match.seasonsSpan", { first: seasonLabelText(h2h.first_season_label), last: seasonLabelText(h2h.last_season_label) }),
    record: met
      ? {
          home,
          away,
          score: `${ours.wins}–${theirs.wins}`,
          games: games(pair.games),
          marginLabel: t("match.averageMargin", { club: home.abbr }),
          margin: signedMargin(ours.average_margin!),
          points: `${numberText(ours.average_points!, 1)}–${numberText(theirs.average_points!, 1)}`,
        }
      : null,
    summary: met ? t("match.h2hSummary", { club: leader, won, lost, games: t("games.object", { count: pair.games }) }) : t("match.noMeetings"),
    meetings: met ? meetings : [],
    players: { home: card(home, ours.players), away: card(away, theirs.players) },
  };
}

const POSITIONS = ["G", "F", "C"] as const;
const POSITION_NAMES = { G: "guards", F: "forwards", C: "centers" } as const;
const ALLOWED_TO = { G: t("match.allowedGuards"), F: t("match.allowedForwards"), C: t("match.allowedCenters") } as const;

/** Club `code`'s row of defence-vs-position.json: the club totals every page's defence-vs-position numbers use, #1 the weakest defence. */
const clubDefence = (data: SiteData, code: string) => data.defenceVsPosition.clubs.find((c) => c.club === code) ?? null;

const NONE: CmpValue = { text: DASH, rank: null, best: false };

/** Both sides of a numeric row: one decimal, its rank, and the better value (`higher` or lower) highlighted; equal values highlight neither. */
function numberRow(label: string, home: TeamRating | null, away: TeamRating | null, higher: boolean): CmpRow {
  const [hv, hr] = home === null ? [null, null] : [home.value, home.rank];
  const [av, ar] = away === null ? [null, null] : [away.value, away.rank];
  const better = (x: number | null, y: number | null) => x !== null && y !== null && (higher ? x > y : x < y);
  const side = (v: number | null, rank: number | null, best: boolean): CmpValue => (v === null ? NONE : { text: numberText(v, 1), rank, best });
  return { label, home: side(hv, hr, better(hv, av)), away: side(av, ar, better(av, hv)), form: false };
}

const recordText = (r: { wins: number; losses: number }) => `${r.wins}–${r.losses}`;

const oneDecimal = (v: number) => numberText(v, 1);
const percent = (v: number) => percentText(v, 1);

/** The "Advanced stats" rows: label, team-advanced.json key, format, and which end is better (null: no rank, no highlight). */
const ADVANCED: [label: string, key: TeamAdvancedKey, format: (v: number) => string, higher: boolean | null][] = [
  [t("match.adv.pace"), "pace", oneDecimal, null],
  [t("match.adv.offRating"), "off_rating", oneDecimal, true],
  [t("match.adv.defRating"), "def_rating", oneDecimal, false],
  [t("match.adv.netRating"), "net_rating", signed, true],
  [t("teamStat.col.efgPct"), "efg_pct", percent, true],
  [t("teamStat.col.tovPct"), "tov_pct", percent, false],
  [t("teamStat.col.orebPct"), "oreb_pct", percent, true],
  [t("teamStat.col.drebPct"), "dreb_pct", percent, true],
  [t("match.adv.oppOreb"), "opp_oreb", oneDecimal, false],
  [t("match.adv.ftRate"), "ft_rate", percent, true],
  [t("match.adv.oppFtRate"), "opp_ft_rate", percent, false],
  [t("match.adv.fouls"), "fouls", oneDecimal, false],
  [t("match.adv.foulsDrawn"), "fouls_drawn", oneDecimal, true],
  [t("match.adv.forcedTov"), "opp_tov_pct", percent, true],
];

/** An "Advanced stats" row: the file's value and rank on each side, the better value highlighted; a missing value shows a dash and stops the highlight. */
function advancedRow(label: string, home: TeamRating | null, away: TeamRating | null, format: (v: number) => string, higher: boolean | null): CmpRow {
  const [hv, av] = [home?.value ?? null, away?.value ?? null];
  const better = (x: number | null, y: number | null) => higher !== null && x !== null && y !== null && (higher ? x > y : x < y);
  const side = (r: TeamRating | null, best: boolean): CmpValue =>
    r === null || r.value === null ? NONE : { text: format(r.value), rank: higher === null ? null : r.rank, best };
  return { label, home: side(home, better(hv, av)), away: side(away, better(av, hv)), form: false };
}

/** The "Game projection" rows: one decimal, no ranks, the higher value (the positive margin) highlighted; a dash stops the highlight. */
export function projectionProps(p: GameProjection): { rows: CmpRow[]; summary: string } {
  const higherRow = (label: string, h: number | null, a: number | null): CmpRow => {
    const side = (x: number | null, y: number | null): CmpValue => (x === null ? NONE : { text: numberText(x, 1), rank: null, best: y !== null && x > y });
    return { label, home: side(h, a), away: side(a, h), form: false };
  };
  const plainSide = (x: number | null): CmpValue => (x === null ? NONE : { text: numberText(x, 1), rank: null, best: false });
  const margin = (m: number): CmpValue => ({ text: signedMargin(m), rank: null, best: m > 0 });
  return {
    rows: [
      higherRow(t("match.proj.points"), p.home_points, p.away_points),
      { label: t("match.proj.margin"), home: margin(p.margin), away: margin(-p.margin), form: false },
      { label: t("match.proj.possessions"), home: plainSide(p.possessions), away: plainSide(p.possessions), form: false },
      higherRow(t("match.proj.fantasy"), p.home_fantasy, p.away_fantasy),
    ],
    summary: p.home_points === null || p.away_points === null ? DASH : `${numberText(p.home_points, 1)} – ${numberText(p.away_points, 1)}`,
  };
}

/** The Comparison tab: wins and losses from club-pages.json, points from team-ratings.json, advanced stats from team-advanced.json, the rest from match-clubs.json; `projection` is the "Game projection" card as `ComparisonProps` describes it. */
function comparisonProps(
  data: SiteData,
  codes: { home: string; away: string },
  home: MatchClub,
  away: MatchClub,
  projection: ComparisonProps["projection"],
  final = false,
): ComparisonProps {
  const entry = (code: string): MatchClubEntry => {
    const e = data.matchClubs.clubs[code];
    if (!e) throw new Error(`match-clubs.json has no club ${code}`);
    return e;
  };
  const rating = (code: string) => data.teamRatings.clubs.find((c) => c.club === code) ?? null;
  const record = (code: string) => {
    const r = data.clubPages.clubs[code]?.record;
    return r && r.games > 0 ? r : null;
  };
  const [h, a] = [entry(codes.home), entry(codes.away)];
  const [hRec, aRec] = [record(codes.home), record(codes.away)];
  const [hRate, aRate] = [rating(codes.home), rating(codes.away)];
  const plain = (text: string | null, rank: number | null = null): CmpValue => (text === null ? NONE : { text, rank, best: false });
  const side = (r: MatchClubRecord | null) => plain(r && recordText(r), r && r.rank);
  const rows: CmpRow[] = [
    { label: t("match.cmp.record"), home: plain(hRec && recordText(hRec)), away: plain(aRec && recordText(aRec)), form: false },
    numberRow(t("match.cmp.points"), hRate && hRate.offence, aRate && aRate.offence, true),
    numberRow(t("match.cmp.allowed"), hRate && hRate.defence, aRate && aRate.defence, false),
    { label: t("match.cmp.homeAway"), home: side(h.home), away: side(a.away), form: false },
    // match-clubs.json's form is the last five played today; once this game is played that can differ from the
    // header's five before it, so the row says "now".
    {
      label: t(final ? "match.cmp.formNow" : "match.cmp.form", { count: 5 }),
      home: plain(h.form && h.form.map(resultLetter).join("")),
      away: plain(a.form && a.form.map(resultLetter).join("")),
      form: true,
    },
  ];
  let summary = t("club.noGames");
  if (hRec && aRec) {
    const [hText, aText] = [recordText(hRec), recordText(aRec)];
    summary = hText === aText ? t("match.cmp.both", { text: hText }) : t("match.cmp.each", { home: home.name, homeText: hText, away: away.name, awayText: aText });
    const [hp, ap] = [hRate?.offence.value ?? null, aRate?.offence.value ?? null];
    if (hp !== null && ap !== null) {
      summary +=
        hp === ap
          ? t("match.cmp.bothScore", { points: numberText(hp, 1) })
          : t("match.cmp.scores", { club: clubInSentence(hp > ap ? home.name : away.name), points: numberText(hp > ap ? hp : ap, 1) });
    }
  }
  const advanced = (code: string) => data.teamAdvanced.clubs.find((c) => c.club === code) ?? null;
  const [hAdv, aAdv] = [advanced(codes.home), advanced(codes.away)];
  const net = (r: typeof hAdv) => (r === null || r.net_rating.value === null ? DASH : signed(r.net_rating.value));
  return {
    home,
    away,
    basics: { rows, summary },
    advanced: {
      rows: ADVANCED.map(([label, key, format, higher]) => {
        const row = advancedRow(label, hAdv && hAdv[key], aAdv && aAdv[key], format, higher);
        const title = teamStatTitle(key);
        return title === undefined ? row : { ...row, title };
      }),
      summary: t("match.netSummary", { home: net(hAdv), away: net(aAdv) }),
    },
    defence: POSITIONS.map((p) => {
      const allowed = (code: string) => clubDefence(data, code)?.[POSITION_NAMES[p]] ?? null;
      return numberRow(ALLOWED_TO[p], allowed(codes.home), allowed(codes.away), false);
    }),
    projection,
  };
}

/** "Feliz 18.0 fantasy pts over the last 5 · Maledon out", or the line for an empty, all-out or unplayed table. */
function fantasySummary(rows: FantasyRow[], surname: (code: string) => string): string {
  if (rows.length === 0) return t("club.noInjuries");
  const out = (r: FantasyRow) => r.pill?.label === PILLS.get("out")!.label;
  const lead = rows.find((r) => !out(r));
  if (lead === undefined) return t("match.fantasy.allOut", { count: rows.length });
  if (lead.last5 === null) return t("club.noGames");
  const line = t("match.fantasy.lead", { name: surname(lead.code), points: numberText(lead.last5, 1), count: 5 });
  return out(rows[0]) ? t("match.fantasy.leadOut", { line, name: surname(rows[0].code) }) : line;
}

/** "4.7", "−4.7", or "0.0" when it rounds to nothing. */
function minusDecimal(value: number): string {
  return numberText(value, 1);
}

/** Club `code`'s coach from coaches.json, with its win chance and expected margin for game `gameCode` from difficulty.json while predictions are shown. */
function coachLine(data: SiteData, code: string, gameCode: number): CoachLine {
  const coach = data.coaches.find((c) => c.club === code);
  if (coach === undefined || coach.name === null) return null;
  const team = SHOW_PREDICTIONS ? data.difficulty.clubs[code]?.find((f) => f.game_code === gameCode)?.team : undefined;
  return {
    name: coach.name,
    credits: coach.credits === null ? null : numberText(coach.credits, 1),
    points: coach.points === null ? null : minusDecimal(coach.points),
    winChance: team ? percentText(Math.round(team.win_chance * 100)) : null,
    margin: team ? signedMargin(team.expected_margin) : null,
  };
}

/**
 * The Fantasy tab of game `gameCode` in round `round`: each club's rows joined with players.json,
 * injuries, player difficulty and the opponent's defence. A status tag is shown only when his
 * injuries.json entry covers this game's round: a status is never carried to games it does not
 * speak about.
 */
function fantasyProps(data: SiteData, gameCode: number, round: number, codes: { home: string; away: string }, home: MatchClub, away: MatchClub) {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const listed = new Map(data.injuries.entries.map((e) => [e.player_code, e]));
  const fixtures = new Map(data.playerDifficulty.players.map((p) => [p.code, p.fixtures]));
  const ranked = Object.fromEntries(
    POSITIONS.map((p) => [p, data.defenceVsPosition.clubs.filter((c) => c[POSITION_NAMES[p]].rank !== null).length]),
  ) as Record<(typeof POSITIONS)[number], number>;
  const card = (code: string, club: MatchClub, opponent: string, starts: "open" | "closed"): FantasyCard => {
    const allowed = clubDefence(data, opponent);
    const rows = data.matchClubs.clubs[code].players.flatMap((r): FantasyRow[] => {
      const p = players.get(r.player);
      if (!p) return [];
      const letter = p.position === null ? null : (p.position[0] as (typeof POSITIONS)[number]);
      const fixture = fixtures.get(r.player)?.find((f) => f.game_code === gameCode);
      const against = letter === null || allowed === null ? null : allowed[POSITION_NAMES[letter]];
      return [
        {
          code: r.player,
          name: p.name,
          href: localPath(`/player/${p.slug}/`),
          pill: listed.get(r.player)?.rounds.includes(round) ? tablePill(r.status, listed.get(r.player)) : null,
          position: letter,
          price: r.price,
          last5: r.last5,
          season: r.season,
          difficulty: SHOW_PREDICTIONS && fixture && fixture.level !== null && fixture.pct !== null ? { level: fixture.level, pct: fixture.pct } : null,
          dvp:
            against && against.value !== null && against.rank !== null && letter !== null
              ? { value: against.value, rank: against.rank, of: ranked[letter] }
              : null,
        },
      ];
    });
    const surname = (c: string) => players.get(c)!.surname;
    return {
      id: `mt-fan-${club.abbr.toLowerCase()}`,
      club,
      starts,
      rows,
      summary: fantasySummary(rows, surname),
      coach: coachLine(data, code, gameCode),
    };
  };
  return { home: card(codes.home, home, codes.away, "open"), away: card(codes.away, away, codes.home, "closed") };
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
  return timeZone === CET_ZONE ? t("match.timeZone", { time: shown, zone: centralEuropeanName(iso) }) : shown;
}

const PLAIN_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The injury list's time: "3 Dec 2026, 18:40" with "CET" or "CEST" in the built page, no label in the
 * visitor's own zone; a plain date as "3 Dec 2026" everywhere; null with none.
 */
export function updatedText(at: string | null, timeZone: string | undefined): string | null {
  if (at === null) return null;
  const plain = at.match(PLAIN_DATE);
  if (plain) return sentenceDayText(at, true);
  const shown = sentenceMomentText(at, true, SITE_LANG, timeZone);
  return timeZone === CET_ZONE ? t("match.updatedZone", { time: shown, zone: centralEuropeanName(at) }) : shown;
}

const pair = (made: number, attempted: number): MadeAttempted => ({ made, attempted });

function boxCounts(c: Omit<BoxScoreCounts, "pir"> & { pir: number | null }): BoxCounts {
  return {
    points: c.points,
    two: pair(c.two_made, c.two_attempted),
    three: pair(c.three_made, c.three_attempted),
    ft: pair(c.free_throws_made, c.free_throws_attempted),
    rebounds: c.rebounds,
    off_rebounds: c.off_rebounds ?? null,
    def_rebounds: c.def_rebounds ?? null,
    assists: c.assists,
    steals: c.steals,
    turnovers: c.turnovers,
    blocks: c.blocks,
    fouls: c.fouls ?? null,
    fouls_drawn: c.fouls_drawn ?? null,
    pir: c.pir,
  };
}

/** One club's box-score card: rows joined with players.json; the summary names the first row. */
function boxScoreCard(data: SiteData, side: BoxScoreSide, club: MatchClub, starts: "open" | "closed"): BoxScoreCard {
  const id = `mt-box-${club.abbr.toLowerCase()}`;
  if (side.players === null || side.team === null) {
    return { id, club, starts, summary: t("match.box.notYet"), rows: null, team: null };
  }
  const players = new Map(data.players.map((p) => [p.code, p]));
  const rows = side.players.flatMap((r): BoxRow[] => {
    const p = players.get(r.player);
    if (!p) return [];
    return [{ ...boxCounts(r), code: r.player, name: p.name, href: localPath(`/player/${p.slug}/`), starter: r.starter, seconds: r.seconds, fpt: r.fantasy_points, plusMinus: r.plus_minus ?? null }];
  });
  const top = rows[0];
  const summary = top
    ? t("match.box.summary", { name: players.get(top.code)!.surname, points: top.fpt === null ? DASH : numberText(top.fpt, 1), pir: top.pir === null ? DASH : signedWhole(top.pir) })
    : t("club.noInjuries");
  return { id, club, starts, summary, rows, team: boxCounts(side.team) };
}

/** The "Final score" card: period columns when matches.json has them, else totals only. */
function finalScoreProps(match: MatchData, home: MatchClub, away: MatchClub, score: { home: number; away: number }): FinalScoreProps {
  const periods = match.periods;
  const columns = periods && periods.home.map((_, i) => (i < 4 ? t("match.quarter", { n: i + 1 }) : t("match.overtime", { n: i - 3 })));
  return {
    columns,
    home: { club: home, periods: periods && periods.home, total: score.home },
    away: { club: away, periods: periods && periods.away, total: score.away },
    summary: t(match.overtime ? "match.finalSummaryOt" : "match.finalSummary", { home: home.abbr, homeScore: score.home, awayScore: score.away, away: away.abbr }),
  };
}

/**
 * Everything the page of game `id` shows, or null when games.json has no such game. `boxScore`
 * reads a final game's box-score file (`readBoxScore` of lib/box-scores). `gameProjections` is
 * member/game-projections.json, which the built page reads (lib/open-data.ts), or null, when the card has no numbers.
 * While predictions are hidden there is no "Game projection" card and `gameProjections` is not read.
 */
export function matchPageProps(
  data: SiteData,
  id: string,
  image: Image,
  boxScore: (id: string) => BoxScoreFile | null,
  gameProjections: GameProjectionsData | null,
): MatchPageProps | null {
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
  const headToHead = headToHeadProps(data, game, club);
  const entry = gameProjections?.games.find((g) => g.id === id);
  const projection = !SHOW_PREDICTIONS || match.state !== "scheduled" ? null : gameProjections === null ? { numbers: null } : entry ? { numbers: projectionProps(entry) } : null;
  const comparison = comparisonProps(data, game, home, away, projection, final);

  const header: MatchHeaderProps = {
    title: t("match.title", { stage: stageText(game.phase, game.round), season: seasonLabelText(data.meta.season_label) }),
    heading: t("meta.match.clubs", { home: home.name, away: away.name }),
    home: { ...home, form: match.home.form },
    away: { ...away, form: match.away.form },
    score: final ? { home: game.home_score!, away: game.away_score! } : null,
    result: final ? (match.overtime ? t("match.finalOt") : t("pastRound.final")) : null,
    date: game.date,
    hourConfirmed: match.hour_confirmed,
    arena: match.arena,
    referees: match.referees,
  };
  if (final) {
    const box = boxScore(id);
    if (box === null) throw new Error(`box-scores/${id}.json is missing for final game ${id}`);
    return {
      header,
      headToHead,
      comparison,
      fantasy: null,
      overview: {
        state: "final",
        finalScore: finalScoreProps(match, home, away, header.score!),
        boxScores: { home: boxScoreCard(data, box.home, home, "open"), away: boxScoreCard(data, box.away, away, "closed") },
      },
    };
  }

  const outlook = (c: MatchClub, side: MatchSide): OutlookHalf => ({
    club: c,
    level: side.level,
    winChance: side.win_chance === null ? DASH : percentText(side.win_chance),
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
                href: localPath(`/player/${p.slug}/`),
                position: p.position === null ? "" : p.position[0],
                pill: PILLS.get(entry.status) ?? UNKNOWN,
                applies: appliesText(applies),
              },
            ];
          }),
  });
  const halves = { home: absences(home, match.home), away: absences(away, match.away) };
  const listed = (h: AbsenceHalf) => (h.rows === null ? t("match.absences.notYet", { club: h.club.name }) : t("match.absences.listed", { club: h.club.name, count: h.rows.length }));
  const chances = match.home.win_chance === null || match.away.win_chance === null;
  return {
    header,
    headToHead,
    comparison,
    fantasy: match.state === "final" ? null : fantasyProps(data, game.game_code, game.round, game, home, away),
    overview: {
      state: "scheduled",
      tipoff: match.hour_confirmed ? game.date : null,
      outlook: SHOW_PREDICTIONS
        ? {
            home: outlook(home, match.home),
            away: outlook(away, match.away),
            summary: chances
              ? t("match.notAvailable")
              : t("match.chances", { home: home.name, homeChance: percentText(match.home.win_chance), away: away.name, awayChance: percentText(match.away.win_chance) }),
          }
        : null,
      absences: { ...halves, summary: t("match.absences.summary", { home: listed(halves.home), away: listed(halves.away) }) },
      updatedAt: data.matches.updated_at,
    },
  };
}
