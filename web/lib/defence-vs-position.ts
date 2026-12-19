// The "Defence vs position" clubs table and dashboard card: data, columns and sorting. Every value
// and rank comes from the `pir` block (or, in the table's Last 5 and Last 3 views, the `last5` and
// `last3` blocks) of defence-vs-position.json as `elfantasy site-data` computed it, with the shown
// name and crest from clubs.json; this module only looks them up, rounds them for display and
// orders the rows.
import { nameKey } from "@/lib/all-players";
import type { DefencePirKey, DefencePosition, SiteData } from "@/lib/site-data";
import { clubHref } from "@/lib/standings";
import { MISSING, decimalText } from "@/lib/format-language";
import { t } from "@/lib/text";
import { topWithTies } from "@/lib/ranking";

export type Position = "guards" | "forwards" | "centers";
export const POSITIONS: Position[] = ["guards", "forwards", "centers"];

/**
 * The table's number columns, in order: PIR allowed, allowed to each position, then PIR scored. The
 * defence numbers lead so a phone's first screen shows them; PIR scored is an attack number.
 */
export const PIR_KEYS: DefencePirKey[] = ["allowed", ...POSITIONS, "scored"];

export type DefenceRow = {
  club: string;
  /** The club's short_name from clubs.json. */
  name: string;
  /** The name without capitals or accents, for sorting. */
  nameKey: string;
  /** The club's shown abbreviation (clubs.json fantasy_code), for the crest placeholder. */
  abbr: string;
  crest: string | null;
  href: string;
  /** PIR per game and its rank, unrounded; null for a club that has played no game. */
  pir: Record<DefencePirKey, DefencePosition>;
  /** The same over the club's last 5 played games. */
  last5: Record<DefencePirKey, DefencePosition>;
  /** The same over the club's last 3 played games. */
  last3: Record<DefencePirKey, DefencePosition>;
  /** The games each recent view counts: at most 5 or 3, 0 when the club has played none. */
  games: Record<RecentWindow, number>;
};

/** Which games the table's numbers count: the whole season (`pir`), the last 5 or the last 3. */
export type DefenceWindow = "pir" | RecentWindow;
export type RecentWindow = "last5" | "last3";

/** The table's switch, in its order. */
export const DEFENCE_WINDOWS: DefenceWindow[] = ["pir", "last5", "last3"];

/** How many games each recent view counts at most. */
export const WINDOW_GAMES: Record<RecentWindow, number> = { last5: 5, last3: 3 };

/** `ranked`: how many clubs hold a rank in each view, which the colour bands are fifths of. */
export type DefenceProps = { rows: DefenceRow[]; ranked: Record<DefenceWindow, number> };

export type DefenceKey = "club" | DefencePirKey | `${DefencePirKey}-rank`;
/** `title`: the heading's hover (long-press on a phone) text. */
export type DefenceColumn = { key: DefenceKey; label: string; title?: string };

const LABEL: Record<DefencePirKey, string> = {
  scored: t("defence.scored"),
  allowed: t("defence.allowed"),
  guards: t("defence.guards"),
  forwards: t("defence.forwards"),
  centers: t("defence.centers"),
};

const TITLE: Record<DefencePirKey, string> = {
  scored: t("defence.scoredTitle"),
  allowed: t("defence.allowedTitle"),
  guards: t("defence.guardsTitle"),
  forwards: t("defence.forwardsTitle"),
  centers: t("defence.centersTitle"),
};
const RANK_TITLE = t("defence.rankTitle");

export const DEFENCE_COLUMNS: DefenceColumn[] = [
  { key: "club", label: t("defence.club") },
  ...PIR_KEYS.flatMap((k): DefenceColumn[] => [
    { key: k, label: LABEL[k], title: TITLE[k] },
    { key: `${k}-rank`, label: t("defence.rank"), title: RANK_TITLE },
  ]),
];

export type DefenceSort = { key: DefenceKey; direction: "descending" | "ascending" };

/** The first order: PIR allowed, high to low. */
export const DEFENCE_FIRST_SORT: DefenceSort = { key: "allowed", direction: "descending" };

/** First click: A to Z for Club, 1 first for a Rank column, high to low for a value column. */
export const defenceFirstDirection = (key: DefenceKey): DefenceSort["direction"] =>
  key === "club" || key.endsWith("-rank") ? "ascending" : "descending";

/** Every club of the checked data, in the file's order. `image` turns a `crest_file` into an address or null. */
export function defenceProps(data: SiteData, image: (file: string | null) => string | null): DefenceProps {
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const rows = data.defenceVsPosition.clubs.map((r): DefenceRow => {
    const club = clubs.get(r.club);
    if (!club) throw new Error(`defence-vs-position.json lists club ${r.club}, which clubs.json does not hold`);
    return {
      club: r.club,
      name: club.short_name,
      nameKey: nameKey(club.short_name),
      abbr: club.fantasy_code,
      crest: image(club.crest_file),
      href: clubHref(r.club),
      pir: r.pir,
      last5: r.last5,
      last3: r.last3,
      games: { last5: r.last5.games, last3: r.last3.games },
    };
  });
  const ranked = (view: DefenceWindow) => rows.filter((r) => r[view].allowed.rank !== null).length;
  return { rows, ranked: { pir: ranked("pir"), last5: ranked("last5"), last3: ranked("last3") } };
}

/** A recent view's note on a club that counts fewer games than the view holds, or null. */
export function gamesNote(row: DefenceRow, view: DefenceWindow): string | null {
  if (view === "pir") return null;
  const games = row.games[view];
  return games > 0 && games < WINDOW_GAMES[view] ? t("defence.games", { count: games }) : null;
}

/** The colour band 1 (green, gives up the most) to 5 (red) of a rank: league fifths of the ranked clubs. */
export const rankBand = (rank: number, ranked: number) => Math.ceil((rank * 5) / ranked);

/** A value as shown: one decimal, or the missing-value dash when the club has played no game. */
export const valueText = (value: number | null) => (value === null ? MISSING : decimalText(value, 1));

function sortValue(row: DefenceRow, key: DefenceKey, view: DefenceWindow): number | string | null {
  if (key === "club") return row.nameKey;
  if (key.endsWith("-rank")) return row[view][key.slice(0, -"-rank".length) as DefencePirKey].rank;
  return row[view][key as DefencePirKey].value;
}

/** `rows` sorted by `sort` on `view`'s numbers, unrounded; rows with a dash go last either way, ties keep their order. */
export function sortDefence(rows: DefenceRow[], sort: DefenceSort, view: DefenceWindow = "pir"): DefenceRow[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key, view);
    const y = sortValue(b, sort.key, view);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return sign * (x < y ? -1 : x > y ? 1 : 0);
  });
}

/** One club in a top-five list of the dashboard card. */
export type DefenceTopRow = { club: string; name: string; abbr: string; crest: string | null; href: string; rank: number; value: string };
export type DefenceTopList = { position: Position; label: string; rows: DefenceTopRow[] };
export type DefenceCardProps = { lists: DefenceTopList[]; summary: string; empty: string };

export const DEFENCE_CARD_EMPTY = t("defence.empty");

const SHORT: Record<Position, string> = { guards: "G", forwards: "F", centers: "C" };

/**
 * The dashboard card: for guards, forwards and centers, the five clubs that allow the most PIR per
 * game, rank 1 first; clubs level share a rank, so a club level with the fifth is listed too. A
 * club that has played no game holds no rank and is left out.
 */
export function defenceCardProps(data: SiteData, image: (file: string | null) => string | null): DefenceCardProps {
  const { rows } = defenceProps(data, image);
  const lists = POSITIONS.map((position): DefenceTopList => ({
    position,
    label: LABEL[position],
    rows: topWithTies(
      rows.filter((r) => r.pir[position].rank !== null).sort((a, b) => a.pir[position].rank! - b.pir[position].rank!),
      5,
      (r) => r.pir[position].rank!,
    )
      .map((r) => ({ club: r.club, name: r.name, abbr: r.abbr, crest: r.crest, href: r.href, rank: r.pir[position].rank!, value: valueText(r.pir[position].value) })),
  }));
  const tops = lists.filter((l) => l.rows.length > 0).map((l) => `${SHORT[l.position]} ${l.rows[0].abbr} ${l.rows[0].value}`);
  return { lists, summary: tops.length === 0 ? t("defence.none") : t("defence.mostAllowed", { list: tops.join(" · ") }), empty: DEFENCE_CARD_EMPTY };
}
