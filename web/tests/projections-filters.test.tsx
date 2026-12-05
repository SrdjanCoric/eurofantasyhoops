import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent } from "@testing-library/react";
import {
  BRYANT,
  DIARRA,
  FOURNIER,
  HIFI,
  MALEDON,
  PUNTER,
  VEZENKOV,
  WRIGHT,
  entry,
  price,
  projections,
  projectionsProps,
  pts,
  renderProjections,
  text,
} from "./projections-helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const one = (points: number) => [pts(16, "ASV", true, points)];
// Credits: Vezenkov OLY F 20.1, Hifi PBB G 16.8, Diarra VIR C 12.9, Wright MIL C 15.5,
// Bryant HTA G 17.4, Punter BAR G 14 (set below), Fournier OLY G 10.4, Maledon RMB G 13.8.
const data = projectionsProps(
  projections(
    [16],
    [
      entry(VEZENKOV, one(30)),
      entry(HIFI, one(29)),
      entry(DIARRA, one(28)),
      entry(WRIGHT, one(27)),
      entry(BRYANT, one(26)),
      entry(PUNTER, one(25)),
      entry(FOURNIER, one(24)),
      entry(MALEDON, one(23)),
    ],
  ),
  price(PUNTER, 14),
);

describe("the filter bar", () => {
  it("offers the positions, every club in the table A to Z by abbreviation, and the price caps", () => {
    const page = renderProjections({ props: data });
    const options = (id: string) => [...page.$(`#${id}`)!.querySelectorAll("option")].map((o) => o.textContent);
    expect(options("proj-pos")).toEqual(["All positions", "Guard", "Forward", "Center"]);
    expect(options("proj-club")).toEqual(["All clubs", "BAR", "HTA", "MIL", "OLY", "PBB", "RMB", "VIR"]);
    expect(options("proj-price")).toEqual(["Any price", "Up to 12 credits", "Up to 14 credits", "Up to 16 credits", "Up to 18 credits"]);
    expect(text(page.$("#proj-count"))).toBe("8 of 8 players");
    expect(page.$("#proj-empty")).toBeNull();
  });

  it("filters by position, club and maximum price together, with the price cap included", () => {
    const page = renderProjections({ props: data });
    page.choose("proj-pos", "G");
    expect(page.names()).toEqual(["Nadir Hifi", "Elijah Bryant", "Kevin Punter", "Evan Fournier", "Theo Maledon"]);
    expect(text(page.$("#proj-count"))).toBe("5 of 8 players");
    page.choose("proj-price", "14");
    expect(page.names()).toEqual(["Kevin Punter", "Evan Fournier", "Theo Maledon"]);
    page.choose("proj-club", "OLY");
    expect(page.names()).toEqual(["Evan Fournier"]);
    expect(text(page.$("#proj-count"))).toBe("1 of 8 players");
  });

  it("says so when nothing matches, and Reset clears all three filters", () => {
    const page = renderProjections({ props: data });
    page.choose("proj-club", "VIR");
    page.choose("proj-price", "12");
    expect(page.names()).toEqual([]);
    expect(text(page.$("#proj-count"))).toBe("0 of 8 players");
    expect(text(page.$("#proj-empty"))).toBe("No player matches these filters. Try a higher price or another club.");
    page.choose("proj-pos", "C");
    fireEvent.click(page.$("#proj-reset")!);
    expect((page.$("#proj-pos") as HTMLSelectElement).value).toBe("");
    expect((page.$("#proj-club") as HTMLSelectElement).value).toBe("");
    expect((page.$("#proj-price") as HTMLSelectElement).value).toBe("");
    expect(page.names()).toHaveLength(8);
    expect(page.$("#proj-empty")).toBeNull();
  });

  it("leaves the captain picks alone", () => {
    const page = renderProjections({ props: data });
    const before = page.picks().map((p) => text(p));
    page.choose("proj-pos", "C");
    page.choose("proj-price", "12");
    expect(page.picks().map((p) => text(p))).toEqual(before);
    expect(before).toHaveLength(5);
  });

  it("keeps the filters when the table is sorted", () => {
    const page = renderProjections({ props: data });
    page.choose("proj-pos", "C");
    page.sortBy("Player");
    expect(page.names()).toEqual(["Aliou Diarra", "Moses Wright"]);
  });
});
