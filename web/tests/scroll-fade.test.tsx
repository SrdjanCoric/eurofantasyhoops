import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ScrollFade, { markScrollEdges } from "@/components/ScrollFade";

const SITE_CSS = readFileSync(path.resolve("app", "site.css"), "utf8");

/** jsdom lays nothing out, so a box gets its scroll sizes by hand. */
function sized(box: HTMLElement, { content, view, top }: { content: number; view: number; top: number }) {
  Object.defineProperty(box, "scrollHeight", { configurable: true, value: content });
  Object.defineProperty(box, "clientHeight", { configurable: true, value: view });
  box.scrollTop = top;
  return box;
}

const marks = (box: HTMLElement) => ["more-t", "more-b"].filter((c) => box.classList.contains(c));

describe("the fade marks of a list that scrolls inside a card", () => {
  it.each([
    ["fits", { content: 300, view: 300, top: 0 }, []],
    ["fits but for a few pixels", { content: 303, view: 300, top: 0 }, []],
    ["at the top", { content: 900, view: 300, top: 0 }, ["more-b"]],
    ["in the middle", { content: 900, view: 300, top: 250 }, ["more-t", "more-b"]],
    ["at the bottom", { content: 900, view: 300, top: 600 }, ["more-t"]],
  ])("marks a list that %s", (_, size, expected) => {
    const box = sized(document.createElement("div"), size);
    markScrollEdges(box);
    expect(marks(box)).toEqual(expected);
  });

  it("follows the list as it scrolls", () => {
    const { container } = render(
      <ScrollFade className="list scroll">
        <p>rows</p>
      </ScrollFade>,
    );
    const box = sized(container.firstElementChild as HTMLElement, { content: 900, view: 300, top: 0 });
    fireEvent.scroll(box);
    expect(marks(box)).toEqual(["more-b"]);
    box.scrollTop = 600;
    fireEvent.scroll(box);
    expect(marks(box)).toEqual(["more-t"]);
    expect(box).toHaveClass("list", "scroll");
  });

  it("fades the marked ends in the stylesheet", () => {
    expect(SITE_CSS).toContain(".scroll.more-b{-webkit-mask-image:linear-gradient(to bottom,var(--ink) calc(100% - 36px),transparent)");
    expect(SITE_CSS).toContain(".scroll.more-t{-webkit-mask-image:linear-gradient(to top,var(--ink) calc(100% - 36px),transparent)");
  });
});
