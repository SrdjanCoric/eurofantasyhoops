// The sources' own injury wording ("Knee discomfort", "Left ankle sprain") in Serbian, reviewed by
// hand, and the lookup every language uses (Spanish and Greek keep their lists in lib/injury-phrases-es
// and lib/injury-phrases-el). Every
// phrase a Serbian page showed as the source wrote it is here. A phrase no list has takes the version
// the scheduled build had translated and approved (lib/injury-phrases-saved), else shows as written.
// Keys are the English phrase as `phraseKey` writes it (lower case, single spaces,
// no full stop); values are lower case, and the caller capitalises one that starts a sentence.
// Latin script, ekavian; left/right are levo/desno.
import { INJURY_PHRASES_EL } from "./injury-phrases-el.ts";
import { INJURY_PHRASES_ES } from "./injury-phrases-es.ts";
import { savedPhraseLists } from "./injury-phrases-saved.ts";
import type { Lang } from "./language.ts";

export const INJURY_PHRASES_SR: Readonly<Record<string, string>> = {
  "achilles injury": "povreda Ahilove tetive",
  "ankle injury": "povreda skočnog zgloba",
  "calf strain": "istegnuće lista",
  "elbow injury": "povreda lakta",
  "groin injury": "povreda prepona",
  "hamstring injury": "povreda zadnje lože",
  "knee discomfort": "tegobe sa kolenom",
  "knee injury": "povreda kolena",
  "left ankle sprain": "uganuće levog skočnog zgloba",
  "left hand injury": "povreda leve šake",
  "left shoulder contusion": "kontuzija levog ramena",
  "left thigh injury": "povreda leve butine",
  "little finger fracture": "prelom malog prsta",
  "minor calf tear": "manja ruptura mišića lista",
  "neck injury": "povreda vrata",
  "psoas injury": "povreda psoasa",
  "rib injury": "povreda rebra",
  "right thigh tendon tear": "ruptura tetive desne butine",
  "thigh injury": "povreda butine",
};

/** A phrase as the list keys it: lower case, spaces collapsed, no full stop at the end. */
export const phraseKey = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.$/, "");

/** Each translated language's reviewed phrase list. */
const PHRASES: Partial<Record<Lang, Readonly<Record<string, string>>>> = { es: INJURY_PHRASES_ES, sr: INJURY_PHRASES_SR, el: INJURY_PHRASES_EL };

/** The versions the scheduled build approved; Next writes the variable into the pages at build time. */
const SAVED = savedPhraseLists(process.env.INJURY_PHRASES_SAVED);

/**
 * The phrase in the page's language: the reviewed list's (lower case), else the build's approved
 * version; null when English or when neither has it.
 */
export function translatedPhrase(text: string, lang: Lang): string | null {
  const key = phraseKey(text);
  return PHRASES[lang]?.[key] ?? SAVED[lang]?.[key] ?? null;
}

/** "povreda kolena" → "Povreda kolena": a phrase that starts a sentence. */
export const sentenceStart = (text: string) => text.charAt(0).toLocaleUpperCase("sr-Latn") + text.slice(1);
