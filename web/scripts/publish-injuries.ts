// Build step after the pages are built: publish the export's injuries.json at out/data/injuries.json.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { publishInjuries } from "../lib/news.ts";
import { siteDataDir } from "../lib/site-data.ts";

publishInjuries(siteDataDir(), path.resolve(process.argv[2] ?? "out"));
