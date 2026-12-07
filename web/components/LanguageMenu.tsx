"use client";

import { usePathname } from "next/navigation";
import { LANG_NAMES, localPath, SITE_LANG, SITE_LANGS } from "@/lib/language";
import { AS_WRITTEN, t } from "@/lib/text";

/** "/player/x" or "/player/x/" as the site writes its paths, with the closing slash. */
const withSlash = (path: string) => (path.endsWith("/") ? path : `${path}/`);

/**
 * The header's language menu: English and every other finished language, each opening this same
 * page in that language. Every page is built in every finished language, so the same path always
 * exists; the not-found page (`home`) links each language's dashboard instead. A plain link: no
 * redirect, and nothing is saved in the browser. The path comes without the language prefix: Next
 * strips the build's own prefix (its basePath) from usePathname.
 */
export default function LanguageMenu({ home = false }: { home?: boolean }) {
  const pathname = usePathname();
  const path = home ? "/" : withSlash(pathname ?? "/");
  return (
    <details className="langmenu">
      <summary aria-label={t("lang.menu")}>
        <span {...{ [AS_WRITTEN]: "" }}>{SITE_LANG.toUpperCase()}</span>
      </summary>
      <ul>
        {SITE_LANGS.map((lang) => (
          <li key={lang}>
            <a href={localPath(path, lang)} hrefLang={lang} lang={lang} aria-current={lang === SITE_LANG ? "true" : undefined} {...{ [AS_WRITTEN]: "" }}>
              {LANG_NAMES[lang]}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
