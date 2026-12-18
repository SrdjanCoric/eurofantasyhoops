// The all-players table's data, columns and sorting. Every number comes from all-players.json as
// `elfantasy site-data` computed it, with names and slugs from players.json, the shown club
// abbreviation and crest from clubs.json, the status tag from injuries.json and the next game from
// games.json; this module only looks them up, rounds them for display and orders the rows.
import { defenceProps, type DefenceProps } from "@/lib/defence-vs-position";
import { statusHint, tableStatus, type TableStatus } from "@/lib/injury-card";
import { smallPhoto } from "@/lib/player-image";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { playerHref } from "@/lib/round-cards";
import type { AllPlayersRow, PlayerFixture, SiteData, WindowStatField } from "@/lib/site-data";
import { MISSING, decimalText, percentText, signedText } from "@/lib/format-language";
import { glossaryLine } from "@/lib/glossary";
import { t, type TextKey } from "@/lib/text";
import { SITE_LANG, type SiteLang } from "@/lib/language";

type NumberField = {
  [F in keyof AllPlayersRow]-?: AllPlayersRow[F] extends number | null ? F : never;
}[keyof AllPlayersRow];

/** Which view shows a column: both, the normal (statistics) view, or the fantasy analysis view. */
export type View = "both" | "stats" | "analysis";

/** The games the stat columns cover: the season, or each player's last 5 or last 3 games played. */
export type GamesWindow = "season" | "last5" | "last3";
export const GAMES_WINDOWS: readonly GamesWindow[] = ["season", "last5", "last3"];
/** How many games a recent window covers. */
export const WINDOW_GAMES = { last5: 5, last3: 3 } as const;
const WINDOW_BLOCK = { last5: "window5", last3: "window3" } as const;

/** The numbers a stat column reads that follow the switch. */
export type WindowNumbers = Pick<AllPlayersRow, WindowStatField | "starts">;

/**
 * His numbers over `window`: the season row, or its last-5 or last-3 block. The export leaves a
 * block out when he has played no more games than it covers, so it is then his season.
 */
export function numbersOver(row: AllPlayersRow, window: GamesWindow): WindowNumbers {
  return window === "season" ? row : (row[WINDOW_BLOCK[window]] ?? row);
}

type TextColumn = { key: "name" | "pos" | "club"; label: string; title?: string; view: "both" };
type NumberColumn = {
  key: string;
  label: string;
  title: string;
  view: View;
  value: (row: TableRow, window: GamesWindow) => number | null;
  decimals: number;
  /** True for a column that shows the games the Season / Last 5 / Last 3 switch picks. */
  follows?: boolean;
  /** True for a column shown only on Last 5 or Last 3 (vs season). */
  windowOnly?: boolean;
  /** "bold": Fantasy pts and PIR in bold, as in the mock-up, unless sorted (the sorted column's cells are tinted instead). */
  look?: "bold";
  /** "signed": always with a sign, green or red away from zero; "percent": a whole percent; "spread": "±" before the number. */
  format?: "signed" | "percent" | "spread";
};
/** The Next 5 column: a row of difficulty chips. */
type ChipsColumn = { key: "sched"; label: string; title: string; view: "analysis" };
/** The Next game column: his club's next opponent and the day. */
type NextColumn = { key: "next"; label: string; title: string; view: "both" };
export type Column = TextColumn | NumberColumn | ChipsColumn | NextColumn;
export type ColumnKey = Column["key"];

export const isNumberColumn = (c: Column): c is NumberColumn => "value" in c;

/** Whether `column` is on screen in the analysis view (`analysis` true) or the normal view. */
export const inView = (column: Column, analysis: boolean) =>
  column.view === "both" || (column.view === "analysis") === analysis;

// Words that say little about a column, left out when a glossary sentence is compared with a full name.
const SMALL_WORDS: Record<SiteLang, Set<string>> = {
  en: new Set(["a", "an", "the", "his", "he", "him", "of", "in", "on", "per", "for", "over", "this", "that", "it", "is", "and", "or", "to"]),
  es: new Set(["a", "al", "de", "del", "el", "la", "los", "las", "lo", "un", "una", "su", "sus", "en", "por", "para", "con", "que", "y", "o", "es", "se", "ha", "le", "cada", "esta", "este"]),
  sr: new Set(["i", "u", "na", "po", "za", "od", "do", "s", "sa", "iz", "je", "se", "koji", "koja", "koje", "njegov", "njegova", "njegove", "njegovih", "ovoj", "ovom", "svaki", "svaku", "svakih"]),
  el: new Set(["ο", "η", "το", "οι", "τα", "του", "της", "των", "τον", "την", "τη", "τους", "τις", "σε", "στο", "στη", "στην", "στον", "στα", "στους", "στις", "με", "για", "από", "και", "ή", "ένα", "μια", "μία", "ανά", "που", "είναι", "κάθε", "αυτή", "αυτό", "όταν"]),
};
const NUMBER_WORDS: Record<SiteLang, Record<string, string>> = {
  en: { one: "1", two: "2", three: "3", four: "4", five: "5" },
  es: { uno: "1", una: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5" },
  sr: { jedan: "1", jedna: "1", dva: "2", dve: "2", tri: "3", četiri: "4", pet: "5" },
  el: { ένα: "1", ένας: "1", μία: "1", μια: "1", δύο: "2", τρία: "3", τρεις: "3", τέσσερα: "4", τέσσερις: "4", πέντε: "5" },
};

/**
 * The words of `text` that carry its meaning: lower case, no punctuation, numbers as digits. English
 * drops a plural "s"; other languages compare a word by its first five letters, which its endings
 * ("partido", "partidos"; "utakmice", "utakmici") leave alone.
 */
function meaningWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w !== "" && !SMALL_WORDS[SITE_LANG].has(w))
    .map((w) => NUMBER_WORDS[SITE_LANG][w] ?? (SITE_LANG === "en" ? w.replace(/s$/, "") : w.replace(/s$/, "").slice(0, 5)))
    .filter((w) => w !== "");
}

/**
 * Whether a glossary sentence only says the full name again: one holds the other, they start with
 * the same five words, or at least half the sentence's words are already in the name. Outside
 * English a word said twice counts once, so "día a día" is not half of a sentence on its own.
 */
function sayTheSame(sentence: string, name: string): boolean {
  const said = meaningWords(name);
  const all = meaningWords(sentence);
  const words = SITE_LANG === "en" ? all : [...new Set(all)];
  const [a, b] = [said.join(" "), all.join(" ")];
  if (a.includes(b) || b.includes(a)) return true;
  if (said.length >= 5 && words.length >= 5 && said.slice(0, 5).join(" ") === words.slice(0, 5).join(" ")) return true;
  return 2 * words.filter((w) => said.includes(w)).length >= words.length;
}

/**
 * A glossary sentence as the bubble keeps it after the full name, or null when it only says the name
 * again. Outside English a sentence that starts with a label ("Posición: G base, F alero, C pívot.",
 * "Tiro real: un solo número …") goes when what follows the label is the name, and keeps only what
 * follows when the label is the name.
 */
function addedSentence(sentence: string, name: string): string | null {
  if (SITE_LANG !== "en") {
    const labelled = /^([^:.]{1,60}):\s+(.+)$/u.exec(sentence);
    if (labelled) {
      const [, label, rest] = labelled;
      if (sayTheSame(rest, name)) return null;
      // Upper case without a locale: Greek's own drops the accent ("ένας" → "Ενας"), not what a sentence start takes.
      if (sayTheSame(label, name)) return rest.charAt(0).toUpperCase() + rest.slice(1);
    }
  }
  return sayTheSame(sentence, name) ? null : sentence;
}

/**
 * What a column's hint says, in its header and in the Columns menu alike: its full name, then the
 * sentences of the glossary's line about it that add something to the name. None for a column with
 * no full name.
 */
export function columnHelp(column: Column, window: GamesWindow = "season"): string | undefined {
  const name = column.title;
  if (name === undefined) return undefined;
  const more = (glossaryLine(column.key) ?? "")
    .split(/(?<=\.)\s+/)
    .flatMap((s) => (s === "" ? [] : [addedSentence(s, name)]))
    .filter((s): s is string => s !== null);
  // On Last 5 / Last 3 a column that follows the switch says which games it covers.
  const shown =
    window !== "season" && isNumberColumn(column) && column.follows ? t("players.windowTitle", { title: name, count: WINDOW_GAMES[window] }) : name;
  return more.length === 0 ? shown : t("col.help", { name: shown, text: more.join(" ") });
}

/** The columns whose heading has a hover text in the text list (`col.<key>` and `col.<key>.title`). */
type TitledKey = { [K in TextKey]: K extends `col.${infer C}.title` ? C : never }[TextKey];
const label = (key: TitledKey | "name" | "club") => t(`col.${key}`);
const title = (key: TitledKey) => t(`col.${key}.title`);

const avg = (key: TitledKey, field: NumberField, decimals = 1, view: View = "both"): NumberColumn => ({
  key,
  label: label(key),
  title: title(key),
  view,
  value: (row) => row.data[field],
  decimals,
});
const stat = (key: TitledKey, field: NumberField, decimals = 1) => avg(key, field, decimals, "stats");
/** A column that shows the season or the last 5 or last 3 games, as the switch picks. */
const recent = (key: TitledKey, field: keyof WindowNumbers, decimals = 1, view: View = "stats"): NumberColumn => ({
  ...avg(key, field, decimals, view),
  value: (row, window) => numbersOver(row.data, window)[field],
  follows: true,
});
/** One decimal, as the table shows it: the season average "vs season" is taken from. */
const tenths = (value: number) => Number(value.toFixed(1));
const analysis = (key: TitledKey, field: NumberField) => avg(key, field, 1, "analysis");

/**
 * Every column of both views in its desktop order, with the mock-up's keys, headers and hover texts.
 * The ones made with `recent` follow the Season / Last 5 / Last 3 switch; Credits, Own %, Next game
 * and GP are facts about today and never do.
 */
const ALL_COLUMNS: Column[] = [
  { key: "name", label: label("name"), view: "both" },
  { key: "pos", label: label("pos"), title: title("pos"), view: "both" },
  { key: "club", label: label("club"), view: "both" },
  avg("cr", "credits"),
  { ...recent("fpt", "fantasy_points", 1, "both"), look: "bold" },
  recent("val", "points_per_credit", 2, "both"),
  recent("f30", "fantasy_points_per_30"),
  avg("own", "ownership_pct"),
  { key: "next", label: label("next"), title: title("next"), view: "both" },
  { key: "sched", label: label("sched"), title: title("sched"), view: "analysis" },
  {
    key: "odb",
    label: label("odb"),
    title: title("odb"),
    view: "analysis",
    value: (row) => row.oppD,
    decimals: 1,
  },
  avg("gp", "games", 0),
  recent("min", "minutes"),
  { ...recent("pir", "pir"), look: "bold" },
  recent("pts", "points"),
  recent("reb", "rebounds"),
  recent("oreb", "off_rebounds"),
  recent("dreb", "def_rebounds"),
  recent("ast", "assists"),
  recent("stl", "steals"),
  recent("blk", "blocks"),
  recent("to", "turnovers"),
  recent("pf", "fouls"),
  recent("fd", "fouls_drawn"),
  recent("pps", "points_per_shot", 2),
  recent("m2", "two_made"),
  recent("a2", "two_attempted"),
  recent("p2", "two_pct"),
  recent("m3", "three_made"),
  recent("a3", "three_attempted"),
  recent("p3", "three_pct"),
  recent("ftm", "ft_made"),
  recent("fta", "ft_attempted"),
  recent("ftp", "ft_pct"),
  recent("ts", "true_shooting_pct"),
  recent("efg", "effective_fg_pct"),
  recent("sts", "starts", 0),
  { ...analysis("dl3", "last3_change"), format: "signed" },
  analysis("fpi", "ceiling"),
  analysis("usg", "usage_pct"),
  { ...analysis("diff", "price_difference"), format: "signed" },
  { ...analysis("x1", "hit_rate_1x"), format: "percent" },
  {
    ...analysis("x15", "hit_rate_1_5x"),
    format: "percent",
  },
  { ...analysis("minp", "min_pir"), decimals: 0 },
  { ...analysis("maxp", "max_pir"), decimals: 0 },
  { ...analysis("spr", "pir_spread"), format: "spread" },
  { ...analysis("abv", "above_average_pct"), format: "percent" },
  // Only on Last 5 / Last 3: his fantasy points over those games minus his season average, both as
  // the table shows them, so the sign agrees with the two numbers a visitor compares.
  {
    ...recent("vs", "fantasy_points"),
    windowOnly: true,
    format: "signed",
    value: (row, window) => {
      const recentPoints = numbersOver(row.data, window).fantasy_points;
      const season = row.data.fantasy_points;
      return recentPoints === null || season === null ? null : tenths(recentPoints) - tenths(season);
    },
  },
];

/** The columns the table shows: Next 5 (difficulty chips) only while predictions are shown. */
export const COLUMNS: Column[] = ALL_COLUMNS.filter((column) => SHOW_PREDICTIONS || column.key !== "sched");

/** The normal view's leading columns, in this order; its other columns follow in table order. */
export const LEADING_COLUMNS: ColumnKey[] = ["name", "pos", "club", "cr", "fpt", "val", "min", "reb", "ast", "fd", "own", "next", "gp", "pir", "pts"];

/** The normal view's columns the Columns picker offers, in table order: every one but Player, which always shows. */
export const PICKABLE_KEYS: ColumnKey[] = COLUMNS.filter((c) => inView(c, false) && c.key !== "name").map((c) => c.key);

/**
 * A view's default column order on a desktop: the normal view's leading columns, then its others
 * in table order; the analysis view's columns in table order.
 */
export function defaultOrder(analysis: boolean): ColumnKey[] {
  const keys = COLUMNS.filter((c) => inView(c, analysis)).map((c) => c.key);
  return analysis ? keys : [...LEADING_COLUMNS, ...keys.filter((k) => !LEADING_COLUMNS.includes(k))];
}

/**
 * The desktop columns in a view's `order`, then every other column (hidden unless it is the
 * sorted one, see isShown).
 */
export function tableColumns(order: ColumnKey[]): Column[] {
  const byKey = new Map(COLUMNS.map((c) => [c.key, c]));
  const listed = order.flatMap((key) => byKey.get(key) ?? []);
  return [...listed, ...COLUMNS.filter((c) => !order.includes(c.key))];
}

/** Whether `column` shows only on Last 5 / Last 3 (vs season). */
export const isWindowOnly = (column: Column) => isNumberColumn(column) && column.windowOnly === true;

/**
 * Whether `column` is on screen: vs season only on Last 5 / Last 3 (`windowed`), then the view's columns, less the normal view's ones in `hidden` (the
 * visitor's unticked ones), and the column the table is sorted by when it belongs to the other
 * view, so a sort chosen there, from the Sort picker or a link is never invisible. (A sort that
 * lands on an unticked column ticks it, so the sorted column is never in `hidden` but after the
 * visitor unticks Fantasy pts, the first sort.)
 */
export function isShown(column: Column, analysis: boolean, sortKey: ColumnKey, hidden: ReadonlySet<ColumnKey>, windowed = false): boolean {
  if (isWindowOnly(column) && !windowed) return false;
  if (!inView(column, analysis)) return column.key === sortKey;
  return analysis || !hidden.has(column.key);
}

/**
 * A saved order made fit for today's `defaults`: Player first, keys that are not columns any more
 * (or repeated) left out, and each column it lacks put back right after the column before it in
 * `defaults`. Anything that is not a list counts as no saved order.
 */
export function mergeOrder(saved: unknown, defaults: ColumnKey[]): ColumnKey[] {
  if (!Array.isArray(saved)) return defaults;
  const [first, ...rest] = defaults;
  const order: ColumnKey[] = [];
  for (const key of saved) if (typeof key === "string" && rest.includes(key) && !order.includes(key)) order.push(key);
  rest.forEach((key, i) => {
    if (order.includes(key)) return;
    order.splice(i === 0 ? 0 : order.indexOf(rest[i - 1]) + 1, 0, key);
  });
  return [first, ...order];
}

/**
 * `order` with `key` taken out and put back before `before`, or last when `before` is null. The
 * first column (Player) never moves and nothing goes before it.
 */
export function moveColumn(order: ColumnKey[], key: ColumnKey, before: ColumnKey | null): ColumnKey[] {
  if (key === order[0] || before === order[0] || key === before || !order.includes(key)) return order;
  const rest = order.filter((k) => k !== key);
  const at = before === null ? rest.length : rest.indexOf(before);
  if (at < 0) return order;
  return [...rest.slice(0, at), key, ...rest.slice(at)];
}

/**
 * `order` with `key` moved past its nearest `shown` neighbour to the left (-1) or right (1), the
 * hidden columns between staying where they are; never before Player, never past the last shown one.
 */
export function stepColumn(order: ColumnKey[], key: ColumnKey, step: -1 | 1, shown: (key: ColumnKey) => boolean = () => true): ColumnKey[] {
  const at = order.indexOf(key);
  if (at <= 0) return order;
  let to = at + step;
  while (to > 0 && to < order.length && !shown(order[to])) to += step;
  if (to <= 0 || to >= order.length) return order;
  const rest = order.filter((k) => k !== key);
  const place = rest.indexOf(order[to]) + (step === 1 ? 1 : 0);
  return [...rest.slice(0, place), key, ...rest.slice(place)];
}

export const sameOrder = (a: ColumnKey[], b: ColumnKey[]) => a.length === b.length && a.every((k, i) => k === b[i]);

/** The browser storage key for a view's column order: a JSON list of column keys. */
export const orderKey = (analysis: boolean) => `efh-column-order:${analysis ? "analysis" : "stats"}`;

/** An earlier Columns picker's storage key (a list of added columns), removed on load. */
export const OLD_COLUMNS_KEY = "efh-columns";

/**
 * The browser storage key for the normal view's unticked columns: a JSON list of column keys. It
 * sits beside the view's order (orderKey).
 */
export const HIDDEN_KEY = "efh-column-hidden:stats";

/**
 * The normal view's hidden columns, in table order, from a saved list fit to today's columns: keys
 * that are not columns the picker offers (any more) or are repeated are dropped, so a column new
 * to the site shows. Anything that is not a list counts as none hidden.
 */
export function mergeHidden(saved: unknown): ColumnKey[] {
  if (!Array.isArray(saved)) return [];
  return PICKABLE_KEYS.filter((key) => saved.includes(key));
}

/**
 * A phone's own choice of unticked columns, kept apart from the desktop's. A phone starts with Pos
 * and Club unticked: they show as a small line under each name instead, so the sorted number is in view.
 */
export const PHONE_HIDDEN_KEY = "efh-column-hidden:phone";
export const PHONE_HIDDEN: ColumnKey[] = ["pos", "club"];

/** The hidden columns a screen starts with: none on a desktop, Pos and Club on a phone. */
export const defaultHidden = (phone: boolean): ColumnKey[] => (phone ? mergeHidden(PHONE_HIDDEN) : []);

/** The normal view's hidden columns kept in this browser for a desktop or a phone; the default when none are kept or storage is refused. */
export function readHidden(phone = false): ColumnKey[] {
  try {
    const kept = window.localStorage.getItem(phone ? PHONE_HIDDEN_KEY : HIDDEN_KEY);
    if (kept !== null) return mergeHidden(JSON.parse(kept));
    // A phone with no choice of its own yet takes the one kept before phones had their own, Pos and Club unticked as well.
    const shared = phone ? window.localStorage.getItem(HIDDEN_KEY) : null;
    return shared === null ? defaultHidden(phone) : mergeHidden([...PHONE_HIDDEN, ...mergeHidden(JSON.parse(shared))]);
  } catch {
    return defaultHidden(phone);
  }
}

/** Keeps the normal view's unticked columns in this browser; the screen's default is kept as nothing. */
export function saveHidden(hidden: ColumnKey[], phone = false) {
  const key = phone ? PHONE_HIDDEN_KEY : HIDDEN_KEY;
  try {
    const keys = mergeHidden(hidden);
    if (sameOrder(keys, defaultHidden(phone))) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(keys));
  } catch {
    // No storage: the choice holds until the page is closed.
  }
}

/** A view's column order kept in this browser, fit to today's columns; the default when none is kept or storage is refused. */
export function readOrder(analysis: boolean): ColumnKey[] {
  const defaults = defaultOrder(analysis);
  try {
    return mergeOrder(JSON.parse(window.localStorage.getItem(orderKey(analysis)) ?? "null"), defaults);
  } catch {
    return defaults;
  }
}

/** Keeps a view's column order in this browser; the default order is kept as no order at all. */
export function saveOrder(analysis: boolean, order: ColumnKey[]) {
  try {
    if (sameOrder(order, defaultOrder(analysis))) window.localStorage.removeItem(orderKey(analysis));
    else window.localStorage.setItem(orderKey(analysis), JSON.stringify(order));
  } catch {
    // No storage: the order holds until the page is closed.
  }
}

/** Removes the earlier Columns picker's choice, which this picker does not read. */
export function forgetPickedColumns() {
  try {
    window.localStorage.removeItem(OLD_COLUMNS_KEY);
  } catch {
    // No storage: nothing was kept.
  }
}

/** On a phone these columns lead, in this order; the rest follow in the desktop order. */
const PHONE_LEAD: ColumnKey[] = ["name", "cr", "fpt", "val", "min", "reb", "ast", "fd", "pos", "club"];

export function phoneColumns(): Column[] {
  const lead = PHONE_LEAD.map((key) => COLUMNS.find((c) => c.key === key)!);
  return [...lead, ...COLUMNS.filter((c) => !PHONE_LEAD.includes(c.key))];
}

/** The columns sorted A to Z (Next 5: easiest first; Next game: soonest first; Spread: steadiest first) on the first click; every other column goes high to low first. */
const LOW_FIRST: ColumnKey[] = ["name", "pos", "club", "sched", "next", "spr"];

export type Direction = "descending" | "ascending";
export type Sort = { key: ColumnKey; direction: Direction };

/** The first-load order: fantasy points high to low (the file's own order). */
export const FIRST_SORT: Sort = { key: "fpt", direction: "descending" };

export const firstDirection = (key: ColumnKey): Direction => (LOW_FIRST.includes(key) ? "ascending" : "descending");

/** The `?sort=` values the season leaders card links with; each sorts the column of the same key. */
const ADDRESS_SORT = new Set<ColumnKey>(["pir", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "min", "fpt", "m3", "fd"]);

/** The column `?sort=<key>` in `search` asks for, high to low; null when it names none. */
export function sortFromAddress(search: string): Sort | null {
  const value = new URLSearchParams(search).get("sort");
  if (!value || !ADDRESS_SORT.has(value)) return null;
  return { key: value, direction: "descending" };
}

/** The address's `?games=` value for each recent window; Season has none. */
const ADDRESS_GAMES: Record<Exclude<GamesWindow, "season">, string> = { last5: "last5", last3: "last3" };

/** The games `?games=last5` or `?games=last3` in `search` asks for; Season otherwise. */
export function gamesFromAddress(search: string): GamesWindow {
  const value = new URLSearchParams(search).get("games");
  return value === ADDRESS_GAMES.last5 ? "last5" : value === ADDRESS_GAMES.last3 ? "last3" : "season";
}

/** `search` with `?games=` set for `window`, or taken out for Season; every other part kept. */
export function searchWithGames(search: string, window: GamesWindow): string {
  const params = new URLSearchParams(search);
  if (window === "season") params.delete("games");
  else params.set("games", ADDRESS_GAMES[window]);
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

/**
 * The sort to keep when the table changes to `window`: the same one, but Fantasy pts (the first
 * sort) in place of vs season back on Season, and in place of an analysis-only column on Last 5 /
 * Last 3, which would put a season number in a recent-games table.
 */
export function fitSort(sort: Sort, window: GamesWindow): Sort {
  const column = COLUMNS.find((c) => c.key === sort.key);
  if (!column) return sort;
  return (window === "season" ? isWindowOnly(column) : column.view === "analysis") ? FIRST_SORT : sort;
}

export type TableRow = {
  code: string;
  name: string;
  /** The name without capitals or accents, for sorting. */
  nameKey: string;
  href: string;
  photo: string | null;
  position: string | null;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  crest: string | null;
  /** True when he has left that club (players.json left_club_on): no next game, fixtures or Opp D. */
  left: boolean;
  /** The one tag after his name, from his injuries.json status. */
  status: TableStatus | null;
  /** The tag's hover (long-press) text: an Uncertain tag's reason, else null (see statusHint). */
  statusHint: string | null;
  /** His club's next game, or null when it has none with a tip-off. */
  nextGame: NextGame | null;
  /** His next games from player-difficulty.json, in order; empty when he has none. */
  next5: Chip[];
  /** Opp D: conceded at his position in his club's first upcoming fixture, or null. */
  oppD: number | null;
  data: AllPlayersRow;
};

/** The opponent's shown abbreviation, whether his club is at home, and the tip-off (a UTC time). */
export type NextGame = { opponent: string; home: boolean; tipoff: string };

/** A Next 5 chip: the opponent as shown, the level 1 to 5 (or null for a plain chip) and the hover text. */
export type Chip = { text: string; level: number | null; title: string };

/** The chip for one of his fixtures; `abbr` is the opponent's shown abbreviation. */
export function chip(fixture: PlayerFixture, abbr: string): Chip {
  const venue = t(fixture.home ? "players.chipHome" : "players.chipAway");
  const difficulty = fixture.level === null ? t("players.chipUnknown") : t("players.chipLevel", { level: fixture.level });
  return {
    text: fixture.home ? abbr : abbr.toLowerCase(),
    level: fixture.level,
    title: t("players.chip", { round: fixture.round, venue, club: abbr, difficulty }),
  };
}

/** `defence`: the clubs table the section switches to with its "Defence vs position" button. */
export type AllPlayersProps = { rows: TableRow[]; defence: DefenceProps };

/** A name compared without capitals or accents. */
export const nameKey = (name: string) => name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Everything the table shows, from the checked data, in the file's order. `image` turns a
 * `photo_file` or `crest_file` into the address the page shows, or null for the placeholder.
 */
export function allPlayersProps(data: SiteData, image: (file: string | null) => string | null): AllPlayersProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const fixtures = new Map(data.playerDifficulty.players.map((p) => [p.code, p.fixtures]));
  const listed = new Map(data.injuries.entries.map((e) => [e.player_code, e]));
  const next = nextGames(data);
  const abbr = (code: string) => {
    const club = clubs.get(code);
    if (!club) throw new Error(`player-difficulty.json names opponent ${code}, which clubs.json does not hold`);
    return club.fantasy_code;
  };
  const rows = data.allPlayers.players.map((r): TableRow => {
    const p = players.get(r.code);
    if (!p) throw new Error(`all-players.json lists player ${r.code}, which players.json does not hold`);
    const club = clubs.get(r.club);
    if (!club) throw new Error(`all-players.json puts player ${r.code} at club ${r.club}, which clubs.json does not hold`);
    const left = p.left_club_on !== null;
    return {
      code: r.code,
      name: p.name,
      nameKey: nameKey(p.name),
      href: playerHref(p.slug),
      photo: smallPhoto(p, image),
      position: r.position,
      abbr: club.fantasy_code,
      crest: image(club.crest_file),
      left,
      status: tableStatus(listed.get(r.code)?.status),
      statusHint: statusHint(listed.get(r.code)),
      nextGame: left ? null : (next.get(r.club) ?? null),
      next5: SHOW_PREDICTIONS ? (fixtures.get(r.code) ?? []).map((f) => chip(f, abbr(f.opponent))) : [],
      oppD: left || r.position === null ? null : (data.difficulty.clubs[r.club]?.[0]?.positions[r.position].conceded ?? null),
      data: r,
    };
  });
  return { rows, defence: defenceProps(data, image) };
}

/**
 * Each club's next game: its earliest unplayed game that has a tip-off, the rule all-players.json
 * uses for `next_tipoff`. A tie keeps the first in games.json.
 */
function nextGames(data: SiteData): Map<string, NextGame> {
  const abbr = new Map(data.clubs.map((c) => [c.code, c.fantasy_code]));
  const found = new Map<string, NextGame>();
  for (const g of data.games) {
    if (g.played || g.date === null) continue;
    for (const [club, opponent, home] of [[g.home, g.away, true], [g.away, g.home, false]] as const) {
      const known = found.get(club);
      if (known && known.tipoff <= g.date) continue;
      const shown = abbr.get(opponent);
      if (!shown) throw new Error(`games.json names club ${opponent}, which clubs.json does not hold`);
      found.set(club, { opponent: shown, home, tipoff: g.date });
    }
  }
  return found;
}

/** The Next game cell: "vs OLY · Fri" at home, "@ OLY · Fri" away, the day from `weekday`; a dash with none. */
export function nextGameText(game: NextGame | null, weekday: (iso: string) => string): string {
  if (game === null) return MISSING;
  return t(game.home ? "players.nextHome" : "players.nextAway", { club: game.opponent, day: weekday(game.tipoff) });
}

/**
 * A number cell as shown: rounded to the column's decimals, signed away from zero for a "signed" column,
 * a whole percent for a "percent" column, "±" before a "spread" column's number, or a dash when
 * there is no value.
 */
export function cellText(column: NumberColumn, row: TableRow, window: GamesWindow = "season"): string {
  const value = column.value(row, window);
  if (column.format === "percent") return percentText(value, 0);
  if (column.format === "spread") return value === null ? MISSING : t("compare.spread", { value: decimalText(value, column.decimals) });
  // A signed cell has no sign when it rounds to zero: "0.0", never "+0.0".
  return column.format === "signed" ? signedText(value, column.decimals) : decimalText(value, column.decimals);
}

/** The colour of a signed cell: "up-t" above +0.05, "dn-t" below −0.05, "" between or with no value. */
export function tone(column: NumberColumn, row: TableRow, window: GamesWindow = "season"): "up-t" | "dn-t" | "" {
  const value = column.value(row, window);
  if (value === null) return "";
  return value > 0.05 ? "up-t" : value < -0.05 ? "dn-t" : "";
}

/** The Next 5 sort value: the average level of his chips that have one, or null with none. */
function averageLevel(chips: Chip[]): number | null {
  const levels = chips.flatMap((c) => (c.level === null ? [] : [c.level]));
  return levels.length === 0 ? null : levels.reduce((a, b) => a + b, 0) / levels.length;
}

function sortValue(row: TableRow, key: ColumnKey, window: GamesWindow): number | string | null {
  if (key === "name") return row.nameKey;
  if (key === "pos") return row.position;
  if (key === "club") return row.abbr;
  if (key === "sched") return averageLevel(row.next5);
  if (key === "next") return row.nextGame?.tipoff ?? null;
  const column = COLUMNS.find((c) => c.key === key);
  return column && isNumberColumn(column) ? column.value(row, window) : null;
}

/**
 * `rows` sorted by `sort` over `window`'s numbers, as exported (the season unrounded, a recent block
 * rounded as shown); rows with no value go last either way, ties keep their order.
 */
export function sortRows(rows: TableRow[], sort: Sort, window: GamesWindow = "season"): TableRow[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key, window);
    const y = sortValue(b, sort.key, window);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return sign * (x < y ? -1 : x > y ? 1 : 0);
  });
}
