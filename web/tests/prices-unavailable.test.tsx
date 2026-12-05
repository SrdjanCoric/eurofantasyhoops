import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import type { PricesData } from "@/lib/site-data";
import { builtPrices, pricesProps, renderPrices, text } from "./prices-helpers";
import type { SampleData } from "./standings-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** member/prices.json as the export writes it with no estimate: every expected change and break-even null, no lists. */
const noEstimate = (changes: Partial<PricesData>) => (d: SampleData) => {
  Object.assign(d.prices, changes, { risers: [], fallers: [], featured: null });
  for (const p of d.prices.players) Object.assign(p, { expected_change: null, expected_change_raw: null, break_even: null, break_even_any: false });
};

const CASES: [string, Partial<PricesData>, string][] = [
  ["too few price changes", { model: { available: false, reason: "too_few_moves" } }, "Not enough price changes yet to estimate the next move."],
  ["a poor fit", { model: { available: false, reason: "poor_fit" } }, "This season's price changes no longer follow one rule, so we show no estimate."],
  ["a price list for another round", { prices_current: false, prices_round: 15 }, "The prices for round 16 are not out yet, so we show no estimate."],
];

describe.each(CASES)("with %s", (_, changes, notice) => {
  it("replaces the lists and the featured cards with one card that does not fold", () => {
    const props = pricesProps(noEstimate(changes));
    const page = renderPrices({ props, width: 390 });
    expect(text(page.$("#pr-notice"))).toBe(notice);
    expect(page.$("#pr-notice")!.hasAttribute("data-fold")).toBe(false);
    for (const id of ["pr-risers", "pr-fallers", "pr-history", "pr-numbers"]) expect(page.$(`[data-fold-id="${id}"]`)).toBeNull();
    expect(builtPrices(props).querySelector("#pr-notice")).not.toBeNull();
  });

  it("still shows the table, with dashes for expected change and break-even, sorted by credits highest first", () => {
    const page = renderPrices({ props: pricesProps(noEstimate(changes)) });
    expect(page.rows().length).toBeGreaterThan(300);
    expect(page.header("Credits now").getAttribute("aria-sort")).toBe("descending");
    const credits = page.rows().map((r) => Number(text(r.children[1])));
    expect(credits).toEqual([...credits].sort((a, b) => b - a));
    for (const r of page.rows().slice(0, 40)) {
      expect(text(r.children[4])).toBe("—");
      expect(text(r.children[6])).toBe("—");
    }
  });
});

describe("a stale table value with no estimate", () => {
  it("is still a dash: an Out player and a floor price show no number while the model is not available", () => {
    const props = pricesProps((d) => {
      d.prices.model = { available: false, reason: "poor_fit" };
      d.prices.risers = [];
      d.prices.fallers = [];
      d.prices.featured = null;
    });
    const page = renderPrices({ props });
    const outRow = props.rows.find((r) => r.out)!;
    const anyRow = props.rows.find((r) => r.breakEven.kind === "any");
    expect(text(page.cell(outRow.name, "Expected next"))).toBe("—");
    if (anyRow) expect(text(page.cell(anyRow.name, "Break-even"))).toBe("—");
  });
});

describe("with nothing left to play", () => {
  it("says so in the lead and the notice", () => {
    const page = renderPrices({ props: pricesProps(noEstimate({ after_round: null, prices_current: false })) });
    expect(text(page.$(".pagehead .lead"))).toBe("No rounds are left to play this season.");
    expect(text(page.$("#pr-notice"))).toBe("No rounds are left to play this season, so we show no estimate.");
  });
});
