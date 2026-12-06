// Last step of `pnpm build`: with no finished round and no preview round, delete the placeholder /round/<n>/ page.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { dropUnscheduledRound } from "../lib/round-pages.ts";
import { siteDataDir } from "../lib/site-data.ts";

dropUnscheduledRound(siteDataDir(), path.resolve(process.argv[2] ?? "out"));
