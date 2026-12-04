// Which /round/<n>/ page the build makes. Imported by a build script, which Node runs directly, so
// this module imports only Node built-ins and packages.
import { rmSync } from "node:fs";
import path from "node:path";
import { readSiteData, siteDataDir } from "./site-data.ts";

/**
 * Next's static export refuses a dynamic route that makes no page, so with no preview round the
 * route makes this one, which shows the not-found page and which the last build step deletes.
 */
export const NO_ROUND_PARAM = "none";

/** The /round/<n>/ page to make: the preview round, or the placeholder when none is scheduled. */
export function roundParams(dataDir: string = siteDataDir()): { n: string }[] {
  const { round } = readSiteData(dataDir).roundPreview;
  return [{ n: round === null ? NO_ROUND_PARAM : String(round) }];
}

/** With no preview round, deletes the round/ folder of the built site; says whether it did. */
export function dropUnscheduledRound(dataDir: string, outDir: string): boolean {
  if (readSiteData(dataDir).roundPreview.round !== null) return false;
  rmSync(path.join(outDir, "round"), { recursive: true, force: true });
  return true;
}
