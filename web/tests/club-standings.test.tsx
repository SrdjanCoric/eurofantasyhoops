import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { builtClub, clubProps, renderClub, text } from "./club-helpers";

beforeEach(() => localStorage.clear());

function standings(props = clubProps()) {
  const view = renderClub(props);
  const card = () => view.section("cl-standings");
  const tables = () => [...card().querySelectorAll("table")];
  const rows = (t: number) => [...tables()[t].querySelectorAll("tbody tr")];
  const cells = (t: number) => rows(t).map((r) => [...r.children].map((c) => text(c)));
  const teams = (t: number) => cells(t).map((c) => c[1]);
  const header = (t: number, label: string) => [...tables()[t].querySelectorAll("thead th")].find((h) => h.textContent === label)!;
  return { ...view, card, tables, rows, cells, teams, header };
}

const ORDER = [
  "Olympiacos", "Valencia", "Panathinaikos", "Fenerbahce", "Dubai", "Real Madrid", "Partizan", "Paris", "Zalgiris", "Crvena Zvezda",
  "Barcelona", "Hapoel TLV", "Besiktas", "Efes", "Virtus", "Milan", "ASVEL", "Bayern", "Maccabi", "Baskonia",
];

describe("the Standings tab", () => {
  it("has one card headed EuroLeague standings with the club highlighted and the legend above the tables", () => {
    const { card } = standings();
    expect(text(card().querySelector("h2"))).toBe("EuroLeague standings");
    expect(card().querySelector(".cs")!.textContent).toBe("Baskonia highlighted");
    const legend = card().querySelector(".legend")!;
    expect([...legend.querySelectorAll("span")].map((s) => text(s))).toEqual(["Playoffs (1–6)", "Play-in (7–10)"]);
    expect(legend.compareDocumentPosition(card().querySelector("table")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows places 1 to 10 and 11 to 20 in two side-by-side tables, in the standings data's order", () => {
    const { card, tables, teams, cells } = standings();
    expect(tables()).toHaveLength(2);
    expect([...card().querySelectorAll(".grid > .s6.tw")]).toHaveLength(2);
    expect([...tables()[0].querySelectorAll("thead th")].map((h) => h.textContent)).toEqual(["#", "Team", "GP", "W", "L", "%", "+/−"]);
    expect([...teams(0), ...teams(1)]).toEqual(ORDER);
    expect(cells(0).map((c) => c[0])).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    expect(cells(1).map((c) => c[0])).toEqual(["11", "12", "13", "14", "15", "16", "17", "18", "19", "20"]);
  });

  it("writes GP, W, L, the share won and the season point difference with a sign", () => {
    const { cells } = standings();
    expect(cells(0)[0]).toEqual(["1", "Olympiacos", "14", "11", "3", ".786", "+116"]);
    expect(cells(1)[9]).toEqual(["20", "Baskonia", "15", "3", "12", ".200", "−124"]);
  });

  it("writes a point difference of zero with no sign", () => {
    const { cells } = standings(clubProps("BAS", (d) => (d.clubPages.clubs.OLY.point_difference = 0)));
    expect(cells(0)[0][6]).toBe("0");
  });

  it("links each club to its page with its crest", () => {
    const { rows } = standings(clubProps("BAS", (d) => (d.clubs.find((c) => c.code === "OLY")!.crest_file = "images/clubs/oly.png")));
    const link = rows(0)[0].querySelector("a.who")!;
    expect(link).toHaveAttribute("href", "/club/oly/");
    expect(link.querySelector("img")).toHaveAttribute("src", "/images/clubs/oly.png");
  });

  it("puts each name in a box both halves give at least the same width on a phone, so their columns line up", () => {
    const { tables } = standings();
    for (const t of tables()) expect([...t.querySelectorAll("tbody td:nth-child(2) a.who > span.tn")]).toHaveLength(10);
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toContain("@media (max-width:720px){.dt.stand .tn{min-width:84px}}");
  });

  it("highlights this club's row only", () => {
    const { card } = standings();
    const me = [...card().querySelectorAll("tr.me")];
    expect(me.map((r) => text(r.children[1]))).toEqual(["Baskonia"]);
  });

  it("marks places 1 to 6 as play-off and 7 to 10 as play-in on the place cell", () => {
    const { rows } = standings();
    const marks = [...rows(0), ...rows(1)].map((r) => r.children[0].className);
    expect(marks).toEqual([...Array(6).fill("rk po"), ...Array(4).fill("rk pi"), ...Array(10).fill("rk")]);
  });

  it("takes order and places from the standings data without re-ranking", () => {
    const props = clubProps("BAS", (d) => {
      const all = d.standings.tables.all;
      [all[0], all[1]] = [all[1], all[0]];
      all[0].position = 1;
      all[1].position = 2;
    });
    const { teams, cells } = standings(props);
    expect(teams(0).slice(0, 2)).toEqual(["Valencia", "Olympiacos"]);
    expect(cells(0)[0][0]).toBe("1");
  });

  it("sorts one table by a clicked column, highest first, then reverses; the other table stays", () => {
    const { header, teams } = standings();
    fireEvent.click(header(0, "+/−"));
    expect(header(0, "+/−")).toHaveAttribute("aria-sort", "descending");
    expect(teams(0).slice(0, 3)).toEqual(["Olympiacos", "Valencia", "Real Madrid"]);
    expect(teams(1)).toEqual(ORDER.slice(10));
    fireEvent.click(header(0, "+/−"));
    expect(header(0, "+/−")).toHaveAttribute("aria-sort", "ascending");
    expect(teams(0)[0]).toBe("Paris");
    fireEvent.click(header(1, "Team"));
    expect(teams(1).slice(0, 3)).toEqual(["ASVEL", "Barcelona", "Baskonia"]);
  });

  it("opens in standings order with no column marked, as the mock-up does; the place column then sorts like any number", () => {
    const { header, card, teams } = standings();
    expect(card().querySelectorAll("th[aria-sort]")).toHaveLength(0);
    fireEvent.click(header(0, "#"));
    expect(header(0, "#")).toHaveAttribute("aria-sort", "descending");
    expect(teams(0)[0]).toBe("Crvena Zvezda");
  });

  it("shows 'No games played yet.' in place of the tables before the first game, or with no rows", () => {
    const zero = clubProps("BAS", (d) => {
      for (const row of d.standings.tables.all) Object.assign(row, { wins: 0, losses: 0, pct: null });
    });
    const doc = builtClub(zero);
    const card = doc.querySelector('[data-fold-id="cl-standings"]')!;
    expect(card.querySelector("table")).toBeNull();
    expect(card.querySelector(".empty-line")!.textContent).toBe("No games played yet.");

    const none = builtClub(clubProps("BAS", (d) => (d.standings.tables.all = [])));
    expect(none.querySelector('[data-fold-id="cl-standings"] .empty-line')!.textContent).toBe("No games played yet.");
  });
});

describe("the Standings tables at any width", () => {
  it("write the club name word by word, so a narrow box wraps it instead of cutting it", () => {
    const { rows } = standings();
    const zvezda = rows(0).find((r) => r.textContent!.includes("Crvena Zvezda"))!;
    expect([...zvezda.querySelectorAll(".tn .nw")].map((w) => w.textContent)).toEqual(["Crvena", "Zvezda"]);
  });

  it("use tight cells and a wrapping club name, with no fixed name width, so the +/− column stays in the card", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toMatch(/\n\.dt\.stand \.tn\{min-width:0;white-space:normal;/);
    expect(css).not.toMatch(/\.dt\.stand \.tn\{[^}]*(ellipsis|nowrap|[{;]width:84px)/);
    expect(css).toContain("#tab-standings .dt.stand th,#tab-standings .dt.stand td{padding:7px 6px}");
    // About 23px tighter again, so neither half reaches the edge fade at 390 or 768px.
    expect(css).toContain("#tab-standings .dt.stand :is(th,td):is(:nth-child(3),:nth-child(4),:nth-child(5),:nth-child(6)){padding-inline:4px}");
    expect(css).toContain("#tab-standings .dt.stand :is(th,td):first-child{padding-right:4px}");
    expect(css).toContain("#tab-standings .dt.stand :is(th,td):last-child{padding-left:4px}");
    expect(css).toContain("#tab-standings .dt.stand .who{gap:6px}");
  });
});
