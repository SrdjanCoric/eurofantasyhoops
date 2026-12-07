// Build step after the English `next build`: build every other finished language with Next under its
// own prefix and move it into out/<lang>/, so the steps after this one (images, news, sitemap
// fingerprints, check:html) see the whole site.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { moveLanguageBuild, publicNames } from "../lib/language-build.ts";
import { SITE_LANGS } from "../lib/language.ts";

const web = path.resolve(import.meta.dirname, "..");
for (const lang of SITE_LANGS) {
  if (lang === "en") continue;
  execFileSync("pnpm", ["exec", "next", "build"], { cwd: web, stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_SITE_LANG: lang } });
  moveLanguageBuild(path.join(web, `out-${lang}`), path.join(web, "out"), lang, publicNames(path.join(web, "public")));
}
