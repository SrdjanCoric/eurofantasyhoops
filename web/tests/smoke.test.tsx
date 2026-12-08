import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import RootLayout from "@/app/(site)/layout";
import Home, { metadata } from "@/app/(site)/page";
import nextConfig from "@/next.config";
import { MODE_INIT_SCRIPT } from "@/lib/theme";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const EXACT = /^\d+\.\d+\.\d+$/;

describe("the web project", () => {
  it("has its commands, the build packs the member files before Next.js and ends with check:html, and preview serves out/ with the function", () => {
    expect(pkg.scripts).toEqual({
      dev: "next dev",
      build:
        "node scripts/check-data.ts && node scripts/pack-locked-data.ts && next build && node scripts/build-languages.ts && node scripts/copy-images.ts && node scripts/publish-news.ts && node scripts/publish-latest-video.ts && node scripts/publish-injuries.ts && node scripts/publish-status.ts && node scripts/drop-unscheduled-round.ts && node scripts/page-fingerprints.ts && node scripts/check-html.ts",
      "check:html": "node scripts/check-html.ts",
      "check:deploy": "node scripts/check-deploy.ts",
      indexnow: "node scripts/indexnow.ts",
      preview: "wrangler pages dev out --port 8788 --compatibility-date 2026-11-01",
      test: "vitest run",
      typecheck: "tsc --noEmit --incremental false",
    });
  });

  it("pins the pnpm and Node versions inside web/", () => {
    const [name, version] = pkg.packageManager.split("@");
    expect(name).toBe("pnpm");
    expect(version).toMatch(EXACT);
    expect(pkg.devEngines.runtime).toMatchObject({ name: "node", onFail: "download" });
    expect(pkg.devEngines.runtime.version).toMatch(EXACT);
    expect(process.versions.node).toBe(pkg.devEngines.runtime.version);
  });

  it("pins every package to an exact version", () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const [name, version] of Object.entries(all)) expect(`${name}@${version}`).toMatch(/@\d+\.\d+\.\d+$/);
    expect(Object.keys(pkg.dependencies)).toContain("@fontsource/rubik");
  });

  it("ignores the build output, the packages folder and the build caches", () => {
    const ignored = readFileSync(".gitignore", "utf8").split("\n");
    expect(ignored).toEqual(expect.arrayContaining(["node_modules/", ".next/", "out/", "*.tsbuildinfo", "next-env.d.ts"]));
    expect(ignored).toEqual(expect.arrayContaining([".locked-data", ".dev.vars", ".wrangler/"]));
  });

  it("builds plain HTML files with addresses that end in a slash", () => {
    expect(nextConfig).toMatchObject({ output: "export", trailingSlash: true });
  });
});

describe("the home page", () => {
  const sampleSeason = JSON.parse(readFileSync(path.resolve("sample-data", "meta.json"), "utf8")).season;
  const html = renderToStaticMarkup(
    <RootLayout>
      <Home />
    </RootLayout>,
  );

  it("has the page title", () => {
    expect(metadata.title).toBe("EuroLeague Fantasy Dashboard | Euro Fantasy Hoops");
  });

  it("starts its main content with one visually hidden top-level heading", () => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const headings = [...doc.querySelectorAll("h1")];
    expect(headings.map((h) => [h.textContent, h.className])).toEqual([["EuroLeague Fantasy Dashboard", "sr-only"]]);
    expect(doc.querySelector("main h1")).toBe(headings[0]);
    expect(doc.querySelector("main > :not(.foldall)")).toBe(headings[0]);
  });

  it("restores the light/dark choice in <head>, before the body is drawn", () => {
    const head = html.slice(0, html.indexOf("<body"));
    expect(head).toContain(MODE_INIT_SCRIPT);
  });

  it("draws the header with the season from the data, and the footer", () => {
    expect(sampleSeason).toBe("E2026");
    expect(html).toMatch(/<html lang="en"/);
    expect(html).toContain("26/27");
    expect(html).toContain('aria-current="page">Dashboard</a>');
    expect(html).toContain("Switch between light and dark");
    expect(html).toContain('<footer class="footer">');
    expect(html).toMatch(/<main[^>]*><h1 class="sr-only">EuroLeague Fantasy Dashboard<\/h1><div class="grid topgrid"><section[^>]*data-fold-id="dash-preview"[\s\S]*?<\/section><div class="stack s3"><a class="hero"/);
    expect(html).toMatch(/<\/div><section[^>]*data-fold-id="inj-card"[\s\S]*<\/section><section[^>]*data-fold-id="standings-card"[\s\S]*<section[^>]*data-fold-id="dash-round"/);
  });

  it("puts the round preview first and the injury report between the round stack and the standings in the top grid, as in the mock-up", () => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const top = [...doc.querySelector(".topgrid")!.children];
    expect(top.map((el) => el.getAttribute("data-fold-id") ?? el.className)).toEqual(["dash-preview", "stack s3", "inj-card", "standings-card", "modal"]);
  });

  it("puts the value board beside Round in numbers in the row under the top grid, as in the mock-up", () => {
    expect(html).toMatch(/<\/div><div class="grid"><section[^>]*data-fold-id="dash-value"[\s\S]*<section[^>]*data-fold-id="dash-round"[\s\S]*<\/div><section id="all-players"/);
    expect(html).not.toMatch(/data-fold-id="dash-round"[\s\S]*data-fold-id="dash-value"/);
  });

  it("puts Rising minutes after Round in numbers and before Defence vs position, in the same row group", () => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const grid = doc.querySelector('[data-fold-id="dash-value"]')!.parentElement!;
    expect([...grid.children].map((el) => el.getAttribute("data-fold-id"))).toEqual(["dash-value", "dash-round", "dash-rising", "dash-dvp"]);
  });

  it("carries each card's summary line in the built HTML, hidden above 720px by the stylesheet", () => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const lines = new Map([...doc.querySelectorAll("[data-fold-id]")].map((el) => [el.getAttribute("data-fold-id"), el.querySelector(":scope > .fold-sum")?.textContent ?? ""]));
    expect([...lines.keys()].sort()).toEqual(["dash-dvp", "dash-leaders", "dash-preview", "dash-rising", "dash-round", "dash-value", "inj-card", "standings-card"]);
    for (const [id, line] of lines) expect(line, String(id)).not.toBe("");
  });

  it("ends with the All players section, under the cards, holding its heading", () => {
    expect(html).toMatch(/<section id="all-players"[^>]*>[\s\S]*<h2[^>]*>All players<\/h2>[\s\S]*<\/section><\/main>/);
    expect(html.match(/id="all-players"/g)).toHaveLength(1);
  });
});
