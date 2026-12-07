import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { props, renderTable } from "./all-players-helpers";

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
