// The /prices/ page (price radar). Every price number, the lists and the featured player come from
// member/prices.json; names, slugs, surnames, positions and clubs from players.json and clubs.json,
// and the featured player's next game from games.json, all joined by league player code. The page
// only formats, colours and sorts. While predictions are hidden it shows only measured prices and
// the break-even score: no expected change, no likely risers or fallers and no featured player.
import { nameKey } from "@/lib/all-players";
import { smallPhoto } from "@/lib/player-image";
import { priceCardProps, signedOneDecimal, type ChartProps, type LegendItem } from "@/lib/player-season";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import type { Club, PriceEntry, PricesData, SiteData } from "@/lib/site-data";
import { numberText } from "@/lib/minus";

type Image = (file: string | null) => string | null;

export const DASH = "—";
/** The Break-even heading's hover text: the game publishes no break-even, so it is our estimate. */
export const BREAK_EVEN_TITLE =
  "Estimated from past price changes: the fantasy game publishes no break-even or price rule. About explains how.";

/** What a dash in the Break-even column means. */
const NO_BREAK_EVEN = `${DASH} in Break-even = he is out or his club has no game next round, so there is no break-even.`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LETTER: Record<string, string> = { Guard: "G", Forward: "F", Center: "C" };

/** "4.7", "−4.7" with the same minus sign as the signed changes, or "0.0" when it rounds to nothing. */
export function oneDecimal(value: number): string {
  return numberText(value, 1);
}

/** A signed change as shown: green with "+", red with "−", or "0.0" muted. */
export type Change = { text: string; tone: "up" | "dn" | "flat" };

export type BreakEven = { kind: "number"; value: number } | { kind: "any" } | { kind: "none" };

export type ListRow = {
  code: string;
  name: string;
  href: string;
  photo: string | null;
  /** "C · VIR" */
  sub: string;
  /** He has left the club (players.json `left_club_on`): a "left" mark follows `sub`. */
  left: boolean;
  credits: string;
  change: Change;
  why: string;
};

export type PriceList = { title: string; after: string; rows: ListRow[]; empty: string; summary: string };

export type Tile = { value: string; label: string; tone: "pos-t" | "neg" | null; wide?: boolean };

export type Featured = {
  name: string;
  href: string;
  photo: string | null;
  /** "Virtus · C" */
  sub: string;
  credits: string;
  /** "R5–R16" */
  span: string;
  /** Null only when the series is empty. */
  chart: ChartProps | null;
  legend: LegendItem[];
  summary: string;
  numbersTitle: string;
  numbersSummary: string;
  tiles: Tile[];
};

export type TableRow = {
  code: string;
  name: string;
  nameKey: string;
  href: string;
  photo: string | null;
  sub: string;
  /** He has left the club (players.json `left_club_on`): a "left" mark follows `sub`. */
  left: boolean;
  credits: number;
  season: number | null;
  last: number | null;
  out: boolean;
  /** The shown expected change, and the unrounded one the column sorts on. */
  expected: number | null;
  expectedRaw: number | null;
  last4: number | null;
  breakEven: BreakEven;
};

export type PricesPageProps = {
  lead: string;
  /** "Prices as of 4 Dec 2026", or null when the price list gives no date. */
  asOf: string | null;
  /** The lists and the featured cards, or null: always while predictions are hidden, else when the notice replaces them. */
  estimate: { risers: PriceList; fallers: PriceList; featured: Featured | null } | null;
  /** Why the radar shows no estimate (no break-even while predictions are hidden), or null. */
  notice: string | null;
  /** In the table's base order, name A to Z; the page sorts from here. */
  rows: TableRow[];
  /** The table's opening sort: expected change with an estimate, else credits. */
  opensBy: "expected" | "credits";
  note: string;
};

export const NO_ROUNDS = "No rounds are left to play this season.";
const NOTICES = SHOW_PREDICTIONS
  ? {
      too_few_moves: "Not enough price changes yet to estimate the next move.",
      poor_fit: "This season's price changes no longer follow one rule, so we show no estimate.",
    }
  : {
      too_few_moves: "Not enough price changes yet to work out break-even scores.",
      poor_fit: "This season's price changes no longer follow one rule, so we show no break-even scores.",
    };
/** How a notice ends: what the radar leaves out. */
const LEFT_OUT = SHOW_PREDICTIONS ? "so we show no estimate" : "so we show no break-even scores";

/** "2026-11-26" -> "26 Nov 2026". */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function change(value: number): Change {
  const text = signedOneDecimal(value);
  return { text, tone: text === "0.0" ? "flat" : value > 0 ? "up" : "dn" };
}

const tone = (value: number | null): Tile["tone"] => {
  if (value === null) return null;
  const c = change(value).tone;
  return c === "up" ? "pos-t" : c === "dn" ? "neg" : null;
};

function why(p: PriceEntry, word: "only" | "about"): string {
  const parts: string[] = [];
  if (p.last4_average !== null) parts.push(`Last 4 games: ${numberText(p.last4_average, 1)} fantasy points on average.`);
  if (p.break_even_any) parts.push("He holds his price whatever he scores.");
  else if (p.break_even !== null) parts.push(`He needs ${word} ${numberText(p.break_even, 1)} next game to hold his price.`);
  return parts.join(" ");
}

function noticeText(prices: PricesData): string | null {
  if (!prices.model.available) return NOTICES[prices.model.reason];
  if (prices.after_round === null) return `${NO_ROUNDS.replace(/\.$/, "")}, ${LEFT_OUT}.`;
  if (!prices.prices_current) return `The prices for round ${prices.after_round} are not out yet, ${LEFT_OUT}.`;
  return null;
}

/**
 * The words under the heading, about round `n`: the round member/prices.json estimates. The built page
 * works `n` out from the public data (see `coveredRounds`), so the heading and lead show without it.
 */
export function pricesLead(n: number | null): string {
  if (n === null) return NO_ROUNDS;
  return SHOW_PREDICTIONS
    ? `Who is likely to cost more or less after round ${n}. Buy the risers before they go up. Sell the fallers before they drop.`
    : "Credits now, the real price changes so far this season, and the break-even: the fantasy points each player needs in his next game to hold his price.";
}

/** The public data the price radar needs: people, clubs and the schedule. */
export type PricesPublic = Pick<SiteData, "players" | "clubs" | "games">;

/** Everything the page shows: numbers from `prices` (member/prices.json, never read at build time), people and clubs from the public data. */
export function pricesPageProps(data: PricesPublic, prices: PricesData, image: Image): PricesPageProps {
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const players = new Map(data.players.map((p) => [p.code, p]));
  const entries = new Map(prices.players.map((p) => [p.code, p]));
  const n = prices.after_round;
  const notice = noticeText(prices);
  // The fitted price rule holds: break-even scores can be shown, and expected changes while predictions are.
  const estimated = notice === null;
  const forecast = SHOW_PREDICTIONS && estimated;

  const subOf = (code: string) => {
    const player = players.get(code)!;
    const abbr = clubs.get(player.club)?.fantasy_code ?? player.club;
    return [player.position && LETTER[player.position], abbr].filter(Boolean).join(" · ");
  };
  const who = (code: string) => {
    const player = players.get(code)!;
    return { code, name: player.name, href: `/player/${player.slug}/`, photo: smallPhoto(player, image), sub: subOf(code), left: player.left_club_on !== null };
  };

  const list = (codes: string[], kind: "risers" | "fallers"): PriceList => {
    const rows = codes.map((code) => {
      const p = entries.get(code)!;
      return { ...who(code), credits: numberText(p.credits, 1), change: change(p.expected_change!), why: why(p, kind === "risers" ? "only" : "about") };
    });
    return {
      title: kind === "risers" ? "Likely risers" : "Likely fallers",
      after: `after R${n}`,
      rows,
      empty: `No likely ${kind} this round.`,
      summary: codes.length ? codes.map((c) => players.get(c)!.surname).join(", ") : "None this round",
    };
  };

  const rows: TableRow[] = prices.players
    .filter((p) => players.has(p.code))
    .map((p) => ({
      ...who(p.code),
      nameKey: nameKey(players.get(p.code)!.name),
      credits: p.credits,
      season: p.season_change,
      last: p.last_change,
      out: p.out,
      expected: forecast ? p.expected_change : null,
      expectedRaw: forecast ? p.expected_change_raw : null,
      last4: p.last4_average,
      breakEven: !estimated
        ? { kind: "none" as const }
        : p.break_even_any
          ? { kind: "any" as const }
          : p.break_even === null
            ? { kind: "none" as const }
            : { kind: "number" as const, value: p.break_even },
    }))
    .sort((a, b) => (a.nameKey < b.nameKey ? -1 : a.nameKey > b.nameKey ? 1 : 0));

  return {
    lead: pricesLead(n),
    asOf: prices.prices_as_of === null ? null : `Prices as of ${shortDate(prices.prices_as_of)}`,
    estimate: forecast
      ? {
          risers: list(prices.risers, "risers"),
          fallers: list(prices.fallers, "fallers"),
          featured: prices.featured && featuredProps(data, prices, prices.featured, clubs, who(prices.featured.code)),
        }
      : null,
    notice,
    rows,
    opensBy: forecast ? "expected" : "credits",
    note: !SHOW_PREDICTIONS
      ? "Break-even = the fantasy points he needs in his next game to hold his price. Score more and the price goes up. " +
        "Score less and it goes down. Any = he is at the lowest price, 4.0 credits, so he holds it whatever he does. " +
        "Last-4 average = his average fantasy points over his last four games. " +
        NO_BREAK_EVEN
      : "Break-even = the fantasy points he needs in his next game to hold his price. Score more and the price goes up. " +
      "Score less and it goes down. Any = he is at the lowest price, 4.0 credits, so he holds it whatever he does. " +
      `Last-4 average = his average fantasy points over his last four games. Out = ruled out of ${n === null ? "the next round" : `round ${n}`}; ` +
      "a player who does not play loses 0.1. The expected change uses our projection for his next game and the price rule " +
      "fitted on this season's price changes. " +
      NO_BREAK_EVEN,
  };
}

function featuredProps(
  data: PricesPublic,
  prices: PricesData,
  featured: NonNullable<PricesData["featured"]>,
  clubs: Map<string, Club>,
  who: { name: string; href: string; photo: string | null },
): Featured {
  const player = data.players.find((p) => p.code === featured.code)!;
  const p = prices.players.find((e) => e.code === featured.code)!;
  const series = featured.series;
  const card = priceCardProps(
    {
      current: p.credits,
      season_change: p.season_change,
      highest: null,
      lowest: null,
      rounds: series.map((s) => ({ round: s.round, price: s.credits, move: s.mark })),
    },
    p.fantasy_id,
  );
  const credits = numberText(p.credits, 1);
  const club = clubs.get(player.club);
  const season = p.season_change;
  const seasonWords =
    season === null ? "" : change(season).tone === "flat" ? " · no change this season" : ` · ${season > 0 ? "up" : "down"} ${Math.abs(season).toFixed(1)} this season`;

  const priced = series.filter((s) => s.credits !== null);
  const lowest = priced.reduce<(typeof priced)[number] | null>((low, s) => (low === null || s.credits! <= low.credits! ? s : low), null);

  const game = data.games
    .filter((g) => g.round === prices.after_round && (g.home === player.club || g.away === player.club))
    .sort((a, b) => Number(a.date === null) - Number(b.date === null) || (a.date ?? "").localeCompare(b.date ?? "") || a.game_code - b.game_code)[0];
  const home = game?.home === player.club;
  const opponent = game && clubs.get(home ? game.away : game.home);
  const needs = p.break_even_any
    ? `He holds ${credits} whatever he scores.`
    : p.break_even === null || !opponent
      ? ""
      : `He needs ${numberText(p.break_even, 1)} fantasy points ${home ? "against" : "at"} ${opponent.short_name} to hold ${credits}`;
  const expected = signedOneDecimal(p.expected_change);
  const lastRound = prices.prices_round === null ? null : prices.prices_round - 1;

  return {
    ...who,
    sub: [club?.short_name ?? player.club, player.position && LETTER[player.position]].filter(Boolean).join(" · "),
    credits,
    span: series.length ? `R${series[0].round}–R${series[series.length - 1].round}` : "",
    chart: card.chart,
    legend: card.legend,
    summary: `${player.surname} ${credits} cr${seasonWords}`,
    numbersTitle: `${player.name} in numbers`,
    numbersSummary: `${expected} expected after R${prices.after_round}`,
    tiles: [
      { value: signedOneDecimal(season), label: "Since the season began", tone: tone(season) },
      { value: signedOneDecimal(p.last_change), label: lastRound === null ? "Last change" : `Last change (after R${lastRound})`, tone: tone(p.last_change) },
      { value: lowest ? numberText(lowest.credits!, 1) : DASH, label: lowest ? `Lowest price (R${lowest.round})` : "Lowest price", tone: null },
      { value: p.last4_average === null ? DASH : numberText(p.last4_average, 1), label: "Average of last 4 games", tone: null },
      { value: `${expected} expected`, label: needs, tone: tone(p.expected_change), wide: true },
    ],
  };
}
