// Reading the text lists: `t("status.untilRound", { round: 16 })` is "Until round 16". Placeholders
// are filled by name, so a language can order the words its own way; an entry with plural forms is
// chosen by its `count` with the language's own plural rules. `t` reads the list of the language
// this build writes (lib/language.ts); `makeText` reads any language's list. Plain functions: the
// build scripts that write page titles and descriptions run this under Node too.
import { LOCALE, SITE_LANG, type Lang, type SiteLang } from "./language.ts";
import { greekArticles } from "./club-in-sentence.ts";
import { monthInSentence } from "./format-language.ts";
import { EL } from "./text-el.ts";
import { EN } from "./text-en.ts";
import { ES } from "./text-es.ts";
import { SR } from "./text-sr.ts";

/** Plural forms by the language's plural category; `other` always, the rest as the language needs. */
export type PluralForms = { zero?: string; one?: string; two?: string; few?: string; many?: string; other: string };
export type TextEntry = string | PluralForms;
export type TextKey = keyof typeof EN;
/** A language's text list: an entry for every English key. */
export type TextList = Record<TextKey, TextEntry>;

type Entry<K extends TextKey> = (typeof EN)[K];
type Holes<S> = S extends `${string}{${infer P}}${infer R}` ? P | Holes<R> : never;
type EntryHoles<K extends TextKey> = Entry<K> extends string ? Holes<Entry<K>> : Holes<Entry<K>[keyof Entry<K>]>;
export type TextValue = string | number;
type Params<K extends TextKey, V> = Entry<K> extends string
  ? { [P in EntryHoles<K>]: V }
  : { [P in Exclude<EntryHoles<K>, "count">]: V } & { count: number };
/** No argument for a text without placeholders; otherwise a value for each one (and `count` for plural forms). */
export type TextArgs<K extends TextKey, V = TextValue> = [EntryHoles<K>] extends [never]
  ? Entry<K> extends string
    ? []
    : [Params<K, V>]
  : [Params<K, V>];

/**
 * The attribute on an element whose text is shown as the data writes it in every language (the
 * source's own wording, the owner's note), so the guard against new English can tell it apart.
 */
export const AS_WRITTEN = "data-as-written";

const HOLE = /\{(\w+)\}/g;
/**
 * A year written as an ordinal ("2026.", as Serbian dates write it) right before another punctuation
 * mark: the year's own dot goes, so "5. decembra 2026." ends a sentence with one dot and "2026," and
 * "2026:" carry none.
 */
const YEAR_DOT = /(?<![\d.])(\d{4})\.(?=[.,;:!?)])/g;
const YEAR_DOT_END = /(?<![\d.])(\d{4})\.$/;
const PUNCTUATION_START = /^[.,;:!?)]/;
/** Spanish "de el" and "a el" ("en la pista de el Real Madrid", once a club's article is filled in): "del", "al". */
const SPANISH_CONTRACTION = /(?<!\p{L})([Dd]e|[Aa]) el(?=\s)/gu;
/** Spanish "o" before a word that starts with an o sound ("septiembre o octubre"): "u". */
const SPANISH_U = /(?<!\p{L})o(?= [hH]?[oóOÓ])/gu;
const contract = (text: string) =>
  text.replace(SPANISH_CONTRACTION, (_, word: string) => `${word.charAt(0)}${word.length === 2 ? "el" : "l"}`).replace(SPANISH_U, "u");

/**
 * Greek names the first of a month as an ordinal, where any other day is a plain number: "στις 1
 * Δεκεμβρίου" becomes "την 1η Δεκεμβρίου", "από τις 1" "από την 1η", "γύρω στις 1" "γύρω στην 1η", and
 * after "μεταξύ" the genitive, "μεταξύ 1ης Φεβρουαρίου και 1ης Μαρτίου".
 */
const GREEK_MONTH = `(?:${Array.from({ length: 12 }, (_, m) => monthInSentence(m, "el")).join("|")})(?!\\p{L})`;
const GREEK_FIRST = new RegExp(`(?<!\\p{L})(γύρω σ|σ)?τις 1 (?=${GREEK_MONTH})`, "gu");
const GREEK_FIRST_BETWEEN = new RegExp(`(?<!\\p{L})μεταξύ 1 (?=${GREEK_MONTH})`, "gu");
const GREEK_FIRST_AND = new RegExp(`(?<!\\p{L})(μεταξύ [^.:·]*? και) 1 (?=${GREEK_MONTH})`, "gu");
const greekFirstOfMonth = (text: string) =>
  text
    .replace(GREEK_FIRST, (_, before?: string) => (before === "γύρω σ" ? "γύρω στην 1η " : "την 1η "))
    .replace(GREEK_FIRST_BETWEEN, "μεταξύ 1ης ")
    .replace(GREEK_FIRST_AND, "$1 1ης ");

export function makeText(lang: Lang, list: TextList) {
  const plural = new Intl.PluralRules(LOCALE[lang]);
  const number = lang === "en" ? String : (n: number) => new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 20 }).format(n);

  function pick(key: TextKey, params: Record<string, unknown> | undefined): string {
    const entry = list[key];
    if (typeof entry === "string") return entry;
    const count = params?.count;
    if (typeof count !== "number") throw new Error(`The text "${key}" has plural forms and needs a count`);
    return entry[plural.select(count)] ?? entry.other;
  }

  function value(key: TextKey, params: Record<string, unknown> | undefined, name: string): unknown {
    const found = params?.[name];
    if (found === undefined) throw new Error(`The text "${key}" has no value for {${name}}`);
    return typeof found === "number" ? number(found) : found;
  }

  /** The text of `key` in this language, its placeholders filled. */
  function t<K extends TextKey>(key: K, ...args: TextArgs<K>): string {
    const params = args[0] as Record<string, unknown> | undefined;
    const text = pick(key, params).replace(HOLE, (_, name: string) => String(value(key, params, name)));
    if (lang === "en") return text;
    const dotted = text.replace(YEAR_DOT, "$1");
    return lang === "es" ? contract(dotted) : lang === "el" ? greekFirstOfMonth(greekArticles(dotted)) : dotted;
  }

  /**
   * The text of `key` cut at its placeholders, each filled with its value as given: for a page that
   * marks part of a sentence up ("Follow <b>@EFHoops</b> on X"). Empty pieces are left out.
   */
  function parts<K extends TextKey, V>(key: K, ...args: TextArgs<K, V | TextValue>): (string | V)[] {
    const params = args[0] as Record<string, unknown> | undefined;
    const pieces = pick(key, params).split(HOLE);
    // split() with a capture group puts each placeholder's name at the odd places.
    const filled = pieces.flatMap((piece, i) => (i % 2 === 1 ? [value(key, params, piece) as string | V] : piece === "" ? [] : [piece]));
    if (lang === "en") return filled;
    return filled.map((item, i) => {
      const next = filled.slice(i + 1).find((later) => later !== "");
      return typeof item === "string" && typeof next === "string" && PUNCTUATION_START.test(next) ? (item.replace(YEAR_DOT_END, "$1") as string | V) : item;
    });
  }

  return { t, parts };
}

/** Every finished language's text list. */
export const TEXT_LISTS: Record<SiteLang, TextList> = { en: EN, es: ES, sr: SR, el: EL };

const built = makeText(SITE_LANG, TEXT_LISTS[SITE_LANG]);

/** The text of `key` in this build's language, its placeholders filled. */
export const t = built.t;
/** The text of `key` in this build's language cut at its placeholders, for marking part of it up. */
export const textParts = built.parts;
