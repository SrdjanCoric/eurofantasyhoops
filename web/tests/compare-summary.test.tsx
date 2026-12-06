import { beforeEach, describe, expect, it, vi } from "vitest";
import { compareProps, DIARRA, editEntry, FOUR, HIFI, LLULL, renderCompare, text, VEZENKOV, WRIGHT } from "./compare-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

beforeEach(() => localStorage.clear());

const tiles = (view: ReturnType<typeof renderCompare>) =>
  view.$$("#cmp-quick .tile").map((t) => [text(t.querySelector("span")), text(t.querySelector("b"))]);

const rankCard = (view: ReturnType<typeof renderCompare>, slot: number) => view.section(`cmp-rank-${slot}`)!;
const bars = (card: HTMLElement) =>
  [...card.querySelectorAll(".bar")].map((b) => [text(b.querySelector("span")), text(b.querySelector("b")), b.className]);

describe("/compare/: Quick read", () => {
  it("names the shown player best at each of the four", () => {
    expect(tiles(renderCompare({ players: FOUR }))).toEqual([
      ["Most fantasy points per game", "Vezenkov"],
      ["Most points per credit", "Diarra"],
      ["Hottest last 3 games", "Wright"],
      ["Easiest next opponent", "Wright"],
    ]);
  });

  it("reads negative values: the least negative last 3 is the hottest", () => {
    const props = compareProps(
      editEntry(VEZENKOV, (e) => (e.last3 = -4)),
      editEntry(WRIGHT, (e) => (e.last3 = -2.5)),
      editEntry(HIFI, (e) => (e.last3 = -0.3)),
      editEntry(DIARRA, (e) => (e.last3 = -1)),
    );
    expect(tiles(renderCompare({ players: FOUR, props }))[2]).toEqual(["Hottest last 3 games", "Hifi"]);
  });

  it("gives a tie to the lower slot number", () => {
    const props = compareProps(editEntry(HIFI, (e) => (e.fantasy_points = 25.12)));
    expect(tiles(renderCompare({ players: [HIFI, VEZENKOV], props }))[0]).toEqual(["Most fantasy points per game", "Hifi"]);
    expect(tiles(renderCompare({ players: [VEZENKOV, HIFI], props }))[0]).toEqual(["Most fantasy points per game", "Vezenkov"]);
  });

  it("leaves out a tile whose value is missing for every shown player, and counts only next games in round N", () => {
    const props = compareProps(
      editEntry(VEZENKOV, (e) => {
        e.points_per_credit = null;
        e.next = null;
      }),
      editEntry(WRIGHT, (e) => {
        e.points_per_credit = null;
        e.next = { ...e.next!, round: 17 };
      }),
    );
    expect(tiles(renderCompare({ players: [VEZENKOV, WRIGHT], props })).map(([label]) => label)).toEqual([
      "Most fantasy points per game",
      "Hottest last 3 games",
      "Easiest next opponent",
    ]);
    expect(tiles(renderCompare({ players: [VEZENKOV, WRIGHT], props }))[2]).toEqual(["Easiest next opponent", "Wright"]);
    const later = compareProps(editEntry(WRIGHT, (e) => (e.next = { ...e.next!, round: 17 })));
    expect(tiles(renderCompare({ players: [VEZENKOV, WRIGHT], props: later }))[3]).toEqual(["Easiest next opponent", "Vezenkov"]);
  });

  it("is hidden with fewer than two players", () => {
    const view = renderCompare({ players: [VEZENKOV] });
    expect(view.$("#cmp-quick")).toBeNull();
  });
});

describe("/compare/: How each player ranks in the league", () => {
  it("has the heading line with the number of ranked players", () => {
    const view = renderCompare({ players: [VEZENKOV] });
    expect(text(view.$("#cmp-ranks h2"))).toBe("How each player ranks in the league");
    expect(text(view.$("#cmp-ranks .rowbar .cs"))).toBe(
      "0 = lowest, 100 = highest · against the 251 players with at least five games and ten minutes a game",
    );
  });

  it("shows one card per shown player with seven bars in order, his name, position and club", () => {
    const view = renderCompare({ players: [VEZENKOV, DIARRA] });
    const card = rankCard(view, 1);
    expect((card.querySelector(".pc-head .swatch") as HTMLElement).style.getPropertyValue("--c")).toBe("var(--accent)");
    expect(text(card.querySelector("h3"))).toBe("Sasha Vezenkov");
    expect(text(card.querySelector(".pc-head .cs"))).toBe("F · OLY");
    expect(bars(card)).toEqual([
      ["Fantasy points", "100", "bar"],
      ["Points per credit", "89", "bar"],
      ["Scoring", "100", "bar"],
      ["Rebounds", "96", "bar"],
      ["Assists", "40", "bar"],
      ["Steals + blocks", "49", "bar def"],
      ["Minutes", "99", "bar"],
    ]);
    expect((card.querySelector(".bar .track i") as HTMLElement).style.width).toBe("100%");
    expect((rankCard(view, 2).querySelector(".swatch") as HTMLElement).style.getPropertyValue("--c")).toBe("var(--green)");
  });

  it("uses the low style under 30", () => {
    // Llull: scoring 29, rebounds 3, minutes 29.
    const card = rankCard(renderCompare({ players: [LLULL] }), 1);
    expect(bars(card).filter(([, , cls]) => cls.includes("low")).map(([label]) => label)).toEqual(["Scoring", "Rebounds", "Minutes"]);
  });

  it("shows — for a ranked player's missing value, with no bar", () => {
    const props = compareProps(editEntry(VEZENKOV, (e) => (e.percentiles.points_per_credit = null)));
    const card = rankCard(renderCompare({ players: [VEZENKOV], props }), 1);
    expect(bars(card)[1]).toEqual(["Points per credit", "—", "bar"]);
    expect(card.querySelectorAll(".bar")[1].querySelector(".track i")).toBeNull();
  });

  it("says a player with no league rank has not enough games, with no bars", () => {
    const props = compareProps(
      editEntry(VEZENKOV, (e) => {
        for (const key of Object.keys(e.percentiles) as (keyof typeof e.percentiles)[]) e.percentiles[key] = null;
      }),
    );
    const card = rankCard(renderCompare({ players: [VEZENKOV, WRIGHT], props }), 1);
    expect(card.querySelectorAll(".bar")).toHaveLength(0);
    expect(text(card.querySelector(".empty-line"))).toBe("Not enough games for a league rank yet.");
  });
});
