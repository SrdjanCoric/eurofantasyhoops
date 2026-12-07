import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Home from "@/app/(site)/page";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const root = path.resolve(__dirname, "..");
const css = readFileSync(path.join(root, "app", "site.css"), "utf8");
/** Every rule inside the stylesheet's multi-line `@media (max-width:720px)` blocks, joined. */
const phone = [...css.matchAll(/@media \(max-width:720px\)\{\n([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");

/** The declarations of the first top-level rule whose selector list is exactly `selector`. */
function rule(selector: string): string {
  const at = css.indexOf(`\n${selector}{`);
  return at < 0 ? "" : css.slice(at + selector.length + 2, css.indexOf("}", at));
}
/** The declarations of the phone rule whose selector list is exactly `selector`. */
function phoneRule(selector: string): string {
  const at = phone.indexOf(`  ${selector}{`);
  return at < 0 ? "" : phone.slice(at + selector.length + 3, phone.indexOf("}", at));
}

/** Every page source under app/ and components/. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? sources(file) : /\.tsx$/.test(name) ? [file] : [];
  });
}

describe("one gap between cards, at every width", () => {
  it("is 16px from 721px up and 12px on a phone, with the page's side margin 24px from 1101px, 20px from 721px, 16px on a phone", () => {
    expect(css).toContain(":root{--gap:16px;--break:28px;--title:24px;--side:24px}");
    expect(css).toContain("@media (min-width:721px) and (max-width:1100px){:root{--side:20px}}");
    expect(css).toContain("@media (max-width:720px){:root{--gap:12px;--break:20px;--title:16px;--side:16px}}");
    expect(rule(".page")).toContain("padding-left:max(var(--side),env(safe-area-inset-left,0px));padding-right:max(var(--side),env(safe-area-inset-right,0px))");
    expect(rule(".page")).toContain("gap:var(--gap)");
  });

  it("is the one value used between cards in a row, between rows and between stacked blocks", () => {
    expect(rule(".grid")).toContain("gap:var(--gap)");
    expect(rule(".stack")).toContain("gap:var(--gap)");
    expect(rule(".ovgrid")).toContain("gap:var(--gap)");
    expect(rule(".compare .slots")).toContain("gap:var(--gap)");
    expect(rule(".gloss")).toBe("margin-top:var(--gap)");
    expect(phone).not.toMatch(/(^|\n)\s*\.(grid|stack|page)\{[^}]*gap:/);
  });

  it("separates the dashboard's top row from the row under it: the dashboard's main stacks its blocks like every other page", () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<Home />), "text/html");
    const main = doc.querySelector("main#main")!;
    expect(main.className).toBe("stack");
    const grids = [...main.querySelectorAll(":scope > .grid")];
    expect(grids.map((g) => g.className)).toEqual(["grid topgrid", "grid"]);
  });

  it("leaves no page whose main element is not a stack, so no two blocks on any page can touch", () => {
    const mains = [...sources(path.join(root, "app")), ...sources(path.join(root, "components"))].flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return [...text.matchAll(/<(FoldPage|main id="main")[^>]*>/g)].map((m) => [path.relative(root, file), m[0]]);
    });
    // FoldPage's own main element takes the class its callers give it, checked here at every caller.
    const callers = mains.filter(([file]) => file !== path.join("components", "FoldPage.tsx"));
    expect(callers.length).toBeGreaterThan(10);
    expect(callers.filter(([, tag]) => !/className="stack[ "]/.test(tag))).toEqual([]);
  });
});

describe("the other spacing changes", () => {
  it("gives the players table a bigger break above it: 28px, 20px on a phone", () => {
    expect(rule(".players-section")).toBe("margin-top:calc(var(--break) - var(--gap))");
    expect(rule(".players-head")).toBe("margin-bottom:14px");
    expect(rule(".players-filters")).toBe("margin-bottom:16px");
    expect(phoneRule(".players-filters")).toBe("margin-bottom:12px");
  });

  it("sets player names in tables at the 13.5px row size, phones included, the compact standings club names staying at 12.5px", () => {
    expect(rule(".dt .who")).toContain("font-size:var(--fs-row)");
    expect(rule(".dt.compact .who")).toBe("font-size:var(--fs-detail)");
    expect(phoneRule(".dt .who")).toBe("font-size:var(--fs-row);gap:7px");
  });

  it("gives every card header a 28px minimum height and the dashboard's top-row headers one height", () => {
    expect(rule(".ch")).toContain("align-items:center");
    expect(rule(".ch")).toContain("min-height:28px");
    expect(css).toContain("@media (min-width:721px){.topgrid .ch{min-height:37px}}");
  });

  it("makes the filter controls 36px tall with 12.5px text and 10px between them", () => {
    expect(rule(".sel")).toMatch(/^height:36px;.*font:700 var\(--fs-detail\) var\(--font\)/);
    expect(rule(".rowbar")).toContain("gap:10px");
    expect(rule(".pfind input")).toContain("height:36px");
    expect(rule(".tgl")).toContain("height:36px");
  });

  it("makes tab and chip buttons 6px 12px with 12.5px text", () => {
    expect(rule(".seg button")).toContain("padding:6px 12px;font-size:var(--fs-detail)");
    expect(rule(".chips button")).toContain("padding:6px 12px;font-size:var(--fs-detail)");
    expect(rule(".ptabs button,.ptabs a")).toContain("padding:6px 12px;font-size:var(--fs-detail)");
  });

  it("evens plain table headers and the injury table's club rows", () => {
    expect(rule(".dt.plain th")).toContain("padding:11px 10px");
    expect(rule(".dt.inj tr.grp td")).toContain("padding:10px 14px");
  });

  it("gives the players, price, injuries and roster tables one header height (43px) and one player-row height (56px)", () => {
    expect(rule("#players-table thead th,#price-table thead th,#inj-table thead th,#inj-extra-table thead th,#roster-table thead th")).toBe("height:43px");
    expect(rule("#players-table td,#price-table td,#roster-table td")).toBe("height:56px");
    // The injury rows turn into stacked blocks on a phone, so their height is set from 721px only.
    expect(css).toContain("@media (min-width:721px){.dt.inj tr[data-row] td{height:56px}}");
  });

  it("puts 24px (16px on a phone) under a page's title card", () => {
    expect(rule(".stack>.band,.stack>.phero")).toBe("margin-bottom:calc(var(--title) - var(--gap))");
  });

  it("pads phone cards 16px", () => {
    expect(phoneRule(".card")).toBe("padding:16px;border-radius:18px");
  });
});
