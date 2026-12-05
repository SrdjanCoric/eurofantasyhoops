import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoachEntry, SiteData } from "@/lib/site-data";
import { builtMatch, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

beforeEach(() => localStorage.clear());

// The scheduled page is Olympiacos (OLY, home) v ASVEL (ASV, away), game 150.
const GAME = Number(SCHEDULED.split("-")[1]);

const line = (doc: ParentNode, club: string) => doc.querySelector(`[data-fold-id="mt-fan-${club}"] .coach`);
const parts = (el: Element) => [...el.children].map((c) => text(c));
const bold = (el: Element) => [...el.querySelectorAll("b")].map((b) => text(b));

/** Sets a club's coaches.json entry. */
function coach(data: SiteData, club: string, entry: Partial<CoachEntry>) {
  const found = data.coaches.find((c) => c.club === club)!;
  Object.assign(found, entry);
}

/** Sets a club's team win chance and margin for the scheduled game in difficulty.json. */
function team(data: SiteData, club: string, win_chance: number, expected_margin: number) {
  const fixture = data.difficulty.clubs[club].find((f) => f.game_code === GAME)!;
  fixture.team = { ...fixture.team, win_chance, expected_margin };
}

function known(data: SiteData) {
  coach(data, "OLY", { name: "G. Bartzokas", credits: 10.8, points: 12 });
  coach(data, "ASV", { name: "T. Parker", credits: 4, points: -4.66 });
  team(data, "OLY", 0.7444, 6.43);
  team(data, "ASV", 0.2556, -6.43);
}

describe("the Fantasy tab's coach line", () => {
  it("sits in each club's card under its table, with name, credits, fantasy points, win chance and margin", () => {
    const doc = builtMatch(matchProps(SCHEDULED, known));

    const oly = line(doc, "oly")!;
    const asv = line(doc, "asv")!;
    expect(oly.previousElementSibling!.querySelector("table")).not.toBeNull();
    expect(parts(oly)).toEqual(["Coach", "G. Bartzokas", "10.8 cr", "12.0 fantasy points per game", "74% win chance", "+6.4 expected margin"]);
    expect(bold(oly)).toEqual(["G. Bartzokas", "10.8", "12.0", "74%", "+6.4"]);
    expect(parts(asv)).toEqual(["Coach", "T. Parker", "4.0 cr", "−4.7 fantasy points per game", "26% win chance", "−6.4 expected margin"]);
  });

  it("shows only 'Coach –' when the club's coach has no name", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        known(d);
        coach(d, "OLY", { fantasy_id: null, name: null, credits: 10, points: null });
        d.coaches = d.coaches.filter((c) => c.club !== "ASV");
      }),
    );

    expect(text(line(doc, "oly"))).toBe("Coach –");
    expect(text(line(doc, "asv"))).toBe("Coach –");
  });

  it("shows a dash for missing credits or fantasy points", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        known(d);
        coach(d, "OLY", { credits: null, points: null });
      }),
    );

    expect(parts(line(doc, "oly")!)).toEqual(["Coach", "G. Bartzokas", "– cr", "– fantasy points per game", "74% win chance", "+6.4 expected margin"]);
  });

  it("leaves out win chance and margin when difficulty.json has no entry for this game", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        known(d);
        d.difficulty.clubs.OLY = d.difficulty.clubs.OLY.filter((f) => f.game_code !== GAME);
      }),
    );

    expect(parts(line(doc, "oly")!)).toEqual(["Coach", "G. Bartzokas", "10.8 cr", "12.0 fantasy points per game"]);
    expect(parts(line(doc, "asv")!)).toHaveLength(6);
  });

  it("shows a margin that rounds to nothing as 0.0 and a win chance as a whole per cent", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        known(d);
        team(d, "OLY", 0.5049, 0.04);
      }),
    );

    expect(parts(line(doc, "oly")!).slice(4)).toEqual(["50% win chance", "0.0 expected margin"]);
  });

  it("is on the loaded page too, for both clubs", () => {
    const { section } = renderMatch(matchProps(SCHEDULED, known));

    expect(section("mt-fan-oly")!.querySelector(".coach")).not.toBeNull();
    expect(section("mt-fan-asv")!.querySelector(".coach")).not.toBeNull();
  });

  it("reads the committed sample: each club's coach under its own table", () => {
    const doc = builtMatch();

    expect(parts(line(doc, "oly")!)[1]).toBe("G. Bartzokas");
    expect(parts(line(doc, "asv")!)[1]).toBe("T. Parker");
  });
});
