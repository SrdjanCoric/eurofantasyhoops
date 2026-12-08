// The club page's data: club-pages.json, team-ratings.json, team-advanced.json and defence-vs-position.json read with the shared files and turned
// into what the header band and the three tabs show. Standings order, places and records come from
// standings.json, injury statuses, notes and sources from injuries.json. Every number is computed by the Python
// package; this module only joins, formats and words it. Tip-off times are formatted by the
// components, which know whether the page has loaded.
import { STATUSES, statusHint, tableStatus, type TableStatus } from "@/lib/injury-card";
import { appliesText, noteSentences, type NoteSentence } from "@/lib/injury-note";
import { host } from "@/lib/injury-page";
import { smallPhoto } from "@/lib/player-image";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import type { AllPlayersRow, ClubLeader, ClubRosterRow, InjuryStatus, SiteData, TeamAdvancedKey, TeamRating } from "@/lib/site-data";
import { clubHref } from "@/lib/standings";
import { MINUS, numberText } from "@/lib/minus";
import { POSSESSION_TITLES, possessionTitle } from "@/lib/possessions";
import { TEAM_STAT_TITLES } from "@/lib/team-stat-titles";
import { t } from "@/lib/text";
import { clubInSentence } from "@/lib/club-in-sentence";
import { groupedText, ordinalText, rankText, winShareText, seasonLabelText } from "@/lib/format-language";
import { localPath, sourceHref } from "@/lib/language";
import { placeName } from "@/lib/place-names";

type Image = (file: string | null) => string | null;

/** A club as a row shows it: fantasy abbreviation for the placeholder, short name, crest. */
export type ClubSide = { abbreviation: string; name: string; crest: string | null };

export type ClubHeaderProps = {
  name: string;
  abbreviation: string;
  crest: string | null;
  /** "Season 2026-27", with " · 20th in the standings" when the club has a place. */
  season: string;
  /** Line 2 without the link: "Vitoria-Gasteiz, Spain" and "Buesa Arena" as the data writes them, "15,431 seats". */
  place: string | null;
  arena: string | null;
  seats: string | null;
  website: string | null;
  coaches: string[];
  record: { wins: number; losses: number; share: string; games: number; pointDifference: string | null };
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

/** `players`: every leader, more than one when they are exactly level; empty when nobody qualifies. */
export type LeaderRow = { label: string; players: { name: string; href: string }[]; value: string };

/** `title`: the hover (long-press) text of a tile built on possessions (Pace). */
export type RatingTile = { label: string; value: string; title?: string };

/** The roster's fantasy columns: credits from players.json, ownership from all-players.json, the points over his games for this club (fantasy points per credit is those points over his credits); null when not known. */
export type RosterFantasy = { [K in "credits" | "fantasy_points" | "last5" | "points_per_credit" | "ownership_pct"]: AllPlayersRow[K] | null };

export type RosterRow = Omit<ClubRosterRow, "player_code"> & RosterFantasy & {
  code: string;
  name: string;
  href: string;
  photo: string | null;
  position: string;
  /** His injury-list status when the table tags it, otherwise null. */
  status: TableStatus | null;
  /** The tag's hover (long-press) text: an Uncertain tag's reason, else null (see statusHint). */
  statusHint: string | null;
};

/** A row of the Standings tab: everything but `diff` from standings.json. */
export type StandingsRow = {
  code: string;
  place: number;
  club: ClubSide & { href: string };
  /** Null, with wins and losses, when the build's accuracy checks hid the club's count. */
  games: number | null;
  wins: number | null;
  losses: number | null;
  /** Share won as a number for sorting and as text (".786"). */
  share: number | null;
  shareText: string;
  diff: number;
  me: boolean;
  /** Play-off (1–6) or play-in (7–10) marker. */
  zone: "po" | "pi" | null;
};

export type TeamRatingRow = {
  code: string;
  club: ClubSide & { href: string; fullName: string };
  offence: number | null;
  defence: number | null;
  net: number | null;
  pace: number | null;
  me: boolean;
};

/** The stats of the "Rebounds, fouls and free throws" table, in column order. */
export const FACTOR_STATS = [
  "efg_pct",
  "tov_pct",
  "oreb_pct",
  "dreb_pct",
  "opp_oreb",
  "opp_oreb_pct",
  "fouls",
  "fouls_drawn",
  "ft_rate",
  "opp_ft_rate",
  "opp_tov_pct",
] as const satisfies readonly TeamAdvancedKey[];
export type FactorStat = (typeof FACTOR_STATS)[number];

export type FactorRow = {
  code: string;
  club: ClubSide & { href: string; fullName: string };
  /** Unrounded; null shows a dash. */
  values: Record<FactorStat, number | null>;
  me: boolean;
};

/** A row of the "Schedule strength" table: one club's fantasy points allowed per game to each position, unrounded; null shows a dash. */
export type ScheduleRow = {
  code: string;
  club: ClubSide & { href: string; fullName: string };
  guards: number | null;
  forwards: number | null;
  centers: number | null;
  me: boolean;
};

export type ClubInjuryRow = {
  code: string;
  name: string;
  href: string;
  /** The first letter of his position; empty with none. */
  position: string;
  pill: { label: string; style: string };
  out: boolean;
  applies: string | null;
  note: NoteSentence[];
  source: { href: string; host: string } | null;
};

export type ClubPageProps = {
  header: ClubHeaderProps;
  upcoming: UpcomingRow[];
  form: { bars: FormBar[]; summary: string };
  /** `minimum`: "min 5 games", the games a player needs to lead, shown on the card. */
  leaders: { rows: LeaderRow[]; summary: string; minimum: string };
  ratings: { tiles: RatingTile[]; summary: string };
  /** PIR scored, PIR allowed and allowed to G, F and C per game, each ranked among the clubs that have played. */
  teamPir: { tiles: RatingTile[]; summary: string };
  roster: { club: string; rows: RosterRow[]; summary: string };
  /** `rows` is empty when no regular-season game has been played. */
  standings: { club: string; rows: StandingsRow[]; summary: string };
  teamRatings: { rows: TeamRatingRow[]; summary: string };
  factors: { rows: FactorRow[]; summary: string };
  schedule: { rows: ScheduleRow[]; summary: string };
  injuries: { rows: ClubInjuryRow[]; summary: string };
};

const DASH = "–";

/** "1st", "2nd", "3rd", "4th", "11th", "22nd". */
export const ordinal = (n: number) => ordinalText(n);

/** wins ÷ games to three decimals (".143", "1.000"; "0,143" in Serbian); a dash with no games. */
export const winShare = (share: number | null) => (share === null ? DASH : winShareText(share));

const decimal = (value: number) => numberText(value, 1);

/** One decimal with a sign in front of anything but zero: "+6.2", "−10.6", "0.0". */
export function signed(value: number): string {
  const text = decimal(value);
  return Number(value.toFixed(1)) > 0 ? `+${text}` : text;
}


/** A whole number with a sign in front of anything but zero: "+116", "−149", "0". */
export function signedWhole(value: number): string {
  return value > 0 ? `+${value}` : value < 0 ? `${MINUS}${-value}` : "0";
}

const PILLS = new Map(STATUSES.map((s) => [s.key, s]));
const UNKNOWN = PILLS.get("unknown")!;

const LEADERS = [
  ["pir", "PIR"],
  ["points", t("stat.points")],
  ["rebounds", t("stat.rebounds")],
  ["assists", t("stat.assists")],
] as const;

const RATINGS = [
  ["offence", t("club.rating.offence")],
  ["defence", t("club.rating.defence")],
  ["net", t("club.rating.net")],
  ["pace", t("club.rating.pace")],
] as const;

function tile(label: string, rating: TeamRating, net: boolean, title?: string): RatingTile {
  const extra = title === undefined ? {} : { title };
  if (rating.value === null) return { label, value: DASH, ...extra };
  const value = net ? signed(rating.value) : decimal(rating.value);
  return { label: rating.rank === null ? label : t("club.ranked", { label, rank: rankText(rating.rank) }), value, ...extra };
}

const PIR_TILES = [
  ["scored", t("club.pir.scored")],
  ["allowed", t("club.pir.allowed")],
  ["guards", t("club.vsGuards")],
  ["forwards", t("club.vsForwards")],
  ["centers", t("club.vsCenters")],
] as const;

/** The Team PIR card from defence-vs-position.json: one tile per number, "PIR allowed · 5th of 20". */
function teamPirProps(data: SiteData, code: string): ClubPageProps["teamPir"] {
  const clubs = data.defenceVsPosition.clubs;
  const pir = clubs.find((c) => c.club === code)?.pir;
  const ranked = clubs.filter((c) => c.pir.allowed.rank !== null).length;
  const tiles = PIR_TILES.map(([key, label]): RatingTile => {
    const { value, rank } = pir?.[key] ?? { value: null, rank: null };
    if (value === null) return { label, value: DASH };
    return { label: rank === null ? label : t("club.rankedOf", { label, rank: rankText(rank), count: ranked }), value: decimal(value) };
  });
  const [scored, allowed] = [pir?.scored.value ?? null, pir?.allowed.value ?? null];
  return {
    tiles,
    summary: scored === null || allowed === null ? t("club.noGames") : t("club.pir.summary", { scored: decimal(scored), allowed: decimal(allowed) }),
  };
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
  const playerHref = (slug: string) => localPath(`/player/${slug}/`);

  // The place reads as the arena's: club-pages.json gives the city only when the arena's own
  // address names it, and the country goes with the city, never alone.
  const place = page.city === null ? null : [page.city, club.country].filter((p): p is string => p !== null).map((p) => placeName(p)).join(", ");
  const seats = page.arena !== null && page.capacity !== null ? t("club.seats", { seats: groupedText(page.capacity), count: page.capacity }) : null;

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
      level: SHOW_PREDICTIONS ? u.level : null,
    };
  });

  const bars = page.last_ten.map((id): FormBar => {
    const g = games.get(id)!;
    const away = g.away === code;
    const opponent = side(away ? g.home : g.away);
    const own = (away ? g.away_score : g.home_score) ?? 0;
    const theirs = (away ? g.home_score : g.away_score) ?? 0;
    return { id, opponent, away, round: g.round, own, theirs, win: own > theirs, title: t(away ? "club.formAt" : "club.formVs", { club: clubInSentence(opponent.name), own, theirs }) };
  });
  const wins = bars.filter((b) => b.win).length;

  const leaderRows = LEADERS.map(([key, label]): LeaderRow => {
    const leader = page.leaders[key];
    const known = leader === null ? [] : leader.player_codes.map((c) => players.get(c)).filter((p) => p !== undefined);
    if (!leader || known.length === 0) return { label, players: [], value: DASH };
    return { label, players: known.map((p) => ({ name: p.name, href: playerHref(p.slug) })), value: decimal(leader.value) };
  });
  const surnamesOf = (leader: ClubLeader) => (leader === null ? null : leader.player_codes.map((c) => players.get(c)?.surname).join(" / "));
  const surnameOf = (key: "pir" | "points") => {
    const leader = page.leaders[key];
    return leader === null ? null : `${surnamesOf(leader)} ${decimal(leader.value)}`;
  };
  const leaderSummary = [
    ["PIR", surnameOf("pir")],
    [t("club.leaders.points"), surnameOf("points")],
  ]
    .filter(([, text]) => text !== null)
    .map(([label, text]) => t("club.leaderPair", { label: label!, text: text! }))
    .join(" · ");

  const rating = data.teamRatings.clubs.find((r) => r.club === code)!;
  const tiles = RATINGS.map(([key, label]) => tile(label, rating[key], key === "net", possessionTitle(key)));
  const ratingSummary =
    rating.net.value === null
      ? t("club.noGames")
      : rating.net.rank === null
        ? t("club.netSummary", { net: signed(rating.net.value) })
        : t("club.netSummaryRank", { net: signed(rating.net.value), rank: rankText(rating.net.rank), count: data.teamRatings.clubs.length });

  const entries = new Map(data.injuries.entries.map((e) => [e.player_code, e]));
  const fantasy = new Map(data.allPlayers.players.map((r) => [r.code, r]));
  // Every number but credits and ownership counts only his games for this club, as club-pages.json
  // gives them: a player who changed clubs shows what he did here.
  const rows = page.roster.map(({ player_code, ...numbers }): RosterRow => {
    const p = players.get(player_code)!;
    const f = fantasy.get(player_code);
    // His price from players.json: shown whether or not he has played this season.
    const credits = p.credits;
    return {
      ...numbers,
      credits,
      points_per_credit: numbers.fantasy_points !== null && credits ? numbers.fantasy_points / credits : null,
      ownership_pct: f?.ownership_pct ?? null,
      code: player_code,
      name: p.name,
      href: playerHref(p.slug),
      photo: smallPhoto(p, image),
      position: p.position === null ? DASH : p.position[0],
      status: tableStatus(entries.get(player_code)?.status),
      statusHint: statusHint(entries.get(player_code)),
    };
  });
  const pirLeader = page.leaders.pir;

  const table = data.standings.tables.all;
  const own = table.find((r) => r.club === code);
  const anyPlayed = table.some((r) => (r.wins ?? 0) + (r.losses ?? 0) > 0);
  const clubLink = (other: string) => ({ ...side(other), href: clubHref(other) });
  const standingsRows = anyPlayed
    ? table.map(
        (r): StandingsRow => ({
          code: r.club,
          place: r.position,
          club: clubLink(r.club),
          games: r.wins === null || r.losses === null ? null : r.wins + r.losses,
          wins: r.wins,
          losses: r.losses,
          share: r.pct,
          shareText: winShare(r.pct),
          diff: data.clubPages.clubs[r.club]?.point_difference ?? 0,
          me: r.club === code,
          zone: r.position <= 6 ? "po" : r.position <= 10 ? "pi" : null,
        }),
      )
    : [];
  const standingsSummary = !anyPlayed
    ? t("club.noGames")
    : own
      ? t("club.standingsSummary", { club: club.short_name, place: ordinal(own.position), wins: own.wins ?? 0, losses: own.losses ?? 0 })
      : club.short_name;

  const ratingRows = data.teamRatings.clubs
    .map((r): TeamRatingRow => ({
      code: r.club,
      club: { ...clubLink(r.club), fullName: clubs.get(r.club)!.name },
      offence: r.offence.value,
      defence: r.defence.value,
      net: r.net.value,
      pace: r.pace.value,
      me: r.club === code,
    }))
    .sort((a, b) => collator.compare(a.club.name, b.club.name));

  const factorRows = data.teamAdvanced.clubs
    .map((r): FactorRow => ({
      code: r.club,
      club: { ...clubLink(r.club), fullName: clubs.get(r.club)!.name },
      values: Object.fromEntries(FACTOR_STATS.map((key) => [key, r[key].value])) as Record<FactorStat, number | null>,
      me: r.club === code,
    }))
    .sort((a, b) => collator.compare(a.club.name, b.club.name));

  const scheduleRows = data.defenceVsPosition.clubs.map(
    (r): ScheduleRow => ({
      code: r.club,
      club: { ...clubLink(r.club), fullName: clubs.get(r.club)!.name },
      guards: r.guards.value,
      forwards: r.forwards.value,
      centers: r.centers.value,
      me: r.club === code,
    }),
  );

  const injuryRows = page.injuries.flatMap(({ player_code, applies }): ClubInjuryRow[] => {
    const entry = entries.get(player_code);
    const p = players.get(player_code);
    if (!entry || !p) return [];
    return [
      {
        code: player_code,
        name: p.name,
        href: playerHref(p.slug),
        position: p.position === null ? "" : p.position[0],
        pill: PILLS.get(entry.status) ?? UNKNOWN,
        out: entry.status === "out",
        applies: applies === null ? null : appliesText(applies),
        note: noteSentences(entry.note_parts),
        source: entry.source.url === null ? null : { href: sourceHref(entry.source.url), host: host(entry.source.url) },
      },
    ];
  });
  const outCount = injuryRows.filter((r) => r.out).length;
  const injurySummary =
    injuryRows.length === 0
      ? t("club.noInjuries")
      : outCount > 0
        ? t("roundPreview.withOut", { text: t("roundPreview.listed", { count: injuryRows.length }), out: outCount })
        : t("roundPreview.listed", { count: injuryRows.length });
  const rosterCount = t("club.players", { count: rows.length });
  const minGames = t("club.games", { count: page.leaders.min_games });

  return {
    header: {
      name: club.short_name,
      abbreviation: club.fantasy_code,
      crest: image(club.crest_file),
      season:
        page.place === null
          ? t("club.season", { season: seasonLabelText(data.meta.season_label) })
          : t("club.seasonPlace", { season: seasonLabelText(data.meta.season_label), place: ordinal(page.place) }),
      place: place === "" ? null : place,
      arena: page.arena === "" ? null : page.arena,
      seats,
      website: page.website,
      coaches: page.coaches,
      record: {
        wins: page.record.wins,
        losses: page.record.losses,
        share: winShare(page.record.win_share),
        games: page.record.games,
        pointDifference: own && (own.wins ?? 0) + (own.losses ?? 0) > 0 ? signedWhole(page.point_difference) : null,
      },
    },
    upcoming,
    form: {
      bars,
      summary:
        bars.length === 0
          ? t("club.noGames")
          : t("club.formSummary", { wins: t("club.wins", { count: wins }), losses: t("club.losses", { count: bars.length - wins }), count: bars.length }),
    },
    leaders: { rows: leaderRows, summary: leaderSummary, minimum: t("club.minGames", { games: minGames }) },
    ratings: { tiles, summary: ratingSummary },
    teamPir: teamPirProps(data, code),
    roster: {
      club: club.short_name,
      rows,
      summary:
        pirLeader === null
          ? rosterCount
          : t("club.rosterSummary", {
              players: rosterCount,
              names: surnamesOf(pirLeader)!,
              count: pirLeader.player_codes.length,
              pir: decimal(pirLeader.value),
              games: minGames,
            }),
    },
    standings: { club: club.short_name, rows: standingsRows, summary: standingsSummary },
    teamRatings: { rows: ratingRows, summary: t("club.ratingsSummary", { count: ratingRows.length }) },
    factors: { rows: factorRows, summary: t("club.factorsSummary", { count: factorRows.length }) },
    schedule: { rows: scheduleRows, summary: t("club.scheduleSummary") },
    injuries: { rows: injuryRows, summary: injurySummary },
  };
}

export type RosterKey = "name" | "position" | "games" | "minutes" | "pir" | "points" | "rebounds" | "assists" | "steals" | "blocks" | "true_shooting_pct" | keyof RosterFantasy;
export type RosterSort = { key: RosterKey; direction: "descending" | "ascending" };

/** `title`: the heading's hover (long-press on a phone) text, where it needs one. */
export const ROSTER_COLUMNS: { key: RosterKey; label: string; title?: string }[] = [
  { key: "name", label: t("col.name") },
  { key: "position", label: t("injuries.col.pos") },
  { key: "games", label: t("club.col.gp"), title: t("club.col.gpTitle") },
  { key: "minutes", label: t("club.col.min") },
  { key: "pir", label: "PIR" },
  { key: "points", label: t("club.col.pts") },
  { key: "rebounds", label: t("club.col.reb") },
  { key: "assists", label: t("club.col.ast") },
  { key: "steals", label: t("club.col.stl") },
  { key: "blocks", label: t("club.col.blk") },
  { key: "true_shooting_pct", label: t("club.col.ts"), title: t("club.col.tsTitle") },
  { key: "credits", label: t("stat.credits") },
  { key: "fantasy_points", label: t("coaches.col.points") },
  { key: "last5", label: t("club.col.last5") },
  { key: "points_per_credit", label: t("club.col.perCredit") },
  { key: "ownership_pct", label: t("club.col.own") },
];
/** On a phone the columns after Player come in this order, then the rest. */
export const ROSTER_PHONE_ORDER: RosterKey[] = [
  "name",
  "pir",
  "points",
  "rebounds",
  "assists",
  "minutes",
  "games",
  "position",
  "steals",
  "blocks",
  "true_shooting_pct",
  "credits",
  "fantasy_points",
  "last5",
  "points_per_credit",
  "ownership_pct",
];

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

/** A table's sort: a column and its direction. */
export type ColumnSort<K extends string> = { key: K; direction: "descending" | "ascending" };

/** A click on a column: a new text column sorts A to Z, a number column highest first; the same column again reverses. */
export function nextColumnSort<K extends string>(sort: ColumnSort<K> | null, key: K, text: readonly K[]): ColumnSort<K> {
  if (sort?.key === key) return { key, direction: sort.direction === "descending" ? "ascending" : "descending" };
  return { key, direction: text.includes(key) ? "ascending" : "descending" };
}

/** `rows` in the sort's order by `value`; a missing value always last, ties keep the given order. */
export function sortColumn<R>(rows: R[], direction: ColumnSort<string>["direction"], value: (row: R) => string | number | null): R[] {
  const sign = direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const order = typeof x === "string" && typeof y === "string" ? collator.compare(x, y) : x < y ? -1 : x > y ? 1 : 0;
    return sign * order;
  });
}

export type StandingsKey = "place" | "name" | "games" | "wins" | "losses" | "share" | "diff";
export const STANDINGS_COLUMNS: { key: StandingsKey; label: string }[] = [
  { key: "place", label: "#" },
  { key: "name", label: t("roundPreview.col.team") },
  { key: "games", label: t("club.col.gp") },
  { key: "wins", label: t("club.col.w") },
  { key: "losses", label: t("club.col.l") },
  { key: "share", label: "%" },
  { key: "diff", label: "+/−" },
];
export const standingsValue = (row: StandingsRow, key: StandingsKey) => (key === "name" ? row.club.name : row[key]);

export type RatingKey = "name" | "offence" | "defence" | "net" | "pace";
export const RATING_COLUMNS: { key: RatingKey; label: string; title?: string }[] = [
  { key: "name", label: t("roundPreview.col.team") },
  { key: "offence", label: t("club.col.off") },
  { key: "defence", label: t("club.col.def") },
  { key: "net", label: t("club.col.net") },
  { key: "pace", label: t("club.col.pace"), title: POSSESSION_TITLES.pace },
];
/** The ratings table opens by Net, highest first; rows arrive A to Z, so ties stay A to Z. */
export const RATINGS_FIRST_SORT: ColumnSort<RatingKey> = { key: "net", direction: "descending" };
export const ratingValue = (row: TeamRatingRow, key: RatingKey) => (key === "name" ? row.club.fullName : row[key]);

export type FactorKey = "name" | FactorStat;
export const FACTOR_COLUMNS: { key: FactorKey; label: string; title?: string }[] = [
  { key: "name", label: t("roundPreview.col.team") },
  { key: "efg_pct", label: t("teamStat.col.efgPct"), title: TEAM_STAT_TITLES.efg_pct },
  { key: "tov_pct", label: t("teamStat.col.tovPct"), title: TEAM_STAT_TITLES.tov_pct },
  { key: "oreb_pct", label: t("teamStat.col.orebPct"), title: TEAM_STAT_TITLES.oreb_pct },
  { key: "dreb_pct", label: t("teamStat.col.drebPct"), title: TEAM_STAT_TITLES.dreb_pct },
  { key: "opp_oreb", label: t("teamStat.col.oppOreb"), title: TEAM_STAT_TITLES.opp_oreb },
  { key: "opp_oreb_pct", label: t("teamStat.col.oppOrebPct"), title: TEAM_STAT_TITLES.opp_oreb_pct },
  { key: "fouls", label: t("teamStat.col.fouls"), title: TEAM_STAT_TITLES.fouls },
  { key: "fouls_drawn", label: t("teamStat.col.foulsDrawn"), title: TEAM_STAT_TITLES.fouls_drawn },
  { key: "ft_rate", label: t("teamStat.col.ftRate"), title: TEAM_STAT_TITLES.ft_rate },
  { key: "opp_ft_rate", label: t("teamStat.col.oppFtRate"), title: TEAM_STAT_TITLES.opp_ft_rate },
  { key: "opp_tov_pct", label: t("teamStat.col.oppTovPct"), title: TEAM_STAT_TITLES.opp_tov_pct },
];
/** The table opens by eFG%, highest first; rows arrive A to Z, so ties stay A to Z. */
export const FACTORS_FIRST_SORT: ColumnSort<FactorKey> = { key: "efg_pct", direction: "descending" };
export const factorValue = (row: FactorRow, key: FactorKey) => (key === "name" ? row.club.fullName : row.values[key]);

export type ScheduleKey = "name" | "guards" | "forwards" | "centers";
export const SCHEDULE_COLUMNS: { key: ScheduleKey; label: string }[] = [
  { key: "name", label: t("club.col.teamDefence") },
  { key: "guards", label: t("club.col.vsGuards") },
  { key: "forwards", label: t("club.col.vsForwards") },
  { key: "centers", label: t("club.col.vsCenters") },
];
/** The table opens by Team, A to Z. */
export const SCHEDULE_FIRST_SORT: ColumnSort<ScheduleKey> = { key: "name", direction: "ascending" };
/** Team sorts by the club's short_name (the site's rule for a club name in a sort), though the cell shows the full name. */
export const scheduleValue = (row: ScheduleRow, key: ScheduleKey) => (key === "name" ? row.club.name : row[key]);
