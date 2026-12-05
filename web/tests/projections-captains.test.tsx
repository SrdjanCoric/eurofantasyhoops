import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import {
  BRYANT,
  DIARRA,
  FOURNIER,
  HIFI,
  MALEDON,
  PUNTER,
  VALANCIUNAS,
  VEZENKOV,
  WRIGHT,
  blank,
  entry,
  price,
  projections,
  projectionsProps,
  pts,
  rename,
  renderProjections,
  text,
} from "./projections-helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ROUNDS = [16, 17, 18];
const later = [pts(17, "BAR", true, 10), pts(18, "BAR", false, 10)];
const first = (points: number, opponent = "BAR", home = true, difficulty: number | null = 2) => [pts(16, opponent, home, points, difficulty), ...later];

const pickNames = (page: ReturnType<typeof renderProjections>) => page.picks().map((p) => text(p.querySelector(".nm, .h2")));

describe("who can be a captain pick", () => {
  it("takes players with a first-round number who are not out or doubtful and have credits", () => {
    const page = renderProjections({
      props: projectionsProps(
        projections(ROUNDS, [
          entry(VEZENKOV, first(30)),
          entry(HIFI, first(29), { status: "out" }),
          entry(DIARRA, first(28), { status: "doubtful" }),
          entry(WRIGHT, first(27), { status: "expected" }),
          entry(BRYANT, [blank(16, "unknown"), pts(17, "BAR", true, 40), pts(18, "BAR", true, 40)]),
          entry(PUNTER, first(26)),
        ]),
        price(PUNTER, null),
      ),
    });
    expect(pickNames(page)).toEqual(["Sasha Vezenkov", "Moses Wright"]);
  });

  it("orders by the first-round number, then the higher last-5 average, then name A to Z; at most five", () => {
    const page = renderProjections({
      props: projectionsProps(
        projections(ROUNDS, [
          entry(FOURNIER, first(10)),
          entry(VEZENKOV, first(20), { last5_points: 15 }),
          entry(HIFI, first(20), { last5_points: 18 }),
          entry(WRIGHT, first(25)),
          entry(DIARRA, first(12), { last5_points: 9 }),
          entry(BRYANT, first(12), { last5_points: 9 }),
          entry(VALANCIUNAS, first(11)),
        ]),
        rename(DIARRA, "Álvaro Diarra"),
        rename(BRYANT, "Elijah Bryant"),
      ),
    });
    expect(pickNames(page)).toEqual(["Moses Wright", "Nadir Hifi", "Sasha Vezenkov", "Álvaro Diarra", "Elijah Bryant"]);
    expect(page.picks().map((p) => text(p.querySelector(".ct")))).toEqual([1, 2, 3, 4, 5].map((n) => `Captain pick ${n}`));
  });

  it("a missing last-5 average ranks below any value in a tie", () => {
    const page = renderProjections({
      props: projectionsProps(projections(ROUNDS, [entry(VEZENKOV, first(20), { last5_points: null, last5_minutes: null }), entry(HIFI, first(20), { last5_points: 1 })])),
    });
    expect(pickNames(page)).toEqual(["Nadir Hifi", "Sasha Vezenkov"]);
  });

  it("hides the whole section when nobody qualifies", () => {
    const page = renderProjections({ props: projectionsProps(projections(ROUNDS, [entry(VEZENKOV, first(30), { status: "out" })])) });
    expect(page.$("#pj-picks")).toBeNull();
    expect(page.container.textContent).not.toContain("captain picks");
  });
});

describe("a captain pick card", () => {
  it("links to the player and shows the round, opponent, chip, club, position, credits, number and line", () => {
    const page = renderProjections({
      props: projectionsProps(
        projections(ROUNDS, [
          entry(VEZENKOV, first(30.3, "ASV", true, 1), { last5_points: 28.66, last5_minutes: 29.6 }),
          entry(HIFI, first(23.6, "MUN", false, 2), { last5_points: 24.4, last5_minutes: 26.2 }),
        ]),
      ),
    });
    expect(text(page.$("#pj-picks .rowbar h2"))).toBe("Top 5 captain picks for R16");
    expect(text(page.$("#pj-picks .rowbar .cs"))).toBe("highest expected fantasy points this round · your captain scores double");
    const [hero, second] = page.picks();
    expect(hero.classList.contains("hero")).toBe(true);
    expect(second.classList.contains("card")).toBe(true);
    expect(hero.getAttribute("href")).toBe("/player/sasha-vezenkov/");
    expect(text(hero.querySelector(".opp")!)).toBe("vs ASV 1");
    expect(hero.querySelector(".opp .fdr")!.className).toBe("fdr f1");
    expect(text(hero.querySelector(".sub")!)).toBe("OLY · F · 20.1 credits");
    expect(text(hero.querySelector(".big")!)).toBe("30.3 expected");
    expect(text(hero.querySelector(".foot")!)).toBe(
      "At home against ASVEL, difficulty 1 of 5. His last 5 games: 28.7 fantasy points in 30 minutes on average.",
    );
    expect(hero.querySelector(".av")).not.toBeNull();
    expect(text(second.querySelector(".opp")!)).toBe("at BAY 2");
    expect(text(second.querySelector(".small.muted")!)).toBe("PBB · G · 16.8 credits");
    expect(text(second.querySelector(".bignum")!)).toBe("23.6 expected");
    expect(text(second.querySelector(".foot")!)).toBe(
      "Away at Bayern, difficulty 2 of 5. His last 5 games: 24.4 fantasy points in 26 minutes on average.",
    );
  });

  it("leaves out the chip and the difficulty words when difficulty is missing, and the second sentence without last-5 values", () => {
    const page = renderProjections({
      props: projectionsProps(
        projections(ROUNDS, [
          entry(VEZENKOV, first(30, "ASV", true, null), { last5_points: null, last5_minutes: null }),
          entry(MALEDON, first(20, "BAR", false, 3), { last5_points: 12, last5_minutes: null }),
        ]),
      ),
    });
    const [hero, second] = page.picks();
    expect(hero.querySelector(".opp .fdr")).toBeNull();
    expect(text(hero.querySelector(".opp")!)).toBe("vs ASV");
    expect(text(hero.querySelector(".foot")!)).toBe("At home against ASVEL.");
    expect(text(second.querySelector(".foot")!)).toBe("Away at Barcelona, difficulty 3 of 5.");
  });
});
