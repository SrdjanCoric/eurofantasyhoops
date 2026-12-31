// Which /round/<n>/ pages the build makes, and the links between them. Imported by a build script,
// which Node runs directly, so this module imports only Node built-ins, packages and Node-safe modules.
import { rmSync } from "node:fs";
import path from "node:path";
import { readSiteData, siteDataDir, type SiteData } from "./site-data.ts";
import { futureRounds } from "./future-rounds.ts";
import { localPath, SITE_LANGS } from "./language.ts";

/**
 * Next's static export refuses a dynamic route that makes no page, so with no finished round and no
 * preview round the route makes this one, which shows the not-found page and which the last build
 * step deletes.
 */
export const NO_ROUND_PARAM = "none";

/**
 * The rounds with a past round page: every round in round-pages.json (the finished rounds), except
 * the preview round, which keeps its preview and canonical address.
 */
export function pastRounds(data: SiteData): number[] {
  const preview = data.roundPreview.round;
  return data.roundPages.rounds.map((r) => r.round).filter((n) => n !== preview);
}

/** The /round/<n>/ pages to make: the past rounds, the preview round and every later one, or the placeholder when there are none. */
export function roundParams(dataDir: string = siteDataDir()): { n: string }[] {
  const data = readSiteData(dataDir);
  const { round } = data.roundPreview;
  const rounds = [...pastRounds(data), ...(round === null ? [] : [round]), ...futureRounds(data)];
  return rounds.length === 0 ? [{ n: NO_ROUND_PARAM }] : rounds.map((n) => ({ n: String(n) }));
}

/** When the route made only the placeholder, deletes the round/ folder of the built site; says whether it did. */
export function dropUnscheduledRound(dataDir: string, outDir: string): boolean {
  if (roundParams(dataDir)[0]?.n !== NO_ROUND_PARAM) return false;
  for (const lang of SITE_LANGS) rmSync(path.join(outDir, localPath("/round", lang)), { recursive: true, force: true });
  return true;
}

export type RoundLink = { round: number; href: string };
export type RoundNav = { prev: RoundLink | null; next: RoundLink | null };

const link = (round: number): RoundLink => ({ round, href: localPath(`/round/${round}/`) });

/**
 * The links on round `round`'s page. A past round links back to the round before when it has a page,
 * and forward when the next one has a page. The preview links back to the last past round and
 * forward to the round after it; a later round links to the rounds on either side.
 */
export function roundNav(data: SiteData, round: number | null): RoundNav {
  const past = pastRounds(data);
  const preview = data.roundPreview.round;
  const future = futureRounds(data);
  if (round === null || round === preview) {
    const last = past.length === 0 ? null : Math.max(...past);
    return { prev: last === null ? null : link(last), next: future.length === 0 ? null : link(future[0]) };
  }
  if (future.includes(round)) {
    const before = [preview!, ...future.filter((n) => n < round)].at(-1)!;
    const after = future.find((n) => n > round);
    return { prev: link(before), next: after === undefined ? null : link(after) };
  }
  const has = (n: number) => past.includes(n) || n === preview;
  return { prev: past.includes(round - 1) ? link(round - 1) : null, next: has(round + 1) ? link(round + 1) : null };
}
