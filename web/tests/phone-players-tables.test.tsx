import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { snapTail } from "@/components/ColumnSnap";
import { HIDDEN_KEY, PHONE_HIDDEN, PHONE_HIDDEN_KEY, defaultOrder, isWindowOnly, orderKey, phoneColumns } from "@/lib/all-players";
import { props, renderTable } from "./all-players-helpers";
import { text } from "./standings-helpers";

const css = readFileSync(path.resolve("app", "site.css"), "utf8");
/** Every rule inside the stylesheet's `@media (max-width:720px)` blocks, joined. */
const phone = [...css.matchAll(/@media \(max-width:720px\)\{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");

/** The declarations of the phone rule whose selector list is exactly `selector`. */
function phoneRule(selector: string): string {
  const at = phone.indexOf(`\n  ${selector}{`);
  return at < 0 ? "" : phone.slice(at + selector.length + 4, phone.indexOf("}", at));
}

describe("players tables on a phone (dashboard, club roster)", () => {
  it("keep the Player column pinned on the left of a sideways-scrolling box", () => {
    const { table } = renderTable(props(), 390);
    expect(table()).toHaveClass("dt", "sticky");
    expect(table().closest(".tw")).not.toBeNull();
    expect(css).toContain(".dt.sticky th:first-child,.dt.sticky td:first-child{position:sticky;left:0;z-index:1}");
  });

  it("give the Player column a comfortable set width, so names are not squeezed into narrow lines", () => {
    expect(phoneRule("#players-table td:first-child .who,#roster-table td:first-child .who")).toBe("width:min(46vw,172px);max-width:none");
    expect(phone).not.toMatch(/width:36vw/);
    expect(phone).not.toMatch(/#roster-table td:first-child \.who\{[^}]*width:136px/);
  });

  it("let every other column keep its natural width, with room on both sides, never squeezed or wrapped", () => {
    expect(phoneRule("#players-table th:not(:first-child),#players-table td:not(:first-child),#roster-table th:not(:first-child),#roster-table td:not(:first-child)")).toBe(
      "padding-inline:10px;white-space:nowrap",
    );
  });

  it("draw a thin line under every row and a slightly stronger one under the header row", () => {
    expect(phoneRule("#players-table td,#roster-table td")).toBe("border-bottom:1px solid var(--line2)");
    expect(phoneRule("#players-table thead th,#roster-table thead th")).toBe(
      "box-shadow:inset 0 -1px 0 color-mix(in srgb,var(--ink) 24%,transparent)",
    );
  });

  it("fade the right edge while columns are still hidden there", () => {
    expect(css).toContain(".tw.scroll.more-r{-webkit-mask-image:linear-gradient(to right,var(--ink) calc(100% - 30px),transparent)");
    expect(css).toContain(".tw.more-r,.chartbox.more-r{-webkit-mask-image:linear-gradient(to right,var(--ink) calc(100% - 30px),transparent)");
  });
});

const CONSISTENCY = ["Min PIR", "Max PIR", "Spread", "Above avg"];

describe("the consistency columns on a phone", () => {
  it("are the last four columns in phone order but vs season, which shows only on Last 5 / Last 3", () => {
    expect(phoneColumns().at(-1)!.key).toBe("vs");
    expect(phoneColumns().filter((c) => !isWindowOnly(c)).slice(-4).map((c) => c.label)).toEqual(CONSISTENCY);
  });

  it("have no width rule of their own: no phone rule sizes a column by its place", () => {
    expect(phone).not.toMatch(/#players-table[^{]*nth-(last-)?child[^{]*\{[^}]*width/);
  });
});

describe("the players table's sideways swipe on a phone", () => {
  it("snaps to whole columns, each lining up with the pinned Player column's right edge", () => {
    expect(phoneRule("#all-players .players-scroll")).toBe("scroll-snap-type:x mandatory;scroll-padding-inline-start:var(--pin,0px)");
    expect(phoneRule("#players-table th:not(:first-child)")).toBe("scroll-snap-align:start");
  });

  it("ends with room for the last column, so the swipe can stop on every column start", () => {
    expect(phoneRule("#players-table")).toBe("padding-inline-end:var(--tail,0px)");
  });

  it("keeps a solid pinned Player column with a clear right edge that columns slide under", () => {
    expect(css).toContain(".dt.sticky td:first-child{background:var(--card);");
    expect(css).toMatch(/\.dt th\{background:var\(--tile\);/);
    expect(phoneRule("#players-table td:first-child")).toBe(
      "box-shadow:inset -1px 0 0 var(--line2),7px 0 9px -7px var(--line2)",
    );
    expect(phoneRule("#players-table thead th:first-child")).toBe(
      "box-shadow:inset 0 -1px 0 color-mix(in srgb,var(--ink) 24%,transparent),inset -1px 0 0 var(--line2),7px 0 9px -7px var(--line2)",
    );
  });
});

describe("the players table's scroll box on a phone", () => {
  it("is one screen tall less the sticky site header, its Player column pinned", () => {
    const { table } = renderTable(props(), 390);
    const box = table().closest<HTMLElement>(".players-scroll")!;
    expect(box).toHaveClass("tw", "scroll");
    expect(phoneRule(".players-scroll")).toBe("max-height:calc(100svh - 56px - env(safe-area-inset-top,0px) - 16px)");
    expect(css).toContain(".dt.sticky th:first-child,.dt.sticky td:first-child{position:sticky;left:0;z-index:1}");
  });

  it("leaves a finger's swipe to the browser, so the swipe still snaps to whole columns", () => {
    const { table } = renderTable(props(), 390);
    const box = table().closest<HTMLElement>(".players-scroll")!;
    const cell = table().tBodies[0].rows[2].cells[3];
    fireEvent.pointerDown(cell, { pointerType: "touch", button: 0, clientX: 300, clientY: 100 });
    fireEvent.pointerMove(cell, { pointerType: "touch", clientX: 120, clientY: 100 });
    expect(box).not.toHaveClass("dragging");
    expect(box.scrollLeft).toBe(0);
    expect(fireEvent(cell, new Event("selectstart", { bubbles: true, cancelable: true }))).toBe(true);
    fireEvent.pointerUp(cell, { pointerType: "touch", clientX: 120, clientY: 100 });
    expect(phoneRule("#all-players .players-scroll")).toBe("scroll-snap-type:x mandatory;scroll-padding-inline-start:var(--pin,0px)");
  });

  it("lets a mouse drag the snapping box freely, the snap returning when the button is released", () => {
    expect(css).toContain("#all-players .players-scroll.dragging{scroll-snap-type:none}");
  });
});

describe("the room after the last column", () => {
  // A 100px pinned column, then columns starting 100px apart, in a box 250px wide: the swipe can
  // stop at 0, 100, 200, ... (each column start minus the pinned width).
  it("is what moves the scroll's end onto the next column start", () => {
    expect(snapTail(100, [100, 200, 300, 400, 500], 330)).toBe(70);
    expect(snapTail(100, [100, 200, 300, 400, 500], 300)).toBe(0);
  });

  it("is none when the table fits, or when no column start lies past the end", () => {
    expect(snapTail(100, [100, 200], 0)).toBe(0);
    expect(snapTail(100, [100, 200], -40)).toBe(0);
    expect(snapTail(100, [100, 200], 150)).toBe(0);
  });
});

describe("the measured pinned width and end room", () => {
  afterEach(() => vi.restoreAllMocks());

  /** A header cell's laid-out width: 172px for the pinned column, 60 to 90px for the others. */
  const width = (cell: HTMLTableCellElement) => (cell.cellIndex === 0 ? 172 : 60 + (cell.cellIndex % 3) * 15);
  const shownCells = (table: HTMLTableElement) => [...table.tHead!.rows[0].cells].filter((c) => !c.hidden);

  /** Lays the table out from `width` in a 358px box, the end room added after the last column. */
  function layOut() {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this instanceof HTMLTableCellElement) {
        const cells = shownCells(this.closest("table")!);
        const left = cells.slice(0, cells.indexOf(this)).reduce((sum, c) => sum + width(c), 0);
        return DOMRect.fromRect({ x: left, width: width(this), height: 40 });
      }
      if (this instanceof HTMLTableElement) {
        const tail = parseFloat(this.closest<HTMLElement>(".players-scroll")!.style.getPropertyValue("--tail")) || 0;
        return DOMRect.fromRect({ width: shownCells(this).reduce((sum, c) => sum + width(c), 0) + tail, height: 400 });
      }
      return DOMRect.fromRect();
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("players-scroll") ? 358 : 0;
    });
  }

  /** The end room for the table as it is laid out now. */
  function expectedTail(table: HTMLTableElement) {
    const widths = shownCells(table).map(width);
    const starts = widths.slice(1).map((_, i) => widths.slice(0, i + 1).reduce((a, b) => a + b, 0));
    return snapTail(172, starts, widths.reduce((a, b) => a + b, 0) - 358);
  }

  it("sets the pinned width and the end room on the phone's scroll box, and updates them when the view changes", async () => {
    layOut();
    const v = renderTable(props(), 390);
    const box = v.table().closest<HTMLElement>(".players-scroll")!;
    expect(box.style.getPropertyValue("--pin")).toBe("172px");
    const before = expectedTail(v.table());
    expect(box.style.getPropertyValue("--tail")).toBe(`${before}px`);

    await userEvent.setup().click(v.button(/^Fantasy analysis$/)!);

    const after = expectedTail(v.table());
    expect(after).not.toBe(before);
    expect(box.style.getPropertyValue("--tail")).toBe(`${after}px`);
  });

  it("sets nothing on a desktop, where the table does not snap", () => {
    layOut();
    const v = renderTable(props(), 1280);
    const box = v.table().closest<HTMLElement>(".players-scroll")!;
    expect(box.style.getPropertyValue("--pin")).toBe("");
    expect(box.style.getPropertyValue("--tail")).toBe("");
  });
});

describe("column order on a touch screen", () => {
  afterEach(() => localStorage.clear());

  /** A saved normal-view order with PIR moved to second, as a desktop in this browser would leave it. */
  const saveDesktopOrder = () => {
    const order = defaultOrder(false).filter((k) => k !== "pir");
    localStorage.setItem(orderKey(false), JSON.stringify(["name", "pir", ...order.slice(1)]));
  };
  // Pos and Club start hidden on a phone (shown under each name instead).
  const phoneHeaders = () => phoneColumns().filter((c) => c.view !== "analysis" && !isWindowOnly(c) && !PHONE_HIDDEN.includes(c.key)).map((c) => (c.key === "cr" ? "Cr" : c.label));

  it("keeps the phone column order and ignores an order saved on a desktop, offering no reset", () => {
    saveDesktopOrder();
    const v = renderTable(props(), 390);
    expect(v.headers().filter((h) => !h.hidden).map(text)).toEqual(phoneHeaders());
    expect(v.button(/^Reset column order$/)).toBeNull();
    expect(localStorage.getItem(orderKey(false))).not.toBeNull();
  });

  it("never reorders: a header drag or Alt+arrow moves nothing, and a tap on a header sorts", () => {
    const v = renderTable(props(), 390);
    const shown = () => v.headers().filter((h) => !h.hidden).map(text);
    fireEvent.click(v.header("Reb"));
    expect(v.header("Reb")).toHaveAttribute("aria-sort", "descending");
    const pir = v.header("PIR");
    expect(pir).not.toHaveAttribute("data-move");
    for (const pointerType of ["touch", "mouse"]) {
      fireEvent.pointerDown(pir, { pointerType, button: 0, buttons: 1, clientX: 300, clientY: 20 });
      fireEvent.pointerMove(pir, { pointerType, buttons: 1, clientX: 120, clientY: 22 });
      expect(v.headers().some((h) => h.dataset.drop)).toBe(false);
      fireEvent.pointerUp(pir, { pointerType, clientX: 120, clientY: 22 });
    }
    fireEvent.keyDown(pir.querySelector(".hint")!, { key: "ArrowLeft", altKey: true });
    expect(shown()).toEqual(phoneHeaders());
    expect(localStorage.getItem(orderKey(false))).toBeNull();
  });
});

describe("the Columns picker on a phone", () => {
  afterEach(() => localStorage.clear());

  /** The phone's headers for every normal-view column, in phone order. */
  const defaultPhone = () => phoneColumns().filter((c) => c.view !== "analysis" && !isWindowOnly(c) && !PHONE_HIDDEN.includes(c.key)).map((c) => (c.key === "cr" ? "Cr" : c.label));

  it("opens on every column but Pos and Club in phone order, lists every column but Player in that order, and hides an unticked one", async () => {
    const v = renderTable(props(), 390);
    const user = userEvent.setup();
    const shown = () => v.headers().filter((h) => !h.hidden).map(text);
    expect(shown()).toEqual(defaultPhone());
    await user.click(v.button(/^Columns$/)!);
    const menu = v.section().querySelector<HTMLElement>(".colpick-list")!;
    expect(menu).not.toHaveAttribute("hidden");
    const boxes = within(menu).getAllByRole("checkbox") as HTMLInputElement[];
    const normal = phoneColumns().filter((c) => c.view !== "analysis" && !isWindowOnly(c) && c.key !== "name");
    expect(boxes.map((b) => text(b.closest("label")!))).toEqual(normal.map((c) => c.label));
    await user.click(within(menu).getByRole("checkbox", { name: "Fantasy pts/30" }));
    expect(shown()).toEqual(defaultPhone().filter((h) => h !== "Fantasy pts/30"));
    for (const r of v.rows()) expect([...r.cells].filter((c) => !c.hidden)).toHaveLength(defaultPhone().length - 1);
    await user.click(within(menu).getByRole("checkbox", { name: "PIR" }));
    expect(shown()).not.toContain("PIR");
    expect(JSON.parse(localStorage.getItem(PHONE_HIDDEN_KEY)!)).toEqual(["pos", "club", "f30", "pir"]);
    expect(localStorage.getItem(HIDDEN_KEY)).toBeNull();
  });
});
