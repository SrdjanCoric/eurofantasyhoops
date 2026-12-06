import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { foldText } from "@/lib/compare";
import type { SiteData } from "@/lib/site-data";
import { compareProps, FOUR, HIFI, renderCompare, text, VEZENKOV, WRIGHT } from "./compare-helpers";

beforeEach(() => localStorage.clear());

const names = (options: HTMLElement[]) => options.map((o) => text(o.querySelector(".sg-name")));

const renameSaric = (d: SiteData) => {
  d.players.find((p) => p.slug === "dario-saric")!.name = "Dario Šarić";
};

describe("/compare/: picking players by name", () => {
  it("the add box finds a player by any part of his name and fills the first empty slot", () => {
    const { pick, addBox, slotNames, table } = renderCompare({ players: [WRIGHT] });
    pick(addBox(), "ezenk", "Sasha Vezenkov");
    expect(slotNames()).toEqual(["Wright", "Vezenkov", null, null]);
    expect(addBox()).toHaveValue("");
    expect([...table()!.querySelectorAll("thead th")].map((th) => text(th))).toEqual(["Per game, season 26/27", "Wright", "Vezenkov"]);
  });

  it("ignores case and accents in both the query and the name", () => {
    const props = compareProps(renameSaric);
    const { type, addBox, options } = renderCompare({ props });
    for (const query of ["SARIC", "šarić", "Šar"]) {
      type(addBox(), query);
      expect(names(options())).toContain("Dario Šarić");
    }
    expect(foldText("Šarić")).toBe("saric");
  });

  it("lists at most eight players, highest fantasy points first", () => {
    const props = compareProps();
    const { type, addBox, options } = renderCompare({ props });
    type(addBox(), "a");
    const expected = props.players
      .filter((p) => foldText(p.name).includes("a"))
      .sort((x, y) => y.stats.fantasy_points - x.stats.fantasy_points)
      .slice(0, 8)
      .map((p) => p.name);
    expect(names(options())).toEqual(expected);
    expect(options()).toHaveLength(8);
  });

  it("leaves out players already picked", () => {
    const { type, addBox, options } = renderCompare({ players: [VEZENKOV] });
    type(addBox(), "vezenkov");
    expect(names(options())).not.toContain("Sasha Vezenkov");
  });

  it("arrow keys and Enter pick from the list", () => {
    const { type, addBox, options, slotNames } = renderCompare();
    type(addBox(), "wright");
    const listed = names(options());
    fireEvent.keyDown(addBox(), { key: "ArrowDown" });
    fireEvent.keyDown(addBox(), { key: "ArrowDown" });
    expect(options()[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(addBox(), { key: "Enter" });
    expect(slotNames()[0]).toBe(listed[1].split(" ").slice(1).join(" "));
    expect(options()).toHaveLength(0);
  });

  it("Enter with no suggestion highlighted picks the first, in the add box and in an empty slot's box", () => {
    const { type, addBox, slot, slotNames } = renderCompare({ players: [WRIGHT] });
    type(addBox(), "vezen");
    fireEvent.keyDown(addBox(), { key: "Enter" });
    expect(slotNames()).toEqual(["Wright", "Vezenkov", null, null]);
    expect(addBox()).toHaveValue("");
    const box = slot(3).querySelector("input")!;
    type(box, "diarra");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(slotNames()).toEqual(["Wright", "Vezenkov", "Diarra", null]);
  });

  it("Enter with nothing listed does nothing", () => {
    const { type, addBox, slotNames } = renderCompare({ players: [WRIGHT] });
    type(addBox(), "zzzz");
    fireEvent.keyDown(addBox(), { key: "Enter" });
    expect(slotNames()).toEqual(["Wright", null, null, null]);
  });

  it("on a phone an empty slot's half-width box says just Search; the add box keeps its full placeholder", () => {
    const { slot, addBox } = renderCompare({ players: [WRIGHT], width: 390 });
    expect(slot(2).querySelector("input")).toHaveAttribute("placeholder", "Search");
    expect(addBox()).toHaveAttribute("placeholder", "Search by name…");
  });

  it("an empty slot's own search box fills that slot", () => {
    const { slot, pick, slotNames } = renderCompare({ players: [VEZENKOV, WRIGHT, HIFI] });
    fireEvent.click(slot(2).querySelector("button.x")!);
    pick(slot(2).querySelector("input")!, "diarra", "Aliou Diarra");
    expect(slotNames()).toEqual(["Vezenkov", "Diarra", "Hifi", null]);
  });

  it("the add box is disabled while all four slots are full", () => {
    const { addBox, slot } = renderCompare({ players: FOUR });
    expect(addBox()).toBeDisabled();
    fireEvent.click(slot(4).querySelector("button.x")!);
    expect(addBox()).not.toBeDisabled();
  });
});
