// Checks a built site for member files: the locked blocks' numbers live only under the export's
// member/ folder and must never be served as public files. Imported by the build's last check
// script, which Node runs directly, so this module imports only Node built-ins.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Every file under `dir`, as paths relative to it with forward slashes, in name order. */
function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const walk = (at: string, prefix: string): string[] =>
    readdirSync(at)
      .sort()
      .flatMap((name) => (statSync(path.join(at, name)).isDirectory() ? walk(path.join(at, name), `${prefix}${name}/`) : [`${prefix}${name}`]));
  return walk(dir, "");
}

/**
 * The files of the built site in `outDir` that are member files: any file in a folder named
 * "member", and any file with the same bytes as a file under `dataDir`/member/. One line per file,
 * naming it; an empty list means none.
 */
export function memberFilesInOutput(outDir: string, dataDir: string): string[] {
  const memberDir = path.join(dataDir, "member");
  const bySize = new Map<number, string[]>();
  for (const rel of filesUnder(memberDir)) {
    const size = statSync(path.join(memberDir, rel)).size;
    bySize.set(size, [...(bySize.get(size) ?? []), rel]);
  }
  return filesUnder(outDir).flatMap((rel) => {
    if (rel.split("/").slice(0, -1).includes("member")) return [`${rel}: is in a member folder`];
    const file = path.join(outDir, rel);
    const same = bySize.get(statSync(file).size) ?? [];
    if (same.length === 0) return [];
    const bytes = readFileSync(file);
    const copy = same.find((m) => bytes.equals(readFileSync(path.join(memberDir, m))));
    return copy ? [`${rel}: is a copy of member/${copy}`] : [];
  });
}
