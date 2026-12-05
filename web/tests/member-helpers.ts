// The member files the locked blocks draw from. The site never reads them at build time; the tests
// read them here to hand a block its data, as the browser will once a visitor may see it.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { LockProps } from "@/components/LockedBlock";
import type { BlockId } from "@/lib/access";
import { blockAccess } from "@/lib/access-levels";
import type { PlayerMemberFiles } from "@/lib/player-page";
import type { CompareData, GameProjectionsData, PricesData, ProjectionsData, RoundPicksData } from "@/lib/site-data";

/** The single files under member/, by what the pages call them. */
export type MemberData = {
  compare: CompareData;
  projections: ProjectionsData;
  gameProjections: GameProjectionsData;
  prices: PricesData;
  roundPicks: RoundPicksData;
};

const read = (dir: string, ...parts: string[]) => JSON.parse(readFileSync(path.join(dir, "member", ...parts), "utf8"));

export function readMemberData(dir: string): MemberData {
  return {
    compare: read(dir, "compare.json"),
    projections: read(dir, "projections.json"),
    gameProjections: read(dir, "game-projections.json"),
    prices: read(dir, "prices.json"),
    roundPicks: read(dir, "round-picks.json"),
  };
}

/** One player's member/shots/<slug>.json and member/onoff/<slug>.json. */
export function readPlayerMemberFiles(dir: string, slug: string): PlayerMemberFiles {
  return { shots: read(dir, "shots", `${slug}.json`), onoff: read(dir, "onoff", `${slug}.json`) };
}

/** A block's lock as the built page draws it at `path`, from the committed access-levels.json. */
export const lockFor = (id: BlockId, path: string): LockProps => ({ access: blockAccess(id), path });

/** The player page's three locks as the built page at /player/<slug>/ draws them. */
export const playerLocks = (slug: string) => {
  const path = `/player/${slug}/`;
  return { shotMap: lockFor("shot-map", path), shotZones: lockFor("shot-zones", path), withWithout: lockFor("with-without", path) };
};
