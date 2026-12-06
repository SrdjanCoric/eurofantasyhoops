import { beforeEach, describe, expect, it, vi } from "vitest";
import { compareProps, DIARRA, editEntry, FOUR, HIFI, renderCompare, text, VEZENKOV, WRIGHT } from "./compare-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

beforeEach(() => localStorage.clear());

const ROWS = [
  "Fantasy",
  "Credits",
  "Fantasy points per game",
  "Last 3 games",
  "Last 5 games",
  "Fantasy points per credit",
  "Picked by",
  "Per game",
  "Minutes",
  "PIR",
  "Points",
  "Rebounds",
  "Assists",
  "Steals",
  "Blocks",
  "Turnovers",
  "Round 16",
  "Next opponent",
  "Consistency",
];

describe("/compare/: the comparison table", () => {
  it("has one column per filled slot, photo and surname in the header, and the season in the first cell", () => {
    const { table } = renderCompare({ players: FOUR });
    const heads = [...table()!.querySelectorAll("thead th")];
    expect(heads.map((th) => text(th))).toEqual(["Per game, season 26/27", "Vezenkov", "Wright", "Hifi", "Diarra"]);
    expect(heads[1].querySelector(".who .av")).not.toBeNull();
  });

  it("lists the rows in order under their groups", () => {
    const { tableRows } = renderCompare({ players: FOUR });
    expect(tableRows().map((r) => text(r.children[0]))).toEqual(ROWS);
    expect(tableRows().filter((r) => r.classList.contains("grp")).map((r) => text(r))).toEqual(["Fantasy", "Per game", "Round 16"]);
  });

  it("prints each value from member/compare.json, rounded as the mock-up does", () => {
    const { cells } = renderCompare({ players: FOUR });
    expect(cells("Credits")).toEqual(["19.9", "15.5", "16.8", "12.9"]);
    expect(cells("Fantasy points per game")).toEqual(["25.1", "18.0", "21.3", "20.9"]);
    expect(cells("Fantasy points per credit")).toEqual(["1.26", "1.16", "1.27", "1.62"]);
    expect(cells("Picked by")).toEqual(["52.5%", "14.5%", "21.1%", "31.9%"]);
    expect(cells("Turnovers")).toEqual(["1.0", "2.3", "3.0", "0.7"]);
  });

  it("shows the next opponent by the fantasy game's abbreviation with the difficulty chip, and the spread as consistency", () => {
    const { cells, row } = renderCompare({ players: FOUR });
    expect(cells("Next opponent")).toEqual(["at PAO 5", "vs BAY 1", "vs RMB 3", "vs MTA 2"]);
    expect(row("Next opponent").querySelector(".fdr.f5")).not.toBeNull();
    expect(cells("Consistency")).toEqual(["±8.6", "±10.6", "±9.4", "±6.9"]);
  });

  it("highlights the best value per row: the highest, the lowest for credits, turnovers and difficulty, none for consistency", () => {
    const { highlighted } = renderCompare({ players: FOUR });
    expect(highlighted("Credits")).toEqual([false, false, false, true]);
    expect(highlighted("Fantasy points per game")).toEqual([true, false, false, false]);
    expect(highlighted("Last 3 games")).toEqual([false, true, false, false]);
    expect(highlighted("Fantasy points per credit")).toEqual([false, false, false, true]);
    expect(highlighted("Points")).toEqual([false, false, true, false]);
    expect(highlighted("Turnovers")).toEqual([false, false, false, true]);
    expect(highlighted("Next opponent")).toEqual([false, true, false, false]);
    expect(highlighted("Consistency")).toEqual([false, false, false, false]);
  });

  it("prints a negative value with the true minus sign and still ranks it", () => {
    const props = compareProps(
      editEntry(VEZENKOV, (e) => (e.last5 = -0.3)),
      editEntry(WRIGHT, (e) => (e.last5 = -2.04)),
      editEntry(HIFI, (e) => (e.last5 = -1)),
      editEntry(DIARRA, (e) => (e.last5 = -5)),
    );
    const { cells, highlighted } = renderCompare({ players: FOUR, props });
    expect(cells("Last 5 games")).toEqual(["−0.3", "−2.0", "−1.0", "−5.0"]);
    expect(highlighted("Last 5 games")).toEqual([true, false, false, false]);
  });

  it("highlights every player tied for best", () => {
    const props = compareProps(
      editEntry(VEZENKOV, (e) => (e.rebounds = 7.27)),
      editEntry(HIFI, (e) => (e.next = { ...e.next!, difficulty: 1 })),
    );
    const { highlighted } = renderCompare({ players: FOUR, props });
    expect(highlighted("Rebounds")).toEqual([true, false, false, true]);
    expect(highlighted("Next opponent")).toEqual([false, true, true, false]);
  });

  it("highlights nothing with one player shown", () => {
    const { tableRows } = renderCompare({ players: [VEZENKOV] });
    expect(tableRows().some((r) => r.querySelector(".hi"))).toBe(false);
  });

  it("shows — for a missing value, which never wins", () => {
    const props = compareProps(editEntry(DIARRA, (e) => (e.credits = null)));
    const { cells, highlighted } = renderCompare({ players: FOUR, props });
    expect(cells("Credits")).toEqual(["19.9", "15.5", "16.8", "—"]);
    expect(highlighted("Credits")).toEqual([false, true, false, false]);
  });

  it("compares the lowest next round only: a later game or none shows — and never wins", () => {
    const props = compareProps(
      editEntry(WRIGHT, (e) => (e.next = { ...e.next!, round: 17 })),
      editEntry(HIFI, (e) => (e.next = null)),
    );
    const { cells, highlighted, tableRows } = renderCompare({ players: FOUR, props });
    expect(tableRows().map((r) => text(r.children[0]))).toContain("Round 16");
    expect(cells("Next opponent")).toEqual(["at PAO 5", "—", "—", "vs MTA 2"]);
    expect(highlighted("Next opponent")).toEqual([false, false, false, true]);
  });

  it("names the round of the lowest next game among the players shown", () => {
    const props = compareProps(editEntry(VEZENKOV, (e) => (e.next = { ...e.next!, round: 17 })));
    const { tableRows, cells } = renderCompare({ players: [VEZENKOV], props });
    expect(tableRows().map((r) => text(r.children[0]))).toContain("Round 17");
    expect(cells("Next opponent")).toEqual(["at PAO 5"]);
  });
});
