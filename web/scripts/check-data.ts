// First step of `pnpm build`: stop before Next.js writes any page when a data file fails its schema
// or EFH_IMAGES holds a value other than on or off.
import { imagesEnabled, ImagesSettingError } from "../lib/images.ts";
import { checkSiteData, siteDataDir } from "../lib/site-data.ts";

try {
  imagesEnabled();
} catch (error) {
  if (!(error instanceof ImagesSettingError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}

const dir = siteDataDir();
const problems = checkSiteData(dir);
if (problems.length > 0) {
  process.stderr.write(`Site data in ${dir} failed the check:\n${problems.map((p) => `  ${p}\n`).join("")}`);
  process.exit(1);
}
