import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateMetadata as clubMetadata } from "@/app/(site)/club/[code]/page";
import { metadata as compareMetadata } from "@/app/(site)/compare/page";
import { generateMetadata as injuriesMetadata } from "@/app/(site)/injuries/page";
import * as layout from "@/app/(site)/layout";
import { generateMetadata as matchMetadata } from "@/app/(site)/match/[id]/page";
import { metadata as homeMetadata } from "@/app/(site)/page";
import { generateMetadata as playerMetadata } from "@/app/(site)/player/[slug]/page";
import { metadata as pricesMetadata } from "@/app/(site)/prices/page";
import { metadata as projectionsMetadata } from "@/app/(site)/_projections/page";
import { generateMetadata as roundMetadata } from "@/app/(site)/round/[n]/page";
import { generateMetadata as previewMetadata } from "@/app/(site)/round-preview/page";
import { roundInProgress } from "./status-fixtures";
import { clubMeta, injuriesMeta, matchMeta, playerMeta, roundMeta, SITE_URL } from "@/lib/page-meta";
import { SAMPLE, sampleData } from "./standings-helpers";

afterEach(() => {
  delete process.env.SITE_DATA_DIR;
});

const SHARE = { url: "https://eurofantasyhoops.com/share.png", width: 1200, height: 630 };

/** Every tag a page's metadata must carry for a title, description and route. */
function expected(title: string, description: string, route: string) {
  const url = `https://eurofantasyhoops.com${route}`;
  return {
    title,
    description,
    // The same page in every finished language, and English for any other.
    alternates: { canonical: url, languages: { en: url, es: `https://eurofantasyhoops.com/es${route}`, sr: `https://eurofantasyhoops.com/sr${route}`, el: `https://eurofantasyhoops.com/el${route}`, "x-default": url } },
    openGraph: { title, description, url, type: "website", siteName: "Euro Fantasy Hoops", images: [SHARE] },
    twitter: { card: "summary_large_image" },
  };
}

describe("titles, descriptions and canonical addresses", () => {
  it("names the one site address", () => {
    expect(SITE_URL).toBe("https://eurofantasyhoops.com");
  });

  it.each([
    [
      "the dashboard",
      homeMetadata,
      "EuroLeague Fantasy Dashboard | Euro Fantasy Hoops",
      "Stats, form, prices and injuries for EuroLeague fantasy managers. Updated after every game.",
      "/",
    ],
    [
      "the comparison",
      compareMetadata,
      "Player Comparison | Euro Fantasy Hoops",
      "Compare EuroLeague players side by side on fantasy points, price and form.",
      "/compare/",
    ],
    [
      "the projections",
      projectionsMetadata,
      "Expected Points | Euro Fantasy Hoops",
      "Expected fantasy points for the next three EuroLeague rounds.",
      "/projections/",
    ],
    [
      "the price radar",
      pricesMetadata,
      "Price Radar | Euro Fantasy Hoops",
      "EuroLeague fantasy prices now, their real changes this season, and the score each player needs to hold his price.",
      "/prices/",
    ],
  ])("gives %s its own title, description and address", (_, meta, title, description, route) => {
    expect(meta).toEqual(expected(title, description, route));
  });

  it("leaves titles and share tags to the pages: the layout sets none", () => {
    expect("metadata" in layout).toBe(false);
  });

  it("gives a player page his facts in one line: club, position, price and fantasy points per game", async () => {
    expect(await playerMetadata({ params: Promise.resolve({ slug: "moses-wright" }) })).toEqual(
      expected(
        "Moses Wright fantasy stats, price and form | Euro Fantasy Hoops",
        "Moses Wright (Armani Olimpia Milan, Center). 15.5 credits, 18.0 fantasy pts per game. EuroLeague fantasy stats.",
        "/player/moses-wright/",
      ),
    );
  });

  it("puts a listed player's status first, with the injury when the source names one", () => {
    expect(playerMeta(sampleData(), "alberto-abalde")!.description).toBe(
      "Alberto Abalde (Real Madrid, Forward) — Out (toe). 5.9 credits, 8.1 fantasy pts per game. EuroLeague fantasy stats.",
    );
    const statuses = [
      ["doubtful", null, " — Doubtful."],
      ["gtd", "Ankle", " — Game-time decision (ankle)."],
      ["unknown", null, " — Uncertain."],
    ] as const;
    for (const [status, injury, shown] of statuses) {
      const data = sampleData((d) => Object.assign(d.injuries.entries.find((e) => e.player_code === "003733")!, { status, injury_type: injury }));
      expect(playerMeta(data, "alberto-abalde")!.description).toBe(
        `Alberto Abalde (Real Madrid, Forward)${shown} 5.9 credits, 8.1 fantasy pts per game. EuroLeague fantasy stats.`,
      );
    }
  });

  it("leaves out the price and average when they would take the description past 160 characters", () => {
    const named = (name: string) => sampleData((d) => (d.players.find((p) => p.slug === "alberto-abalde")!.name = name));
    // 160 characters with them: kept.
    const fits = playerMeta(named(`Alberto ${"A".repeat(51)}`), "alberto-abalde")!.description;
    expect(fits).toHaveLength(160);
    expect(fits).toContain("5.9 credits, 8.1 fantasy pts per game.");
    expect(playerMeta(named(`Alberto ${"A".repeat(52)}`), "alberto-abalde")!.description).toBe(
      `Alberto ${"A".repeat(52)} (Real Madrid, Forward) — Out (toe). EuroLeague fantasy stats.`,
    );
  });

  it("shows no status the player tables leave untagged (not in squad, expected)", () => {
    for (const status of ["not_in_squad", "expected"] as const) {
      const data = sampleData((d) => (d.injuries.entries.find((e) => e.player_code === "003733")!.status = status));
      expect(playerMeta(data, "alberto-abalde")!.description).toBe(
        "Alberto Abalde (Real Madrid, Forward). 5.9 credits, 8.1 fantasy pts per game. EuroLeague fantasy stats.",
      );
    }
  });

  it("says a player has left his club and leaves out a price or average the data does not give", () => {
    expect(playerMeta(sampleData(), "justin-anderson")!.description).toBe(
      "Justin Anderson (left Dubai Basketball, Forward). 5.0 credits. EuroLeague fantasy stats.",
    );
    const bare = sampleData((d) => {
      d.players.find((p) => p.slug === "moses-wright")!.credits = null;
      d.allPlayers.players.find((p) => p.code === "012878")!.fantasy_points = null;
    });
    expect(playerMeta(bare, "moses-wright")!.description).toBe("Moses Wright (Armani Olimpia Milan, Center). EuroLeague fantasy stats.");
  });

  it("leaves the position out of a player's description when players.json has none", () => {
    const data = sampleData((d) => (d.players.find((p) => p.slug === "moses-wright")!.position = null));
    expect(playerMeta(data, "moses-wright")!.description).toBe(
      "Moses Wright (Armani Olimpia Milan). 15.5 credits, 18.0 fantasy pts per game. EuroLeague fantasy stats.",
    );
    expect(playerMeta(data, "nobody")).toBeNull();
  });

  it("titles a club page with the short name and describes it with the full name, its place and its record", async () => {
    expect(await clubMetadata({ params: Promise.resolve({ code: "bas" }) })).toEqual(
      expected(
        "Baskonia: EuroLeague club profile | Euro Fantasy Hoops",
        "Kosner Baskonia Vitoria-Gasteiz: 20th in the EuroLeague standings, 3 wins and 12 losses. Roster, fantasy numbers, schedule and injuries.",
        "/club/bas/",
      ),
    );
    expect(clubMeta(sampleData(), "XXX")).toBeNull();
  });

  it("describes a club with no place yet as before", () => {
    const data = sampleData((d) => (d.clubPages.clubs.BAS.place = null));
    expect(clubMeta(data, "BAS")!.description).toBe("Kosner Baskonia Vitoria-Gasteiz: roster, fantasy numbers, schedule, standings and injuries.");
  });

  it("names the next round and the day of the latest injury news on the injury report", async () => {
    expect(await injuriesMetadata()).toEqual(
      expected(
        "EuroLeague injury report for round 16 | Euro Fantasy Hoops",
        "Who is out, doubtful or back for every EuroLeague club before round 16, with sources. Updated 4 December 2026.",
        "/injuries/",
      ),
    );
    // 23:30 UTC on 4 December is already 5 December in Central Europe.
    const late = sampleData((d) => (d.injuries.updated_at = "2026-12-04T23:30:00Z"));
    expect(injuriesMeta(late).description).toContain("Updated 5 December 2026.");
    const plainDay = sampleData((d) => (d.injuries.updated_at = "2026-12-03"));
    expect(injuriesMeta(plainDay).description).toContain("Updated 3 December 2026.");
  });

  it("names the round in progress, not the next one, on the injury report while a round is on", () => {
    const data = sampleData(roundInProgress);
    expect(injuriesMeta(data).title).toBe("EuroLeague injury report for round 15");
  });

  it("leaves the round or the day out of the injury report's title and description when the data has none", () => {
    const none = sampleData((d) => {
      d.status.next_round = null;
      d.injuries.updated_at = null;
    });
    expect(injuriesMeta(none)).toEqual({
      title: "EuroLeague injury report",
      description: "Who is out, doubtful or back for every EuroLeague club, with sources.",
      path: "/injuries/",
    });
  });

  it("titles a match page with both short names and the round, and dates it in Central European time", async () => {
    expect(await matchMetadata({ params: Promise.resolve({ id: "E2026-2" }) })).toEqual(
      expected(
        "Dubai v Real Madrid: Round 1 | Euro Fantasy Hoops",
        "Dubai v Real Madrid, EuroLeague round 1, 24 September 2026: line-ups, injuries, head to head and fantasy picks.",
        "/match/E2026-2/",
      ),
    );
    // 23:30 UTC on 1 October is already 2 October in Central Europe.
    const late = sampleData((d) => (d.games.find((g) => g.id === "E2026-2")!.date = "2026-10-01T23:30:00Z"));
    expect(matchMeta(late, "E2026-2")!.description).toContain("round 1, 2 October 2026:");
    expect(matchMeta(sampleData(), "E2026-999999")).toBeNull();
  });

  it("leaves the date out of a match description when the game has no date yet (agent's choice)", () => {
    const undated = sampleData((d) => (d.games.find((g) => g.id === "E2026-2")!.date = null));
    expect(matchMeta(undated, "E2026-2")!.description).toBe(
      "Dubai v Real Madrid, EuroLeague round 1: line-ups, injuries, head to head and fantasy picks.",
    );
  });

  it("gives /round-preview/ and /round/<n>/ the round page's title, description and address", async () => {
    const round = expected(
      "Round 16 preview: EuroLeague fantasy | Euro Fantasy Hoops",
      "EuroLeague round 16, 10–11 December 2026: games, tip-off times and absences.",
      "/round/16/",
    );
    expect(await previewMetadata()).toEqual(round);
    expect(await roundMetadata({ params: Promise.resolve({ n: "16" }) })).toEqual(round);
  });

  it("dates a round played on one day, across two months, or with no game dated yet, in Central European time", () => {
    const dated = (dates: (string | null)[]) =>
      roundMeta(sampleData((d) => (d.roundPreview.games = d.roundPreview.games.slice(0, dates.length).map((g, i) => ({ ...g, date: dates[i] }))))).description;
    expect(dated(["2026-12-10T17:45:00Z", "2026-12-10T19:45:00Z"])).toBe("EuroLeague round 16, 10 December 2026: games, tip-off times and absences.");
    // 23:30 UTC on 31 December is 1 January in Central Europe.
    expect(dated(["2026-12-30T18:00:00Z", "2026-12-31T23:30:00Z"])).toBe(
      "EuroLeague round 16, 30 December 2026 – 1 January 2027: games, tip-off times and absences.",
    );
    expect(dated(["2026-12-30T18:00:00Z", "2027-01-02T19:00:00Z", null])).toBe(
      "EuroLeague round 16, 30 December 2026 – 2 January 2027: games, tip-off times and absences.",
    );
    expect(dated([null])).toBe("EuroLeague round 16: games, tip-off times and absences.");
  });

  it("with no round scheduled, gives /round-preview/ its own title, description and address", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "efh-meta-"));
    try {
      cpSync(SAMPLE, dir, { recursive: true });
      const file = path.join(dir, "round-preview.json");
      const doc = JSON.parse(readFileSync(file, "utf8"));
      writeFileSync(file, JSON.stringify({ ...doc, round: null, games: [], difficulty: [], key_games: [], absences: [] }));
      process.env.SITE_DATA_DIR = dir;
      expect(await previewMetadata()).toEqual(
        expected(
          "Round preview | Euro Fantasy Hoops",
          "The next EuroLeague round's games, tip-off times and absences, once a round is scheduled.",
          "/round-preview/",
        ),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps every description of the sample data within 160 characters", () => {
    const data = sampleData();
    const all = [
      ...data.players.map((p) => playerMeta(data, p.slug)!.description),
      ...data.clubs.map((c) => clubMeta(data, c.code)!.description),
      injuriesMeta(data).description,
      roundMeta(data).description,
      ...data.games.map((g) => matchMeta(data, g.id)!.description),
    ];
    expect(all.filter((d) => d.length > 160)).toEqual([]);
  });
});

describe("the share picture", () => {
  it("is a 1200 by 630 PNG served from the site", () => {
    const png = readFileSync(path.resolve("public", "share.png"));
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
});
