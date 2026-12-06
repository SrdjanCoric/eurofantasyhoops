// Build step after the pages are built: publish the export's news.json at out/data/news.json.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { publishNews } from "../lib/news.ts";
import { siteDataDir } from "../lib/site-data.ts";

publishNews(siteDataDir(), path.resolve(process.argv[2] ?? "out"));
