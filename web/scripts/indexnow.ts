// `pnpm indexnow <file>`, run by the deploy after a successful upload: sends IndexNow the pages of
// out/ that changed since the live site's earlier fingerprint list, saved in <file> before the upload
// (a missing file means every page counts as changed). Exits 1 when IndexNow refused the request.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { submitChangedPages } from "../lib/indexnow.ts";

const previous = process.argv[2];
const text = previous && existsSync(previous) ? readFileSync(previous, "utf8") : null;
const { ok, message } = await submitChangedPages(path.resolve("out"), text, fetch);
process.stdout.write(`${message}\n`);
if (!ok) process.exit(1);
