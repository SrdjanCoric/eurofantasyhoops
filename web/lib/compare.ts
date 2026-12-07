// The player comparison page (/compare/): who can be picked, the choice in the page address, the
// search, and the table, chart, quick-read and rank numbers for the players shown. Every number
// comes from member/compare.json; names, slugs, clubs and photos from players.json and clubs.json.
import { statusHint, tableStatus, type HintSource, type TableStatus } from "./injury-card";
import { smallPhoto } from "./player-image";
import { SHOW_PREDICTIONS } from "./predictions";
import { seasonChip } from "./season";
import type { CompareData, CompareEntry, CompareNext, ComparePercentileKey, InjuryEntry, SiteData } from "./site-data";
import { numberText, shownValue as readShown } from "@/lib/minus";
import { t } from "@/lib/text";
import { percentText } from "@/lib/format-language";
import { localPath } from "@/lib/language";

export const SLOTS = 4;
export const SEARCH_LIMIT = 8;

/** The fixed colour of each slot, 1 to 4, as a design token. */
export const SLOT_COLOURS = ["var(--accent)", "var(--green)", "var(--blue)", "var(--violet)"];

export type ComparePlayer = {
  code: string;
  slug: string;
  name: string;
  firstNames: string | null;
  surname: string;
  photo: string | null;
  href: string;
  position: string | null;
  /** `left`: he has left the club (players.json `left_club_on`), so a "left" mark follows its name. */
  club: { abbreviation: string; shortName: string; crest: string | null; left: boolean };
  /** The fantasy game's abbreviation of his next opponent, or null with no next game. */
  nextOpponent: string | null;
  /** The one tag after his name, from his injuries.json status: Out, Doubtful, Game-time decision or Uncertain. */
  status: TableStatus | null;
  /** The tag's hover (long-press) text: an Uncertain tag's reason, else null (see statusHint). */
  statusHint: string | null;
  stats: CompareEntry;
};

/** The public facts the page joins to member/compare.json: people, clubs, the season and each listed player's status. */
export type ComparePublic = Pick<SiteData, "players" | "clubs" | "meta"> & { injuries: { entries: (Pick<InjuryEntry, "player_code"> & HintSource)[] } };

export type ComparePageProps = {
  /** "26/27". */
  season: string;
  rankedPlayers: number;
  /** Everyone who can be picked, in member/compare.json order (by code). */
  players: ComparePlayer[];
};

/** The page's numbers from `compare` (member/compare.json, never read at build time), people and clubs from the public data. */
export function comparePageProps(data: ComparePublic, compare: CompareData, image: (file: string | null) => string | null): ComparePageProps {
  const people = new Map(data.players.map((p) => [p.code, p]));
  const listed = new Map(data.injuries.entries.map((e) => [e.player_code, e]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const players = compare.players.flatMap((stats): ComparePlayer[] => {
    const person = people.get(stats.code);
    const club = person && clubs.get(person.club);
    if (!person || !club) return [];
    return [
      {
        code: stats.code,
        slug: person.slug,
        name: person.name,
        firstNames: stats.first_names,
        surname: stats.surname,
        photo: smallPhoto(person, image),
        href: localPath(`/player/${person.slug}/`),
        position: person.position ? person.position[0] : null,
        club: { abbreviation: club.fantasy_code, shortName: club.short_name, crest: image(club.crest_file), left: person.left_club_on !== null },
        nextOpponent: stats.next ? (clubs.get(stats.next.opponent)?.fantasy_code ?? stats.next.opponent) : null,
        status: tableStatus(listed.get(stats.code)?.status),
        statusHint: statusHint(listed.get(stats.code)),
        stats,
      },
    ];
  });
  return { season: seasonChip(data.meta.season), rankedPlayers: compare.ranked_players, players };
}

/** The slots as codes, or null for an empty slot. */
export type Slots = (string | null)[];

export const emptySlots = (): Slots => Array.from({ length: SLOTS }, () => null);

/** The slots an address asks for: its `players` slugs in order, filled from the left; unknown slugs
 * and repeats are dropped and only the first four count. */
export function slotsFromAddress(search: string, players: ComparePlayer[]): Slots {
  const bySlug = new Map(players.map((p) => [p.slug, p.code]));
  const asked = new URLSearchParams(search).get("players");
  const codes: string[] = [];
  for (const slug of (asked ?? "").split(",")) {
    const code = bySlug.get(slug.trim());
    if (code && !codes.includes(code) && codes.length < SLOTS) codes.push(code);
  }
  return [...codes, ...emptySlots()].slice(0, SLOTS);
}

/** The address query for the slots: `?players=<slug>,…` in slot order, or nothing when all are empty. */
export function addressFor(slots: Slots, players: ComparePlayer[]): string {
  const slugs = new Map(players.map((p) => [p.code, p.slug]));
  const chosen = slots.flatMap((code) => (code ? [slugs.get(code)!] : []));
  return chosen.length ? `?players=${chosen.join(",")}` : "";
}

/** Lower case without accents: "Šarić" and "SARIC" both give "saric". */
export const foldText = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Up to eight players whose display name contains the query, ignoring case and accents, highest
 * fantasy points first (then name A to Z), leaving out the codes already picked. */
export function searchPlayers(query: string, players: ComparePlayer[], picked: Slots): ComparePlayer[] {
  const q = foldText(query.trim());
  if (!q) return [];
  return players
    .filter((p) => !picked.includes(p.code) && foldText(p.name).includes(q))
    .sort((a, b) => b.stats.fantasy_points - a.stats.fantasy_points || foldText(a.name).localeCompare(foldText(b.name)) || a.code.localeCompare(b.code))
    .slice(0, SEARCH_LIMIT);
}

/** A filled slot: its number (1 to 4) and its player. */
export type Shown = { slot: number; player: ComparePlayer };

export function shownPlayers(slots: Slots, players: ComparePlayer[]): Shown[] {
  const byCode = new Map(players.map((p) => [p.code, p]));
  return slots.flatMap((code, i) => (code && byCode.has(code) ? [{ slot: i + 1, player: byCode.get(code)! }] : []));
}

export const DASH = "—";
const fixed = (digits: number) => (v: number | null) => (v === null ? DASH : numberText(v, digits));
const one = fixed(1);

/** "206 cm · 102 kg"; an unknown part is left out. */
export function bioLine(p: ComparePlayer): string {
  const parts = [
    p.stats.height_cm === null ? null : t("unit.cm", { value: p.stats.height_cm }),
    p.stats.weight_kg === null ? null : t("unit.kg", { value: p.stats.weight_kg }),
  ];
  return parts.filter(Boolean).join(" · ");
}

export const creditsText = (p: ComparePlayer) => one(p.stats.credits);

/** The round the "Round N" rows compare: the lowest next round among the shown players. */
export function compareRound(shown: Shown[]): number | null {
  const rounds = shown.flatMap((s) => (s.player.stats.next ? [s.player.stats.next.round] : []));
  return rounds.length ? Math.min(...rounds) : null;
}

/** His next game when it is in round N; a later game, or none, does not count in the Round N rows. */
const nextIn = (p: ComparePlayer, round: number | null): CompareNext | null =>
  p.stats.next && p.stats.next.round === round ? p.stats.next : null;

export type Best = "max" | "min" | null;

/** The shown cells of a row that hold the best value: every tie; none with one player or no values. */
export function bestCells(values: (number | null)[], best: Best): boolean[] {
  const known = values.filter((v): v is number => v !== null);
  if (best === null || values.length < 2 || known.length === 0) return values.map(() => false);
  const top = best === "max" ? Math.max(...known) : Math.min(...known);
  return values.map((v) => v === top);
}

export type TableCell =
  | { kind: "text"; text: string }
  | { kind: "next"; text: string; level: number | null };
export type TableRow = { label: string; cells: TableCell[]; best: boolean[] };
export type TableGroup = { title: string; rows: TableRow[] };

type Stat = { label: string; best: Best; value: (p: ComparePlayer) => number | null; text: (v: number | null) => string };

const pct = (v: number | null) => (v === null ? DASH : percentText(v, 1));
const FANTASY: Stat[] = [
  { label: t("stat.credits"), best: "min", value: (p) => p.stats.credits, text: one },
  { label: t("compare.row.fantasyPerGame"), best: "max", value: (p) => p.stats.fantasy_points, text: one },
  { label: t("stat.lastGames", { count: 3 }), best: "max", value: (p) => p.stats.last3, text: one },
  { label: t("stat.lastGames", { count: 5 }), best: "max", value: (p) => p.stats.last5, text: one },
  { label: t("compare.row.fantasyPerCredit"), best: "max", value: (p) => p.stats.points_per_credit, text: fixed(2) },
  { label: t("stat.pickedBy"), best: "max", value: (p) => p.stats.ownership_pct, text: pct },
];
const PER_GAME: Stat[] = [
  { label: t("compare.row.minutes"), best: "max", value: (p) => p.stats.minutes, text: one },
  { label: "PIR", best: "max", value: (p) => p.stats.pir, text: one },
  { label: t("compare.row.points"), best: "max", value: (p) => p.stats.points, text: one },
  { label: t("compare.row.rebounds"), best: "max", value: (p) => p.stats.rebounds, text: one },
  { label: t("compare.row.assists"), best: "max", value: (p) => p.stats.assists, text: one },
  { label: t("stat.steals"), best: "max", value: (p) => p.stats.steals, text: one },
  { label: t("stat.blocks"), best: "max", value: (p) => p.stats.blocks, text: one },
  { label: t("stat.turnovers"), best: "min", value: (p) => p.stats.turnovers, text: one },
];

/**
 * A value as the table prints it, read back (the true minus sign included), so a highlight and a
 * tie follow what the visitor reads.
 */
const roundedValue = (stat: Stat, p: ComparePlayer): number | null => {
  const v = stat.value(p);
  return v === null ? null : readShown(stat.text(v).replace(/\s*%/, ""));
};

function statRow(stat: Stat, shown: Shown[]): TableRow {
  return {
    label: stat.label,
    cells: shown.map((s) => ({ kind: "text", text: stat.text(stat.value(s.player)) })),
    best: bestCells(
      shown.map((s) => roundedValue(stat, s.player)),
      stat.best,
    ),
  };
}

export const nextText = (next: CompareNext, opponent: string) => t(next.home ? "game.vsCode" : "game.atCode", { club: opponent });

/** The comparison table's groups and rows for the shown players, in slot order. */
export function tableGroups(shown: Shown[]): TableGroup[] {
  const round = compareRound(shown);
  const next = shown.map((s) => nextIn(s.player, round));
  const nextRow: TableRow = {
    label: t("compare.nextOpponent"),
    cells: shown.map((s, i) => {
      const n = next[i];
      return n ? { kind: "next", text: nextText(n, s.player.nextOpponent!), level: SHOW_PREDICTIONS ? n.difficulty : null } : { kind: "text", text: DASH };
    }),
    // The easiest game is highlighted only while difficulty is shown.
    best: bestCells(next.map((n) => n?.difficulty ?? null), SHOW_PREDICTIONS ? "min" : null),
  };
  const consistency: TableRow = {
    label: t("compare.row.consistency"),
    cells: shown.map((s) => ({ kind: "text", text: s.player.stats.spread === null ? DASH : t("compare.spread", { value: one(s.player.stats.spread) }) })),
    best: shown.map(() => false),
  };
  return [
    { title: t("compare.group.fantasy"), rows: FANTASY.map((stat) => statRow(stat, shown)) },
    { title: t("compare.group.perGame"), rows: PER_GAME.map((stat) => statRow(stat, shown)) },
    { title: round === null ? t("compare.group.nextRound") : t("compare.row.round", { round }), rows: [nextRow, consistency] },
  ];
}

/** The chart's rounds, oldest first (the same for every player), and "R3–R14" for the heading. */
export function chartRounds(shown: Shown[]): number[] {
  return shown.length ? shown[0].player.stats.by_round.map((r) => r.round) : [];
}

export function roundRange(rounds: number[]): string {
  if (rounds.length === 0) return "";
  const first = rounds[0];
  const last = rounds[rounds.length - 1];
  return first === last ? t("round.short", { round: first }) : t("injuries.back.range", { first, last });
}

/** "R3 to R14" for the chart's spoken label; "R3" for one round. */
export function roundSpan(rounds: number[]): string {
  if (rounds.length === 0) return "";
  const first = rounds[0];
  const last = rounds[rounds.length - 1];
  return first === last ? t("round.short", { round: first }) : t("compare.roundSpan", { first, last });
}

/** "<Surname> best at <score>": the highest single-round score among the shown players, the lower slot on a tie. */
export function chartSummary(shown: Shown[]): string {
  let best: { surname: string; points: number } | null = null;
  for (const s of shown) {
    for (const r of s.player.stats.by_round) {
      if (r.points !== null && (best === null || r.points > best.points)) best = { surname: s.player.surname, points: r.points };
    }
  }
  return best ? t("compare.chartSummary", { name: best.surname, points: numberText(best.points, 1) }) : "";
}

export type Tile = { label: string; surname: string };

type QuickTile = { label: string; best: "max" | "min"; value: (p: ComparePlayer) => number | null; predicted?: boolean };

/** The quick-read tiles: the shown player with the best value for each, the lower slot on a tie; a
 * tile with no value for any shown player is left out. Values compare as the table prints them.
 * "Easiest next opponent" only while predictions are shown. */
export function quickRead(shown: Shown[]): Tile[] {
  const round = compareRound(shown);
  const all: QuickTile[] = [
    { label: t("compare.quick.points"), best: "max", value: (p) => roundedValue(FANTASY[1], p) },
    { label: t("compare.quick.perCredit"), best: "max", value: (p) => roundedValue(FANTASY[4], p) },
    { label: t("compare.quick.hottest"), best: "max", value: (p) => roundedValue(FANTASY[2], p) },
    { label: t("compare.quick.easiest"), best: "min", value: (p) => nextIn(p, round)?.difficulty ?? null, predicted: true },
  ];
  const tiles = all.filter((tile) => SHOW_PREDICTIONS || !tile.predicted);
  return tiles.flatMap((tile) => {
    const winner = bestCells(
      shown.map((s) => tile.value(s.player)),
      tile.best,
    ).indexOf(true);
    return winner === -1 ? [] : [{ label: tile.label, surname: shown[winner].player.surname }];
  });
}

export type RankBar = { label: string; value: number | null; low: boolean; defence: boolean };

const RANK_BARS: { key: ComparePercentileKey; label: string }[] = [
  { key: "fantasy_points", label: t("stat.fantasyPoints") },
  { key: "points_per_credit", label: t("compare.rank.perCredit") },
  { key: "points", label: t("compare.rank.scoring") },
  { key: "rebounds", label: t("stat.rebounds") },
  { key: "assists", label: t("stat.assists") },
  { key: "steals_blocks", label: t("compare.rank.stealsBlocks") },
  { key: "minutes", label: t("stat.minutes") },
];

/** A bar under this uses the mock-up's "low" style. */
export const LOW_BAR = 30;

export const NOT_RANKED = t("compare.notRanked");

/** His seven bars, or null when he has no league rank (not ranked, or no other ranked player). */
export function rankBars(p: ComparePlayer): RankBar[] | null {
  const values = RANK_BARS.map((b) => p.stats.percentiles[b.key]);
  if (values.every((v) => v === null)) return null;
  return RANK_BARS.map((b, i) => ({
    label: b.label,
    value: values[i],
    low: values[i] !== null && values[i]! < LOW_BAR,
    defence: b.key === "steals_blocks",
  }));
}

const pctText = (v: number | null) => (v === null ? DASH : String(v));

export const rankSummary = (p: ComparePlayer) =>
  t("compare.rankSummary", { points: pctText(p.stats.percentiles.fantasy_points), perCredit: pctText(p.stats.percentiles.points_per_credit) });

export const rankHeading = (ranked: number) =>
  t("compare.rankHeading", { count: ranked });

/** "Remove a player (×) to free a slot." when full, else "Search to fill an empty slot." */
export const slotCount = (used: number) =>
  used === SLOTS ? t("compare.slotsFull") : t("compare.slotsOpen");
