// First step of `pnpm build`: stop before Next.js writes any page when a data file fails its schema.
import { checkSiteData, siteDataDir } from "../lib/site-data.ts";

const dir = siteDataDir();
const problems = checkSiteData(dir);
if (problems.length > 0) {
  process.stderr.write(`Site data in ${dir} failed the check:\n${problems.map((p) => `  ${p}\n`).join("")}`);
  process.exit(1);
}
