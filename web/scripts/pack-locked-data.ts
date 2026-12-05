// Second step of `pnpm build`, after the data check: packs the export's member files into the
// function that serves them (.locked-data/ next to functions/), never into out/. Fails, naming the
// size, when the bundled function is over Cloudflare's limit for one function, and warns from 80% of it.
import path from "node:path";
import { packLockedData } from "../lib/locked-package.ts";
import { siteDataDir } from "../lib/site-data.ts";

const result = packLockedData(siteDataDir(), path.resolve("."));
if (result.fail) {
  process.stderr.write(`${result.fail}\n`);
  process.exit(1);
}
if (result.warn) process.stderr.write(`Warning: ${result.warn}\n`);
process.stdout.write(`Packed ${result.files} member files into the function (${result.bytes} bytes).\n`);
