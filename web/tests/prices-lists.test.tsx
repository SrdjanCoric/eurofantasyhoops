import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent } from "@testing-library/react";
import {
  CARR,
  DIARRA,
  JONES,
  THEIS,
  WRIGHT,
  builtPrices,
  file,
  player,
  pricesProps,
  rename,
  renderPrices,
  text,
} from "./prices-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the price radar heading", () => {
  it("names the page with its Login tag, the round and the price list's date, with no example wording", () => {
    const page = renderPrices();
    expect(text(page.$(".pagehead .eyebrow"))).toBe("Tools");
    expect(text(page.$("h1"))).toBe("Price radar Login");
    expect(text(page.$("h1 .tag-small"))).toBe("Login");
    expect(text(page.$(".pagehead .lead"))).toBe(
      "Who is likely to cost more or less after round 16. Buy the risers before they go up. Sell the fallers before they drop.",
    );
    expect(text(page.$(".pagehead .asof"))).toBe("Prices as of 4 Dec 2026");
    expect(page.container.textContent).not.toMatch(/example/i);
  });

  it("writes the date with the month's short name and no leading zero", () => {
    const page = renderPrices({ props: pricesProps(file({ prices_as_of: "2026-11-26" })) });
    expect(text(page.$(".pagehead .asof"))).toBe("Prices as of 26 Nov 2026");
  });

  it("leaves the date line out when the price list gives no date", () => {
    const page = renderPrices({ props: pricesProps(file({ prices_as_of: null })) });
    expect(page.$(".pagehead .asof")).toBeNull();
  });
});

describe("the likely risers and fallers", () => {
  it("heads each list with round N and the sub-line", () => {
    const page = renderPrices();
    const head = (id: string) => page.$(`[data-fold-id="${id}"] .ch`)!;
    expect(text(head("pr-risers").querySelector("h2"))).toBe("Likely risers after R16");
    expect(text(head("pr-risers").querySelector(".cs"))).toBe("credits now · expected change");
    expect(text(head("pr-fallers").querySelector("h2"))).toBe("Likely fallers after R16");
    expect(text(head("pr-fallers").querySelector(".cs"))).toBe("credits now · expected change");
  });

  it("lists the file's players in its order, each linking to his page with position, club, credits and change", () => {
    const page = renderPrices();
    const risers = page.list("pr-risers");
    expect(risers.map((r) => text(r.querySelector(".txt > div")))).toEqual([
      "Aliou Diarra C · VIR",
      "Moses Wright C · MIL",
      "Azuolas Tubelis F · ZAL",
      "Andres Feliz G · RMB",
      "Elijah Bryant G · HTA",
    ]);
    expect(risers[0].getAttribute("href")).toBe("/player/aliou-diarra/");
    expect(text(risers[0].querySelector(".now b"))).toBe("12.9");
    expect(risers[0].querySelector(".now .delta")!.className).toBe("delta up");
    expect(text(risers[0].querySelector(".now .delta"))).toBe("+0.1");
    const fallers = page.list("pr-fallers");
    expect(fallers.map((r) => text(r.querySelector(".txt > div")))).toEqual([
      "Chris Jones G · CZV",
      "Daniel Theis C · MTA",
      "Marcus Carr G · VIR",
      "Chima Moneke F · CZV",
      "Amir Coffey F · HTA",
    ]);
    expect(fallers[0].querySelector(".now .delta")!.className).toBe("delta dn");
    expect(text(fallers[0].querySelector(".now .delta"))).toBe("−0.4");
  });

  it("gives a riser the last-4 line and the break-even he needs only to reach", () => {
    const page = renderPrices();
    expect(text(page.list("pr-risers")[0].querySelector(".why"))).toBe(
      "Last 4 games: 25.8 fantasy points on average. He needs only 12.9 next game to hold his price.",
    );
  });

  it("gives a faller the last-4 line and the break-even he needs about", () => {
    const page = renderPrices();
    expect(text(page.list("pr-fallers")[0].querySelector(".why"))).toBe(
      "Last 4 games: 8.5 fantasy points on average. He needs about 11.3 next game to hold his price.",
    );
  });

  it("says a player at the floor holds his price whatever he scores, and leaves out a missing last-4 average", () => {
    const page = renderPrices({
      props: pricesProps(
        player(WRIGHT, { break_even: null, break_even_any: true }),
        player(THEIS, { last4_average: null }),
        player(CARR, { last4_average: null, break_even: null, break_even_any: true }),
      ),
    });
    expect(text(page.list("pr-risers")[1].querySelector(".why"))).toBe(
      "Last 4 games: 31.1 fantasy points on average. He holds his price whatever he scores.",
    );
    expect(text(page.list("pr-fallers")[1].querySelector(".why"))).toBe("He needs about 10.0 next game to hold his price.");
    expect(text(page.list("pr-fallers")[2].querySelector(".why"))).toBe("He holds his price whatever he scores.");
  });

  it("says so when a list is empty", () => {
    const page = renderPrices({ props: pricesProps(file({ risers: [], fallers: [] })) });
    expect(page.list("pr-risers")).toHaveLength(0);
    expect(text(page.$('[data-fold-id="pr-risers"] .empty-line'))).toBe("No likely risers this round.");
    expect(text(page.$('[data-fold-id="pr-fallers"] .empty-line'))).toBe("No likely fallers this round.");
  });

  it("colours every riser's change green and every faller's red", () => {
    const page = renderPrices();
    for (const r of page.list("pr-risers")) expect(r.querySelector(".delta")!.classList.contains("up")).toBe(true);
    for (const r of page.list("pr-fallers")) expect(r.querySelector(".delta")!.classList.contains("dn")).toBe(true);
  });
});

describe("the page's cards on a phone", () => {
  it("are built as collapsible sections: the lists open, the price history and the numbers closed", () => {
    const doc = builtPrices();
    const fold = (id: string) => doc.querySelector(`[data-fold-id="${id}"]`)?.getAttribute("data-fold");
    expect(fold("pr-risers")).toBe("open");
    expect(fold("pr-fallers")).toBe("open");
    expect(fold("pr-history")).toBe("closed");
    expect(fold("pr-numbers")).toBe("closed");
  });

  it("summarise each card from the data while closed", () => {
    const page = renderPrices({ width: 390 });
    const summary = (id: string) => text(page.$(`[data-fold-id="${id}"] .fold-sum`));
    expect(summary("pr-risers")).toBe("Diarra, Wright, Tubelis, Feliz, Bryant");
    expect(summary("pr-fallers")).toBe("Jones, Theis, Carr, Moneke, Coffey");
    expect(summary("pr-history")).toBe("Diarra 12.9 cr · up 6.4 this season");
    expect(summary("pr-numbers")).toBe("+0.1 expected after R16");
  });

  it("start the lists open and the featured cards closed, and remember a visitor's choice", () => {
    const page = renderPrices({ width: 390 });
    const body = (id: string) => page.$(`[data-fold-id="${id}"] .fold-body`)!;
    expect(body("pr-risers").hidden).toBe(false);
    expect(body("pr-fallers").hidden).toBe(false);
    expect(body("pr-history").hidden).toBe(true);
    expect(body("pr-numbers").hidden).toBe(true);
    fireEvent.click(page.$('[data-fold-id="pr-risers"] .fold-tg')!);
    expect(window.localStorage.getItem("efh-fold:prices:pr-risers")).toBe("0");
  });

  it("summarise an empty list, a falling or flat season and a falling expectation", () => {
    const fallerOnly = pricesProps(
      file({ risers: [], featured: { code: JONES, series: [{ round: 16, credits: 11.5, mark: "same" }] } }),
      player(JONES, { season_change: -0.6 }),
    );
    let page = renderPrices({ width: 390, props: fallerOnly });
    const summary = (id: string) => text(page.$(`[data-fold-id="${id}"] .fold-sum`));
    expect(summary("pr-risers")).toBe("None this round");
    expect(summary("pr-history")).toBe("Jones 11.5 cr · down 0.6 this season");
    expect(summary("pr-numbers")).toBe("−0.4 expected after R16");
    cleanup();
    page = renderPrices({ width: 390, props: pricesProps(player(DIARRA, { season_change: 0 })) });
    expect(summary("pr-history")).toBe("Diarra 12.9 cr · no change this season");
  });

  it("use the players.json surname", () => {
    const page = renderPrices({ width: 390, props: pricesProps(rename(DIARRA, "Aliou Diarra Jr", "Diarra Jr")) });
    expect(text(page.$('[data-fold-id="pr-risers"] .fold-sum'))).toBe("Diarra Jr, Wright, Tubelis, Feliz, Bryant");
  });

  it("stack the two lists and the two featured cards at 720px and below", () => {
    const page = renderPrices({ width: 720 });
    for (const id of ["pr-risers", "pr-fallers", "pr-history", "pr-numbers"]) {
      expect(page.$(`[data-fold-id="${id}"]`)!.closest(".grid")).not.toBeNull();
    }
    expect(page.$('[data-fold-id="pr-risers"]')!.classList.contains("s6")).toBe(true);
    expect(page.$('[data-fold-id="pr-history"]')!.classList.contains("s8")).toBe(true);
    expect(page.$('[data-fold-id="pr-numbers"]')!.classList.contains("s4")).toBe(true);
  });
});
