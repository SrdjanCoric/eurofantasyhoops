import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import PlayerSlots, { PLAYER_ROWS, type SlotId } from "@/components/PlayerSlots";

const card = (slot: SlotId) => ({ slot, card: <section className="card" data-test={slot} /> });

function layout(slots: SlotId[]) {
  const { container } = render(<PlayerSlots cards={slots.map(card)} />);
  const rows = [...container.querySelectorAll(":scope > .grid")] as HTMLElement[];
  const placed = (row: HTMLElement) =>
    [...row.children].map((el) => [el.querySelector("[data-test]")!.getAttribute("data-test"), el.className, (el as HTMLElement).style.cssText]);
  return { container, rows, placed };
}

describe("the slot table", () => {
  it("is the mock-up's rows 2 to 11, with each row's widths adding up to 12", () => {
    expect(PLAYER_ROWS.map((row) => row.map(([slot, width]) => `${slot}:${width}`).join(" "))).toEqual([
      "pl-fpts:7 pl-price:5",
      "pl-minutes:3 pl-consistency:3 pl-shooting:3 pl-splits:3",
      "pl-next:5 pl-dvp:3 pl-role:4",
      "pl-games:7 pl-records:5",
      "pl-shotmap:5 pl-stats:4 pl-shotchoice:3",
      "pl-averages:6 pl-trend:6",
      "pl-career:12",
      "pl-awards:12",
      "pl-opponents:6 pl-domestic:6",
      "pl-teammates:12",
    ]);
  });
});

describe("placing cards", () => {
  it("puts cards in table order whatever order they are given in, one grid per row that has a card", () => {
    const { rows, placed } = layout(["pl-teammates", "pl-price", "pl-fpts", "pl-career"]);
    expect(rows.map((r) => [...r.querySelectorAll("[data-test]")].map((c) => c.getAttribute("data-test")))).toEqual([
      ["pl-fpts", "pl-price"],
      ["pl-career"],
      ["pl-teammates"],
    ]);
    expect(placed(rows[0]).map(([, cls]) => cls)).toEqual(["slot s7", "slot s5"]);
  });

  it("gives a full row the standard width classes, which the stylesheet halves at 1100px and widens at 720px", () => {
    const { rows, placed } = layout(["pl-splits", "pl-minutes", "pl-shooting", "pl-consistency"]);
    expect(rows).toHaveLength(1);
    expect(rows[0].className).toBe("grid eq");
    expect(placed(rows[0])).toEqual([
      ["pl-minutes", "slot s3", ""],
      ["pl-consistency", "slot s3", ""],
      ["pl-shooting", "slot s3", ""],
      ["pl-splits", "slot s3", ""],
    ]);
  });

  it("shares a row with an empty slot among its cards in proportion to their widths", () => {
    const { rows, placed } = layout(["pl-dvp", "pl-next"]);
    expect(rows[0].className).toBe("grid eq part");
    expect(rows[0].style.getPropertyValue("--cols")).toBe("8");
    expect(placed(rows[0])).toEqual([
      ["pl-next", "slot", "--w: 5;"],
      ["pl-dvp", "slot", "--w: 3;"],
    ]);
  });

  it("shows a lone card of a row across the whole row", () => {
    const { rows, placed } = layout(["pl-role"]);
    expect(rows[0].style.getPropertyValue("--cols")).toBe("4");
    expect(placed(rows[0])).toEqual([["pl-role", "slot", "--w: 4;"]]);
  });

  it("takes no space at all with no cards", () => {
    const { container } = layout([]);
    expect(container.innerHTML).toBe("");
  });
});

describe("the stylesheet", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");

  it("stretches cards in one row to one height", () => {
    expect(css).toContain(".grid.eq{align-items:stretch}");
    expect(css).toContain(".slot{display:flex;flex-direction:column;min-width:0}.slot>*{flex:1");
  });

  it("lays a shared row out in proportion above 720px and every card full width at 720px and narrower", () => {
    expect(css).toContain(".grid.part{grid-template-columns:repeat(var(--cols),minmax(0,1fr))}.grid.part>.slot{grid-column:spanvar(--w)}");
    expect(css).toMatch(/@media\(max-width:720px\)\{[^@]*\.grid\.part>\.slot\{grid-column:1\/-1\}/);
  });

  it("halves 3, 4 and 5 wide cards and widens 7 wide cards at 1100px, and widens all at 720px", () => {
    expect(css).toContain("@media(max-width:1100px){.s3,.s4,.s5{grid-column:span6}.s7{grid-column:span12}}");
    expect(css).toMatch(/@media\(max-width:720px\)\{[^@]*\.s3,\.s4,\.s5,\.s6\{grid-column:span12\}/);
  });
});
