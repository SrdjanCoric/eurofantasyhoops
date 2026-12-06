import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import Home from "@/app/(site)/page";
import { clubDomesticProps, dashboardDomesticProps, playerDomesticProps } from "@/lib/domestic";
import type { SiteData } from "@/lib/site-data";
import { builtClub, clubProps } from "./club-helpers";
import { game, inTokyo, line } from "./domestic-helpers";
import { sampleData } from "./standings-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

inTokyo();

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const words = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const image = (file: string | null) => (file === null ? null : `/${file}`);
const playerOf = (data: SiteData, name: string) => data.players.find((p) => p.name === name)!;
const builtPlayer = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

/** Every way a club ends up without a covered league: league null, an unlisted league, or no entry at all. */
const UNCOVERED: [string, (data: SiteData) => void][] = [
  ["its league is null", () => {}],
  ["its league is not one of the listed leagues", (d) => (d.domestic.clubs.OLY.league = "gbl")],
  ["it is absent from the clubs", (d) => delete d.domestic.clubs.OLY],
];

/** No club's league is listed: every club in domestic.json has league null. */
const noneCovered = (d: SiteData) => {
  for (const club of Object.values(d.domestic.clubs)) club.league = null;
};

/** Olympiacos (league null) and Baskonia (covered) both played in their gaps, so only the league decides who is listed. */
const bothPlayed = (d: SiteData) => {
  const oly = d.clubPages.clubs.OLY.roster[0].player_code;
  const bas = d.clubPages.clubs.BAS.roster[0].player_code;
  d.domestic.clubs.OLY = { ...d.domestic.clubs.OLY, games: [game(10, "2026-12-05T18:00:00Z", [line(oly, 22, 15)], { in_gap: true })] };
  d.domestic.clubs.BAS.games.push(game(10, "2026-12-06T18:00:00Z", [line(bas, 20, 11)], { in_gap: true }));
};

describe("the club page of a club without a covered league", () => {
  it.each(UNCOVERED)("has no domestic card when %s", (_, edit) => {
    expect(clubDomesticProps(sampleData(edit), "OLY")).toBeNull();
    const doc = builtClub(clubProps("OLY", edit));
    expect(doc.querySelector('[data-fold-id="cl-domestic"]')).toBeNull();
    expect(words(doc.body)).not.toContain("Domestic league");
    expect(words(doc.body)).not.toContain("No domestic data");
  });

  it("has no domestic card on any club when no club has a listed league", () => {
    expect(clubDomesticProps(sampleData(noneCovered), "BAS")).toBeNull();
    expect(builtClub(clubProps("BAS", noneCovered)).querySelector('[data-fold-id="cl-domestic"]')).toBeNull();
  });

  it("keeps the card on a covered club", () => {
    const card = builtClub(clubProps("BAS")).querySelector('[data-fold-id="cl-domestic"]');
    expect(words(card)).toContain("Domestic league");
    expect(words(card)).toContain("Liga ACB");
  });
});

describe("the player page of a player whose club has no covered league", () => {
  it.each(UNCOVERED)("has no domestic card when %s", (_, edit) => {
    const data = sampleData(edit);
    expect(playerDomesticProps(data, playerOf(data, "Sasha Vezenkov"))).toBeNull();
  });

  it("has no domestic card when no club has a listed league", () => {
    const data = sampleData(noneCovered);
    expect(playerDomesticProps(data, playerOf(data, "Walter Tavares"))).toBeNull();
  });

  it("leaves the slot out of the built page, so the opponents card has its row alone", async () => {
    const doc = await builtPlayer("sasha-vezenkov");
    expect(doc.querySelector('[data-fold-id="pl-domestic"]')).toBeNull();
    expect(doc.querySelector('[data-fold-id="pl-opponents"]')).not.toBeNull();
    expect(words(doc.body)).not.toContain("Domestic league");
    expect(words(doc.body)).not.toContain("No domestic data");
  });

  it("keeps the card for a player of a covered club", async () => {
    expect((await builtPlayer("walter-tavares")).querySelector('[data-fold-id="pl-domestic"]')).not.toBeNull();
  });
});

describe("the dashboard's domestic card", () => {
  it("lists a club that played in its gap only when its league is covered", () => {
    expect(dashboardDomesticProps(sampleData(bothPlayed), image)!.blocks.map((b) => b.code)).toEqual(["BAS"]);
    const unlisted = (d: SiteData) => {
      bothPlayed(d);
      d.domestic.clubs.OLY.league = "gbl";
    };
    expect(dashboardDomesticProps(sampleData(unlisted), image)!.blocks.map((b) => b.code)).toEqual(["BAS"]);
  });

  it("is not shown when no club has a listed league", () => {
    expect(
      dashboardDomesticProps(
        sampleData((d) => {
          bothPlayed(d);
          noneCovered(d);
        }),
        image,
      ),
    ).toBeNull();
    expect(dashboardDomesticProps(sampleData((d) => (d.domestic.clubs = {})), image)).toBeNull();
  });

  it("is still shown, saying no club played, when covered clubs exist but none played in its gap", () => {
    const quiet = (d: SiteData) => {
      for (const club of Object.values(d.domestic.clubs)) club.games = club.games.map((g) => ({ ...g, in_gap: false }));
    };
    const props = dashboardDomesticProps(sampleData(quiet), image)!;
    expect(props.blocks).toEqual([]);
    expect(props.empty).toMatch(/^No club played a domestic game/);
  });

  it.each([
    ["one league", (_: SiteData) => {}, "Domestic data covers Liga ACB."],
    [
      "two leagues",
      (d: SiteData) => d.domestic.leagues.push({ code: "lnb", name: "LNB Élite" }),
      "Domestic data covers Liga ACB and LNB Élite.",
    ],
  ])("names the covered leagues without 'for now' with %s", (_, edit, line) => {
    expect(dashboardDomesticProps(sampleData(edit), image)!.coverage).toBe(line);
    const none = (d: SiteData) => {
      edit(d);
      d.status.next_round = null;
    };
    expect(dashboardDomesticProps(sampleData(none), image)!.coverage).toBe(line);
  });

  it("ends the built card with the coverage line", () => {
    const card = parse(renderToStaticMarkup(<Home />)).querySelector('[data-fold-id="dash-domestic"]')!;
    expect(words([...card.querySelectorAll("p.muted")].at(-1)!)).toBe("Domestic data covers Liga ACB.");
    expect(words(card)).not.toContain("for now");
  });
});

describe("the site's wording", () => {
  /** Every source file the pages are built from. */
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const file = path.join(dir, name);
      return statSync(file).isDirectory() ? sources(file) : /\.tsx?$/.test(name) ? [file] : [];
    });
  }

  it("never says No domestic data or that a club's league is not read yet", () => {
    const root = path.resolve(__dirname, "..");
    const said = ["app", "components", "lib"]
      .flatMap((dir) => sources(path.join(root, dir)))
      .filter((file) => /No domestic data|We do not read this club's league yet/.test(readFileSync(file, "utf8")));
    expect(said).toEqual([]);
  });
});
