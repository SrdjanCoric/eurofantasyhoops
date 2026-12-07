import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import NameWords, { SOFT_HYPHEN, longestWord, splitLong } from "@/components/NameWords";
import { renderCompare, FOUR } from "./compare-helpers";

const words = (name: string) => {
  const { container } = render(<NameWords name={name} />);
  return { boxes: [...container.querySelectorAll(".nw")].map((w) => w.textContent), text: container.textContent, breaks: container.querySelectorAll("wbr").length };
};

describe("a name written word by word", () => {
  it("keeps each word whole, so a narrow box wraps only between words", () => {
    expect(words("Papanikolaou")).toEqual({ boxes: ["Papanikolaou"], text: "Papanikolaou", breaks: 0 });
    expect(words("De Colo")).toEqual({ boxes: ["De", "Colo"], text: "De Colo", breaks: 0 });
  });

  it("may also wrap after a hyphen, keeping the hyphen on the first line", () => {
    expect(words("Miller-McIntyre")).toEqual({ boxes: ["Miller-", "McIntyre"], text: "Miller-McIntyre", breaks: 1 });
  });

  it("keeps all its words in one box, so a flex row's gap never splits a hyphenated surname", () => {
    const { container } = render(<NameWords name="Miller-McIntyre" />);
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild).toHaveClass("nws");
    expect(container.firstElementChild!.querySelectorAll(".nw")).toHaveLength(2);
  });

  it("is used on the compare cards and table headings, with the full name as the title for a cut word", () => {
    const view = renderCompare({ players: FOUR });
    const card = view.container.querySelector(".slot .nm a")!;
    expect(card.querySelector(".nw")).not.toBeNull();
    expect(card.getAttribute("title")).toMatch(/ /);
    // The colour square is on the first-name line, not beside the surname.
    expect(view.container.querySelector(".slot .nm small .swatch")).not.toBeNull();
    const head = view.container.querySelector("#compare-table thead th:nth-child(2) .who")!;
    expect(head.querySelector(".nw")).not.toBeNull();
    // Photo and name are the heading's only two items: the gap sits between them, not inside the name.
    expect([...head.children].map((c) => c.className.split(" ")[0])).toEqual(["av", "nws"]);
    expect(head.getAttribute("title")).toMatch(/ /);
  });

  it("on a phone card keeps the room for the × button on the first-name line only, so the surname has the full width", () => {
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    const phone = css.slice(css.indexOf("/* player slots: small photo beside the name"));
    const rule = (selector: string) => phone.match(new RegExp(`\\n\\s*${selector.replace(/[.*]/g, "\\$&")}\\{([^}]*)\\}`))![1];
    expect(rule(".compare .slot .nm")).not.toMatch(/padding-right/);
    expect(rule(".compare .slot .nm small")).toMatch(/padding-right:22px/);
  });

  it("on a phone card keeps the × button's tap box above the surname link's, at least 32px tall", () => {
    // jsdom lays nothing out, so this adds up the phone rules: the × box runs from the card's top edge
    // down its height; the surname line starts under the card's top padding and the first-name line.
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    const phone = css.slice(css.indexOf("/* player slots: small photo beside the name"));
    const rule = (selector: string) => phone.match(new RegExp(`\\n\\s*${selector.replace(/[.*()]/g, "\\$&")}\\{([^}]*)\\}`))![1];
    const px = (body: string, prop: string) => Number(body.match(new RegExp(`(?:^|;)${prop}:(\\d+)(?:px)?(?:;|$| )`))![1]);
    const x = rule(".compare .slot .x");
    const xBottom = px(x, "top") + px(x, "height");
    expect(px(x, "height")).toBeGreaterThanOrEqual(32);
    expect(px(x, "width")).toBeGreaterThanOrEqual(32);
    const surnameTop = px(rule(".compare .slot:not(.empty)"), "padding") + px(rule(".compare .slot .nm small"), "line-height");
    const link = rule(".compare .slot .nm a");
    expect(link).not.toMatch(/padding-(block|top)|padding:/);
    expect(xBottom).toBeLessThanOrEqual(surnameTop);
  });

  it("puts the photo over the surname in a table heading from 721px, wrapping between words", () => {
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    expect(css).toMatch(/\n\.compare \.cmp th \.who\{flex-direction:column;align-items:flex-end;[^}]*white-space:normal\}/);
  });

  it("counts the letters of a name's longest word", () => {
    expect(longestWord("Papanikolaou")).toBe(12);
    expect(longestWord("Miller-McIntyre")).toBe(8);
    expect(longestWord("Kostas Papanikolaou")).toBe(12);
    expect(longestWord("")).toBe(0);
  });

  it("puts a soft hyphen near the middle of a long word, only when asked and only from that length", () => {
    expect(splitLong("Rogkavopoulos", 10)).toBe(`Rogkavo${SOFT_HYPHEN}poulos`);
    expect(splitLong("Papanikolaou", 10)).toBe(`Papani${SOFT_HYPHEN}kolaou`);
    expect(splitLong("Vezenkov", 10)).toBe("Vezenkov");
    const { container } = render(<NameWords name="Rogkavopoulos" split={10} />);
    expect(container.querySelector(".nw")!.textContent).toBe(`Rogkavo${SOFT_HYPHEN}poulos`);
    expect(render(<NameWords name="Rogkavopoulos" />).container.textContent).toBe("Rogkavopoulos");
  });

  it("on a phone shows a table heading surname whole at the 11px label size, a long word breaking at its soft hyphen", () => {
    const view = renderCompare({ players: FOUR });
    const heads = [...view.container.querySelectorAll("#compare-table thead th .who")];
    for (const who of heads) {
      expect(who.hasAttribute("data-long")).toBe(false);
      const word = who.getAttribute("title")!.split(" ").pop()!;
      expect(who.querySelector(".nws")!.textContent).toBe(word.length >= 10 ? splitLong(word, 10) : word);
    }
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    const phone = css.slice(css.indexOf("/* player slots: small photo beside the name"));
    expect(phone).not.toContain("font-size:9px");
    expect(phone).toMatch(/\.compare \.cmp th \.who\{[^}]*font-size:var\(--fs-label\);/);
    expect(phone).toContain(".compare .cmp th .nw{max-width:100%;white-space:normal;overflow-wrap:anywhere}");
  });

  it("on a phone card lets the club line wrap, so a long club name is never cut", () => {
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    const phone = css.slice(css.indexOf("/* player slots: small photo beside the name"));
    const meta = phone.match(/\n\s*\.compare \.slot>\.meta\{([^}]*)\}/)![1];
    expect(meta).toMatch(/flex-wrap:wrap/);
    expect(meta).not.toMatch(/ellipsis|nowrap|overflow:hidden/);
  });

  it("gives a one-name player the first-name line too, holding just the colour square", () => {
    const view = renderCompare({ players: FOUR });
    for (const nm of view.container.querySelectorAll(".slot .nm")) expect(nm.firstElementChild!.tagName).toBe("SMALL");
  });
});
