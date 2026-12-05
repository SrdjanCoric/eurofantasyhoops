import { describe, expect, it } from "vitest";
import { CLUB_LIMIT, matchSearch, PLAYER_LIMIT, type SearchEntry } from "@/lib/search";

const player = (name: string, sub: string): SearchEntry => ({
  kind: "player",
  name,
  sub,
  href: `/player/${name.toLowerCase().replace(/\s+/g, "-")}/`,
  image: null,
});
const club = (name: string, sub: string): SearchEntry => ({
  kind: "club",
  name,
  sub,
  href: `/club/${sub.toLowerCase()}/`,
  image: null,
});

const names = (entries: SearchEntry[]) => entries.map((e) => e.name);

describe("header search matching", () => {
  it("finds nothing for an empty or blank query", () => {
    const index = [player("Moses Wright", "MIL · C"), club("Armani Olimpia Milan", "MIL")];
    expect(matchSearch("", index)).toEqual({ players: [], clubs: [] });
    expect(matchSearch("   ", index)).toEqual({ players: [], clubs: [] });
  });

  it("ignores letter case, accents and the spaces around the query", () => {
    const index = [player("Marko Gudurić", "FBT · F"), player("Marko Guduric", "FBT · F"), player("Moses Wright", "MIL · C")];
    expect(names(matchSearch("gudu", index).players)).toEqual(["Marko Guduric", "Marko Gudurić"]);
    expect(names(matchSearch("  GUDURIĆ ", index).players)).toHaveLength(2);
    expect(names(matchSearch("Gudúric", index).players)).toHaveLength(2);
  });

  it("looks in the small line as well as the name, so a club's code lists its players", () => {
    const index = [
      player("Moses Wright", "MIL · C"),
      player("Miles Norris", "BAY · F"),
      player("Sasha Vezenkov", "OLY · F"),
      club("Armani Olimpia Milan", "MIL"),
      club("Olympiacos Piraeus", "OLY"),
    ];
    const hit = matchSearch("mil", index);
    expect(names(hit.players)).toEqual(["Miles Norris", "Moses Wright"]);
    expect(names(hit.clubs)).toEqual(["Armani Olimpia Milan"]);
  });

  it("puts names that start with the query first, then a later word, then the rest, each A to Z", () => {
    const index = [
      player("Zeke Amar", "PAR · G"),
      player("Mario Hezonja", "RMB · F"),
      player("Amir Ziv", "TEL · G"),
      player("Tamar Bello", "ZAL · C"),
      player("Ámos Kay", "VIR · G"),
      player("Bo Jean-Amadou", "ASV · F"),
      player("Kim Lee", "AMA · G"),
    ];
    expect(names(matchSearch("am", index).players)).toEqual([
      // the name starts with the query (accents ignored, A to Z without accents)
      "Amir Ziv",
      "Ámos Kay",
      // a later word starts with it, a hyphen also starting a word
      "Bo Jean-Amadou",
      "Zeke Amar",
      // anywhere else in the name or the small line
      "Kim Lee",
      "Tamar Bello",
    ]);
  });

  it("keeps players and clubs apart and stops at 8 players and 5 clubs", () => {
    const players = Array.from({ length: 12 }, (_, i) => player(`Test Player ${String.fromCharCode(76 - i)}`, "MIL · G"));
    const clubs = Array.from({ length: 7 }, (_, i) => club(`Test Club ${String.fromCharCode(71 - i)}`, `T${i}`));
    const hit = matchSearch("test", [...clubs, ...players]);
    expect(PLAYER_LIMIT).toBe(8);
    expect(CLUB_LIMIT).toBe(5);
    expect(names(hit.players)).toEqual(["A", "B", "C", "D", "E", "F", "G", "H"].map((l) => `Test Player ${l}`));
    expect(names(hit.clubs)).toEqual(["A", "B", "C", "D", "E"].map((l) => `Test Club ${l}`));
    expect(hit.players.every((e) => e.kind === "player")).toBe(true);
    expect(hit.clubs.every((e) => e.kind === "club")).toBe(true);
  });

  it("keeps the order rule ahead of the limit", () => {
    const later = Array.from({ length: 9 }, (_, i) => player(`Aa${i} Zed`, "MIL · G"));
    const hit = matchSearch("zed", [...later, player("Zed Last", "MIL · G")]);
    expect(hit.players[0].name).toBe("Zed Last");
    expect(hit.players).toHaveLength(8);
  });
});
