// `pnpm check:deploy`, run by the deploy workflow after the build and before the upload: fails when
// the build must not replace the live site. Reads the output folder (out/ unless a folder is given
// as the one argument), the packed function in the folder above it, and the export in SITE_DATA_DIR.
import path from "node:path";
import { checkDeploy } from "../lib/check-deploy.ts";
import { siteDataDir } from "../lib/site-data.ts";

const out = path.resolve(process.argv[2] ?? "out");
const problems = checkDeploy(out, siteDataDir(), path.dirname(out));
if (problems.length > 0) {
  process.stderr.write(`check:deploy found ${problems.length} problems in ${out}:\n${problems.map((p) => `  ${p}\n`).join("")}`);
  process.exit(1);
}
process.stdout.write(`check:deploy: ${out} is ready to upload.\n`);
