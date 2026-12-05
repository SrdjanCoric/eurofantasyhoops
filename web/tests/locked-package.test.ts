import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { readAccessLevels } from "@/lib/access-levels";
import { FUNCTION_SIZE_LIMIT, lockedDataModule, packLockedData, packMemberFiles, sizeVerdict } from "@/lib/locked-package";

const SAMPLE = path.resolve("sample-data");
const WEB = path.resolve(".");

/** Every file under `dir`, relative to it, in name order. */
function filesUnder(dir: string, prefix = ""): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => (statSync(path.join(dir, name)).isDirectory() ? filesUnder(path.join(dir, name), `${prefix}${name}/`) : [`${prefix}${name}`]));
}

/** A folder laid out like web/ for the function alone: functions/ and the two modules it imports. */
function functionRoot(): string {
  const root = mkdtempSync(path.join(tmpdir(), "efh-root-"));
  cpSync(path.join(WEB, "functions"), path.join(root, "functions"), { recursive: true });
  mkdirSync(path.join(root, "lib"));
  for (const file of ["locked-function.ts", "access.ts"]) cpSync(path.join(WEB, "lib", file), path.join(root, "lib", file));
  return root;
}

describe("packing the member files", () => {
  it("takes every file under member/, by its path under member/, byte for byte, and the blocks of access-levels.json", () => {
    const packed = packMemberFiles(SAMPLE);
    const onDisk = filesUnder(path.join(SAMPLE, "member"));
    expect(Object.keys(packed.files).sort()).toEqual(onDisk);
    expect(onDisk.length).toBeGreaterThan(5);
    for (const file of onDisk) expect(packed.files[file]).toBe(readFileSync(path.join(SAMPLE, "member", file), "utf8"));
    expect(packed.blocks).toEqual(
      Object.fromEntries(Object.entries(readAccessLevels().blocks).map(([id, b]) => [id, { level: b.level, files: b.files }])),
    );
  });

  it("writes a module that gives back the same files and blocks", () => {
    const packed = packMemberFiles(SAMPLE);
    const dir = mkdtempSync(path.join(tmpdir(), "efh-module-"));
    const file = path.join(dir, "index.mjs");
    writeFileSync(file, lockedDataModule(packed));
    const script = `import { files, blocks } from ${JSON.stringify(pathToFileURL(file).href)}; process.stdout.write(JSON.stringify({ files, blocks }));`;
    const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    expect(run.status).toBe(0);
    const loaded = JSON.parse(run.stdout);
    expect(loaded.files).toEqual(packed.files);
    expect(loaded.blocks).toEqual(packed.blocks);
  });
});

describe("the build step that packs them into the function", () => {
  it("runs after the data check and before Next.js writes out/", () => {
    const build: string = JSON.parse(readFileSync(path.join(WEB, "package.json"), "utf8")).scripts.build;
    const steps = build.split("&&").map((s) => s.trim());
    expect(steps.slice(0, 3)).toEqual(["node scripts/check-data.ts", "node scripts/pack-locked-data.ts", "next build"]);
  });

  it("writes only .locked-data/index.js next to functions/, nothing under out/, and the bundled function holds every file", () => {
    const root = functionRoot();
    const before = filesUnder(root);
    const result = packLockedData(SAMPLE, root);
    const after = filesUnder(root).filter((f) => !f.startsWith(".wrangler/"));
    expect(after.filter((f) => !before.includes(f))).toEqual([".locked-data/index.js"]);
    expect(after.some((f) => f.startsWith("out/"))).toBe(false);
    expect(result.files).toBe(filesUnder(path.join(SAMPLE, "member")).length);
    const raw = filesUnder(path.join(SAMPLE, "member")).reduce((sum, f) => sum + statSync(path.join(SAMPLE, "member", f)).size, 0);
    expect(result.bytes).toBeGreaterThan(raw);
    expect(result.fail).toBeNull();
    expect(result.warn).toBeNull();
  }, 60000);

  it("fails, naming the size, when the bundled function is over the limit", () => {
    const result = packLockedData(SAMPLE, functionRoot(), 1024 * 1024);
    expect(result.fail).toBe(
      `The packed function is ${(result.bytes / 1024 / 1024).toFixed(2)} MiB (${result.bytes} bytes), over Cloudflare's limit of 1.00 MiB for one function.`,
    );
  }, 60000);

  it("replaces what an earlier build packed", () => {
    const root = functionRoot();
    packLockedData(SAMPLE, root);
    const small = mkdtempSync(path.join(tmpdir(), "efh-small-"));
    cpSync(SAMPLE, small, { recursive: true, filter: (src) => !src.includes(`${path.sep}shots${path.sep}`) && !src.includes(`${path.sep}onoff${path.sep}`) });
    packLockedData(small, root);
    expect(readFileSync(path.join(root, ".locked-data", "index.js"), "utf8")).not.toMatch(/"shots\//);
  }, 60000);
});

describe("the size check", () => {
  it("uses Cloudflare's limit for one function: 64 MiB uncompressed", () => {
    expect(FUNCTION_SIZE_LIMIT).toBe(64 * 1024 * 1024);
  });

  it("passes below 80%, warns from 80% and fails only above the limit", () => {
    const limit = 1000;
    expect(sizeVerdict(799, limit)).toEqual({ fail: null, warn: null });
    expect(sizeVerdict(800, limit).warn).toBe("The packed function is 0.00 MiB (800 bytes), 80% of Cloudflare's limit of 0.00 MiB for one function.");
    expect(sizeVerdict(1000, limit)).toEqual({ fail: null, warn: expect.stringContaining("100%") });
    expect(sizeVerdict(1001, limit).fail).toBe("The packed function is 0.00 MiB (1001 bytes), over Cloudflare's limit of 0.00 MiB for one function.");
  });

  it("names sizes in MiB with the exact byte count", () => {
    expect(sizeVerdict(60 * 1024 * 1024).warn).toBe("The packed function is 60.00 MiB (62914560 bytes), 94% of Cloudflare's limit of 64.00 MiB for one function.");
    expect(sizeVerdict(65 * 1024 * 1024).fail).toBe("The packed function is 65.00 MiB (68157440 bytes), over Cloudflare's limit of 64.00 MiB for one function.");
  });
});
