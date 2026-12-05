// Last step of `pnpm build` (and `pnpm check:html`): fail when a built page breaks a search-engine rule.
// The output folder is out/ unless a folder is given as the one argument (the tests give one).
import path from "node:path";
import { checkHtml } from "../lib/check-html.ts";

const dir = path.resolve(process.argv[2] ?? "out");
const failures = checkHtml(dir);
if (failures.length > 0) {
  process.stderr.write(`check:html found ${failures.length} problems in ${dir}:\n${failures.map((f) => `  ${f.file}: ${f.rule}: ${f.problem}\n`).join("")}`);
  process.exit(1);
}
