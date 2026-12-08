// Build step after the pages are built: publish the export's latest-video.json at out/data/latest-video.json.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { publishLatestVideo } from "../lib/latest-video.ts";
import { siteDataDir } from "../lib/site-data.ts";

publishLatestVideo(siteDataDir(), path.resolve(process.argv[2] ?? "out"));
