import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { sitemapPaths } from "@/lib/sitemap";
import { sampleData } from "./standings-helpers";

const SITE = "https://eurofantasyhoops.com";

describe("the sitemap", () => {
  it("lists the canonical address of every built page of the sample data", () => {
    const data = sampleData();
    const urls = sitemap().map((entry) => entry.url);
    // No /projections/: the page is not built while predictions are hidden.
    expect(urls.slice(0, 7)).toEqual([
      `${SITE}/`,
      `${SITE}/round/16/`,
      `${SITE}/injuries/`,
      `${SITE}/compare/`,
      `${SITE}/prices/`,
      `${SITE}/about/`,
      `${SITE}/privacy/`,
    ]);
    expect(urls).toHaveLength(7 + data.players.length + data.clubs.length + data.games.length);
    expect(urls).toContain(`${SITE}/player/moses-wright/`);
    expect(urls).toContain(`${SITE}/club/bas/`);
    expect(urls).toContain(`${SITE}/match/E2026-2/`);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("leaves out /round-preview/ while it mirrors a round page, and the sign-in, account and not-found pages", () => {
    const paths = sitemapPaths(sampleData());
    expect(paths).not.toContain("/round-preview/");
    expect(paths.filter((p) => /login|account|404|not-found/.test(p))).toEqual([]);
  });

  it("lists /round-preview/ and no round page while no round is scheduled", () => {
    const paths = sitemapPaths(sampleData((d) => (d.roundPreview.round = null)));
    expect(paths).toContain("/round-preview/");
    expect(paths.filter((p) => p.startsWith("/round/"))).toEqual([]);
  });
});

describe("the robots rules", () => {
  it("allow everything for every crawler except the account, sign-in and locked-data paths, and name the sitemap", () => {
    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: "/", disallow: ["/account/", "/login/", "/api/"] },
      sitemap: `${SITE}/sitemap.xml`,
    });
  });
});
