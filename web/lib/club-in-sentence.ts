// A club's name inside a sentence. Spain's press writes a club with its article: "contra el Real
// Madrid", "en la pista del Barcelona", "la Virtus". The article is "el" unless the club is listed
// here; lib/text.ts turns Spanish "de el" and "a el" into "del" and "al" when it fills a text. Other
// languages write the name alone. Imported by modules the build scripts run under Node, so it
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
