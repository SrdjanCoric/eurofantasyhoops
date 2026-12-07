// The guard against new English: with every entry of the text list wrapped in ⟦ ⟧, the words a
// visitor reads that are outside the marks must all come from the site data (names and codes) or
// the never-translated terms. Source wording and owner notes, which stay as written in every
// language, are marked by the page itself with AS_WRITTEN so the guard can tell them apart. Used by
// the tests that render every page with the marked list.
import { SITE_LANG } from "./language.ts";
import { monthInSentence, monthName, weekdayName } from "./format-language.ts";
import { NEVER_TRANSLATED, termPattern } from "./never-translate.ts";
import { AS_WRITTEN } from "./text.ts";

export { AS_WRITTEN };

/** Every entry of `list` wrapped in ⟦ ⟧, plural forms included. */
export function markedList<T extends Record<string, unknown>>(list: T): T {
  return Object.fromEntries(
    Object.entries(list).map(([key, entry]) => [
      key,
      typeof entry === "string" ? `⟦${entry}⟧` : Object.fromEntries(Object.entries(entry as object).map(([form, text]) => [form, `⟦${text}⟧`])),
    ]),
  ) as T;
}

/** Day and month names in this build's language: lib/format-language writes them, not the list. */
const DAY_AND_MONTH_NAMES = [...Array(7).keys()]
  .flatMap((d) => [weekdayName(d, SITE_LANG), weekdayName(d, SITE_LANG, "short")])
  .concat([...Array(12).keys()].flatMap((m) => [monthName(m, SITE_LANG), monthName(m, SITE_LANG, "short"), monthInSentence(m, SITE_LANG)]))
  .sort((a, b) => b.length - a.length);

/**
 * The words of `text` that come from neither the list nor `data` (names and codes shown as they
 * are), the never-translated terms or the formatter's day and month names: empty when every word is
 * accounted for. Numbers and signs never count.
 */
export function unlisted(text: string, data: readonly string[]): string {
  let rest = text;
  // Marks nest ("⟦What ⟦Pos⟧ means⟧"): take the innermost first.
  while (/⟦[^⟦⟧]*⟧/.test(rest)) rest = rest.replace(/⟦[^⟦⟧]*⟧/g, " ");
  if (!/\p{L}/u.test(rest)) return "";
  for (const s of longestFirst(data)) if (rest.includes(s)) rest = rest.split(s).join(" ");
  for (const pattern of KEPT) rest = rest.replace(pattern, " ");
  return rest.replace(/[^\p{L}]+/gu, " ").trim();
}

/** The Central European zone's short names, as the formatter writes them after a tip-off time. */
const ZONE_NAMES = ["CET", "CEST"];

const KEPT = [
  ...NEVER_TRANSLATED.map((term) => termPattern(term, true)),
  ...ZONE_NAMES.map((name) => termPattern(name, true)),
  ...DAY_AND_MONTH_NAMES.map((name) => new RegExp(`(?<!\\p{L})${name}(?!\\p{L})`, "gu")),
];

const sorted = new WeakMap<readonly string[], string[]>();
function longestFirst(data: readonly string[]): string[] {
  let found = sorted.get(data);
  if (!found) sorted.set(data, (found = data.filter((s) => s.trim() !== "").sort((a, b) => b.length - a.length)));
  return found;
}

/** The text of `node` with every AS_WRITTEN element in it left out, as a space. */
function listedText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node.nodeType === 1 && (node as Element).hasAttribute(AS_WRITTEN)) return " ";
  return [...node.childNodes].map(listedText).join("");
}

/** The attributes a visitor reads (or hears) besides the page text. */
export const READ_ATTRIBUTES = ["title", "aria-label", "placeholder", "alt", "data-hint"];

/**
 * Every visible text node and read attribute of `root` that holds words from neither the list nor
 * `data`, each with the words left over: none, when every text is in the list. Text inside an
 * AS_WRITTEN element, scripts, styles and initials placeholders is skipped.
 */
export function leftovers(root: ParentNode, data: readonly string[]): string[] {
  const found: string[] = [];
  const doc = (root as Node).ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root as Node, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // Photo and crest placeholders show a name's initials.
    if (node.parentElement?.closest(`script, style, template, .av.ph, .crest.ph, [${AS_WRITTEN}]`)) continue;
    // A marked-up part of a text ("⟦Follow <b>@EFHoops</b> on X⟧") is inside the marks of an element around it.
    let left = unlisted(node.textContent ?? "", data);
    for (let up = node.parentElement; left && up && up !== root; up = up.parentElement) {
      if (!unlisted(listedText(up), data)) left = "";
    }
    if (left) found.push(`text "${node.textContent}" → ${left}`);
  }
  for (const el of root.querySelectorAll("*")) {
    for (const name of READ_ATTRIBUTES) {
      const value = el.getAttribute(name);
      const left = value === null ? "" : unlisted(value, data);
      if (left) found.push(`${el.tagName.toLowerCase()} ${name}="${value}" → ${left}`);
    }
  }
  return found;
}
