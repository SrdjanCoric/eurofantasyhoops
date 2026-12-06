// The player page's "Next five games" and "Defence vs position" cards. Every level, value and rank
// comes from difficulty.json, player-difficulty.json and defence-vs-position.json as
// `elfantasy site-data` wrote them; this module only looks them up, bands a rank and formats.
// While predictions are hidden the next games card keeps opponent, home or away and tip-off only.
import { rankBand, type Position } from "@/lib/defence-vs-position";
import { signedOneDecimal } from "@/lib/player-season";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import type { Club, Player, SiteData } from "@/lib/site-data";
import { numberText } from "@/lib/minus";
import { shortDate } from "@/lib/prices";
import { topWithTies } from "@/lib/ranking";

type Image = (file: string | null) => string | null;

export const NO_GAMES_LEFT = "No games left this season.";
export const POSITION_NOT_KNOWN = "Position not known.";
export const DEFENCE_NOTE = "Fantasy points each club allows per game to players at this position.";

const PLURAL: Record<NonNullable<Player["position"]>, Position> = { Guard: "guards", Forward: "forwards", Center: "centers" };
const NEXT_GAMES = 5;
const LIST_LENGTH = 3;

const noStop = (line: string) => line.replace(/\.$/, "");
const capitalised = (word: string) => word[0].toUpperCase() + word.slice(1);

/** Matchup points as a pill; "zero" is the level-3 colour for "0.0". */
export type Matchup = { text: string; tone: "up" | "dn" | "zero" };

export type NextGameRow = {
  gameCode: number;
  round: string;
  opponent: string;
  abbr: string;
  crest: string | null;
  venue: "(home)" | "(away)";
  /** The tip-off from difficulty.json; null when not set. */
  date: string | null;
  /** null shows a dash. */
  matchup: Matchup | null;
  team: { level: number; label: string };
  defence: number | null;
  personal: number | null;
};

export type NextGamesCardProps = {
  /** What the four marks mean; null while predictions are hidden, when the rows carry no marks. */
  explanation: string | null;
  rows: NextGameRow[];
  /** The line shown instead of rows, or null when there are rows. */
  empty: string | null;
  summary: string;
};

export type DefenceLine = { club: string; abbr: string; crest: string | null; chip: string; value: string };

export type DefenceCardProps = {
  /** His position in the plural, lower case; null when not known. */
  caption: string | null;
  easiest: DefenceLine[];
  toughest: DefenceLine[];
  /** The line shown instead of the lists, or null. */
  empty: string | null;
  summary: string;
};

function lookups(data: SiteData, code: string) {
  const player = data.players.find((p) => p.code === code);
  if (!player) throw new Error(`players.json has no player ${code}`);
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const clubOf = (club: string): Club => {
    const found = clubs.get(club);
    if (!found) throw new Error(`clubs.json has no club ${club}`);
    return found;
  };
  return { player, clubOf, position: player.position === null ? null : PLURAL[player.position] };
}

function matchup(points: number | null): Matchup | null {
  if (points === null) return null;
  const text = signedOneDecimal(points);
  const sign = Math.sign(Number(points.toFixed(1)));
  return { text, tone: sign > 0 ? "up" : sign < 0 ? "dn" : "zero" };
}

/** "He left Milan on 3 Dec 2026, so he has no games to come.": the card of a player whose registration ended. */
export const leftClubLine = (club: string, day: string) => `He left ${club} on ${shortDate(day)}, so he has no games to come.`;

/**
 * His current club's first five unplayed fixtures with the four marks of the card. A player who has
 * left his club (players.json `left_club_on`) has none of its games: the card says when he left.
 */
export function nextGamesCardProps(data: SiteData, code: string, image: Image): NextGamesCardProps {
  const { player, clubOf, position } = lookups(data, code);
  const own = clubOf(player.club);
  if (player.left_club_on !== null) {
    return { explanation: null, rows: [], empty: leftClubLine(own.short_name, player.left_club_on), summary: `Left ${own.short_name} on ${shortDate(player.left_club_on)}` };
  }
  const explanation = SHOW_PREDICTIONS
    ? "Matchup = fantasy points he gains or loses against this opponent. Difficulty = how strong the " +
      `opponent is, 1 (easy) to 5 (hard), with ${own.short_name}'s win chance. Defence = how well the opponent ` +
      "defends his position, 1 to 5. Personal = how hard the game is for him: how many fantasy points this " +
      "opponent gives up compared with an average opponent, 1 to 5."
    : null;
  const fixtures = (data.difficulty.clubs[player.club] ?? []).slice(0, NEXT_GAMES);
  if (fixtures.length === 0) return { explanation, rows: [], empty: NO_GAMES_LEFT, summary: noStop(NO_GAMES_LEFT) };

  const his = data.playerDifficulty.players.find((p) => p.code === code)?.fixtures ?? [];
  const defence = new Map(data.defenceVsPosition.clubs.map((c) => [c.club, c]));
  const ranked = position === null ? 0 : data.defenceVsPosition.clubs.filter((c) => c[position].rank !== null).length;

  const rows = fixtures.map((f): NextGameRow => {
    const opponent = clubOf(f.opponent);
    const mine = his.find((p) => p.game_code === f.game_code);
    const known = mine !== undefined && mine.reason === null;
    const rank = position === null ? null : (defence.get(f.opponent)?.[position].rank ?? null);
    return {
      gameCode: f.game_code,
      round: `R${f.round}`,
      opponent: opponent.short_name,
      abbr: opponent.fantasy_code,
      crest: image(opponent.crest_file),
      venue: f.home ? "(home)" : "(away)",
      date: f.date,
      matchup: known ? matchup(mine.points) : null,
      team: { level: f.team.level, label: `${Math.round(f.team.win_chance * 100)}% win` },
      defence: rank === null ? null : rankBand(rank, ranked),
      personal: known ? mine.level : null,
    };
  });
  const mean = fixtures.reduce((sum, f) => sum + f.team.level, 0) / fixtures.length;
  const next = `${fixtures[0].home ? "vs" : "at"} ${rows[0].opponent}`;
  return { explanation, rows, empty: null, summary: SHOW_PREDICTIONS ? `Next: ${next} · avg difficulty ${numberText(mean, 1)}` : `Next: ${next}` };
}

/** The three clubs that give up the most and the three that give up the fewest to his position, his own club left out. */
export function defenceCardProps(data: SiteData, code: string, image: Image): DefenceCardProps {
  const { player, clubOf, position } = lookups(data, code);
  if (position === null) {
    return { caption: null, easiest: [], toughest: [], empty: POSITION_NOT_KNOWN, summary: noStop(POSITION_NOT_KNOWN) };
  }
  const valued = data.defenceVsPosition.clubs
    .filter((c) => c.club !== player.club && c[position].value !== null)
    .map((c) => ({ club: c.club, value: c[position].value!, rank: c[position].rank! }));
  const byRank = (a: { rank: number }, b: { rank: number }) => a.rank - b.rank;
  const line = ({ club, value }: { club: string; value: number }): DefenceLine => {
    const c = clubOf(club);
    return { club, abbr: c.fantasy_code, crest: image(c.crest_file), value: numberText(value, 1), chip: `${numberText(value, 1)} fantasy pts` };
  };
  // The site's ranking rule: a club level with the last one listed is listed too.
  const easiest = topWithTies([...valued].sort((a, b) => b.value - a.value || byRank(a, b)), LIST_LENGTH, (c) => c.value);
  const taken = new Set(easiest.map((e) => e.club));
  const toughest = topWithTies(
    valued.filter((c) => !taken.has(c.club)).sort((a, b) => a.value - b.value || byRank(a, b)),
    LIST_LENGTH,
    (c) => c.value,
  );
  const easy = easiest.map(line);
  const hard = toughest.map(line);
  const parts = [
    ...(easy.length > 0 ? [`softest ${easy[0].abbr} ${easy[0].value}`] : []),
    ...(hard.length > 0 ? [`toughest ${hard[0].abbr} ${hard[0].value}`] : []),
  ];
  return {
    caption: position,
    easiest: easy,
    toughest: hard,
    empty: null,
    summary: parts.length === 0 ? capitalised(position) : `${capitalised(position)} · ${parts.join(", ")}`,
  };
}
