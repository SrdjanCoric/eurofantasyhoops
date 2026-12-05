// The export's member/ files, read at build time. Accounts are switched off, so every number that was
// locked behind a free account is open to everyone: the pages draw these files into the built HTML
// instead of fetching them in the browser from the locked-data function. readSiteData checks them
// against their schemas with the rest of the export; a route reads one only after calling it.
// Server only: pages hand the browser the numbers they make from these files, never the files.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PlayerMemberFiles } from "./player-page";
import { siteDataDir, type OnOffFile, type ShotsFile } from "./site-data";

/** `file` (its path under member/, "compare.json") from the export in `dataDir`; null when the export has no such file. */
export function readMemberFile<T>(file: string, dataDir: string = siteDataDir()): T | null {
  const full = path.join(dataDir, "member", file);
  return existsSync(full) ? (JSON.parse(readFileSync(full, "utf8")) as T) : null;
}

/** One player's member/shots/<slug>.json and member/onoff/<slug>.json, each null when the export has none for him. */
export function readPlayerMemberFiles(slug: string, dataDir: string = siteDataDir()): PlayerMemberFiles {
  return {
    shots: readMemberFile<ShotsFile>(`shots/${slug}.json`, dataDir),
    onoff: readMemberFile<OnOffFile>(`onoff/${slug}.json`, dataDir),
  };
}
