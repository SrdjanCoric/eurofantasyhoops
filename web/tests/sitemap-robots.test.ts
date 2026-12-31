import { describe, expect, it } from "vitest";
import { dynamic as robotsDynamic, GET as robotsGet } from "@/app/robots.txt/route";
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
    const past = data.roundPages.rounds.length;
    // Rounds 17 to 38 come after the preview round.
    const later = 38 - 16;
    const perLanguage = 7 + data.players.length + data.clubs.length + data.games.length + past + later;
    // Every page in English, then every page in Spanish, in Serbian and in Greek.
    expect(urls).toHaveLength(4 * perLanguage);
    ["es", "sr", "el"].forEach((lang, i) => {
      const block = urls.slice((i + 1) * perLanguage, (i + 2) * perLanguage);
      expect(block).toEqual(urls.slice(0, perLanguage).map((url) => url.replace(SITE, `${SITE}/${lang}`)));
    });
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

  it("lists every past round page, the preview round and every later one", () => {
    const paths = sitemapPaths(sampleData());
    // Rounds 1 to 14 are finished in the sample; 16 is the next round's preview.
    const rounds = Array.from({ length: 14 }, (_, i) => `/round/${i + 1}/`);
    expect(paths.filter((p) => p.startsWith("/round/")).sort()).toEqual([...rounds, ...Array.from({ length: 23 }, (_, i) => `/round/${i + 16}/`)].sort());
  });

  it("lists /round-preview/ and only the past round pages while no round is scheduled", () => {
    const paths = sitemapPaths(sampleData((d) => (d.roundPreview.round = null)));
    expect(paths).toContain("/round-preview/");
    expect(paths.filter((p) => p.startsWith("/round/"))).toEqual(Array.from({ length: 14 }, (_, i) => `/round/${i + 1}/`));
  });

  it("lists no round page while no round is finished or scheduled", () => {
    const paths = sitemapPaths(sampleData((d) => {
      d.roundPreview.round = null;
      d.roundPages = { value_min_minutes: 15, rounds: [] };
    }));
    expect(paths.filter((p) => p.startsWith("/round/"))).toEqual([]);
  });
});

describe("the robots rules", () => {
  async function robotsTxt() {
    const response = robotsGet();
    expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    return response.text();
  }

  it("is a static file", () => {
    expect(robotsDynamic).toBe("force-static");
  });

  it("allow every crawler, and by name every search and AI assistant crawler, everything but the locked-data path and the admin pages", async () => {
    const text = await robotsTxt();
    const groups = text.trim().split(/\n\n+/);
    const group = groups[0].split("\n");
    const agents = group.filter((l) => l.startsWith("User-agent: ")).map((l) => l.slice("User-agent: ".length));
    // One group: every agent named in it reads the same rules (a crawler named in no group reads "*").
    expect(agents).toEqual(expect.arrayContaining([
      "*",
      "Googlebot",
      "Bingbot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "GPTBot",
      "Claude-SearchBot",
      "Claude-User",
      "ClaudeBot",
      "anthropic-ai",
      "Claude-Web",
      "PerplexityBot",
      "Perplexity-User",
      "Google-Extended",
      "Applebot",
      "Applebot-Extended",
      "CCBot",
      "Amazonbot",
      "meta-externalagent",
    ]));
    expect(group.slice(agents.length)).toEqual([
      "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
      "Allow: /",
      "Disallow: /api/",
      "Disallow: /admin/",
    ]);
    expect(groups.slice(1)).toEqual([`Sitemap: ${SITE}/sitemap.xml`]);
  });

  it("refuse no crawler anything else", async () => {
    const text = await robotsTxt();
    expect(text.match(/^Disallow: .*$/gm)).toEqual(["Disallow: /api/", "Disallow: /admin/"]);
  });
});
