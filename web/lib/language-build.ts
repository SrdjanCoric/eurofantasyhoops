// Building the site once per finished language: after the English build has written out/, each
// other language is built by Next into out-<lang>/ (next.config.ts) and moved to out/<lang>/. Only
// the language's own pages and their scripts move: the files the English build already serves for
// the whole site stay single. Imported by a build script that Node runs directly, so it imports only
// Node built-ins and Node-safe modules.
import { existsSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import type { Lang } from "./language.ts";

/**
 * Files and folders at the top of a language build that the English build serves for every language:
 * the owner's tools (/admin/ is never built in another language), the sitemap, robots.txt, the
 * English RSS feed and the file for AI search. The public/ folder's files are added by the caller.
 */
export const SITE_WIDE = ["admin", "sitemap.xml", "robots.txt", "news.xml", "llms.txt"];

/** Moves the language build in `languageOut` to `<outDir>/<lang>/`, leaving out the site-wide files and `publicFiles`. */
export function moveLanguageBuild(languageOut: string, outDir: string, lang: Lang, publicFiles: readonly string[]): void {
  if (lang === "en") throw new Error("English is built to the plain address, not moved");
  for (const name of [...SITE_WIDE, ...publicFiles]) rmSync(path.join(languageOut, name), { recursive: true, force: true });
  const target = path.join(outDir, lang);
  if (existsSync(target)) throw new Error(`${target} already exists: the English build must not write it`);
  renameSync(languageOut, target);
}

/** The names at the top of the public/ folder, which Next copies into every build. */
export const publicNames = (publicDir: string) => (existsSync(publicDir) ? readdirSync(publicDir) : []);
