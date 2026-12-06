import { describe, expect, it } from "vitest";
import { generateStaticParams as clubParams } from "@/app/(site)/club/[code]/page";
import { generateStaticParams as playerParams } from "@/app/(site)/player/[slug]/page";
import { dynamic, GET } from "@/app/search-index.json/route";
import { buildSearchIndex, type SearchEntry } from "@/lib/search";
import { readSiteData, type SiteData } from "@/lib/site-data";

const data = readSiteData();
const noImages = () => null;

/** A copy of the sample data with one edit made to it. */
function edited(edit: (d: SiteData) => void): SiteData {
  const copy = structuredClone(data);
  edit(copy);
  return copy;
}

describe("the search index", () => {
  it("has one entry per player page and one per club page, and every address is a built page", async () => {
    const index = buildSearchIndex(data, noImages);
    const players = index.filter((e) => e.kind === "player");
    const clubs = index.filter((e) => e.kind === "club");
    expect(players).toHaveLength(data.players.length);
    expect(clubs).toHaveLength(data.clubs.length);
    expect(index).toHaveLength(players.length + clubs.length);

    const playerPages = (await playerParams()).map(({ slug }) => `/player/${slug}/`);
    const clubPages = (await clubParams()).map(({ code }) => `/club/${code}/`);
    expect(players.map((e) => e.href).sort()).toEqual([...playerPages].sort());
    expect(clubs.map((e) => e.href).sort()).toEqual([...clubPages].sort());
  });

  it("names a player as the page does, with the fantasy club abbreviation and position letter", () => {
    const index = buildSearchIndex(data, noImages);
    const wright = data.players.find((p) => p.slug === "moses-wright")!;
    expect(index.find((e) => e.href === "/player/moses-wright/")).toEqual<SearchEntry>({
      kind: "player",
      name: "Moses Wright",
      sub: "MIL · C",
      href: "/player/moses-wright/",
      image: null,
    });
    expect(wright.club).toBe("MIL");

    // The league code BAS is the fantasy game's KBA.
    const baskonia = data.players.find((p) => p.club === "BAS" && p.position === "Guard")!;
    expect(index.find((e) => e.href === `/player/${baskonia.slug}/`)!.sub).toBe("KBA · G");
  });

  it("marks a player who has left his club, as the players table does", () => {
    // Justin Anderson's Dubai registration ended on 3 December 2026 (players.json `left_club_on`).
    expect(buildSearchIndex(data, noImages).find((e) => e.href === "/player/justin-anderson/")!.sub).toBe("DUB · F · left");
  });

  it("leaves out the position and its dot when the position is not known", () => {
    const slug = data.players[0].slug;
    const index = buildSearchIndex(
      edited((d) => {
        d.players[0].position = null;
      }),
      noImages,
    );
    const club = data.clubs.find((c) => c.code === data.players[0].club)!;
    expect(index.find((e) => e.href === `/player/${slug}/`)!.sub).toBe(club.fantasy_code);
  });

  it("names a club in full with its fantasy abbreviation, at its lower-case league code", () => {
    const index = buildSearchIndex(data, noImages);
    expect(index.find((e) => e.href === "/club/bas/")).toEqual<SearchEntry>({
      kind: "club",
      name: "Kosner Baskonia Vitoria-Gasteiz",
      sub: "KBA",
      href: "/club/bas/",
      image: null,
    });
    expect(index.find((e) => e.href === "/club/oly/")!.name).toBe("Olympiacos Piraeus");
  });

  it("gives the photo or crest address the pages use, or null", () => {
    const withFiles = edited((d) => {
      d.players[0].photo_file = "images/players/p0.jpg";
      d.clubs[0].crest_file = "images/clubs/c0.png";
    });
    const seen: (string | null)[] = [];
    const index = buildSearchIndex(withFiles, (file) => {
      seen.push(file);
      return file === null ? null : `/${file}`;
    });
    expect(index.find((e) => e.href === `/player/${data.players[0].slug}/`)!.image).toBe("/images/players/p0.jpg");
    expect(index.find((e) => e.href === `/club/${data.clubs[0].code.toLowerCase()}/`)!.image).toBe("/images/clubs/c0.png");
    expect(index.filter((e) => e.image !== null)).toHaveLength(2);
    // Each player's thumbnail is asked for first, then his photo when there is no thumbnail.
    expect(seen).toHaveLength(2 * data.players.length + data.clubs.length);
  });

  it("is served at /search-index.json as a static file built from the site data", async () => {
    expect(dynamic).toBe("force-static");
    const response = await GET();
    expect(response.headers.get("content-type")).toMatch(/application\/json/);
    // The sample data names no saved images, so the images setting does not change the answer.
    expect(await response.json()).toEqual(buildSearchIndex(data, noImages));
  });
});
