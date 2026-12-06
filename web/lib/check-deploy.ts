// The last look at a finished build before the deploy uploads it (`pnpm check:deploy`). Each rule
// catches a build that must not replace the live site. Imported by the check script, which Node
// runs directly, so this module imports only Node built-ins and the modules next to it.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { memberFilesInOutput } from "./locked-output.ts";
import { LOCKED_DATA } from "./locked-package.ts";

/** Files of a complete build; one missing means the build stopped half-way. */
export const REQUIRED_FILES = ["index.html", "404.html", "sitemap.xml", "robots.txt", "privacy/index.html", "about/index.html"];

/** Safety nets well under the real numbers (about 300 players, 20 clubs): fewer means empty data. */
export const MIN_PAGES = { player: 100, club: 20, match: 1 } as const;

/** Member files the function must serve, or the member blocks would be dead. */
export const PACKED_FILES = ["projections.json", "compare.json", "prices.json"];

/** What the sign-in card shows when the build had no Supabase settings (components/LoginCard.tsx). */
export const SIGN_IN_UNSET = "Sign-in is not set up on this build.";

function htmlFiles(dir: string, prefix = ""): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return htmlFiles(full, `${prefix}${name}/`);
      return name.endsWith(".html") ? [`${prefix}${name}`] : [];
    });
}

function pageCount(outDir: string, folder: string): number {
  const dir = path.join(outDir, folder);
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).filter((name) => existsSync(path.join(dir, name, "index.html"))).length;
}

/** The names of the files packed into the function, or null when the build wrote no packed module. */
function packedNames(root: string): string[] | null {
  const file = path.join(root, LOCKED_DATA, "index.js");
  if (!existsSync(file)) return null;
  // lockedDataModule (lib/locked-package.ts) writes the files object as one JSON line.
  const line = /^export const files = (.*);$/m.exec(readFileSync(file, "utf8"));
  return line ? Object.keys(JSON.parse(line[1]) as Record<string, string>) : [];
}

/**
 * The problems of the build in `outDir`, made from the export in `dataDir`, with the packed
 * function under `root` (the folder holding functions/). One line per problem; empty means upload.
 */
export function checkDeploy(outDir: string, dataDir: string, root: string): string[] {
  const problems = REQUIRED_FILES.filter((rel) => !existsSync(path.join(outDir, rel))).map((rel) => `${rel}: missing`);
  for (const [folder, least] of Object.entries(MIN_PAGES)) {
    const count = pageCount(outDir, folder);
    if (count < least) problems.push(`${folder}/: ${count} pages, at least ${least} expected`);
  }
  problems.push(...memberFilesInOutput(outDir, dataDir));
  const packed = packedNames(root);
  if (packed === null) problems.push(`${LOCKED_DATA}/index.js: missing, so the function would serve no member file`);
  else problems.push(...PACKED_FILES.filter((name) => !packed.includes(name)).map((name) => `${LOCKED_DATA}/index.js: does not pack ${name}`));
  if (existsSync(outDir)) {
    for (const rel of htmlFiles(outDir)) {
      if (readFileSync(path.join(outDir, rel), "utf8").includes(SIGN_IN_UNSET)) {
        problems.push(`${rel}: says sign-in is not set up, so the Supabase settings were not passed to the build`);
      }
    }
  }
  return problems;
}
