import { fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SiteData } from "@/lib/site-data";
import { props, renderPage } from "./round-preview-helpers";
import { text } from "./standings-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const teams = (rows: HTMLTableRowElement[]) => rows.map((r) => text(r.cells[0]));
/** The row's cells as text; the Opponent cell as "<H or A> <name>". */
const cells = (r: HTMLTableRowElement) =>
  [...r.cells].map((c, i) => (i === 1 ? `${text(c.querySelector(".ha")!)} ${text(c.querySelector("a")!)}` : text(c)));

/** Clears the model's values for `club`'s row. */
const noValues = (club: string) => (d: SiteData) => {
  Object.assign(d.roundPreview.difficulty.find((r) => r.club === club)!, { level: null, win_chance: null, expected_margin: null });
};

describe("Opponent difficulty by team", () => {
  it("has its heading, sub-heading, intro line and the five column headings", () => {
    const { difficulty, container } = renderPage();
    const card = difficulty()!;
    expect(card.querySelector("h2")).toHaveTextContent(/^Opponent difficulty by team$/);
    expect(card.querySelector(".cs")).toHaveTextContent(/^click a column to sort$/);
    expect(card.querySelector("p.small.muted")).toHaveTextContent(
      /^Difficulty runs from 1 to 5 \(1 is the easiest opponent\)\. Win chance and expected margin in points are from each team's side\. Sorted from the easiest opponent\.$/,
    );
    const table = container.querySelector("#difficulty-table")!;
    expect(table).toHaveClass("dt", "plain", "ctr", "tight");
    expect(table.parentElement).toHaveClass("tw");
    expect([...table.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["Team", "Opponent", "Difficulty", "Win chance", "Expected margin"]);
    expect(table.querySelector("th[aria-sort]")).toBeNull();
  });

  it("shows one row per club of the round in the starting order with its five values", () => {
    const { tableRows } = renderPage();
    const rows = tableRows();
    expect(rows).toHaveLength(20);
    expect(teams(rows)).toEqual([
      "Zalgiris", "Hapoel TLV", "Milan", "Virtus", "Fenerbahce", "Valencia", "Dubai", "Partizan", "Maccabi", "Bayern",
      "ASVEL", "Barcelona", "Besiktas", "Baskonia", "Olympiacos", "Paris", "Real Madrid", "Panathinaikos", "Crvena Zvezda", "Efes",
    ]);
    expect(cells(rows[0])).toEqual(["Zalgiris", "H Baskonia", "1", "86%", "+10.6"]);
    expect(cells(rows[8])).toEqual(["Maccabi", "A Virtus", "2", "32%", "-4.5"]);
    expect(cells(rows[15])).toEqual(["Paris", "H Real Madrid", "5", "50%", "0.0"]);
  });

  it("links the team and the opponent to their club pages and marks home and away", () => {
    const { tableRows } = renderPage();
    const row = tableRows()[8];
    const team = row.cells[0].querySelector("a.who")!;
    expect(team).toHaveAttribute("href", "/club/tel/");
    expect(team.querySelector(".crest")).toHaveTextContent("MT");
    const opponent = row.cells[1];
    expect(opponent.querySelector(".ha")).toHaveTextContent("A");
    expect(opponent.querySelector(".ha")).toHaveAttribute("title", "Away");
    expect(opponent.querySelector("a")).toHaveAttribute("href", "/club/vir/");
    expect(tableRows()[0].cells[1].querySelector(".ha")).toHaveAttribute("title", "Home");
  });

  it("shows difficulty as a coloured circle and the margin in bold", () => {
    const { tableRows } = renderPage();
    const circle = tableRows()[19].cells[2].querySelector("span")!;
    expect(circle).toHaveClass("fdr", "round", "f5");
    expect(circle).toHaveTextContent(/^5$/);
    expect(tableRows()[0].cells[4].querySelector("b")).toHaveTextContent(/^\+10\.6$/);
  });

  it("shows '—' for each value the model does not give", () => {
    const { tableRows } = renderPage(props(noValues("ZAL")));
    const row = tableRows().find((r) => text(r.cells[0]) === "Zalgiris")!;
    expect(cells(row)).toEqual(["Zalgiris", "H Baskonia", "—", "—", "—"]);
    expect(row.querySelector(".fdr")).toBeNull();
  });

  it("has the legend under the table: five circles, the scale and the two badges", () => {
    const { difficulty } = renderPage();
    const legend = difficulty()!.querySelector(".legend")!;
    expect([...legend.querySelectorAll(".fdr.round")].map((c) => [c.className, c.textContent])).toEqual(
      [1, 2, 3, 4, 5].map((n) => [`fdr round f${n}`, String(n)]),
    );
    expect([...legend.childNodes].map((n) => n.textContent)).toEqual(["Difficulty", "1", "2", "3", "4", "5", "1 easiest · 5 hardest", "Hhome", "Aaway"]);
    expect([...legend.querySelectorAll(".ha")].map((b) => b.textContent)).toEqual(["H", "A"]);
  });
});

describe("sorting the difficulty table", () => {
  it("sorts by a number column high to low on the first click, low to high on the second, and back", () => {
    const { heading, tableRows } = renderPage();
    fireEvent.click(heading("Win chance"));
    expect(heading("Win chance")).toHaveAttribute("aria-sort", "descending");
    expect(tableRows().map((r) => text(r.cells[3]))[0]).toBe("86%");
    expect(tableRows().map((r) => text(r.cells[3])).at(-1)).toBe("14%");
    fireEvent.click(heading("Win chance"));
    expect(heading("Win chance")).toHaveAttribute("aria-sort", "ascending");
    expect(tableRows().map((r) => text(r.cells[3]))[0]).toBe("14%");
    fireEvent.click(heading("Win chance"));
    expect(heading("Win chance")).toHaveAttribute("aria-sort", "descending");
    expect(tableRows().map((r) => text(r.cells[3]))[0]).toBe("86%");
  });

  it("sorts difficulty and margin by number, and a new column starts high to low", () => {
    const { heading, tableRows } = renderPage();
    fireEvent.click(heading("Expected margin"));
    const margins = tableRows().map((r) => Number(text(r.cells[4])));
    expect(margins).toEqual([...margins].sort((a, b) => b - a));
    expect(margins[0]).toBe(10.6);
    fireEvent.click(heading("Difficulty"));
    expect(heading("Expected margin")).not.toHaveAttribute("aria-sort");
    expect(heading("Difficulty")).toHaveAttribute("aria-sort", "descending");
    const levels = tableRows().map((r) => Number(text(r.cells[2])));
    expect(levels).toEqual([...levels].sort((a, b) => b - a));
  });

  it("sorts Team and Opponent by short name, Z to A first", () => {
    const { heading, tableRows } = renderPage();
    fireEvent.click(heading("Team"));
    expect(teams(tableRows()).slice(0, 3)).toEqual(["Zalgiris", "Virtus", "Valencia"]);
    fireEvent.click(heading("Team"));
    expect(teams(tableRows()).slice(0, 3)).toEqual(["ASVEL", "Barcelona", "Baskonia"]);
    fireEvent.click(heading("Opponent"));
    expect(tableRows().map((r) => text(r.cells[1].querySelector("a")!)).slice(0, 2)).toEqual(["Zalgiris", "Virtus"]);
  });

  it("puts rows showing '—' last in both directions", () => {
    const { heading, tableRows } = renderPage(props((d) => (noValues("ZAL")(d), noValues("IST")(d))));
    for (const label of ["Difficulty", "Win chance", "Expected margin"]) {
      fireEvent.click(heading(label));
      expect(teams(tableRows()).slice(-2).sort()).toEqual(["Efes", "Zalgiris"]);
      fireEvent.click(heading(label));
      expect(teams(tableRows()).slice(-2).sort()).toEqual(["Efes", "Zalgiris"]);
    }
  });
});
