import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INJURIES_PATH, NEWS_PATH, publishNews } from "@/lib/news";

const SAMPLE = path.resolve("sample-data");
const SCRIPTS = path.resolve("scripts");

describe("publishing the news feed", () => {
  it("is published at data/news.json, the path the next export and the X agent read", () => {
    expect(NEWS_PATH).toBe("data/news.json");
  });

  it("copies the export's news.json into the site output byte for byte", () => {
    const data = mkdtempSync(path.join(tmpdir(), "efh-data-"));
    cpSync(SAMPLE, data, { recursive: true });
    const marked = readFileSync(path.join(data, "news.json"), "utf8").replace('"items"', '"items" ');
    writeFileSync(path.join(data, "news.json"), marked);
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));

    publishNews(data, out);

    expect(readFileSync(path.join(out, "data", "news.json"), "utf8")).toBe(marked);
  });

  it("is a build step that publishes the data folder's news.json into the given output folder", () => {
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    const result = spawnSync(process.execPath, [path.join(SCRIPTS, "publish-news.ts"), out], {
      encoding: "utf8",
      env: { ...process.env, SITE_DATA_DIR: SAMPLE } as NodeJS.ProcessEnv,
    });

    expect(result.status).toBe(0);
    expect(readFileSync(path.join(out, "data", "news.json"), "utf8")).toBe(
      readFileSync(path.join(SAMPLE, "news.json"), "utf8"),
    );
  });

  it("runs as part of pnpm build, after the pages are built", () => {
    const build: string = JSON.parse(readFileSync("package.json", "utf8")).scripts.build;
    const steps = build.split(" && ");
    expect(steps).toContain("node scripts/publish-news.ts");
    expect(steps.indexOf("node scripts/publish-news.ts")).toBeGreaterThan(steps.indexOf("next build"));
    expect(existsSync(path.join(SCRIPTS, "publish-news.ts"))).toBe(true);
  });
});

describe("publishing the injury list", () => {
  it("copies injuries.json to data/injuries.json, where the hourly injury check reads it", () => {
    expect(INJURIES_PATH).toBe("data/injuries.json");
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    const result = spawnSync(process.execPath, [path.join(SCRIPTS, "publish-injuries.ts"), out], {
      encoding: "utf8",
      env: { ...process.env, SITE_DATA_DIR: SAMPLE } as NodeJS.ProcessEnv,
    });

    expect(result.status).toBe(0);
    expect(readFileSync(path.join(out, "data", "injuries.json"), "utf8")).toBe(
      readFileSync(path.join(SAMPLE, "injuries.json"), "utf8"),
    );
  });

  it("runs as part of pnpm build, after the pages are built", () => {
    const steps: string[] = JSON.parse(readFileSync("package.json", "utf8")).scripts.build.split(" && ");
    expect(steps.indexOf("node scripts/publish-injuries.ts")).toBeGreaterThan(steps.indexOf("next build"));
  });
});
