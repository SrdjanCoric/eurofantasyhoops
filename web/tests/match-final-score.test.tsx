import { beforeEach, describe, expect, it } from "vitest";
import type { SiteData } from "@/lib/site-data";
import { builtMatch, FINAL, matchProps, OVERTIME, renderMatch, text } from "./match-helpers";

beforeEach(() => localStorage.clear());

const card = (doc: Document | HTMLElement) => doc.querySelector('[data-fold-id="mt-final"]') as HTMLElement;
const header = (doc: Document | HTMLElement) => [...card(doc).querySelectorAll("thead th")].map((th) => text(th));
const rows = (doc: Document | HTMLElement) =>
  [...card(doc).querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => text(td)));
const periods = (id: string, value: SiteData["matches"]["matches"][string]["periods"]) => (d: SiteData) => (d.matches.matches[id].periods = value);

describe("the header of a final game", () => {
  it('says "Final" under the score', () => {
    const head = builtMatch(matchProps(FINAL)).querySelector(".mhead .teams")!;
    expect(head.querySelector(".score")!.textContent).toBe("83 : 89");
    expect(text(head.querySelector(".fin"))).toBe("Final");
  });

  it('says "Final · after overtime" when the game had an extra period', () => {
    const head = builtMatch(matchProps(OVERTIME)).querySelector(".mhead .teams")!;
    expect(head.querySelector(".score")!.textContent).toBe("95 : 97");
    expect(text(head.querySelector(".fin"))).toBe("Final · after overtime");
  });
});

describe("the Final score card", () => {
  it("is the first card, headed Final score, home club first with crest and abbreviation, the four quarters and a bold total", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(doc.querySelector("#tab-overview > section")!.getAttribute("data-fold-id")).toBe("mt-final");
    expect(text(card(doc).querySelector("h2"))).toBe("Final score");
    expect(header(doc)).toEqual(["Club", "Q1", "Q2", "Q3", "Q4", "Total"]);
    expect(rows(doc)).toEqual([
      ["VIR", "22", "10", "25", "26", "83"],
      ["PAR", "27", "20", "15", "27", "89"],
    ]);
    expect(card(doc).querySelectorAll("tbody td:first-child .crest")).toHaveLength(2);
    expect([...card(doc).querySelectorAll("tbody td:last-child")].map((td) => td.querySelector("b")?.textContent)).toEqual(["83", "89"]);
  });

  it("adds one column per extra period played", () => {
    const doc = builtMatch(matchProps(OVERTIME));
    expect(header(doc)).toEqual(["Club", "Q1", "Q2", "Q3", "Q4", "OT1", "Total"]);
    expect(rows(doc)).toEqual([
      ["MTA", "18", "18", "18", "28", "13", "95"],
      ["OLY", "28", "21", "12", "21", "15", "97"],
    ]);
    const two = builtMatch(matchProps(OVERTIME, periods(OVERTIME, { home: [18, 18, 18, 28, 5, 8], away: [28, 21, 12, 21, 5, 10] })));
    expect(header(two)).toEqual(["Club", "Q1", "Q2", "Q3", "Q4", "OT1", "OT2", "Total"]);
  });

  it("shows only the totals when the data has no period scores for the game", () => {
    const doc = builtMatch(matchProps(FINAL, periods(FINAL, null)));
    expect(header(doc)).toEqual(["Club", "Total"]);
    expect(rows(doc)).toEqual([
      ["VIR", "83"],
      ["PAR", "89"],
    ]);
  });

  it("replaces the one-line Final card and the not-played note", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(doc.body.textContent).not.toContain("Final score: Virtus 83, Partizan 89.");
    expect(doc.body.textContent).not.toContain("has not been played yet");
  });
});

describe("the Final score card on a phone", () => {
  it("starts open and has the score as its summary line", () => {
    const { section } = renderMatch(matchProps(FINAL), 400);
    expect(section("mt-final")!.getAttribute("data-fold")).toBe("open");
    expect(section("mt-final")!.classList.contains("is-shut")).toBe(false);
    expect(section("mt-final")!.querySelector(".fold-sum")!.textContent).toBe("VIR 83 – 89 PAR");
  });

  it('adds " · after overtime" to the summary after an extra period', () => {
    const { section } = renderMatch(matchProps(OVERTIME), 400);
    expect(section("mt-final")!.querySelector(".fold-sum")!.textContent).toBe("MTA 95 – 97 OLY · after overtime");
  });
});
