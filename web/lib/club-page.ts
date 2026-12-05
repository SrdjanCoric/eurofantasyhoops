// The club page's data: club-pages.json and team-ratings.json read with the shared files and turned
// into what the header band and the Overview cards show. Every number is computed by the Python
// package; this module only joins, formats and words it. Tip-off times are formatted by the
// components, which know whether the page has loaded.
import type { ClubRosterRow, SiteData, TeamRating } from "@/lib/site-data";

type Image = (file: string | null) => string | null;

/** A club as a row shows it: fantasy abbreviation for the placeholder, short name, crest. */
export type ClubSide = { abbreviation: string; name: string; crest: string | null };

export type ClubHeaderProps = {
  name: string;
  abbreviation: string;
  crest: string | null;
  /** "Season 2026-27". */
  season: string;
  /** Line 2 without the link: "Vitoria-Gasteiz, Spain", "Buesa Arena", "15,431 seats". */
  facts: string[];
  website: string | null;
  coaches: string[];
  record: { wins: number; losses: number; share: string; games: number };
};

export type UpcomingRow = {
  /** games.json `id`, the last part of /match/<id>/. */
  id: string;
  opponent: ClubSide;
  away: boolean;
  round: number;
  arena: string | null;
  date: string | null;
  hourConfirmed: boolean;
  level: number | null;
};

export type FormBar = {
  id: string;
  opponent: ClubSide;
  away: boolean;
  round: number;
  own: number;
  theirs: number;
  win: boolean;
  /** "vs Efes 86–81" or "at Bayern 81–100". */
  title: string;
};

export type LeaderRow = { label: string; player: { name: string; href: string } | null; value: string };

export type RatingTile = { label: string; value: string };

export type RosterRow = Omit<ClubRosterRow, "player_code"> & {
  code: string;
  name: string;
  href: string;
  photo: string | null;
  position: string;
};

export type ClubPageProps = {
  header: ClubHeaderProps;
  upcoming: UpcomingRow[];
  form: { bars: FormBar[]; summary: string };
  leaders: { rows: LeaderRow[]; summary: string };
  ratings: { tiles: RatingTile[]; summary: string };
  roster: { club: string; rows: RosterRow[]; summary: string };
};

const DASH = "–";
const MINUS = "−";

/** "1st", "2nd", "3rd", "4th", "11th", "22nd". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** wins ÷ games to three decimals with no leading zero (".143", "1.000"); a dash with no games. */
export function winShare(share: number | null): string {
  return share === null ? DASH : share.toFixed(3).replace(/^0\./, ".");
}

const decimal = (value: number) => {
  const text = value.toFixed(1);
  return text === "-0.0" ? "0.0" : text.replace("-", MINUS);
};

/** One decimal with a sign in front of anything but zero: "+6.2", "−10.6", "0.0". */
export function signed(value: number): string {
  const text = decimal(value);
  return Number(value.toFixed(1)) > 0 ? `+${text}` : text;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const LEADERS = [
  ["pir", "PIR"],
  ["points", "Points"],
  ["rebounds", "Rebounds"],
  ["assists", "Assists"],
] as const;

const RATINGS = [
  ["offence", "Offence"],
  ["defence", "Defence"],
  ["net", "Net"],
  ["pace", "Pace"],
] as const;

function tile(label: string, rating: TeamRating, net: boolean): RatingTile {
  if (rating.value === null) return { label, value: DASH };
  const value = net ? signed(rating.value) : decimal(rating.value);
  return { label: rating.rank === null ? label : `${label} · ${ordinal(rating.rank)}`, value };
}

/** Everything the club page shows for league club `code` (capitals), or null when there is no such club. */
export function clubPageProps(data: SiteData, code: string, image: Image): ClubPageProps | null {
  const club = data.clubs.find((c) => c.code === code);
  const page = data.clubPages.clubs[code];
  if (!club || !page) return null;
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const side = (other: string): ClubSide => {
    const c = clubs.get(other)!;
    return { abbreviation: c.fantasy_code, name: c.short_name, crest: image(c.crest_file) };
  };
  const games = new Map(data.games.map((g) => [g.id, g]));
  const players = new Map(data.players.map((p) => [p.code, p]));
  const playerHref = (slug: string) => `/player/${slug}/`;

  const place = [page.city, club.country].filter((p): p is string => p !== null).join(", ");
  const facts = [place, page.arena, page.arena !== null && page.capacity !== null ? `${page.capacity.toLocaleString("en-GB")} seats` : null];

  const upcoming = page.upcoming.map((u): UpcomingRow => {
    const g = games.get(u.game)!;
    const away = g.away === code;
    return {
      id: g.id,
      opponent: side(away ? g.home : g.away),
      away,
      round: g.round,
      arena: u.arena,
      date: g.date,
      hourConfirmed: u.hour_confirmed,
      level: u.level,
    };
  });

  const bars = page.last_ten.map((id): FormBar => {
    const g = games.get(id)!;
    const away = g.away === code;
    const opponent = side(away ? g.home : g.away);
    const own = (away ? g.away_score : g.home_score) ?? 0;
    const theirs = (away ? g.home_score : g.away_score) ?? 0;
    return { id, opponent, away, round: g.round, own, theirs, win: own > theirs, title: `${away ? "at" : "vs"} ${opponent.name} ${own}–${theirs}` };
  });
  const wins = bars.filter((b) => b.win).length;

  const leaderRows = LEADERS.map(([key, label]): LeaderRow => {
    const leader = page.leaders[key];
    const player = leader === null ? undefined : players.get(leader.player_code);
    if (!leader || !player) return { label, player: null, value: DASH };
    return { label, player: { name: player.name, href: playerHref(player.slug) }, value: decimal(leader.value) };
  });
  const surnameOf = (key: "pir" | "points") => {
    const leader = page.leaders[key];
    return leader === null ? null : `${players.get(leader.player_code)?.surname} ${decimal(leader.value)}`;
  };
  const leaderSummary = [
    ["PIR", surnameOf("pir")],
    ["points", surnameOf("points")],
  ]
    .filter(([, text]) => text !== null)
    .map(([label, text]) => `${label} · ${text}`)
    .join(" · ");

  const rating = data.teamRatings.clubs.find((r) => r.club === code)!;
  const tiles = RATINGS.map(([key, label]) => tile(label, rating[key], key === "net"));
  const ratingSummary =
    rating.net.value === null
      ? "No games played yet"
      : `Net ${signed(rating.net.value)}${rating.net.rank === null ? "" : ` · ${ordinal(rating.net.rank)} of ${data.teamRatings.clubs.length}`}`;

  const rows = page.roster.map(({ player_code, ...numbers }): RosterRow => {
    const p = players.get(player_code)!;
    return {
      ...numbers,
      code: player_code,
      name: p.name,
      href: playerHref(p.slug),
      photo: image(p.photo_file),
      position: p.position === null ? DASH : p.position[0],
    };
  });
  const pirLeader = page.leaders.pir;
  const rosterCount = plural(rows.length, "player", "players");

  return {
    header: {
      name: club.short_name,
      abbreviation: club.fantasy_code,
      crest: image(club.crest_file),
      season: `Season ${data.meta.season_label}`,
      facts: facts.filter((f): f is string => f !== null && f !== ""),
      website: page.website,
      coaches: page.coaches,
      record: { wins: page.record.wins, losses: page.record.losses, share: winShare(page.record.win_share), games: page.record.games },
    },
    upcoming,
    form: {
      bars,
      summary: bars.length === 0 ? "No games played yet" : `${plural(wins, "win", "wins")}, ${plural(bars.length - wins, "loss", "losses")} in the last ${bars.length}`,
    },
    leaders: { rows: leaderRows, summary: leaderSummary },
    ratings: { tiles, summary: ratingSummary },
    roster: {
      club: club.short_name,
      rows,
      summary:
        pirLeader === null
          ? rosterCount
          : `${rosterCount} · ${players.get(pirLeader.player_code)?.surname} leads with ${decimal(pirLeader.value)} PIR`,
    },
  };
}

export type RosterKey = "name" | "position" | "games" | "minutes" | "pir" | "points" | "rebounds" | "assists" | "steals" | "blocks" | "true_shooting_pct";
export type RosterSort = { key: RosterKey; direction: "descending" | "ascending" };

export const ROSTER_COLUMNS: { key: RosterKey; label: string }[] = [
  { key: "name", label: "Player" },
  { key: "position", label: "Pos" },
  { key: "games", label: "GP" },
  { key: "minutes", label: "Min" },
  { key: "pir", label: "PIR" },
  { key: "points", label: "Pts" },
  { key: "rebounds", label: "Reb" },
  { key: "assists", label: "Ast" },
  { key: "steals", label: "Stl" },
  { key: "blocks", label: "Blk" },
  { key: "true_shooting_pct", label: "TS%" },
];
/** On a phone the columns after Player come in this order, then the rest. */
export const ROSTER_PHONE_ORDER: RosterKey[] = ["name", "pir", "points", "rebounds", "assists", "minutes", "games", "position", "steals", "blocks", "true_shooting_pct"];

/** The table first shows the export's order: PIR, highest first, players with no game last by name. */
export const ROSTER_FIRST_SORT: RosterSort = { key: "pir", direction: "descending" };

/** A click on a column: a new number column sorts highest first, a text column A to Z; the same column again reverses. */
export function nextRosterSort(sort: RosterSort, key: RosterKey): RosterSort {
  if (sort.key === key) return { key, direction: sort.direction === "descending" ? "ascending" : "descending" };
  return { key, direction: key === "name" || key === "position" ? "ascending" : "descending" };
}

const collator = new Intl.Collator("en", { sensitivity: "base" });

/** The rows in the sort's order; a dash (no value) always last, ties keep the export's order. */
export function sortRoster(rows: RosterRow[], sort: RosterSort): RosterRow[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  const value = (row: RosterRow): string | number | null => {
    const v = row[sort.key];
    return v === DASH ? null : v;
  };
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const order = typeof x === "string" && typeof y === "string" ? collator.compare(x, y) : x < y ? -1 : x > y ? 1 : 0;
    return sign * order;
  });
}
