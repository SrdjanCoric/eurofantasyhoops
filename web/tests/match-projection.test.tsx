import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameProjection } from "@/lib/site-data";
import { builtMatch, FINAL, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";
import type { SampleData } from "./standings-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

beforeEach(() => localStorage.clear());

// The scheduled page is Olympiacos (OLY, home) v ASVEL (ASV, away), round 15.

type Side = { value: string; best: boolean; rank: boolean };
type Row = [label: string, home: Side, away: Side];

const v = (value: string, best = false): Side => ({ value, best, rank: false });

function side(el: Element): Side {
  const value = el.querySelector(":scope > span")!;
  return { value: text(value), best: value.classList.contains("best"), rank: el.querySelector("small") !== null };
}

const card = (doc: ParentNode) => doc.querySelector('[data-fold-id="mt-projection"]');

function rows(doc: ParentNode): Row[] {
  return [...card(doc)!.querySelectorAll(".cmp")].map((row) => [text(row.querySelector(".c")), side(row.querySelector(".l")!), side(row.querySelector(".r")!)]);
}

const summary = (doc: ParentNode) => card(doc)?.querySelector(".fold-sum-pre")?.textContent ?? null;

/** Sets the scheduled game's entry of member/game-projections.json to `numbers`. */
const projected =
  (numbers: Partial<GameProjection>) =>
  (d: SampleData): void => {
    const entry = d.gameProjections.games.find((g) => g.id === SCHEDULED)!;
    Object.assign(entry, numbers);
  };

const FULL = { possessions: 79.54, home_points: 95.2, away_points: 88.8, margin: 6.4, home_fantasy: 210.3, away_fantasy: 184.5 };

describe("the Comparison tab's Game projection card", () => {
  it("sits last on the tab, after Defence vs position, with its heading and note", () => {
    const doc = builtMatch();
    const cards = [...doc.querySelectorAll("#tab-compare [data-fold-id]")].map((c) => c.getAttribute("data-fold-id"));
    expect(cards.at(-1)).toBe("mt-projection");
    expect(cards.at(-2)).toBe("mt-dvp");
    expect(text(card(doc)!.querySelector(".ct"))).toBe("Game projection Login");
    expect(text(card(doc)!.querySelector("p"))).toBe("A model estimate from the rounds played so far. It does not guarantee the result.");
  });

  it("shows the four rows with one decimal, a signed margin, no ranks and the better side highlighted", () => {
    expect(rows(builtMatch(matchProps(SCHEDULED, projected(FULL))))).toEqual([
      ["Expected points", v("95.2", true), v("88.8")],
      ["Expected margin", v("+6.4", true), v("−6.4")],
      ["Expected possessions (pace)", v("79.5"), v("79.5")],
      ["Expected fantasy points", v("210.3", true), v("184.5")],
    ]);
  });

  it("highlights the away side when it is ahead", () => {
    const doc = builtMatch(matchProps(SCHEDULED, projected({ ...FULL, home_points: 80, away_points: 84.5, margin: -4.5, home_fantasy: 150, away_fantasy: 151.2 })));
    expect(rows(doc)).toEqual([
      ["Expected points", v("80.0"), v("84.5", true)],
      ["Expected margin", v("−4.5"), v("+4.5", true)],
      ["Expected possessions (pace)", v("79.5"), v("79.5")],
      ["Expected fantasy points", v("150.0"), v("151.2", true)],
    ]);
  });

  it("highlights neither side of equal values or a zero margin", () => {
    const doc = builtMatch(matchProps(SCHEDULED, projected({ ...FULL, home_points: 88, away_points: 88, margin: 0, home_fantasy: 150, away_fantasy: 150 })));
    expect(rows(doc)).toEqual([
      ["Expected points", v("88.0"), v("88.0")],
      ["Expected margin", v("0.0"), v("0.0")],
      ["Expected possessions (pace)", v("79.5"), v("79.5")],
      ["Expected fantasy points", v("150.0"), v("150.0")],
    ]);
  });

  it("shows a dash for a null and leaves that row without a highlight", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, projected({ ...FULL, possessions: null, home_points: null, away_points: null, home_fantasy: 120.4, away_fantasy: null })),
    );
    expect(rows(doc)).toEqual([
      ["Expected points", v("–"), v("–")],
      ["Expected margin", v("+6.4", true), v("−6.4")],
      ["Expected possessions (pace)", v("–"), v("–")],
      ["Expected fantasy points", v("120.4"), v("–")],
    ]);
    expect(summary(doc)).toBe("–");
  });

  it("shows the sample's numbers for the scheduled game", () => {
    const doc = builtMatch();
    expect(rows(doc)).toEqual([
      ["Expected points", v("98.6", true), v("79.2")],
      ["Expected margin", v("+19.4", true), v("−19.4")],
      ["Expected possessions (pace)", v("77.7"), v("77.7")],
      ["Expected fantasy points", v("–"), v("–")],
    ]);
    expect(doc.body.textContent).toContain("Expected margin");
  });

  it("is not on a finished game's page", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(card(doc)).toBeNull();
    expect(doc.body.textContent).not.toContain("Game projection");
  });

  it("is not on a scheduled game's page when the file has no entry for it", () => {
    const doc = builtMatch(matchProps(SCHEDULED, (d) => (d.gameProjections.games = d.gameProjections.games.filter((g) => g.id !== SCHEDULED))));
    expect(card(doc)).toBeNull();
    expect(doc.body.textContent).not.toContain("Game projection");
    expect(doc.querySelector('[data-fold-id="mt-dvp"]')).not.toBeNull();
  });

  it("starts closed on a phone with the expected score as its summary, and remembers the choice", () => {
    expect(summary(builtMatch(matchProps(SCHEDULED, projected(FULL))))).toBe("95.2 – 88.8");
    const props = matchProps(SCHEDULED, projected(FULL));
    const { section, unmount } = renderMatch(props, 400);
    const shown = section("mt-projection")!;
    expect(shown.getAttribute("data-fold")).toBe("closed");
    expect(shown.classList.contains("is-shut")).toBe(true);
    expect(text(shown.querySelector(".fold-sum"))).toBe("95.2 – 88.8");
    fireEvent.click(shown.querySelector(".fold-tg")!);
    unmount();
    expect(renderMatch(props, 400).section("mt-projection")!.classList.contains("is-shut")).toBe(false);
  });
});
