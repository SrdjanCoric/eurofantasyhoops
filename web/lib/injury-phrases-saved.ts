// Injury wording the scheduled build had translated and approved (`elfantasy translate-phrases`):
// the site data's injury-phrases.json, which next.config.ts hands to every page, browser code
// included, as INJURY_PHRASES_SAVED. Imported by browser code, so it imports only types.
import type { Lang } from "./language.ts";

/** One phrase of injury-phrases.json: its key as `phraseKey` writes it, and each approved version. */
export type SavedPhrase = { key: string; es: string | null; sr: string | null; el: string | null };
export type InjuryPhrasesData = { phrases: SavedPhrase[] };

/** Each language's approved versions by phrase key, from injury-phrases.json's text; none when empty. */
export function savedPhraseLists(text: string | undefined): Partial<Record<Lang, Readonly<Record<string, string>>>> {
  if (!text) return {};
  const { phrases } = JSON.parse(text) as InjuryPhrasesData;
  const lists: Partial<Record<Lang, Record<string, string>>> = {};
  for (const phrase of phrases) {
    for (const lang of ["es", "sr", "el"] as const) {
      const version = phrase[lang];
      if (version !== null) (lists[lang] ??= {})[phrase.key] = version;
    }
  }
  return lists;
}
