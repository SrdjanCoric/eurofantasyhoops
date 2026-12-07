// The /projections/ page. Every projection, status, difficulty and last-5 value comes from
// member/projections.json; names, slugs, positions and clubs from players.json and clubs.json;
// credits from all-players.json, all joined by league player code. The page computes only
// Pts/credit, the captain picks and the table's order.
import { nameKey } from "@/lib/all-players";
import { smallPhoto } from "@/lib/player-image";
import type { AllPlayersRow, Club, ProjectionEntry, ProjectionRound, ProjectionsData, SiteData } from "@/lib/site-data";
import { topWithTies } from "@/lib/ranking";
import { localPath } from "@/lib/language";

type Image = (file: string | null) => string | null;
type Letter = "G" | "F" | "C";

export const DASH = "—";

/** "vs ABC" at home, "at ABC" away, with the opponent's shown abbreviation and difficulty when known. */
export type Opponent = { label: string; level: number | null };

/** A round cell: `kind` is "number" with a projection, else the entry's reason; no opponent with no game. */
export type RoundCell = {
  kind: "number" | "out" | "unknown" | "played" | "no_game";
  opponent: Opponent | null;
  points: number | null;
};

export type ProjectionRow = {
  code: string;
  name: string;
  nameKey: string;
  href: string;
  photo: string | null;
  position: Letter | null;
  club: { code: string; abbr: string; crest: string | null };
  credits: number;
  cells: RoundCell[];
  total: number | null;
  /** (total ÷ rounds with a number) ÷ credits, unrounded; null without a total. */
  perCredit: number | null;
};

export type CaptainPick = {
  href: string;
  name: string;
  photo: string | null;
  /** "OLY · F · 20.1 credits" */
  sub: string;
  opponent: Opponent;
  points: string;
  line: string;
};

export type ProjectionsPageProps = {
  /** "R16" and so on, one per covered round in order. */
  rounds: string[];
  intro: string;
  /** The eyebrow over the table: "Next three rounds", fewer when the file covers fewer. */
  span: string;
  picks: { round: string; cards: CaptainPick[] } | null;
  /** In the table's base order, name A to Z; the page sorts from here. */
  rows: ProjectionRow[];
  /** The club filter's clubs, A to Z by shown abbreviation. */
  clubs: { code: string; abbr: string }[];
};

export const HOW_TITLE = "How we get the number";
export const HOW_SUMMARY = "Minutes × points per minute, then the win chance";
export const HOW_TEXT =
  "We take the minutes a player has played lately; the newest games count most. " +
  "We multiply by what he produces per minute this season. " +
  "We move the number up or down for how likely his team is to win that game. That depends on the opponent and on who plays at home. " +
  "Fantasy points get +10% in a win, so we add that bonus in proportion to the win chance. " +
  "A player who is ruled out gets no number. If nobody knows when he returns, later rounds get no number either. " +
  "The difficulty chip is shown for reference. It is not part of the sum.";
export const HOW_TILES: [string, string][] = [
  ["1. Minutes", "What he played lately"],
  ["2. Production", "What he produces per minute"],
  ["3. Win chance", "Opponent and home court"],
  ["4. Win bonus", "+10% in a win"],
];
export const PICKS_LINE = "highest expected fantasy points this round · your captain scores double";
export const NO_MATCH = "No player matches these filters. Try a higher price or another club.";
export const PRICE_CAPS = [12, 14, 16, 18];
export const POSITIONS: { value: Letter; label: string }[] = [
  { value: "G", label: "Guard" },
  { value: "F", label: "Forward" },
  { value: "C", label: "Center" },
];

const COUNT_WORDS = ["", "one", "two", "three"];
const LETTER: Record<string, Letter> = { Guard: "G", Forward: "F", Center: "C" };

/** "R15", "R15 and R16", "R15, R16 and R17". */
function listRounds(labels: string[]): string {
  return labels.length < 2 ? labels.join("") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/**
 * The rounds member/projections.json covers, worked out from the public games.json the way the export
 * does (`projection_rounds.covered_rounds`): N, the round of the first game in games.json order that is
 * not played and has no tip-off before the data was built, then N+1 and N+2 where the schedule has
 * them. The built page needs them for its lead text without reading the member file.
 */
export function coveredRounds(data: SiteData): number[] {
  const built = Date.parse(data.meta.generated_at);
  const first = data.games.find((g) => !g.played && (g.date === null || Date.parse(g.date) >= built));
  if (!first) return [];
  const scheduled = new Set(data.games.map((g) => g.round));
  return [first.round, first.round + 1, first.round + 2].filter((r) => scheduled.has(r));
}

/** The words under the heading, naming the rounds covered. */
export function projectionsIntro(rounds: number[]): string {
  const labels = rounds.map((r) => `R${r}`);
  if (labels.length === 0) return "No rounds are left to play this season.";
  const span = labels.length === 1 ? "the next round" : `the next ${COUNT_WORDS[labels.length]} rounds`;
  return `How many fantasy points each player is likely to score in ${span}: ${listRounds(labels)}.`;
}

function spanLine(count: number): string {
  if (count === 0) return "No rounds left";
  return count === 1 ? "Next round" : `Next ${COUNT_WORDS[count]} rounds`;
}

/** A to Z on name keys (`nameKey`: no case, no accents) or club abbreviations. */
export const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function opponent(round: ProjectionRound, clubs: Map<string, Club>): Opponent | null {
  if (round.opponent === null) return null;
  const abbr = clubs.get(round.opponent)?.fantasy_code ?? round.opponent;
  return { label: `${round.home ? "vs" : "at"} ${abbr}`, level: round.difficulty };
}

function cell(round: ProjectionRound, clubs: Map<string, Club>): RoundCell {
  return { kind: round.reason ?? "number", opponent: opponent(round, clubs), points: round.reason === null ? round.points : null };
}

function pickLine(round: ProjectionRound, entry: ProjectionEntry, clubs: Map<string, Club>): string {
  const club = clubs.get(round.opponent!);
  const against = club?.short_name ?? round.opponent;
  const where = round.home ? `At home against ${against}` : `Away at ${against}`;
  const level = round.difficulty === null ? "" : `, difficulty ${round.difficulty} of 5`;
  const last5 =
    entry.last5_points === null || entry.last5_minutes === null
      ? ""
      : ` His last 5 games: ${entry.last5_points.toFixed(1)} fantasy points in ${Math.round(entry.last5_minutes)} minutes on average.`;
  return `${where}${level}.${last5}`;
}

/** Who may be captain: a first-round number, not out or doubtful, priced. Order: number, last 5, name; five places, and anyone level with the fifth on the number. */
function captainPicks(rows: ProjectionRow[], entries: Map<string, ProjectionEntry>, clubs: Map<string, Club>): CaptainPick[] {
  const last5 = (row: ProjectionRow) => entries.get(row.code)!.last5_points ?? -Infinity;
  const picks = rows
    .filter((row) => {
      const status = entries.get(row.code)!.status;
      return row.cells[0]?.points != null && status !== "out" && status !== "doubtful";
    })
    .sort((a, b) => b.cells[0].points! - a.cells[0].points! || last5(b) - last5(a) || byName(a.nameKey, b.nameKey));
  return topWithTies(picks, 5, (row) => row.cells[0].points!)
    .map((row) => {
      const entry = entries.get(row.code)!;
      const round = entry.rounds[0];
      return {
        href: row.href,
        name: row.name,
        photo: row.photo,
        sub: [row.club.abbr, row.position, `${row.credits.toFixed(1)} credits`].filter(Boolean).join(" · "),
        opponent: row.cells[0].opponent!,
        points: row.cells[0].points!.toFixed(1),
        line: pickLine(round, entry, clubs),
      };
    });
}

/** The public data the projections page needs: people, clubs and each player's credits. */
export type ProjectionsPublic = Pick<SiteData, "players" | "clubs"> & { allPlayers: { players: Pick<AllPlayersRow, "code" | "credits">[] } };

/** Everything the page shows: numbers from `projections` (member/projections.json, never read at build time), people and clubs from the public data. */
export function projectionsPageProps(data: ProjectionsPublic, projections: ProjectionsData, image: Image): ProjectionsPageProps {
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const players = new Map(data.players.map((p) => [p.code, p]));
  const credits = new Map(data.allPlayers.players.map((p) => [p.code, p.credits]));
  const entries = new Map(projections.players.map((e) => [e.code, e]));
  const labels = projections.rounds.map((r) => `R${r}`);

  const rows: ProjectionRow[] = projections.players
    .flatMap((entry) => {
      const player = players.get(entry.code);
      const price = credits.get(entry.code);
      if (!player || price === null || price === undefined) return [];
      const club = clubs.get(player.club);
      const row: ProjectionRow = {
        code: entry.code,
        name: player.name,
        nameKey: nameKey(player.name),
        href: localPath(`/player/${player.slug}/`),
        photo: smallPhoto(player, image),
        position: player.position === null ? null : LETTER[player.position],
        club: { code: player.club, abbr: club?.fantasy_code ?? player.club, crest: image(club?.crest_file ?? null) },
        credits: price,
        cells: entry.rounds.map((r) => cell(r, clubs)),
        total: entry.total,
        perCredit: entry.total === null || entry.rounds_with_number === 0 ? null : entry.total / entry.rounds_with_number / price,
      };
      return [row];
    })
    .sort((a, b) => byName(a.nameKey, b.nameKey));

  const cards = labels.length > 0 ? captainPicks(rows, entries, clubs) : [];
  const shownClubs = new Map(rows.map((r) => [r.club.code, { code: r.club.code, abbr: r.club.abbr }]));

  return {
    rounds: labels,
    intro: projectionsIntro(projections.rounds),
    span: spanLine(labels.length),
    picks: cards.length > 0 ? { round: labels[0], cards } : null,
    rows,
    clubs: [...shownClubs.values()].sort((a, b) => byName(a.abbr, b.abbr)),
  };
}
