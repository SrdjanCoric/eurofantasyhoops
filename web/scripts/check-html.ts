// Last step of `pnpm build` (and `pnpm check:html`): fail when a built page breaks a search-engine
// rule, or when the built site holds a member file or a copy of one.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { checkHtml } from "../lib/check-html.ts";
import { memberFilesInOutput } from "../lib/locked-output.ts";
import { siteDataDir } from "../lib/site-data.ts";

const dir = path.resolve(process.argv[2] ?? "out");
const failures = await checkHtml(dir);
if (failures.length > 0) {
  process.stderr.write(`check:html found ${failures.length} problems in ${dir}:\n${failures.map((f) => `  ${f.file}: ${f.rule}: ${f.problem}\n`).join("")}`);
}
const members = memberFilesInOutput(dir, siteDataDir());
if (members.length > 0) {
  process.stderr.write(`The built site in ${dir} holds member files:\n${members.map((f) => `  ${f}\n`).join("")}`);
}
if (failures.length > 0 || members.length > 0) process.exit(1);
