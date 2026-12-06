import { readFileSync } from "node:fs";
import path from "node:path";
import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import SideScrollCues from "@/components/SideScrollCues";

// jsdom lays nothing out: each box says how wide its content is and how wide it shows.
function box(className: string, content: number, shown: number) {
  const el = document.createElement("div");
  el.className = className;
  el.appendChild(document.createElement("table"));
  Object.defineProperty(el, "scrollWidth", { configurable: true, get: () => content });
  Object.defineProperty(el, "clientWidth", { configurable: true, get: () => shown });
  return el;
}

afterEach(() => document.body.replaceChildren());

describe("the sideways scroll cue", () => {
  it("marks a table box whose columns run past its right edge, and drops the mark at the end", () => {
    const wide = box("tw", 789, 618);
    const fits = box("tw", 600, 618);
    document.body.append(wide, fits);
    render(<SideScrollCues />);
    expect(wide).toHaveClass("more-r");
    expect(fits).not.toHaveClass("more-r");
    wide.scrollLeft = 171;
    fireEvent.scroll(wide);
    expect(wide).not.toHaveClass("more-r");
    wide.scrollLeft = 40;
    fireEvent.scroll(wide);
    expect(wide).toHaveClass("more-r");
  });

  it("marks a chart box too", () => {
    const chart = box("chartbox", 530, 403);
    document.body.append(chart);
    render(<SideScrollCues />);
    expect(chart).toHaveClass("more-r");
  });

  it("marks a table box that also scrolls down, such as the players table, and drops the mark at the end", () => {
    const players = box("tw scroll players-scroll", 1387, 1100);
    const fits = box("tw scroll", 400, 400);
    document.body.append(players, fits);
    render(<SideScrollCues />);
    expect(players).toHaveClass("more-r");
    expect(fits).not.toHaveClass("more-r");
    players.scrollLeft = 287;
    fireEvent.scroll(players);
    expect(players).not.toHaveClass("more-r");
  });

  it("joins the right fade with the top and bottom fade on such a box, the masks intersected", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    const right = "linear-gradient(to right,var(--ink) calc(100% - 30px),transparent)";
    const bottom = "linear-gradient(to bottom,var(--ink) calc(100% - 36px),transparent)";
    expect(css).toContain(`.tw.scroll.more-r.more-b{-webkit-mask-image:${bottom},${right};-webkit-mask-composite:source-in;mask-image:${bottom},${right};mask-composite:intersect}`);
    expect(css).toMatch(/\.tw\.scroll\.more-r\.more-t\{[^}]*mask-composite:intersect\}/);
    expect(css).toMatch(/\.tw\.scroll\.more-r\.more-t\.more-b\{[^}]*mask-composite:intersect\}/);
    // The players and price tables never fade their top (the pinned header row sits there).
    expect(css).toContain(`.players-scroll.tw.scroll.more-r.more-t,.prices-scroll.tw.scroll.more-r.more-t{-webkit-mask-image:${right};mask-image:${right}}`);
    expect(css).toContain(`.players-scroll.tw.scroll.more-r.more-t.more-b,.prices-scroll.tw.scroll.more-r.more-t.more-b{-webkit-mask-image:${bottom},${right};`);
  });

  it("picks up a table box that appears later, such as a tab opened", async () => {
    render(<SideScrollCues />);
    const late = box("tw", 900, 700);
    await act(async () => {
      document.body.append(late);
      await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });
    expect(late).toHaveClass("more-r");
  });

  it("is on every page, and the stylesheet fades the marked right edge", () => {
    expect(readFileSync(path.resolve("app", "(site)", "layout.tsx"), "utf8")).toMatch(/<SideScrollCues \/>/);
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toMatch(/\.tw\.more-r,\.chartbox\.more-r\{-webkit-mask-image:linear-gradient\(to right,var\(--ink\) calc\(100% - 30px\),transparent\)/);
  });
});
