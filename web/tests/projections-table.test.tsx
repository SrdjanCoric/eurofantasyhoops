import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import {
  DIARRA,
  HIFI,
  PUNTER,
  VEZENKOV,
  WRIGHT,
  blank,
  entry,
  price,
  projections,
  projectionsProps,
  pts,
  rename,
  renderProjections,
  text,
} from "./projections-helpers";
import { sampleData } from "./standings-helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ROUNDS = [16, 17, 18];

describe("the expected fantasy points table", () => {
  it("lists every player of the file who has credits, once", () => {
    const data = sampleData();
    const priced = new Set(data.allPlayers.players.filter((p) => p.credits !== null).map((p) => p.code));
    const expected = data.projections.players.filter((p) => priced.has(p.code)).length;
    expect(expected).toBeLessThan(data.projections.players.length);
    const page = renderProjections();
    expect(page.rows()).toHaveLength(expected);
    expect(text(page.$("#proj-count"))).toBe(`${expected} of ${expected} players`);
  });

  it("leaves out a player without credits", () => {
    const page = renderProjections({
      props: projectionsProps(projections([16], [entry(VEZENKOV, [pts(16, "ASV", true, 10)]), entry(HIFI, [pts(16, "ASV", true, 10)])]), price(HIFI, null)),
    });
    expect(page.names()).toEqual(["Sasha Vezenkov"]);
  });

  it("shows the player, position, club, credits, the five kinds of round cell, Total and Pts/credit", () => {
    const page = renderProjections({
      props: projectionsProps(
        projections(ROUNDS, [
          entry(VEZENKOV, [pts(16, "ASV", true, 30.3, 1), pts(17, "PAN", false, 24.8, null), blank(18, "out", "PRS", false)]),
          entry(HIFI, [blank(16, "unknown", "MUN", false), blank(17, "played", "BAR", true), blank(18, "no_game")]),
        ]),
      ),
    });
    expect(page.headers()).toEqual(["Player", "Pos", "Club", "Credits", "R16", "R17", "R18", "Total", "Pts/credit"]);
    const v = (label: string) => page.cell("Sasha Vezenkov", label);
    expect(v("Player").querySelector("a")!.getAttribute("href")).toBe("/player/sasha-vezenkov/");
    expect(v("Player").querySelector(".av")).not.toBeNull();
    expect(text(v("Pos"))).toBe("F");
    expect(text(v("Club"))).toBe("OLY");
    expect(v("Club").querySelector(".crest")).not.toBeNull();
    expect(text(v("Credits"))).toBe("20.1");

    expect(text(v("R16"))).toBe("vs ASV 1 30.3");
    expect(v("R16").querySelector(".fdr")!.className).toBe("fdr f1");
    expect(text(v("R17"))).toBe("at PAO 24.8");
    expect(v("R17").querySelector(".fdr")).toBeNull();
    expect(text(v("R18"))).toBe("at PBB Out —");
    expect(v("R18").querySelector(".pill.st-out")).not.toBeNull();
    expect(v("R18").querySelector(".fdr")).toBeNull();

    // (30.3 + 24.8) / 2 rounds / 20.1 credits = 1.3706
    expect(text(v("Total"))).toBe("55.1");
    expect(text(v("Pts/credit"))).toBe("1.37");

    const h = (label: string) => page.cell("Nadir Hifi", label);
    expect(text(h("R16"))).toBe("at BAY —");
    expect(h("R16").querySelector(".pill")).toBeNull();
    expect(text(h("R17"))).toBe("vs BAR —");
    expect(text(h("R18"))).toBe("—");
    expect(text(h("Total"))).toBe("—");
    expect(text(h("Pts/credit"))).toBe("—");
  });

  it("highlights the first round's column", () => {
    const page = renderProjections({ props: projectionsProps(projections(ROUNDS, [entry(VEZENKOV, [pts(16, "ASV", true, 1), pts(17, "ASV", true, 1), pts(18, "ASV", true, 1)])])) });
    expect(["R16", "R17", "R18"].map((r) => page.cell("Sasha Vezenkov", r).classList.contains("hi"))).toEqual([true, false, false]);
  });
});

describe("sorting the table", () => {
  const rows = projections(ROUNDS, [
    entry(VEZENKOV, [pts(16, "ASV", true, 20), pts(17, "ASV", true, 5), pts(18, "ASV", true, 5)]), // OLY F 20.1, total 30
    entry(HIFI, [blank(16, "out"), pts(17, "ASV", true, 9), pts(18, "ASV", true, 9)]), // PBB G 16.8, total 18
    entry(DIARRA, [pts(16, "ASV", true, 25), blank(17, "out"), blank(18, "unknown")]), // VIR C 12.9, total 25
    entry(WRIGHT, [blank(16, "out"), blank(17, "out"), blank(18, "unknown")]), // MIL C 15.5, no total
    entry(PUNTER, [pts(16, "ASV", true, 12), pts(17, "ASV", true, 12), blank(18, "no_game")]), // BAR G 13.2, total 24
  ]);

  it("opens sorted by the first round, highest first, with empty cells last", () => {
    const page = renderProjections({ props: projectionsProps(rows) });
    expect(page.header("R16").getAttribute("aria-sort")).toBe("descending");
    expect(page.names()).toEqual(["Aliou Diarra", "Sasha Vezenkov", "Kevin Punter", "Moses Wright", "Nadir Hifi"]);
  });

  it("sorts text columns A to Z first and number columns highest first; a second click reverses; empty values stay last", () => {
    const page = renderProjections({ props: projectionsProps(rows, rename(DIARRA, "Álvaro Diarra")) });
    page.sortBy("Player");
    expect(page.header("Player").getAttribute("aria-sort")).toBe("ascending");
    expect(page.names()).toEqual(["Álvaro Diarra", "Kevin Punter", "Moses Wright", "Nadir Hifi", "Sasha Vezenkov"]);
    page.sortBy("Player");
    expect(page.names()).toEqual(["Sasha Vezenkov", "Nadir Hifi", "Moses Wright", "Kevin Punter", "Álvaro Diarra"]);

    page.sortBy("Club");
    expect(page.rows().map((r) => text(r.children[2]))).toEqual(["BAR", "MIL", "OLY", "PBB", "VIR"]);
    page.sortBy("Pos");
    expect(page.rows().map((r) => text(r.children[1]))).toEqual(["C", "C", "F", "G", "G"]);

    page.sortBy("Credits");
    expect(page.names()).toEqual(["Sasha Vezenkov", "Nadir Hifi", "Moses Wright", "Kevin Punter", "Álvaro Diarra"]);

    page.sortBy("Total");
    expect(page.header("Total").getAttribute("aria-sort")).toBe("descending");
    expect(page.names()).toEqual(["Sasha Vezenkov", "Álvaro Diarra", "Kevin Punter", "Nadir Hifi", "Moses Wright"]);
    page.sortBy("Total");
    expect(page.header("Total").getAttribute("aria-sort")).toBe("ascending");
    expect(page.names()).toEqual(["Nadir Hifi", "Kevin Punter", "Álvaro Diarra", "Sasha Vezenkov", "Moses Wright"]);

    page.sortBy("R17");
    expect(page.names().slice(0, 3)).toEqual(["Kevin Punter", "Nadir Hifi", "Sasha Vezenkov"]);
    page.sortBy("R17");
    expect(page.names()).toEqual(["Sasha Vezenkov", "Nadir Hifi", "Kevin Punter", "Álvaro Diarra", "Moses Wright"]);

    page.sortBy("R16");
    page.sortBy("R16");
    expect(page.names()).toEqual(["Kevin Punter", "Sasha Vezenkov", "Álvaro Diarra", "Moses Wright", "Nadir Hifi"]);
  });

  it("sorts Pts/credit by the unrounded value, highest first", () => {
    // Vezenkov 30/3/20.1 = 0.498, Hifi 18/2/16.8 = 0.536, Diarra 25/1/12.9 = 1.938, Punter 24/2/13.2 = 0.909
    const page = renderProjections({ props: projectionsProps(rows) });
    page.sortBy("Pts/credit");
    expect(page.names()).toEqual(["Aliou Diarra", "Kevin Punter", "Nadir Hifi", "Sasha Vezenkov", "Moses Wright"]);
  });

  it("works on a phone, where the columns are in the phone order", () => {
    const page = renderProjections({ width: 390, props: projectionsProps(rows) });
    page.sortBy("Club");
    expect(page.rows().map((r) => text(r.children[page.headers().indexOf("Club")]))).toEqual(["BAR", "MIL", "OLY", "PBB", "VIR"]);
  });
});
