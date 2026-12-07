// Build step after the pages are built: publish the export's status.json at out/status.json.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { publishStatus } from "../lib/status-file.ts";
import { siteDataDir } from "../lib/site-data.ts";

publishStatus(siteDataDir(), path.resolve(process.argv[2] ?? "out"));
