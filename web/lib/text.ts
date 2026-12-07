// Reading the text lists: `t("status.untilRound", { round: 16 })` is "Until round 16". Placeholders
// are filled by name, so a language can order the words its own way; an entry with plural forms is
// chosen by its `count` with the language's own plural rules. The site is English only for now, so
// `t` reads the English list; `makeText` reads any language's list. Plain functions: the build
// scripts that write page titles and descriptions run this under Node too.
import { LOCALE, type Lang } from "./format-language.ts";
import { EN } from "./text-en.ts";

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
    return pick(key, params).replace(HOLE, (_, name: string) => String(value(key, params, name)));
  }

  /**
   * The text of `key` cut at its placeholders, each filled with its value as given: for a page that
   * marks part of a sentence up ("Follow <b>@EFHoops</b> on X"). Empty pieces are left out.
   */
  function parts<K extends TextKey, V>(key: K, ...args: TextArgs<K, V | TextValue>): (string | V)[] {
    const params = args[0] as Record<string, unknown> | undefined;
    const pieces = pick(key, params).split(HOLE);
    // split() with a capture group puts each placeholder's name at the odd places.
    return pieces.flatMap((piece, i) => (i % 2 === 1 ? [value(key, params, piece) as string | V] : piece === "" ? [] : [piece]));
  }

  return { t, parts };
}

const english = makeText("en", EN);

/** The English text of `key`, its placeholders filled. */
export const t = english.t;
/** The English text of `key` cut at its placeholders, for marking part of it up. */
export const textParts = english.parts;
