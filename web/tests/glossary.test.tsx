import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AllPlayers from "@/components/AllPlayers";
import { renderTable } from "./all-players-helpers";
import { text } from "./standings-helpers";

const INTRO = "Every short name used in the table above.";
// No Next 5 entry and no difficulty levels while predictions are hidden.
const OWN = "FPI and the hit rates are Euro Fantasy Hoops' own measures.";

/** Each group's heading and its entries' short names, in order. */
const GROUPS: [string, string[]][] = [
  [
    "Fantasy and price",
    ["Pos", "Credits", "Fantasy pts", "Last 3", "Last 5", "Fantasy pts/cr", "Last 5 pts/cr", "Fantasy pts/30", "Own %", "Next game", "Out, Doubtful, Game-time decision"],
  ],
  [
    "Box score, per game",
    ["GP", "Min", "PIR", "Points", "Reb", "OReb", "DReb", "Ast", "Stl", "Blk", "TO", "PF", "FD", "Starts L3"],
  ],
  ["Shooting", ["PPS", "2PM", "2PA", "2P%", "3PM", "3PA", "3P%", "FTM", "FTA", "FT%", "TS%", "eFG%"]],
  ["Fantasy analysis view", ["Opp D", "Min L3", "Δ L3", "FPI", "USG%", "Diff", "Hit 1×", "Hit 1.5×", "Min PIR", "Max PIR", "Spread", "Above avg"]],
];

/** The words each entry must carry (compared without capitals), from the task's "must say" lists. */
const MUST_SAY: Record<string, string[]> = {
  Pos: ["position", "g guard", "f forward", "c center", "fantasy game's position where it has one"],
  Credits: ["costs in the fantasy game"],
  "Fantasy pts": ["fantasy points per game", "the fantasy game's own score"],
  "Last 3": ["fantasy points per game", "last three games played"],
  "Last 5": ["last five games played"],
  "Fantasy pts/cr": ["fantasy points for each credit"],
  "Last 5 pts/cr": ["last five games played", "for each credit he costs now"],
  "Fantasy pts/30": ["every 30 minutes on court", "from 8 games played"],
  "Own %": ["share of fantasy squads", "this round"],
  "Next game": ["next opponent", "@ means away", "the day it plays", "squads lock day by day"],
  "Out, Doubtful, Game-time decision": ["injury list", "after his name", "out stays in the table, faded"],
  GP: ["games played this season"],
  Min: ["minutes on court"],
  PIR: ["euroleague's rating", "points, rebounds, assists, steals, blocks, fouls drawn", "missed shots, turnovers, shots blocked, fouls"],
  Points: ["points scored"],
  Reb: ["all rebounds", "offensive plus defensive"],
  OReb: ["his own team misses"],
  DReb: ["the other team misses"],
  Ast: ["assists"],
  Stl: ["steals"],
  Blk: ["shots he blocked"],
  TO: ["turnovers", "fewer is better"],
  PF: ["fouls he committed", "fewer is better"],
  FD: ["fouls drawn", "add to pir", "free-throw line"],
  "Starts L3": ["of his last three games he started"],
  PPS: ["points per shot from the field", "three-point shooter with an inside scorer"],
  "2PM": ["two-point shots made"],
  "2PA": ["two-point shots tried"],
  "2P%": ["share of two-point shots made"],
  "3PM": ["three-point shots made"],
  "3PA": ["three-point shots tried"],
  "3P%": ["share of three-point shots made"],
  FTM: ["free throws made"],
  FTA: ["free throws tried"],
  "FT%": ["share of free throws made"],
  "TS%": ["true shooting", "twos, threes and free throws together"],
  "eFG%": ["field-goal percentage", "a three counts as one and a half twos"],
  "Opp D": ["regular player (10 minutes or more) at his position", "next opponent", "lower means a harder game"],
  "Min L3": ["minutes per game over his last three games"],
  "Δ L3": ["last-three fantasy points minus his season average", "plus means he is heating up"],
  FPI: ["top-fifth score", "beaten in about one game out of five", "not his highest score"],
  "USG%": ["usage", "share of his club's attacks", "his shot, free throws or turnover", "while he is on court"],
  Diff: ["fantasy points minus price", "above zero means he returns more than he costs"],
  "Hit 1×": ["share of his games", "reached his price"],
  "Hit 1.5×": ["share of his games", "one and a half times his price"],
  "Min PIR": ["his lowest pir in a single game this season"],
  "Max PIR": ["his highest pir in a single game this season"],
  Spread: ["how far his pir swings from game to game", "the standard deviation of his pir over his games", "needs 5 games"],
  "Above avg": ["share of his games with a pir above his season average", "needs 5 games"],
};

/** The formula line under an entry, where it has one; every other entry has none. */
const FORMULAS: Record<string, string> = {
  "Fantasy pts/cr": "Fantasy pts ÷ Credits",
  PPS: "(2 × 2PM + 3 × 3PM) ÷ (2PA + 3PA)",
  "2P%": "2PM ÷ 2PA",
  "3P%": "3PM ÷ 3PA",
  "FT%": "FTM ÷ FTA",
  "TS%": "Points ÷ (2 × (2PA + 3PA + 0.44 × FTA))",
  "eFG%": "(2PM + 1.5 × 3PM) ÷ (2PA + 3PA)",
  Diff: "Fantasy pts − Credits",
};

/** True when neither the element nor anything around it carries `hidden`. */
const shown = (el: Element | null) => el !== null && el.closest("[hidden]") === null;

function renderGlossary(width = 1280) {
  const view = renderTable(undefined, width);
  const glossary = () => view.section().querySelector("details.gloss") as HTMLDetailsElement;
  const summary = () => glossary().querySelector("summary") as HTMLElement;
  const entries = () => [...glossary().querySelectorAll("dl > div")];
  const entry = (name: string) => entries().find((e) => text(e.querySelector("dt")!) === name)!;
  return { ...view, glossary, summary, entries, entry };
}

describe("the Glossary block", () => {
  it("sits right under the players table, titled Glossary with its side note, and is closed at first", () => {
    const v = renderGlossary();
    const g = v.glossary();
    expect(g.open).toBe(false);
    expect(g).toHaveClass("card");
    expect(text(g.querySelector("summary h2")!)).toBe("Glossary");
    expect(text(g.querySelector("summary .cs")!)).toBe("what every column means");
    expect(v.table().compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(g.closest("#p-players")).not.toBeNull();
    expect(g.querySelector("summary")).toBe(g.firstElementChild);
  });

  it("opens from a click on its title line and closes on another", async () => {
    const v = renderGlossary();
    const user = userEvent.setup();
    await user.click(v.summary());
    expect(v.glossary().open).toBe(true);
    await user.click(v.summary());
    expect(v.glossary().open).toBe(false);
  });

  // jsdom does not run the browser's own Enter and Space handling of a summary, so this checks the
  // parts the browser needs: a focusable summary that is the details element's first child.
  it("is keyboard-ready: its title line is the details element's own focusable summary", () => {
    const v = renderGlossary();
    expect(v.summary().parentElement).toBe(v.glossary());
    expect(v.glossary().firstElementChild).toBe(v.summary());
    expect(v.summary()).not.toHaveAttribute("tabindex");
    v.summary().focus();
    expect(document.activeElement).toBe(v.summary());
  });

  it("starts with the intro line, then four headed groups with every entry, then the our-own-measures line", () => {
    const v = renderGlossary();
    const g = v.glossary();
    expect(text(g.querySelector("summary + p")!)).toBe(INTRO);
    expect([...g.querySelectorAll("h3")].map(text)).toEqual(GROUPS.map(([heading]) => heading));
    const lists = [...g.querySelectorAll("dl")];
    expect(lists.map((dl) => [...dl.querySelectorAll("dt")].map(text))).toEqual(GROUPS.map(([, names]) => names));
    for (const [i, dl] of lists.entries()) expect(dl.previousElementSibling).toBe(g.querySelectorAll("h3")[i]);
    expect(v.entries()).toHaveLength(49);
    expect(text(g.lastElementChild!)).toBe(OWN);
    expect(g.lastElementChild!.previousElementSibling).toBe(lists[3]);
  });

  it("says what each entry must say, in one or two short sentences", () => {
    const v = renderGlossary();
    for (const [name, parts] of Object.entries(MUST_SAY)) {
      const dd = v.entry(name).querySelector("dd")!;
      const said = text(dd).toLowerCase();
      for (const part of parts) expect(said, name).toContain(part);
      const sentence = [...dd.childNodes].filter((n) => n.nodeName !== "CODE").map((n) => n.textContent).join("");
      expect(sentence.split(/[.!?](\s|$)/).filter((s) => s.trim()).length, name).toBeLessThanOrEqual(2);
    }
    expect(Object.keys(MUST_SAY)).toHaveLength(49);
  });

  it("words FPI as a measured score, never a ceiling or a best case", () => {
    const v = renderGlossary();
    expect(text(v.entry("FPI").querySelector("dd")!)).not.toMatch(/ceiling|best case|realistic/i);
  });

  it("puts each formula on its own line under the sentence, and only where a number has one", () => {
    const v = renderGlossary();
    for (const e of v.entries()) {
      const name = text(e.querySelector("dt")!);
      const code = e.querySelector("dd code");
      if (name in FORMULAS) {
        expect(code, name).not.toBeNull();
        expect(text(code!)).toBe(FORMULAS[name]);
        expect(e.querySelector("dd")!.lastElementChild).toBe(code);
      } else {
        expect(code, name).toBeNull();
      }
    }
  });

  it("lays entries out in several columns on a desktop and one column on a phone", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toContain(".gloss dl{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr))");
    expect(css).toMatch(/@media \(max-width:720px\)\{[^@]*\.gloss dl\{grid-template-columns:minmax\(0,1fr\)\}/);
  });

  it("is hidden with the players table in the Defence vs position view", async () => {
    const v = renderGlossary();
    expect(shown(v.glossary())).toBe(true);
    await userEvent.setup().click(v.section().querySelector(".players-head button")!);
    expect(shown(v.glossary())).toBe(false);
  });

  it("is in the built page, closed, after the players table, with 49 entries and works without JavaScript", () => {
    const html = renderToStaticMarkup(<AllPlayers />);
    const doc = new DOMParser().parseFromString(`<main>${html}</main>`, "text/html");
    const g = doc.querySelector("details.gloss")!;
    expect(g).not.toBeNull();
    expect(g.hasAttribute("open")).toBe(false);
    expect(g.firstElementChild!.tagName).toBe("SUMMARY");
    expect(doc.querySelector("#players-table")!.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(g.querySelectorAll("dl > div")).toHaveLength(49);
  });
});

describe("no drift between the table and the glossary", () => {
  it("has an entry with the same short name for every column header of both views but Player and Club", () => {
    const v = renderGlossary();
    const names = new Set(v.entries().map((e) => text(e.querySelector("dt")!)));
    const headers = v.headers().map(text).filter((h) => !["Player", "Club"].includes(h));
    expect(headers).toHaveLength(48);
    expect(headers.filter((h) => !names.has(h))).toEqual([]);
  });
});
