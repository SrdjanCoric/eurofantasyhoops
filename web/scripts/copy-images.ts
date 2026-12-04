// Last step of `pnpm build`: copy the photos and crests the data names into the site output.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { copyImages, ImagesSettingError } from "../lib/images.ts";
import { siteDataDir } from "../lib/site-data.ts";

const out = path.resolve(process.argv[2] ?? "out");
try {
  copyImages(siteDataDir(), out);
} catch (error) {
  if (!(error instanceof ImagesSettingError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}
