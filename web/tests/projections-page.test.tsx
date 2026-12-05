import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import {
  DIARRA,
  HIFI,
  VEZENKOV,
  blank,
  builtProjections,
  entry,
  projections,
  projectionsProps,
  pts,
  renderProjections,
  text,
} from "./projections-helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HOW = [
  "We take the minutes a player has played lately; the newest games count most.",
  "We multiply by what he produces per minute this season.",
  "We move the number up or down for how likely his team is to win that game. That depends on the opponent and on who plays at home.",
  "Fantasy points get +10% in a win, so we add that bonus in proportion to the win chance.",
  "A player who is ruled out gets no number. If nobody knows when he returns, later rounds get no number either.",
  "The difficulty chip is shown for reference. It is not part of the sum.",
];

describe("the projections page heading and method card", () => {
  it("names the page and the rounds the file covers", () => {
    const page = renderProjections();
    expect(text(page.$(".pagehead .eyebrow"))).toBe("Tools");
    expect(text(page.$("h1"))).toBe("Expected points");
    expect(text(page.$(".pagehead p"))).toBe(
      "How many fantasy points each player is likely to score in the next three rounds: R16, R17 and R18.",
    );
  });

  it("explains the number in the six stated facts, in order, beside the four tiles", () => {
    const page = renderProjections();
    const how = page.$('[data-fold-id="pj-how"]')!;
    const said = text(how.querySelector("p"));
    expect(said.startsWith("How we get the number.")).toBe(true);
    let from = 0;
    for (const fact of HOW) {
      const at = said.indexOf(fact, from);
      expect(at, fact).toBeGreaterThan(-1);
      from = at + fact.length;
    }
    expect([...how.querySelectorAll(".steps .tile")].map((t) => [text(t.querySelector("b")!), text(t.querySelector("span")!)])).toEqual([
      ["1. Minutes", "What he played lately"],
      ["2. Production", "What he produces per minute"],
      ["3. Win chance", "Opponent and home court"],
      ["4. Win bonus", "+10% in a win"],
    ]);
  });

  it("builds the method card as a collapsible section that starts closed, with no example wording and no Login tag", () => {
    const doc = builtProjections();
    const how = doc.querySelector('[data-fold-id="pj-how"]')!;
    expect(how.getAttribute("data-fold")).toBe("closed");
    expect(doc.body.textContent).toContain("How we get the number");
    expect(doc.body.textContent).not.toContain("example values");
    expect(doc.body.textContent).not.toContain("Login");
    expect(how.querySelector(".fold-sum-pre")!.textContent).toBe("Minutes × points per minute, then the win chance");
  });
});

describe("a file with fewer than three rounds", () => {
  const two = projections([17, 18], [entry(VEZENKOV, [pts(17, "ASV", true, 20), pts(18, "PAN", false, 18)])]);
  const one = projections([18], [entry(VEZENKOV, [pts(18, "PAN", false, 18)])]);

  it("shows one column per covered round and names only those rounds", () => {
    const page = renderProjections({ props: projectionsProps(two) });
    expect(page.headers()).toEqual(["Player", "Pos", "Club", "Credits", "R17", "R18", "Total", "Pts/credit"]);
    expect(text(page.$(".pagehead p"))).toBe("How many fantasy points each player is likely to score in the next two rounds: R17 and R18.");
    expect(text(page.$("#pj-table-head .eyebrow"))).toBe("Next two rounds");
    cleanup();

    const single = renderProjections({ props: projectionsProps(one) });
    expect(single.headers()).toEqual(["Player", "Pos", "Club", "Credits", "R18", "Total", "Pts/credit"]);
    expect(text(single.$(".pagehead p"))).toBe("How many fantasy points each player is likely to score in the next round: R18.");
    expect(text(single.$("#pj-table-head .eyebrow"))).toBe("Next round");
  });

  it("with no round left, says so and shows no round column and no captain picks", () => {
    const page = renderProjections({ props: projectionsProps(projections([], [entry(VEZENKOV, [])])) });
    expect(page.headers()).toEqual(["Player", "Pos", "Club", "Credits", "Total", "Pts/credit"]);
    expect(text(page.$(".pagehead p"))).toBe("No rounds are left to play this season.");
    expect(page.$("#pj-picks")).toBeNull();
  });
});

describe("on a phone (720px and narrower)", () => {
  const three = projections(
    [16, 17, 18],
    [
      entry(VEZENKOV, [pts(16, "ASV", true, 30), pts(17, "PAN", false, 25), pts(18, "PRS", false, 28)]),
      entry(HIFI, [pts(16, "MUN", false, 22), blank(17, "out"), blank(18, "unknown")]),
    ],
  );

  it("orders the columns Player, first round, Total, Credits, Pts/credit, the later rounds, Pos, Club", () => {
    const page = renderProjections({ width: 390, props: projectionsProps(three) });
    expect(page.headers()).toEqual(["Player", "R16", "Total", "Credits", "Pts/credit", "R17", "R18", "Pos", "Club"]);
    expect(text(page.cell("Sasha Vezenkov", "R16"))).toContain("30.0");
    expect(text(page.cell("Sasha Vezenkov", "Club"))).toBe("OLY");
    page.media.setWidth(1280);
    expect(page.headers()).toEqual(["Player", "Pos", "Club", "Credits", "R16", "R17", "R18", "Total", "Pts/credit"]);
  });

  it("keeps the desktop order with two rounds: first round, Total, Credits, Pts/credit, second round, Pos, Club", () => {
    const page = renderProjections({ width: 390, props: projectionsProps(projections([17, 18], [entry(DIARRA, [pts(17, "PAR", true, 20), pts(18, "PAN", false, 18)])])) });
    expect(page.headers()).toEqual(["Player", "R17", "Total", "Credits", "Pts/credit", "R18", "Pos", "Club"]);
  });

  it("puts the captain picks before the method card; a desktop has the card first", () => {
    const precedes = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const phone = renderProjections({ width: 390, props: projectionsProps(three) });
    expect(precedes(phone.$("#pj-picks")!, phone.$('[data-fold-id="pj-how"]')!)).toBe(true);
    cleanup();
    const desk = renderProjections({ width: 1280, props: projectionsProps(three) });
    expect(precedes(desk.$('[data-fold-id="pj-how"]')!, desk.$("#pj-picks")!)).toBe(true);
  });

  it("folds the method card: closed at first under its phone heading, with the summary line", () => {
    const page = renderProjections({ width: 390 });
    const how = page.$('[data-fold-id="pj-how"]')!;
    const toggle = how.querySelector(".fold-tg") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(text(toggle.querySelector(".fold-tt")!)).toBe("How we get the number");
    expect(text(toggle.querySelector(".fold-sum")!)).toBe("Minutes × points per minute, then the win chance");
    expect((how.querySelector(".fold-body") as HTMLElement).hidden).toBe(true);
    toggle.click();
    expect(window.localStorage.getItem("efh-fold:projections:pj-how")).toBe("1");
  });

  it("on a desktop the card's heading is the phone-only one", () => {
    const page = renderProjections();
    expect(page.$('[data-fold-id="pj-how"] h2')!.classList.contains("only-phone")).toBe(true);
  });
});
