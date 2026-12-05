import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FixturesStrip from "@/components/FixturesStrip";
import StatusBar from "@/components/StatusBar";
import { fakeMedia } from "./fold-helpers";
import { leaderChips, stripGames } from "./status-fixtures";

const SITE_CSS = readFileSync(path.resolve("app", "site.css"), "utf8");

afterEach(() => vi.unstubAllGlobals());

const rows = () => [
  {
    name: "leaders row",
    ui: <StatusBar latestRound={14} nextRound={15} firstTipoff={null} avgPir={8.6} leaders={leaderChips(3)} />,
    row: (c: HTMLElement) => c.querySelector(".ticker .run") as HTMLElement,
    item: ".tchip",
  },
  {
    name: "fixtures strip",
    ui: <FixturesStrip latestRound={14} nextRound={15} results={stripGames(3, true)} next={stripGames(3, false)} />,
    row: (c: HTMLElement) => c.querySelector(".fxstrip") as HTMLElement,
    item: ".fx",
  },
];

describe.each(rows())("the $name", ({ ui, row, item }) => {
  it("carries a second copy for a seamless loop, hidden from screen readers and the Tab key", () => {
    fakeMedia({ width: 1280 });
    const box = row(render(ui).container);
    const marq = box.querySelector(".marq") as HTMLElement;
    const items = [...marq.querySelectorAll<HTMLElement>(item)];
    expect(items).toHaveLength(6);
    for (const copy of items.slice(0, 3)) {
      expect(copy).not.toHaveAttribute("aria-hidden");
      expect(copy).not.toHaveAttribute("tabindex");
    }
    for (const copy of items.slice(3)) {
      expect(copy).toHaveClass("dup");
      expect(copy).toHaveAttribute("aria-hidden", "true");
      expect(copy).toHaveAttribute("tabindex", "-1");
    }
    expect(within(box).getAllByRole("link")).toHaveLength(3);
  });

  it("is reached with the Tab key only on the first copy", async () => {
    fakeMedia({ width: 1280 });
    const box = row(render(ui).container);
    const user = userEvent.setup();
    // Tab twice round the whole page: every stop inside the row is one of the three first-copy items.
    const reached = new Set<Element>();
    for (let i = 0; i < 20; i++) {
      await user.tab();
      if (box.contains(document.activeElement)) reached.add(document.activeElement as Element);
    }
    expect(reached.size).toBe(3);
    for (const el of reached) expect(el).not.toHaveClass("dup");
  });

  it("with reduced motion shows a single copy", () => {
    fakeMedia({ width: 1280, reduce: true });
    const box = row(render(ui).container);
    expect(box.querySelectorAll(item)).toHaveLength(3);
    expect(box.querySelector(".dup")).toBeNull();
  });

  it("in the built page carries both copies; the stylesheet stills it and drops the copy for reduced motion", () => {
    const html = renderToStaticMarkup(ui);
    expect(html.match(/ dup"/g)).toHaveLength(3);
    const calm = SITE_CSS.slice(SITE_CSS.indexOf("@media (prefers-reduced-motion:reduce){\n  .marq"));
    expect(calm).toMatch(/^@media \(prefers-reduced-motion:reduce\)\{\n {2}\.marq\{animation:none;will-change:auto\}\n {2}\.marq \.dup\{display:none\}/);
  });
});

describe("the scrolling rows' stylesheet", () => {
  it("scrolls slowly in an endless loop and pauses under the pointer or keyboard focus, as the mock-up", () => {
    expect(SITE_CSS).toContain(
      ".marq{--mg:5px;flex:none;display:flex;gap:10px;width:max-content;animation:efh-marq 75s linear infinite;will-change:transform}",
    );
    expect(SITE_CSS).toContain(
      ".ticker:hover .marq,.ticker .run:focus-within .marq,.fxstrip:hover .marq,.fxstrip:focus-within .marq{animation-play-state:paused}",
    );
    expect(SITE_CSS).toContain("@keyframes efh-marq{from{transform:translateX(0)}to{transform:translateX(calc(-50% - var(--mg)))}}");
  });

  it("fades both ends of a moving row instead of cutting a chip, and only the far end of a still one", () => {
    const fade = "linear-gradient(to right,transparent,var(--ink) 28px,var(--ink) calc(100% - 28px),transparent)";
    expect(SITE_CSS).toContain(`.ticker .run,.fxstrip{-webkit-mask-image:${fade};mask-image:${fade}}`);
    const calm = SITE_CSS.slice(SITE_CSS.indexOf("@media (prefers-reduced-motion:reduce){\n  .marq"));
    expect(calm.slice(0, calm.indexOf("\n}"))).toContain(
      ".ticker .run,.fxstrip{-webkit-mask-image:linear-gradient(to right,var(--ink) calc(100% - 28px),transparent)",
    );
  });
});
