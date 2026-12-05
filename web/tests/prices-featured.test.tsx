import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import type { SiteData } from "@/lib/site-data";
import { DIARRA, JONES, builtPrices, file, player, pricesProps, renderPrices, text } from "./prices-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Diarra's price series in the sample, rounds 5 to 16. */
const DIARRA_SERIES = [8.6, 9.0, 9.3, 9.8, 10.0, 10.0, 10.8, 10.8, 11.3, 11.4, 12.1, 12.9];

const tiles = (page: ReturnType<typeof renderPrices>) =>
  page.$$('[data-fold-id="pr-numbers"] .tile').map((t) => [text(t.querySelector("b")), text(t.querySelector("span"))]);

/** Plays Virtus's round-16 game away instead of at home. */
const virtusAway = (d: SiteData) => {
  const game = d.games.find((g) => g.round === 16 && g.home === "VIR")!;
  [game.home, game.away] = [game.away, game.home];
};

describe("the featured price history", () => {
  it("heads the card with the featured player and the charted rounds", () => {
    const page = renderPrices();
    const card = page.$('[data-fold-id="pr-history"]')!;
    expect(text(card.querySelector("h2"))).toBe("Price history Aliou Diarra · R5–R16");
    expect(text(card.querySelector(".ch .cs"))).toBe("credits going into each round");
    const link = card.querySelector(".fh .h2 a")!;
    expect(text(link)).toBe("Aliou Diarra");
    expect(link.getAttribute("href")).toBe("/player/aliou-diarra/");
    expect(text(card.querySelector(".fh .small"))).toBe("Virtus · C");
    expect(card.querySelector(".fh .bignum")!.firstChild!.textContent).toBe("12.9");
    expect(text(card.querySelector(".fh .bignum small"))).toBe("credits now");
  });

  it("draws the player page's price chart from the series, each dot coloured by its mark, with its legend", () => {
    const page = renderPrices();
    const card = page.$('[data-fold-id="pr-history"]')!;
    const svg = card.querySelector("svg.chart")!;
    expect(svg.getAttribute("aria-label")).toBe("Price in credits, rounds 5 to 16");
    expect([...svg.querySelectorAll("text.val")].map((t) => t.textContent)).toEqual(DIARRA_SERIES.map((v) => v.toFixed(1)));
    const strokes = [...svg.querySelectorAll("circle.dot")].map((d) => (d as SVGElement).style.stroke);
    expect(strokes[0]).toBe("var(--green)");
    expect(strokes[5]).toBe("var(--ink)");
    expect(svg.getAttribute("height")).toBe("258");
    expect([...card.querySelectorAll(".legend > span")].map((s) => s.textContent)).toEqual(["rose that round", "fell that round", "no change"]);
  });

  it("leaves a gap where the series has no price and colours a fall red", () => {
    const series = [
      { round: 14, credits: 12.0, mark: "same" as const },
      { round: 15, credits: null, mark: null },
      { round: 16, credits: 11.5, mark: "fell" as const },
    ];
    const page = renderPrices({ props: pricesProps(file({ featured: { code: DIARRA, series } })) });
    const svg = page.$('[data-fold-id="pr-history"] svg.chart')!;
    expect([...svg.querySelectorAll("text.val")].map((t) => t.textContent)).toEqual(["12.0", "11.5"]);
    expect([...svg.querySelectorAll("circle.dot")].map((d) => (d as SVGElement).style.stroke)).toEqual(["var(--ink)", "var(--red)"]);
    expect(text(page.$('[data-fold-id="pr-history"] h2'))).toBe("Price history Aliou Diarra · R14–R16");
  });
});

describe("the featured player in numbers", () => {
  it("names him in full and shows the five tiles", () => {
    const page = renderPrices();
    expect(text(page.$('[data-fold-id="pr-numbers"] h2'))).toBe("Aliou Diarra in numbers");
    expect(tiles(page)).toEqual([
      ["+6.4", "Since the season began"],
      ["+0.8", "Last change (after R15)"],
      ["8.6", "Lowest price (R5)"],
      ["25.8", "Average of last 4 games"],
      ["+0.1 expected", "He needs 12.9 fantasy points against Maccabi to hold 12.9"],
    ]);
    const values = page.$$('[data-fold-id="pr-numbers"] .tile b');
    expect(values[0].className).toBe("pos-t");
    expect(values[4].className).toBe("pos-t");
    expect(page.$('[data-fold-id="pr-numbers"] .tile.wide')).toBe(page.$$('[data-fold-id="pr-numbers"] .tile')[4]);
  });

  it("says 'at' the opponent for an away game", () => {
    const page = renderPrices({ props: pricesProps(virtusAway) });
    expect(tiles(page)[4]).toEqual(["+0.1 expected", "He needs 12.9 fantasy points at Maccabi to hold 12.9"]);
  });

  it("says he holds his price whatever he scores at the floor", () => {
    const page = renderPrices({ props: pricesProps(player(DIARRA, { break_even: null, break_even_any: true })) });
    expect(tiles(page)[4]).toEqual(["+0.1 expected", "He holds 12.9 whatever he scores."]);
  });

  it("signs falls, writes a missing last change and average as a dash, and takes the latest of equal lows", () => {
    const series = [
      { round: 13, credits: 9.0, mark: "same" as const },
      { round: 14, credits: 9.5, mark: "rose" as const },
      { round: 15, credits: 9.0, mark: "fell" as const },
      { round: 16, credits: 9.2, mark: "rose" as const },
    ];
    const page = renderPrices({
      props: pricesProps(
        file({ featured: { code: DIARRA, series } }),
        player(DIARRA, { season_change: -1.2, last_change: null, last4_average: null }),
      ),
    });
    expect(tiles(page).slice(0, 4)).toEqual([
      ["−1.2", "Since the season began"],
      ["—", "Last change (after R15)"],
      ["9.0", "Lowest price (R15)"],
      ["—", "Average of last 4 games"],
    ]);
    expect(page.$$('[data-fold-id="pr-numbers"] .tile b')[0].className).toBe("neg");
  });

  it("features the first faller when there is no riser", () => {
    const page = renderPrices({ props: pricesProps(file({ risers: [] }), (d) => {
      d.prices.featured = { code: JONES, series: [{ round: 16, credits: 11.5, mark: "same" }] };
    }) });
    expect(text(page.$('[data-fold-id="pr-numbers"] h2'))).toBe("Chris Jones in numbers");
    expect(tiles(page)[4][0]).toBe("−0.4 expected");
    expect(page.$$('[data-fold-id="pr-numbers"] .tile b')[4].className).toBe("neg");
  });
});

describe("with nobody featured", () => {
  it("leaves out the chart and the numbers card", () => {
    const props = pricesProps(file({ risers: [], fallers: [], featured: null }));
    const page = renderPrices({ props });
    expect(page.$('[data-fold-id="pr-history"]')).toBeNull();
    expect(page.$('[data-fold-id="pr-numbers"]')).toBeNull();
    expect(page.$("svg.chart")).toBeNull();
    expect(builtPrices(props).querySelector('[data-fold-id="pr-history"]')).toBeNull();
  });
});
