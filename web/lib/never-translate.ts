// What stays in English in every language. The language tasks check their text lists against it: a
// translation must keep each of these terms as it is. Imported by modules the build scripts run under
// Node, so it imports only types.
import type { SiteData } from "./site-data.ts";

/**
 * The owner's list: PIR, the box-score short forms, the positions, the league, the fantasy game, the
 * site's own name, the YouTube brand name, the word "fantasy" itself, and the table's stat short forms (GP, PF, FD, PPS, Pos,
 * OReb, DReb and the "last 3" L3 labels). Club codes and player, club and coach names stay too: see `dataTerms`.
 */
export const NEVER_TRANSLATED: readonly string[] = [
  "PIR",
  "PTS",
  "REB",
  "AST",
  "STL",
  "BLK",
  "TO",
  "MIN",
  "FG",
  "3P",
  "FT",
  "+/-",
  "G",
  "F",
  "C",
  "Euroleague",
  "Dunkest",
  "Euro Fantasy Hoops",
  "YouTube",
  "fantasy",
  "GP",
  "PF",
  "FD",
  "PPS",
  "Pos",
  "OReb",
  "DReb",
  "L3",
  "Starts L3",
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `term` as a whole word, the way the site writes it. A short form in capitals matches exactly
 * ("TO", never the word "to"); any other term ignores case ("EuroLeague", "Euroleague Basketball").
 * A hyphen matches the true minus sign ("+/−"). `global` finds every place.
 */
export function termPattern(term: string, global = false): RegExp {
  const pattern = escape(term).replace(/-/g, "[-−]");
  const flags = (term === term.toUpperCase() ? "u" : "iu") + (global ? "g" : "");
  return new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, flags);
}

/** Whether `text` keeps `term` (see termPattern). */
export const keepsTerm = (text: string, term: string) => termPattern(term).test(text);

/**
 * The words from the site data that stay exactly as the data writes them, in Latin letters, in every
 * language: club codes (league and fantasy), club names and short names, player names and surnames,
 * and coach names. Each once.
 */
export function dataTerms(data: Pick<SiteData, "clubs" | "players" | "coaches">): string[] {
  const terms = [
    ...data.clubs.flatMap((c) => [c.code, c.fantasy_code, c.name, c.short_name]),
    ...data.players.flatMap((p) => [p.name, p.surname]),
    ...data.coaches.flatMap((c) => (c.name === null ? [] : [c.name])),
  ];
  return [...new Set(terms)];
}
