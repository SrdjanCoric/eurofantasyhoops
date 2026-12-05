// Packs the member files into the function that serves them (functions/api/locked/[[path]].ts): the
// build writes them into .locked-data/index.js, which the function imports, so Cloudflare's tool
// bundles them into the function on upload. They are never written to out/. Imported by the build
// script, which Node runs directly, so this module imports only Node built-ins and the modules next to it.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { accessLevelsFile, readAccessLevels } from "./access-levels.ts";
import type { Packed } from "./locked-function.ts";

/**
 * Cloudflare's limit on one function, the same on the free plan: 64 MiB, uncompressed ("Worker size",
 * developers.cloudflare.com/workers/platform/limits/, page dated 2026-11-25; there is no compressed limit).
 */
export const FUNCTION_SIZE_LIMIT = 64 * 1024 * 1024;
export const WARN_SHARE = 0.8;

/** The folder, inside the folder that holds functions/, where the packed files are written. */
export const LOCKED_DATA = ".locked-data";

/** Every file under `dataDir`/member/, by its path under member/, byte for byte, with the blocks of access-levels.json. */
export function packMemberFiles(dataDir: string, settingsFile: string = accessLevelsFile()): Packed {
  const root = path.join(dataDir, "member");
  const files: Record<string, string> = {};
  const walk = (dir: string, prefix: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full, `${prefix}${name}/`);
      else files[`${prefix}${name}`] = readFileSync(full, "utf8");
    }
  };
  if (existsSync(root)) walk(root, "");
  const blocks = Object.fromEntries(Object.entries(readAccessLevels(settingsFile).blocks).map(([id, b]) => [id, { level: b.level, files: b.files }]));
  return { files, blocks };
}

/** The source of .locked-data/index.js: the packed files and blocks as two exported objects. */
export function lockedDataModule(packed: Packed): string {
  return `// Written by pnpm build (scripts/pack-locked-data.ts). Never commit, never copy into out/.\nexport const files = ${JSON.stringify(packed.files)};\nexport const blocks = ${JSON.stringify(packed.blocks)};\n`;
}

const MIB = 1024 * 1024;
const mib = (bytes: number) => `${(bytes / MIB).toFixed(2)} MiB`;

/** A failure when `bytes` is over `limit`, a warning from 80% of it, otherwise nothing. */
export function sizeVerdict(bytes: number, limit: number = FUNCTION_SIZE_LIMIT): { fail: string | null; warn: string | null } {
  const what = `The packed function is ${mib(bytes)} (${bytes} bytes)`;
  if (bytes > limit) return { fail: `${what}, over Cloudflare's limit of ${mib(limit)} for one function.`, warn: null };
  if (bytes >= limit * WARN_SHARE) return { fail: null, warn: `${what}, ${Math.round((bytes / limit) * 100)}% of Cloudflare's limit of ${mib(limit)} for one function.` };
  return { fail: null, warn: null };
}

/** Bundles functions/ under `root` as Cloudflare's tool does on upload and returns the bundle's size in bytes. */
export function bundledSize(root: string): number {
  const out = mkdtempSync(path.join(tmpdir(), "efh-function-"));
  try {
    const file = path.join(out, "worker.js");
    const wrangler = path.resolve("node_modules", ".bin", "wrangler");
    const run = spawnSync(wrangler, ["pages", "functions", "build", "--outfile", file], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    });
    if (run.status !== 0) throw new Error(`Bundling the function failed:\n${run.stderr || run.stdout}`);
    return statSync(file).size;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/**
 * Writes the member files of `dataDir` into `root`/.locked-data/ (replacing what an earlier build
 * left), bundles the function and checks its size. `root` is the folder holding functions/: web/.
 */
export function packLockedData(dataDir: string, root: string, limit: number = FUNCTION_SIZE_LIMIT): { files: number; bytes: number; fail: string | null; warn: string | null } {
  const packed = packMemberFiles(dataDir);
  const dir = path.join(root, LOCKED_DATA);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "index.js"), lockedDataModule(packed));
  const bytes = bundledSize(root);
  return { files: Object.keys(packed.files).length, bytes, ...sizeVerdict(bytes, limit) };
}
