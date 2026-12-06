import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSiteData, siteDataDir } from "@/lib/site-data";

const SAMPLE = path.resolve("sample-data");

afterEach(() => vi.unstubAllEnvs());

describe("which data folder the site reads", () => {
  it("reads the committed sample data when SITE_DATA_DIR is not set", () => {
    vi.stubEnv("SITE_DATA_DIR", undefined);
    expect(siteDataDir()).toBe(SAMPLE);
    const sampleMeta = JSON.parse(readFileSync(path.join(SAMPLE, "meta.json"), "utf8"));
    expect(readSiteData().meta).toEqual(sampleMeta);
  });

  it("reads the folder SITE_DATA_DIR names instead", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "efh-data-"));
    cpSync(SAMPLE, dir, { recursive: true });
    const meta = JSON.parse(readFileSync(path.join(dir, "meta.json"), "utf8"));
    writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ ...meta, season: "E2031", season_label: "2031-32" }));
    vi.stubEnv("SITE_DATA_DIR", dir);
    expect(siteDataDir()).toBe(dir);
    expect(readSiteData().meta.season).toBe("E2031");
  });

  it("treats an empty SITE_DATA_DIR as not set", () => {
    vi.stubEnv("SITE_DATA_DIR", "");
    expect(siteDataDir()).toBe(SAMPLE);
  });
});

describe("the news feed", () => {
  it("is read from news.json with the other files", () => {
    vi.stubEnv("SITE_DATA_DIR", undefined);
    const sampleNews = JSON.parse(readFileSync(path.join(SAMPLE, "news.json"), "utf8"));
    expect(readSiteData().news).toEqual(sampleNews);
  });
});

describe("the committed sample data", () => {
  it("is a full export: the four files with a real season and data in each", () => {
    const read = (name: string) => JSON.parse(readFileSync(path.join(SAMPLE, name), "utf8"));
    expect(read("meta.json").season).toMatch(/^E\d{4}$/);
    expect(read("clubs.json").clubs.length).toBeGreaterThan(0);
    expect(read("players.json").players.length).toBeGreaterThan(0);
    expect(read("games.json").games.length).toBeGreaterThan(0);
  });
});
