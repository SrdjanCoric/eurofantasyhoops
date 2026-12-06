import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import CompareRoute from "@/app/(site)/compare/page";
import MatchRoute from "@/app/(site)/match/[id]/page";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PricesRoute from "@/app/(site)/prices/page";
import ProjectionsRoute from "@/app/(site)/_projections/page";
import RoundRoute from "@/app/(site)/round/[n]/page";
import RoundPreviewRoute from "@/app/(site)/round-preview/page";
import { memberFilesInOutput } from "@/lib/locked-output";
import { checkSiteData } from "@/lib/site-data";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

const SAMPLE = path.resolve("sample-data");
/** A value no public sample file holds, written into every member file the pages could show. */
const CANARY = 31415;

const editJson = (file: string, edit: (value: any) => void) => {
  const value = JSON.parse(readFileSync(file, "utf8"));
  edit(value);
  writeFileSync(file, JSON.stringify(value));
};

/** A copy of the sample data whose member files carry the canary in the numbers each block that was locked shows. */
function canaryData(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-canary-"));
  cpSync(SAMPLE, dir, { recursive: true });
  const m = (...parts: string[]) => path.join(dir, "member", ...parts);
  const n = CANARY + 0.5;
  editJson(m("compare.json"), (d) => d.players.forEach((p: any) => (p.fantasy_points = n)));
  editJson(m("projections.json"), (d) =>
    d.players.forEach((p: any) => {
      if (p.total !== null) p.total = n;
      p.rounds.forEach((r: any) => r.points !== null && (r.points = n));
    }),
  );
  editJson(m("game-projections.json"), (d) => d.games.forEach((g: any) => (g.home_points = n)));
  editJson(m("prices.json"), (d) => d.players.forEach((p: any) => (p.credits = n)));
  editJson(m("round-picks.json"), (d) => {
    d.defence.forEach((r: any) => (r.value = n));
    d.value.forEach((r: any) => (r.price = n));
  });
  editJson(m("shots", "moses-wright.json"), (d) => d.situations.forEach((s: any) => (s.points = CANARY)));
  editJson(m("onoff", "moses-wright.json"), (d) => d.rows.forEach((r: any) => (r.together.pir = n)));
  return dir;
}

describe("the built pages of the eight blocks that were locked", () => {
  let dir: string;
  let pages: Record<string, string>;

  beforeAll(async () => {
    dir = canaryData();
    vi.stubEnv("SITE_DATA_DIR", dir);
    const html = (element: ReactElement) => renderToStaticMarkup(element);
    pages = {
      "/compare/": html(CompareRoute()),
      "/projections/": html(ProjectionsRoute()),
      "/prices/": html(PricesRoute()),
      "/round-preview/": html(RoundPreviewRoute()),
      "/round/16/": html(await RoundRoute({ params: Promise.resolve({ n: "16" }) })),
      "/player/moses-wright/": html(await PlayerRoute({ params: Promise.resolve({ slug: "moses-wright" }) })),
      "/match/E2026-150/": html(await MatchRoute({ params: Promise.resolve({ id: "E2026-150" }) })),
    };
  });
  afterAll(() => vi.unstubAllEnvs());

  it("are built from a data folder whose member files pass their schemas and carry the canary", () => {
    expect(checkSiteData(dir)).toEqual([]);
    expect(readFileSync(path.join(dir, "member", "prices.json"), "utf8")).toContain(String(CANARY));
  });

  // Accounts are switched off, so every block that was locked is open: its numbers are in the built page.
  it("show the numbers taken from every member file, with no lock", () => {
    for (const [page, text] of Object.entries(pages)) {
      expect(text, page).not.toContain("Sign in to see");
      expect(text, page).not.toContain('class="locked');
      // The comparison draws its numbers once the browser reads the players from the address.
      if (page !== "/compare/") expect(text.includes(String(CANARY)), page).toBe(true);
    }
  });

  it("show the rows of each member file: picks, teammates, shots, projections, prices and the comparison's slots", () => {
    const doc = (page: string) => new DOMParser().parseFromString(pages[page], "text/html");
    expect(doc("/round-preview/").querySelectorAll("a.pk").length).toBeGreaterThan(0);
    expect(doc("/round/16/").querySelectorAll("a.pk").length).toBeGreaterThan(0);
    expect(doc("/player/moses-wright/").querySelector("section.pl-teammates select")).not.toBeNull();
    expect(doc("/player/moses-wright/").querySelector("svg.court")).not.toBeNull();
    expect(doc("/projections/").querySelectorAll("#proj-table tbody tr").length).toBeGreaterThan(0);
    expect(doc("/prices/").querySelectorAll("#price-table tbody tr").length).toBeGreaterThan(0);
    expect(doc("/compare/").querySelector("#slots")).not.toBeNull();
    expect(doc("/match/E2026-150/").querySelector('[data-fold-id="mt-projection"]')!.textContent).toContain(String(CANARY));
  });

  it("keep the numbers of the public cards on the same pages", () => {
    const doc = (page: string) => new DOMParser().parseFromString(pages[page], "text/html");
    expect(doc("/round-preview/").querySelectorAll("#difficulty-table tbody tr")).toHaveLength(20);
    expect(doc("/round-preview/").querySelector('[data-fold-id="pv-games"]')!.textContent).toMatch(/\d/);
    expect(doc("/player/moses-wright/").querySelectorAll("#games-table tbody tr").length).toBeGreaterThan(0);
    expect(doc("/player/moses-wright/").querySelector('[data-fold-id="pl-fpts"]')!.textContent).toMatch(/\d/);
    expect(doc("/match/E2026-150/").querySelector('[data-fold-id="mt-basics"]')!.textContent).toMatch(/\d/);
    expect(doc("/projections/").querySelector(".pagehead p")!.textContent).toMatch(/R16, R17 and R18/);
    expect(doc("/prices/").querySelector(".pagehead .lead")!.textContent).toMatch(/after round 16/);
  });
});

describe("the check for member files in the built site", () => {
  function outWith(files: Record<string, string | Buffer>): string {
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    for (const [rel, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
      writeFileSync(path.join(out, rel), content);
    }
    return out;
  }
  const memberBytes = (rel: string) => readFileSync(path.join(SAMPLE, "member", rel));

  it("passes a site with no member file", () => {
    expect(memberFilesInOutput(outWith({ "index.html": "<html></html>", "data/meta.json": readFileSync(path.join(SAMPLE, "meta.json")) }), SAMPLE)).toEqual([]);
  });

  it("names a file in a member folder and a copy of a member file under any name", () => {
    const out = outWith({
      "member/compare.json": "{}",
      "_next/static/member/x.js": "1",
      "data/p.json": memberBytes("prices.json"),
      "img/s.json": memberBytes("shots/moses-wright.json"),
    });
    expect(memberFilesInOutput(out, SAMPLE)).toEqual([
      "_next/static/member/x.js: is in a member folder",
      "data/p.json: is a copy of member/prices.json",
      "img/s.json: is a copy of member/shots/moses-wright.json",
      "member/compare.json: is in a member folder",
    ]);
  });

  it("runs in check:html, the build's last step, which exits non-zero naming the file", () => {
    const run = (out: string) => spawnSync(process.execPath, ["scripts/check-html.ts", out], { encoding: "utf8", env: { ...process.env, SITE_DATA_DIR: SAMPLE } });
    expect(run(outWith({ "index.html": "<html></html>" })).stderr).not.toContain("member files");
    const bad = run(outWith({ "x/round-picks.json": memberBytes("round-picks.json") }));
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toContain("holds member files:\n  x/round-picks.json: is a copy of member/round-picks.json");
  });
});
