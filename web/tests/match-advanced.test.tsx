import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { SiteData } from "@/lib/site-data";
import { builtMatch, FINAL, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";
import { hintText } from "./hint-helpers";

beforeEach(() => localStorage.clear());

// The scheduled page is Olympiacos (OLY, home) v ASVEL (ASV, away).

type Side = { value: string; rank: string | null; best: boolean };
type Row = [label: string, home: Side, away: Side];

const v = (value: string, rank: string | null = null, best = false): Side => ({ value, rank, best });

function side(el: Element): Side {
  const value = el.querySelector(":scope > span")!;
  return { value: text(value), rank: el.querySelector("small")?.textContent ?? null, best: value.classList.contains("best") };
}

function rows(doc: ParentNode): Row[] {
  return [...doc.querySelectorAll('[data-fold-id="mt-advanced"] .cmp')].map((row) => [
    text(row.querySelector(".c")),
    side(row.querySelector(".l")!),
    side(row.querySelector(".r")!),
  ]);
}

const summary = (doc: ParentNode) => doc.querySelector('[data-fold-id="mt-advanced"] .fold-sum-pre')?.textContent ?? null;

const club = (d: SiteData, code: string) => d.teamAdvanced.clubs.find((c) => c.club === code)!;

describe("the Comparison tab's Advanced stats card", () => {
  it("sits after Basics and before Defence vs position, with its heading and a link to About in place of a key", () => {
    const cards = [...builtMatch().querySelectorAll("#tab-compare [data-fold-id]")].map((c) => c.getAttribute("data-fold-id"));
    expect(cards.indexOf("mt-advanced")).toBe(cards.indexOf("mt-basics") + 1);
    expect(cards.indexOf("mt-dvp")).toBe(cards.indexOf("mt-advanced") + 1);
    const card = builtMatch().querySelector('[data-fold-id="mt-advanced"]')!;
    expect(text(card.querySelector(".ct"))).toBe("Advanced stats");
    expect(text(card.querySelector(".foot"))).toBe("What these mean →");
    expect(card.querySelector(".foot a")!.getAttribute("href")).toBe("/about/#match-advanced");
  });

  it("explains every label on hover (long-press), with the possessions formula on each one built on possessions", () => {
    const labels = [...builtMatch().querySelectorAll('[data-fold-id="mt-advanced"] .cmp .c')];
    expect(labels.filter((l) => l.hasAttribute("title"))).toEqual([]);
    const titled = labels.filter((l) => hintText(l) !== null).map((l) => [text(l), hintText(l)]);
    const F = "possessions are calculated from the official box-score totals: two- and three-point attempts + 0.44 × free-throw attempts − offensive rebounds + turnovers.";
    expect(titled).toEqual([
      ["Pace (possessions)", `Pace: possessions per game; ${F}`],
      ["Offensive rating", `Points scored per 100 possessions; ${F}`],
      ["Defensive rating", `Points allowed per 100 opponent possessions; ${F}`],
      ["Net rating", `Offensive minus defensive rating, per 100 possessions; ${F}`],
      ["eFG%", "Effective field-goal percentage: shooting percentage that gives extra weight to threes"],
      ["TOV%", `The share of possessions that end in a turnover; ${F}`],
      ["OREB%", "The share of available offensive rebounds the team gets"],
      ["DREB%", "The share of available defensive rebounds the team gets"],
      ["Opponent offensive rebounds", "Offensive rebounds its opponents get per game"],
      ["Free-throw rate", "Free-throw rate: free throws attempted per field-goal attempt"],
      ["Opponent free-throw rate", "Free throws its opponents attempt per field-goal attempt"],
      ["Fouls per game", "Fouls the team commits per game"],
      ["Fouls drawn", "Fouls the team draws per game"],
      ["Forced TOV%", `The share of opponent possessions that end in a turnover; ${F}`],
    ]);
  });

  it("shows the 14 rows in order with their formats, ranks on the outer side and the better value highlighted", () => {
    expect(rows(builtMatch())).toEqual([
      ["Pace (possessions)", v("76.7"), v("78.7")],
      ["Offensive rating", v("117.9", "#2", true), v("111.4", "#14")],
      ["Defensive rating", v("105.8", "#4", true), v("122.5", "#20")],
      ["Net rating", v("+12.1", "#1", true), v("−11.1", "#19")],
      ["eFG%", v("56.5%", "#4"), v("56.9%", "#2", true)],
      ["TOV%", v("15.7%", "#8", true), v("17.5%", "#18")],
      ["OREB%", v("34.7%", "#1", true), v("26.5%", "#18")],
      ["DREB%", v("68.0%", "#16", true), v("62.4%", "#20")],
      ["Opponent offensive rebounds", v("10.4", "#16", true), v("10.9", "#17")],
      ["Free-throw rate", v("29.3%", "#14"), v("30.2%", "#12", true)],
      ["Opponent free-throw rate", v("22.8%", "#1", true), v("32.3%", "#17")],
      ["Fouls per game", v("18.4", "#1", true), v("22.0", "#13")],
      ["Fouls drawn", v("20.5", "#14"), v("21.6", "#7", true)],
      ["Forced TOV%", v("18.5%", "#1", true), v("17.7%", "#4")],
    ]);
  });

  it("puts the rank outside the value on both sides", () => {
    const rowEl = [...builtMatch().querySelectorAll('[data-fold-id="mt-advanced"] .cmp')][1];
    expect(rowEl.querySelector(".l")!.firstElementChild!.tagName).toBe("SMALL");
    expect(rowEl.querySelector(".r")!.lastElementChild!.tagName).toBe("SMALL");
  });

  it("highlights neither side of equal values", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        club(d, "OLY").fouls = { value: 20, rank: 3 };
        club(d, "ASV").fouls = { value: 20, rank: 3 };
      }),
    );
    expect(rows(doc).find((r) => r[0] === "Fouls per game")).toEqual(["Fouls per game", v("20.0", "#3"), v("20.0", "#3")]);
  });

  it("shows a dash with no rank for a missing value, and the row has no highlight", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        club(d, "ASV").efg_pct = { value: null, rank: null };
        club(d, "OLY").pace = { value: null, rank: null };
        club(d, "OLY").net_rating = { value: null, rank: null };
      }),
    );
    const found = (label: string) => rows(doc).find((r) => r[0] === label);
    expect(found("eFG%")).toEqual(["eFG%", v("56.5%", "#4"), v("–")]);
    expect(found("Pace (possessions)")).toEqual(["Pace (possessions)", v("–"), v("78.7")]);
    expect(found("Net rating")).toEqual(["Net rating", v("–"), v("−11.1", "#19")]);
    expect(summary(doc)).toBe("Net rating – vs −11.1");
  });

  it("is shown on a finished game's page too", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(rows(doc)).toHaveLength(14);
    expect(doc.body.textContent).toContain("Forced TOV%");
  });

  it("starts closed on a phone with the two net ratings as its summary, and remembers the choice", () => {
    expect(summary(builtMatch())).toBe("Net rating +12.1 vs −11.1");
    const zero = builtMatch(matchProps(SCHEDULED, (d) => (club(d, "ASV").net_rating = { value: 0.04, rank: 10 })));
    expect(summary(zero)).toBe("Net rating +12.1 vs 0.0");
    const { section, unmount } = renderMatch(matchProps(), 400);
    const card = section("mt-advanced")!;
    expect(card.classList.contains("is-shut")).toBe(true);
    expect(text(card.querySelector(".fold-sum"))).toBe("Net rating +12.1 vs −11.1");
    fireEvent.click(card.querySelector(".fold-tg")!);
    unmount();
    expect(renderMatch(matchProps(), 400).section("mt-advanced")!.classList.contains("is-shut")).toBe(false);
  });
});
