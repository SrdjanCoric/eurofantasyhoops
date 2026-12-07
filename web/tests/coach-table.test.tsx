import { cleanup, fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PricesRoute from "@/app/(site)/prices/page";
import CoachTable from "@/components/CoachTable";
import FoldPage from "@/components/FoldPage";
import ValueBoardCard from "@/components/ValueBoardCard";
import { coachRows, type CoachRow } from "@/lib/coaches";
import { valueBoardProps } from "@/lib/value-board";
import { props as playersProps, renderTable as renderPlayers } from "./all-players-helpers";
import { image, text } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { sampleData, type SampleData } from "./standings-helpers";

const memberFile = vi.hoisted(() => ({ missing: false }));
vi.mock("@/lib/open-data", async (actual) => {
  const real = await actual<typeof import("@/lib/open-data")>();
  return { ...real, readMemberFile: (...args: Parameters<typeof real.readMemberFile>) => (memberFile.missing ? null : real.readMemberFile(...args)) };
});

afterEach(() => {
  cleanup();
  memberFile.missing = false;
});

const HEADERS = ["Coach", "Club", "Credits", "Fantasy pts", "Pts/cr"];

/** The rows from the sample data, with `edit` applied to a copy. */
const rows = (edit?: (d: SampleData) => void) => coachRows(sampleData(edit), image);

/** Changes club `club`'s entry of coaches.json. */
const coach = (club: string, changes: Record<string, unknown>) => (d: SampleData) => {
  Object.assign(d.coaches.find((c) => c.club === club)!, changes);
};

function renderTable(r: CoachRow[] = rows(), width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(<CoachTable rows={r} />);
  const $$ = (sel: string) => [...view.container.querySelectorAll(sel)] as HTMLElement[];
  const headers = () => $$("#coaches thead th").map(text);
  const body = () => $$("#coaches tbody tr");
  const column = (label: string) => body().map((tr) => text(tr.children[headers().indexOf(label)] as HTMLElement));
  const sortBy = (label: string) => fireEvent.click($$("#coaches thead th").find((th) => text(th) === label)!);
  const sortedBy = () => $$("#coaches thead th[aria-sort]").map((th) => [text(th), th.getAttribute("aria-sort")]);
  return { ...view, headers, body, column, sortBy, sortedBy };
}

/** What a reader hears: the text without the crest placeholder's initials, which are hidden from readers. */
function spoken(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  return copy.textContent ?? "";
}

const builtPrices = () => new DOMParser().parseFromString(renderToStaticMarkup(PricesRoute()), "text/html");

describe("the Coaches section of /prices/", () => {
  it("is built below the price table with one row per club, its five columns, opening on Pts/cr highest first", () => {
    const doc = builtPrices();
    const section = doc.querySelector("main section#coaches")!;
    expect(section).not.toBeNull();
    expect(section.querySelector("h2")!.textContent).toBe("Coaches");
    const priceTable = doc.querySelector("#price-table")!;
    expect(priceTable.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([...section.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(HEADERS);
    expect([...section.querySelectorAll("thead th[aria-sort]")].map((th) => [th.textContent, th.getAttribute("aria-sort")])).toEqual([
      ["Pts/cr", "descending"],
    ]);
    const lines = [...section.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map(spoken));
    expect(lines).toHaveLength(20);
    // The sample's best and worst value: Valencia's coach at 11.0 points for 8.3 credits, Maccabi's at −5.0 for 4.0.
    expect(lines[0]).toEqual(["X. Albert", "Valencia", "8.3", "11.0", "1.33"]);
    expect(lines[19]).toEqual(["O. Kattash", "Maccabi", "4.0", "−5.0", "−1.25"]);
  });

  it("shows the club's crest and short name, linking to its club page", () => {
    const section = builtPrices().querySelector("#coaches")!;
    const link = [...section.querySelectorAll("tbody tr")].find((tr) => tr.children[0].textContent === "T. Parker")!.children[1].querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/club/asv/");
    expect(spoken(link)).toBe("ASVEL");
    expect(link.querySelector("img.crest, .crest.ph")).not.toBeNull();
  });

  it("still shows when the player price data is unavailable and the price table is not shown", () => {
    memberFile.missing = true;
    const doc = builtPrices();
    expect(doc.querySelector("#price-table")).toBeNull();
    expect(doc.querySelectorAll("#coaches tbody tr")).toHaveLength(20);
  });

  it("writes negative points and points per credit with a true minus sign, Pts/cr to two decimals", () => {
    const t = renderTable();
    const asvel = t.body().find((tr) => text(tr.children[0] as HTMLElement) === "T. Parker")!;
    expect([...asvel.children].map((td) => text(td as HTMLElement))).toEqual(["T. Parker", "ASVEL", "4.0", "−4.7", "−1.17"]);
  });

  it.each([
    ["Pts/cr", "descending"],
    ["Fantasy pts", "descending"],
    ["Credits", "descending"],
    ["Coach", "ascending"],
    ["Club", "ascending"],
  ])("sorts by %s on the first click (%s), and the other way on the second", (label, first) => {
    const t = renderTable();
    if (label === "Pts/cr") t.sortBy("Fantasy pts");
    t.sortBy(label);
    expect(t.sortedBy()).toEqual([[label, first]]);
    const once = t.column(label);
    const number = (s: string) => Number(s.replace("−", "-"));
    const key = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    const order = (a: string, b: string) => (label === "Coach" || label === "Club" ? key(a).localeCompare(key(b)) : number(a) - number(b));
    const expected = [...once].sort((a, b) => (first === "ascending" ? order(a, b) : order(b, a)));
    expect(once).toEqual(expected);
    t.sortBy(label);
    expect(t.sortedBy()).toEqual([[label, first === "ascending" ? "descending" : "ascending"]]);
    expect(t.column(label)).toEqual([...expected].reverse());
  });
});

describe("on a phone", () => {
  it("puts the numbers before the club, so Pts/cr is in view before the table scrolls sideways", () => {
    const t = renderTable(rows(), 390);
    expect(t.headers()).toEqual(["Coach", "Pts/cr", "Fantasy pts", "Credits", "Club"]);
    expect(t.sortedBy()).toEqual([["Pts/cr", "descending"]]);
    const asvel = t.body().find((tr) => text(tr.children[0] as HTMLElement) === "T. Parker")!;
    expect([...asvel.children].map((td) => text(td as HTMLElement))).toEqual(["T. Parker", "−1.17", "−4.7", "4.0", "ASVEL"]);
  });
});

describe("a coach with missing numbers", () => {
  const gaps = rows((d) => {
    coach("ASV", { points: null, points_per_credit: null })(d);
    coach("BAR", { credits: null, points_per_credit: null })(d);
    coach("BAS", { credits: 0, points_per_credit: null })(d);
    coach("BES", { name: null })(d);
  });
  const line = (t: ReturnType<typeof renderTable>, club: string) =>
    [...t.body().find((tr) => text(tr.children[1] as HTMLElement) === club)!.children].map((td) => text(td as HTMLElement));

  it("shows a dash for Fantasy pts and Pts/cr when points are missing", () => {
    expect(line(renderTable(gaps), "ASVEL")).toEqual(["T. Parker", "ASVEL", "4.0", "–", "–"]);
  });

  it("shows a dash for Credits and Pts/cr when credits are missing, and for Pts/cr alone at 0 credits", () => {
    const t = renderTable(gaps);
    expect(line(t, "Barcelona")).toEqual(["A. Sekulic", "Barcelona", "–", "3.3", "–"]);
    expect(line(t, "Baskonia")).toEqual(["V. Perasovic", "Baskonia", "0.0", "−4.3", "–"]);
  });

  it("keeps the row with a dash for a missing name", () => {
    const t = renderTable(gaps);
    expect(t.body()).toHaveLength(20);
    expect(line(t, "Besiktas")).toEqual(["–", "Besiktas", "4.0", "0.0", "0.00"]);
  });

  it.each(["Coach", "Credits", "Fantasy pts", "Pts/cr"])("puts every dash last in %s, in both directions", (label) => {
    const t = renderTable(gaps);
    if (label !== "Pts/cr") t.sortBy(label);
    for (let pass = 0; pass < 2; pass++) {
      const shown = t.column(label);
      const dashes = shown.filter((s) => s === "–").length;
      expect(dashes).toBeGreaterThan(0);
      expect(shown.slice(-dashes).every((s) => s === "–")).toBe(true);
      t.sortBy(label);
    }
  });
});

describe("the Value board card", () => {
  it("links to the Coaches section of /prices/", () => {
    fakeMedia({ width: 1280, reduce: true });
    const view = render(
      <FoldPage kind="dashboard">
        <ValueBoardCard {...valueBoardProps(sampleData(), image)} />
      </FoldPage>,
    );
    const link = view.container.querySelector<HTMLAnchorElement>('[data-fold-id="dash-value"] a[href="/prices/#coaches"]');
    expect(link).not.toBeNull();
    expect(text(link)).toBe("Coaches →");
  });
});

describe("the Club column's alignment", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");

  it.each([
    ["desktop", 1280],
    ["phone", 390],
  ])("starts every crest and club name at the cell's left edge on %s, heading included", (_, width) => {
    const t = renderTable(rows(), width);
    const index = t.headers().indexOf("Club");
    const heading = t.container.querySelectorAll("#coaches thead th")[index];
    expect(heading).toHaveClass("lcol");
    for (const tr of t.body()) {
      const cell = tr.children[index];
      expect(cell).toHaveClass("lcol");
      expect(cell.querySelector(".who")).not.toHaveClass("end");
    }
    expect(css).toContain(".dt th.lcol,.dt td.lcol{text-align:left}");
  });
});

describe("the All players table's Club column", () => {
  it.each([
    ["desktop", 1280],
    ["phone", 390],
  ])("starts every crest at the cell's left edge on %s, so a player who left his club does not shift his crest", (_, width) => {
    const t = renderPlayers(playersProps((d) => (d.players.find((p) => p.code === d.allPlayers.players[0].code)!.left_club_on = "2026-11-20")), width);
    const index = t.headers().findIndex((h) => text(h) === "Club");
    expect(t.headers()[index]).toHaveClass("lcol");
    for (const tr of t.rows()) {
      expect(tr.cells[index]).toHaveClass("lcol");
      expect(tr.cells[index].querySelector(".who")).not.toHaveClass("end");
    }
  });
});
