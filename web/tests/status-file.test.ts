import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STATUS_PATH, publishStatus } from "@/lib/status-file";

const SAMPLE = path.resolve("sample-data");
const SCRIPTS = path.resolve("scripts");

describe("publishing the status file", () => {
  it("is published at /status.json, the address the hourly check reads", () => {
    expect(STATUS_PATH).toBe("status.json");
  });

  it("copies the export's status.json into the site output byte for byte", () => {
    const data = mkdtempSync(path.join(tmpdir(), "efh-data-"));
    cpSync(SAMPLE, data, { recursive: true });
    const marked = readFileSync(path.join(data, "status.json"), "utf8").replace('"built_at"', '"built_at" ');
    writeFileSync(path.join(data, "status.json"), marked);
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));

    publishStatus(data, out);

    expect(readFileSync(path.join(out, "status.json"), "utf8")).toBe(marked);
  });

  it("is a build step that publishes the data folder's status.json into the given output folder", () => {
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    const result = spawnSync(process.execPath, [path.join(SCRIPTS, "publish-status.ts"), out], {
      encoding: "utf8",
      env: { ...process.env, SITE_DATA_DIR: SAMPLE } as NodeJS.ProcessEnv,
    });

    expect(result.status).toBe(0);
    expect(readFileSync(path.join(out, "status.json"), "utf8")).toBe(
      readFileSync(path.join(SAMPLE, "status.json"), "utf8"),
    );
  });

  it("runs as part of pnpm build, after the pages are built", () => {
    const build: string = JSON.parse(readFileSync("package.json", "utf8")).scripts.build;
    const steps = build.split(" && ");
    expect(steps).toContain("node scripts/publish-status.ts");
    expect(steps.indexOf("node scripts/publish-status.ts")).toBeGreaterThan(steps.indexOf("next build"));
    expect(existsSync(path.join(SCRIPTS, "publish-status.ts"))).toBe(true);
  });

  it("carries the four fields the hourly check reads in the sample data", () => {
    const status = JSON.parse(readFileSync(path.join(SAMPLE, "status.json"), "utf8"));
    expect(Object.keys(status).slice(-5, -1)).toEqual(["built_at", "injuries_updated_at", "games_with_stats", "price_round"]);
  });
});
