import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ClubRoute from "@/app/(site)/club/[code]/page";
import InjuriesRoute from "@/app/(site)/injuries/page";
import Home from "@/app/(site)/page";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import JsonLd from "@/components/JsonLd";
import { clubJsonLd, injuriesJsonLd, playerJsonLd, websiteJsonLd } from "@/lib/structured-data";
import { sampleData } from "./standings-helpers";
import { parse } from "./text-page-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

const SITE = "https://eurofantasyhoops.com";
const UPDATED = "2026-12-05T08:00:00Z";
const SITE_REF = { "@type": "WebSite", name: "Euro Fantasy Hoops", url: `${SITE}/` };

/** The one JSON-LD block of a rendered page, parsed. */
function blocks(html: string): unknown[] {
  return [...parse(html).querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? ""));
}

describe("the structured data each page carries", () => {
  it.each([
    ["the dashboard", async () => Home(), () => websiteJsonLd(sampleData())],
    ["a player page", async () => PlayerRoute({ params: Promise.resolve({ slug: "moses-wright" }) }), () => playerJsonLd(sampleData(), "moses-wright")],
    ["a club page", async () => ClubRoute({ params: Promise.resolve({ code: "bas" }) }), () => clubJsonLd(sampleData(), "BAS")],
    ["the injury report", async () => InjuriesRoute(), () => injuriesJsonLd(sampleData())],
  ])("%s holds one valid JSON-LD block, dated with the data's update time", async (_, page, expected) => {
    const found = blocks(renderToStaticMarkup(await page()));
    expect(found).toEqual([expected()]);
    expect(found[0]).toMatchObject({ "@context": "https://schema.org", dateModified: UPDATED });
  });

  it("escapes a < in the data, so no text can close the script", () => {
    const html = renderToStaticMarkup(<JsonLd data={{ name: "</script><b>x" }} />);
    expect(html).not.toContain("</script><b>");
    expect(blocks(html)).toEqual([{ name: "</script><b>x" }]);
  });
});

describe("the dashboard's WebSite", () => {
  it("names the site and gives a search action whose address opens the header search", () => {
    expect(websiteJsonLd(sampleData())).toEqual({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Euro Fantasy Hoops",
      url: `${SITE}/`,
      description: "Stats, form, prices and injuries for EuroLeague fantasy managers. Updated after every game.",
      inLanguage: "en",
      dateModified: UPDATED,
      sameAs: ["https://x.com/EFHoops", "https://www.youtube.com/@EFHoops"],
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${SITE}/?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    });
  });
});

describe("a player page's Person", () => {
  it("is the page's main entity, with his team and a few season stats", () => {
    expect(playerJsonLd(sampleData(), "moses-wright")).toEqual({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url: `${SITE}/player/moses-wright/`,
      name: "Moses Wright fantasy stats, price and form",
      dateModified: UPDATED,
      isPartOf: SITE_REF,
      mainEntity: {
        "@type": "Person",
        name: "Moses Wright",
        url: `${SITE}/player/moses-wright/`,
        memberOf: { "@type": "SportsTeam", name: "Armani Olimpia Milan", url: `${SITE}/club/mil/`, sport: "Basketball" },
        description: expect.stringMatching(
          /^2026-27 EuroLeague season: 15 games, 18\.0 fantasy pts, −?\d+\.\d PIR, \d+\.\d points, \d+\.\d rebounds and \d+\.\d assists per game\. 15\.5 credits\.$/,
        ),
      },
    });
  });

  it("names no team for a player who has left his club, and no stats he has not got", () => {
    const person = (playerJsonLd(sampleData(), "justin-anderson") as { mainEntity: Record<string, unknown> }).mainEntity;
    expect(person).not.toHaveProperty("memberOf");
    expect(person.description).toBe("5.0 credits.");
    const bare = sampleData((d) => (d.players.find((p) => p.slug === "justin-anderson")!.credits = null));
    expect((playerJsonLd(bare, "justin-anderson") as { mainEntity: Record<string, unknown> }).mainEntity).not.toHaveProperty("description");
  });

  it("is null for a slug no player has", () => {
    expect(playerJsonLd(sampleData(), "nobody")).toBeNull();
  });
});

describe("a club page's SportsTeam", () => {
  it("is the page's main entity, with its names, its address and its current players", () => {
    const data = sampleData();
    const team = clubJsonLd(data, "BAS") as { mainEntity: { athlete: { url: string }[] } } & Record<string, unknown>;
    expect(team).toMatchObject({
      "@context": "https://schema.org",
      "@type": "WebPage",
      url: `${SITE}/club/bas/`,
      name: "Baskonia: EuroLeague club profile",
      dateModified: UPDATED,
      isPartOf: SITE_REF,
      mainEntity: { "@type": "SportsTeam", name: "Kosner Baskonia Vitoria-Gasteiz", alternateName: "Baskonia", url: `${SITE}/club/bas/`, sport: "Basketball" },
    });
    const current = data.players.filter((p) => p.club === "BAS" && p.left_club_on === null);
    expect(current.length).toBeGreaterThan(0);
    expect(team.mainEntity.athlete).toEqual(current.map((p) => ({ "@type": "Person", name: p.name, url: `${SITE}/player/${p.slug}/` })));
    expect(clubJsonLd(data, "XXX")).toBeNull();
  });
});

describe("the injury report's list", () => {
  it("lists every listed player with his status, injury and club, in the report's order, on a dated page", () => {
    const data = sampleData();
    const page = injuriesJsonLd(data) as { mainEntity: { itemListElement: Record<string, unknown>[] } } & Record<string, unknown>;
    expect(page).toMatchObject({
      "@context": "https://schema.org",
      "@type": "WebPage",
      url: `${SITE}/injuries/`,
      name: "EuroLeague injury report for round 16",
      dateModified: UPDATED,
      isPartOf: SITE_REF,
      mainEntity: { "@type": "ItemList", name: "EuroLeague injury report", numberOfItems: data.injuries.entries.length },
    });
    const items = page.mainEntity.itemListElement;
    expect(items).toHaveLength(data.injuries.entries.length);
    expect(items.map((i) => i.position)).toEqual(items.map((_, n) => n + 1));
    expect(items.find((i) => i.url === `${SITE}/player/alberto-abalde/`)).toEqual({
      "@type": "ListItem",
      position: expect.any(Number),
      name: "Alberto Abalde",
      url: `${SITE}/player/alberto-abalde/`,
      description: "Out (toe), Real Madrid",
    });
    expect(items.find((i) => i.url === `${SITE}/player/justin-anderson/`)!.description).toBe("Not in squad, Dubai Basketball");
  });

  it("leaves out an entry whose player has no page", () => {
    const data = sampleData((d) => (d.injuries.entries[0].player_code = "999999"));
    const page = injuriesJsonLd(data) as { mainEntity: { numberOfItems: number; itemListElement: unknown[] } };
    expect(page.mainEntity.numberOfItems).toBe(data.injuries.entries.length - 1);
    expect(page.mainEntity.itemListElement).toHaveLength(data.injuries.entries.length - 1);
  });
});
