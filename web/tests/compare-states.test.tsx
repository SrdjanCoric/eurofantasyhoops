import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { foldKey } from "@/lib/fold";
import { builtCompare, FOUR, renderCompare, text, VEZENKOV, WRIGHT } from "./compare-helpers";

beforeEach(() => localStorage.clear());

const SITE_CSS = readFileSync(path.resolve("app", "site.css"), "utf8");
/** The rules inside the 720px phone block that follows the compare page's marker comment. */
const PHONE_CSS = (() => {
  const from = SITE_CSS.indexOf("/* compare page */");
  return SITE_CSS.slice(SITE_CSS.indexOf("@media (max-width:720px)", from));
})();

describe("/compare/: empty and one-player states", () => {
  it("with no player picked shows only the slots and the Add player bar", () => {
    const view = renderCompare();
    expect(view.$("#slots")).not.toBeNull();
    expect(text(view.$(".addbar h2"))).toBe("Add player");
    for (const gone of ["#compare-table", "#cmp-chart", "#cmp-quick", "#cmp-ranks"]) expect(view.$(gone)).toBeNull();
  });

  it("the built page is that empty state: four empty slots and no cards", () => {
    const doc = builtCompare();
    expect(doc.querySelectorAll("#slots .slot.empty")).toHaveLength(4);
    expect(doc.querySelector("#compare-table")).toBeNull();
    expect(doc.querySelector("[data-fold]")).toBeNull();
  });

  it("with one player shows the table, chart and his rank card for him alone, and no quick read", () => {
    const view = renderCompare({ players: [VEZENKOV] });
    expect(view.$$("#compare-table thead th")).toHaveLength(2);
    expect(view.$$("#cmp-chart [data-slot]")).toHaveLength(1);
    expect(view.$$("#cmp-ranks [data-fold-id^='cmp-rank-']")).toHaveLength(1);
    expect(view.$("#cmp-quick")).toBeNull();
  });

  it("removing the last player hides the table, chart, tiles and rank cards again", () => {
    const view = renderCompare({ players: [VEZENKOV, WRIGHT] });
    fireEvent.click(view.$("#compare-clear")!);
    for (const gone of ["#compare-table", "#cmp-chart", "#cmp-quick", "#cmp-ranks"]) expect(view.$(gone)).toBeNull();
  });
});

describe("/compare/: phone layout", () => {
  it("keeps every picked player in the table on a phone: no column is hidden and the table is fixed to the screen", () => {
    const view = renderCompare({ players: FOUR, width: 390 });
    expect(view.$$("#compare-table thead th")).toHaveLength(5);
    expect(view.table()).toHaveClass("cmp");
    expect(PHONE_CSS).toMatch(/\.compare \.cmp\{[^}]*table-layout:fixed;width:100%/);
    expect(PHONE_CSS).toMatch(/\.compare \.tw>table\.cmp thead th\{position:sticky;top:calc\(56px/);
  });

  it("stacks the slots with a small photo, shortens the chart and puts rank cards in one column (two up to 1000px)", () => {
    expect(PHONE_CSS).toMatch(/\.compare \.slot:not\(\.empty\)\{[^}]*grid-template-columns:40px minmax\(0,1fr\)/);
    expect(PHONE_CSS).toMatch(/\.compare #cmp-chart\{height:250px\}/);
    expect(PHONE_CSS).toMatch(/\.compare \.slots\.pc\{grid-template-columns:minmax\(0,1fr\)\}/);
    expect(SITE_CSS).toMatch(/@media \(max-width:1000px\)\{\.compare \.slots\.pc\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}\}/);
  });
});

describe("/compare/: collapsible sections on a phone", () => {
  it("the chart card starts closed with the best single round as its summary", () => {
    const view = renderCompare({ players: FOUR, width: 390 });
    const card = view.section("cmp-chart-card")!;
    expect(card).toHaveAttribute("data-fold", "closed");
    expect(card).toHaveClass("is-shut");
    expect(text(card.querySelector(".fold-sum"))).toBe("Vezenkov best at 45.1");
  });

  it("each rank card starts closed with its fantasy points and per-credit percentiles as its summary", () => {
    const view = renderCompare({ players: [VEZENKOV, WRIGHT], width: 390 });
    const card = view.section("cmp-rank-2")!;
    expect(card).toHaveAttribute("data-fold", "closed");
    expect(card).toHaveClass("is-shut");
    expect(text(card.querySelector(".fold-sum"))).toBe("Fantasy points 95 · per credit 76");
  });

  it("remembers the visitor's choice", () => {
    const view = renderCompare({ players: [VEZENKOV], width: 390 });
    fireEvent.click(view.section("cmp-chart-card")!.querySelector(".fold-tg")!);
    expect(localStorage.getItem(foldKey("compare", "cmp-chart-card"))).toBe("1");
    view.unmount();
    expect(renderCompare({ players: [VEZENKOV], width: 390 }).section("cmp-chart-card")).not.toHaveClass("is-shut");
  });

  it("is an ordinary open card above 720px", () => {
    const view = renderCompare({ players: [VEZENKOV], width: 1280 });
    expect(view.section("cmp-chart-card")).not.toHaveClass("is-shut");
    expect(view.section("cmp-rank-1")!.querySelector(".fold-tg")).toBeNull();
  });
});
