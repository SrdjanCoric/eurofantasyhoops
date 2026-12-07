// Build step after the pages are built: write each sitemap page's fingerprint to
// out/data/page-fingerprints.json, which the deploy's IndexNow step compares with the live site's.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { writePageFingerprints } from "../lib/indexnow.ts";

writePageFingerprints(path.resolve(process.argv[2] ?? "out"));
