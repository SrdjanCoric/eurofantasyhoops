import type { NextConfig } from "next";
import { langPrefix, SITE_LANG } from "./lib/language.ts";
import { savedPhrasesText } from "./lib/site-data.ts";

/**
 * English builds to out/ at the plain address. Another language (NEXT_PUBLIC_SITE_LANG) builds to
 * out-<lang>/ under its own prefix, which scripts/build-languages.ts then moves to out/<lang>/; the
 * English build of the same code has already type-checked it.
 */
const language: NextConfig =
  SITE_LANG === "en" ? {} : { basePath: langPrefix(SITE_LANG), distDir: `out-${SITE_LANG}`, typescript: { ignoreBuildErrors: true } };

const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  ...language,
  // The injury wording the scheduled build translated (lib/injury-phrases-saved), written into the
  // pages and the browser code alike.
  env: { INJURY_PHRASES_SAVED: savedPhrasesText() },
  // The site pages and the admin pages have root layouts of their own, so the 404 page is
  // app/global-not-found.tsx, which wraps itself in the site layout.
  experimental: { globalNotFound: true },
};

export default config;
