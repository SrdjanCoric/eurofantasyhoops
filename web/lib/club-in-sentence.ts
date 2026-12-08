// A club's name inside a sentence. Spain's press writes a club with its article: "contra el Real
// Madrid", "en la pista del Barcelona", "la Virtus". The article is "el" unless the club is listed
// here; lib/text.ts turns Spanish "de el" and "a el" into "del" and "al" when it fills a text. Greek
// writes the article in the text list, in the feminine ("εναντίον της {club}", "η ομάδα" understood),
// and lib/text.ts makes it masculine for the clubs Greek names in the masculine (`greekArticles`).
// Other languages write the name alone. Imported by modules the build scripts run under Node, so it
// imports only Node-safe modules.
import { LOCALE, SITE_LANG, type Lang } from "./language.ts";

/**
 * The clubs Spanish names with "la", by the first word of the name the site shows ("Virtus" and
 * "Virtus Bologna"); every other club takes "el".
 */
const SPANISH_ARTICLE: Record<string, "la"> = { Virtus: "la" };

/**
 * `name` as a sentence uses it: "el Real Madrid", "la Virtus" in Spanish, "El Real Madrid" at the
 * `start` of a sentence; the name alone in every other language.
 */
export function clubInSentence(name: string, start = false, lang: Lang = SITE_LANG): string {
  if (lang !== "es") return name;
  const article = SPANISH_ARTICLE[name.split(" ")[0]] ?? "el";
  return `${start ? article.charAt(0).toLocaleUpperCase(LOCALE[lang]) + article.slice(1) : article} ${name}`;
}

/**
 * The clubs Greek names in the masculine ("ο Ολυμπιακός", "ο Παναθηναϊκός", "ο Ερυθρός Αστέρας"), by
 * the first word of the name the site shows; Greek names every other club in the feminine.
 */
const GREEK_MASCULINE = ["Olympiacos", "Panathinaikos", "Crvena"];

/** Each feminine article the Greek list writes before a club, and its masculine form. */
const MASCULINE: Record<string, string> = { η: "ο", Η: "Ο", της: "του", Της: "Του", την: "τον", Την: "Τον", τη: "τον", Τη: "Τον", στην: "στον", Στην: "Στον", στη: "στον", Στη: "Στον" };

const FEMININE_BEFORE_MASCULINE = new RegExp(`(?<!\\p{L})(${Object.keys(MASCULINE).join("|")}) (?=(?:${GREEK_MASCULINE.join("|")})(?!\\p{L}))`, "gu");

/** A filled Greek text with the article before a masculine club made masculine: "εναντίον της Olympiacos" → "εναντίον του Olympiacos". */
export const greekArticles = (text: string) => text.replace(FEMININE_BEFORE_MASCULINE, (_, article: string) => `${MASCULINE[article]} `);
