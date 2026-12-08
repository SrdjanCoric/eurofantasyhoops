// The language a build writes its pages in. The build runs Next once per finished language: English
// at the plain address, every other language under its own prefix (`/sr/player/<slug>/`) with the
// same path words. NEXT_PUBLIC_SITE_LANG names the language of the build (English when unset); Next
// writes it into the browser code too, so client components read the same value. Imported by modules
// the build scripts run under Node, so it imports nothing but types.

/** The site's languages: English, Spanish (Spain), Serbian (Latin script), Greek. */
export const LANGS = ["en", "es", "sr", "el"] as const;
export type Lang = (typeof LANGS)[number];

/** The locale each language formats with. Serbian is pinned to Latin script: never Cyrillic. */
export const LOCALE: Record<Lang, string> = { en: "en-GB", es: "es-ES", sr: "sr-Latn-RS", el: "el-GR" };

/** The languages built so far, English first: the language menu lists these and only these. */
export const SITE_LANGS = ["en", "es", "sr", "el"] as const satisfies readonly Lang[];
export type SiteLang = (typeof SITE_LANGS)[number];

/** Each finished language's name in its own words, as the language menu shows it. */
export const LANG_NAMES: Record<SiteLang, string> = { en: "English", es: "Español", sr: "Srpski", el: "Ελληνικά" };

function readLang(value: string | undefined): SiteLang {
  if (value === undefined || value === "") return "en";
  if ((SITE_LANGS as readonly string[]).includes(value)) return value as SiteLang;
  throw new Error(`NEXT_PUBLIC_SITE_LANG is "${value}", not one of ${SITE_LANGS.join(", ")}`);
}

/** The language this build writes. */
export const SITE_LANG: SiteLang = readLang(process.env.NEXT_PUBLIC_SITE_LANG);

/** The address prefix of `lang`'s pages: "" for English, "/sr" for Serbian. */
export const langPrefix = (lang: Lang) => (lang === "en" ? "" : `/${lang}`);

/** A site path ("/injuries/") as `lang`'s pages link to it ("/sr/injuries/"); by default this build's language. */
export const localPath = (path: string, lang: Lang = SITE_LANG) => `${langPrefix(lang)}${path}`;

/** A source link as the data writes it: a site path ("/match/E2026-1/") gets this page's language, an outside address stays. */
export const sourceHref = (url: string, lang: Lang = SITE_LANG) => (url.startsWith("/") ? localPath(url, lang) : url);
