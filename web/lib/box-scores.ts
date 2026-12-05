// Reads a final game's box-scores/<game id>.json at build time. Kept apart from lib/match-page so the
// client components that import that module's helpers never pull in the file system.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { siteDataDir, type BoxScoreFile } from "@/lib/site-data";

/** box-scores/<id>.json, or null when the data has no such file (a game that is not final). The
 * build's data check has already checked it against its schema. */
export function readBoxScore(id: string, dataDir: string = siteDataDir()): BoxScoreFile | null {
  const file = path.join(dataDir, "box-scores", `${id}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as BoxScoreFile) : null;
}
