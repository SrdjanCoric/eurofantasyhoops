import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import type { SiteData } from "@/lib/site-data";
import { DIARRA, JONES, WRIGHT, file, player, pricesProps, rename, renderPrices, text } from "./prices-helpers";
import type { SampleData } from "./standings-helpers";
import { hintText } from "./hint-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DESKTOP = ["Player", "Credits now", "This season", "Last change", "Expected next", "Last-4 average", "Break-even"];
const PHONE = ["Player", "Credits now", "Expected next", "Break-even", "Last change", "This season", "Last-4 average"];

/** Keeps only these players in member/prices.json, listing and featuring none. */
const only = (...codes: string[]) => (d: SampleData) => {
  d.prices.players = d.prices.players.filter((p) => codes.includes(p.code));
  Object.assign(d.prices, { risers: [], fallers: [], featured: null });
};

/** Three players with chosen numbers, named A, B and C (players.json names). */
const ROWS = [DIARRA, WRIGHT, JONES];
const three = (changes: Record<string, object>) => [
  only(...ROWS),
  rename(DIARRA, "Cee Three"),
  rename(WRIGHT, "Bee Two"),
  rename(JONES, "Ay One"),
  ...ROWS.map((code) => player(code, changes[code] ?? {})),
];

describe("the price table", () => {
  it("has one row per player in member/prices.json, its columns and its sub-line", () => {
    const props = pricesProps();
    const page = renderPrices({ props });
    expect(page.headers()).toEqual(DESKTOP);
    expect(page.rows()).toHaveLength(props.rows.length);
    expect(props.rows.length).toBeGreaterThan(300);
    expect(text(page.$("#pr-table-head .cs"))).toBe("credits · click a column to sort");
    expect(text(page.$("#pr-table-head h2"))).toBe("Price table");
  });

  it("marks a player who has left his club after the club, as the players table does", () => {
    // Justin Anderson's Dubai registration ended on 3 December 2026 (players.json `left_club_on`).
    const page = renderPrices();
    const anderson = page.row("Justin Anderson").querySelector("td:first-child")!;
    expect(text(anderson.querySelector(".mt"))).toBe("F · DUB");
    expect(text(anderson.querySelector(".left-club"))).toBe("left");
    expect(page.row("Moses Wright").querySelector(".left-club")).toBeNull();
  });

  it("shows the player with a link, position and club, and his credits", () => {
    const page = renderPrices();
    const name = page.cell("Aliou Diarra", "Player");
    expect(name.querySelector("a")!.getAttribute("href")).toBe("/player/aliou-diarra/");
    expect(text(name.querySelector(".mt"))).toBe("C · VIR");
    expect(text(page.cell("Aliou Diarra", "Credits now"))).toBe("12.9");
    expect(text(page.cell("Aliou Diarra", "Last-4 average"))).toBe("25.8");
  });

  it("colours a rise green with a plus, a fall red with a true minus, and a zero muted", () => {
    const page = renderPrices({
      props: pricesProps(...three({
        [DIARRA]: { season_change: 6.4, last_change: 0, expected_change: 0.1 },
        [WRIGHT]: { season_change: -0.3, last_change: -0.1, expected_change: 0, expected_change_raw: 0.01 },
        [JONES]: { season_change: 0, last_change: 0.4, expected_change: -0.4 },
      })),
    });
    const span = (name: string, label: string) => page.cell(name, label).querySelector("span")!;
    expect([text(span("Cee Three", "This season")), span("Cee Three", "This season").className]).toEqual(["+6.4", "up-t"]);
    expect([text(span("Bee Two", "This season")), span("Bee Two", "This season").className]).toEqual(["−0.3", "dn-t"]);
    expect([text(span("Ay One", "This season")), span("Ay One", "This season").className]).toEqual(["0.0", "flat"]);
    expect([text(span("Cee Three", "Last change")), span("Cee Three", "Last change").className]).toEqual(["0.0", "flat"]);
    expect([text(span("Cee Three", "Expected next")), span("Cee Three", "Expected next").className]).toEqual(["+0.1", "delta up"]);
    expect([text(span("Ay One", "Expected next")), span("Ay One", "Expected next").className]).toEqual(["−0.4", "delta dn"]);
    expect([text(span("Bee Two", "Expected next")), span("Bee Two", "Expected next").className]).toEqual(["0.0", "flat"]);
  });

  it("shows an Out pill with the expected change, dashes for missing values, and the break-even kinds", () => {
    const page = renderPrices({
      props: pricesProps(...three({
        [DIARRA]: { out: true, expected_change: -0.1, expected_change_raw: -0.1, break_even: null, break_even_any: false, last_change: null },
        [WRIGHT]: { out: true, credits: 4.0, expected_change: 0, expected_change_raw: 0, break_even: null },
        [JONES]: { expected_change: null, expected_change_raw: null, break_even: 4.6, last4_average: null, season_change: null },
      })),
    });
    expect(text(page.cell("Cee Three", "Expected next"))).toBe("Out −0.1");
    expect(page.cell("Cee Three", "Expected next").querySelector(".pill.st-out")).not.toBeNull();
    expect(text(page.cell("Bee Two", "Expected next"))).toBe("Out 0.0");
    expect(text(page.cell("Ay One", "Expected next"))).toBe("—");
    expect(text(page.cell("Cee Three", "Break-even"))).toBe("—");
    expect(text(page.cell("Ay One", "Break-even"))).toBe("4.6");
    expect(text(page.cell("Cee Three", "Last change"))).toBe("—");
    expect(text(page.cell("Ay One", "This season"))).toBe("—");
    expect(text(page.cell("Ay One", "Last-4 average"))).toBe("—");
    cleanup();
    const any = renderPrices({ props: pricesProps(...three({ [WRIGHT]: { break_even: null, break_even_any: true } })) });
    expect(text(any.cell("Bee Two", "Break-even"))).toBe("Any");
  });

  it("opens sorted by expected change, highest raw first, ties by name ignoring case and accents", () => {
    const page = renderPrices({
      props: pricesProps(
        ...three({
          [DIARRA]: { expected_change: 0.1, expected_change_raw: 0.06 },
          [WRIGHT]: { expected_change: 0.1, expected_change_raw: 0.09 },
          [JONES]: { expected_change: 0.1, expected_change_raw: 0.06 },
        }),
        rename(JONES, "Ébe One"),
        rename(DIARRA, "eba Three"),
      ),
    });
    expect(page.header("Expected next").getAttribute("aria-sort")).toBe("descending");
    expect(page.names()).toEqual(["Bee Two", "eba Three", "Ébe One"]);
  });

  it("sorts on each column, the first click on Player A to Z and on the others highest first, a second click reversing", () => {
    const page = renderPrices({
      props: pricesProps(...three({
        [DIARRA]: { credits: 12.9, season_change: 1.0, last_change: 0.3, last4_average: 20, break_even: 12.0, expected_change_raw: 0.1 },
        [WRIGHT]: { credits: 15.5, season_change: 2.0, last_change: -0.2, last4_average: 25, break_even: 9.0, expected_change_raw: 0.2 },
        [JONES]: { credits: 11.5, season_change: -1.0, last_change: 0.1, last4_average: 10, break_even: 15.0, expected_change_raw: -0.3 },
      })),
    });
    const cases: [string, string[]][] = [
      ["Player", ["Ay One", "Bee Two", "Cee Three"]],
      ["Credits now", ["Bee Two", "Cee Three", "Ay One"]],
      ["This season", ["Bee Two", "Cee Three", "Ay One"]],
      ["Last change", ["Cee Three", "Ay One", "Bee Two"]],
      ["Last-4 average", ["Bee Two", "Cee Three", "Ay One"]],
      ["Break-even", ["Ay One", "Cee Three", "Bee Two"]],
    ];
    for (const [label, order] of cases) {
      page.sortBy(label);
      expect(page.names(), label).toEqual(order);
      page.sortBy(label);
      expect(page.names(), `${label} reversed`).toEqual([...order].reverse());
    }
    page.sortBy("Expected next");
    expect(page.names()).toEqual(["Bee Two", "Cee Three", "Ay One"]);
    page.sortBy("Expected next");
    expect(page.names()).toEqual(["Ay One", "Cee Three", "Bee Two"]);
  });

  it("keeps rows with a dash at the bottom both ways, and counts Any as the lowest break-even", () => {
    const page = renderPrices({
      props: pricesProps(...three({
        [DIARRA]: { break_even: null, break_even_any: true, last4_average: null, expected_change: null, expected_change_raw: null },
        [WRIGHT]: { break_even: 9.0, last4_average: 20 },
        [JONES]: { break_even: null, break_even_any: false, last4_average: 10 },
      })),
    });
    page.sortBy("Break-even");
    expect(page.names()).toEqual(["Bee Two", "Cee Three", "Ay One"]);
    page.sortBy("Break-even");
    expect(page.names()).toEqual(["Cee Three", "Bee Two", "Ay One"]);
    page.sortBy("Last-4 average");
    expect(page.names()).toEqual(["Bee Two", "Ay One", "Cee Three"]);
    page.sortBy("Last-4 average");
    expect(page.names()).toEqual(["Ay One", "Bee Two", "Cee Three"]);
    page.sortBy("Expected next");
    page.sortBy("Expected next");
    expect(page.names().at(-1)).toBe("Cee Three");
  });

  it("says on the Break-even heading's hover that it is estimated from past price changes, and only there", () => {
    const page = renderPrices();
    const headings = [...page.$("#price-table")!.querySelectorAll("thead th")];
    const breakEven = headings.find((th) => text(th) === "Break-even")!;
    expect(hintText(breakEven)).toBe(
      "Estimated from past price changes: the fantasy game publishes no break-even or price rule. About explains how.",
    );
    expect(headings.filter((th) => hintText(th) !== null)).toEqual([breakEven]);
    expect(headings.filter((th) => th.hasAttribute("title"))).toEqual([]);
  });

  it("explains the table above it, naming round N and what a dash in Break-even means", () => {
    const page = renderPrices();
    const note = page.$("#pr-note")!;
    expect(note.compareDocumentPosition(page.$("#price-table")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(text(note)).toBe(
      "Break-even = the fantasy points he needs in his next game to hold his price. Score more and the price goes up. " +
        "Score less and it goes down. Any = he is at the lowest price, 4.0 credits, so he holds it whatever he does. " +
        "Last-4 average = his average fantasy points over his last four games. Out = ruled out of round 16; a player who " +
        "does not play loses 0.1. The expected change uses our projection for his next game and the price rule fitted on " +
        "this season's price changes. — in Break-even = he is out or his club has no game next round, so there is no break-even.",
    );
  });

  it("scrolls the table inside its card so the pinned headings stay in view", () => {
    const page = renderPrices();
    const box = page.$("#price-table")!.parentElement!;
    expect(box.classList.contains("tw")).toBe(true);
    expect(box.classList.contains("scroll")).toBe(true);
    expect(box.classList.contains("prices-scroll")).toBe(true);
  });

  it("writes a negative last-4 average with the same minus sign as the changes", () => {
    const page = renderPrices({ props: pricesProps(...three({ [WRIGHT]: { last4_average: -0.1, season_change: -0.3 } })) });
    expect(text(page.cell("Bee Two", "Last-4 average"))).toBe("−0.1");
    expect(text(page.cell("Bee Two", "This season"))).toBe("−0.3");
  });
});

describe("the price table on a phone", () => {
  it("orders the columns Player, Credits now, Expected next, Break-even, Last change, This season, Last-4 average at 720px and below", () => {
    const page = renderPrices({ width: 720 });
    expect(page.headers()).toEqual(PHONE);
    expect(text(page.cell("Aliou Diarra", "Break-even"))).toBe("12.9");
    page.media.setWidth(721);
    expect(page.headers()).toEqual(DESKTOP);
    page.media.setWidth(390);
    expect(page.headers()).toEqual(PHONE);
  });

  it("keeps the chosen sort across the phone line", () => {
    const page = renderPrices({ width: 1280, props: pricesProps(file({})) });
    page.sortBy("Player");
    const names = page.names();
    page.media.setWidth(390);
    expect(page.names()).toEqual(names);
    expect(page.header("Player").getAttribute("aria-sort")).toBe("ascending");
  });
});
