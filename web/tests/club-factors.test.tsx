import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { SiteData } from "@/lib/site-data";
import { builtClub, clubProps, renderClub, text } from "./club-helpers";
import { hintText } from "./hint-helpers";

beforeEach(() => localStorage.clear());

const COLUMNS = ["Team", "eFG%", "TOV%", "OREB%", "DREB%", "Opp. OREB", "Opp. OREB%", "Fouls", "Fouls drawn", "FT rate", "Opp. FT rate", "Opp. TOV%"];
const KEYS = ["efg_pct", "tov_pct", "oreb_pct", "dreb_pct", "opp_oreb", "opp_oreb_pct", "fouls", "fouls_drawn", "ft_rate", "opp_ft_rate", "opp_tov_pct"] as const;

function factors(props = clubProps(), width = 1280) {
  const view = renderClub(props, width);
  const card = () => view.section("cl-factors");
  const rows = () => [...card().querySelectorAll("tbody tr")];
  const cells = () => rows().map((r) => [...r.children].map((c) => text(c)));
  const teams = () => cells().map((c) => c[0]);
  const header = (label: string) => [...card().querySelectorAll("thead th")].find((h) => h.textContent === label)!;
  return { ...view, card, rows, cells, teams, header };
}

/** Sets one club's stat in a copy of the sample. */
const set = (club: string, key: (typeof KEYS)[number], value: number | null) => (d: SiteData) => {
  d.teamAdvanced.clubs.find((c) => c.club === club)![key] = { value, rank: value === null ? null : 1 };
};

describe("the Ratings tab's Rebounds, fouls and free throws card", () => {
  it("shows the short club name on a phone, so the numbers fit beside it", () => {
    const { teams } = factors(clubProps(), 390);
    expect(teams()).toContain("Olympiacos");
    expect(teams()).not.toContain("Olympiacos Piraeus");
    expect(factors(clubProps(), 1280).teams()).toContain("Olympiacos Piraeus");
  });

  it("sits below the Team ratings grid, full width, with its heading, sub-heading and footnote", () => {
    const doc = builtClub();
    const tab = doc.querySelector("#tab-ratings")!;
    const card = tab.querySelector('[data-fold-id="cl-factors"]')!;
    expect(card.parentElement).toBe(tab);
    expect(card.previousElementSibling!.classList.contains("grid")).toBe(true);
    expect(card.classList.contains("s6")).toBe(false);
    expect(text(card.querySelector("h2"))).toBe("Rebounds, fouls and free throws");
    expect(text(card.querySelector(".cs"))).toBe("per-game averages · all teams");
    expect(text(card.querySelector(".foot"))).toBe("What these mean →");
    expect(card.querySelector(".foot a")!.getAttribute("href")).toBe("/about/#team-factors");
  });

  it("explains every heading but Team on its hover (long-press), the possessions formula on TOV% and Opp. TOV%", () => {
    const card = factors().card();
    expect([...card.querySelectorAll("thead th[title]")]).toEqual([]);
    const titled = [...card.querySelectorAll("thead th")].filter((h) => hintText(h) !== null);
    expect(titled.map((h) => h.textContent)).toEqual(["eFG%", "TOV%", "OREB%", "DREB%", "Opp. OREB", "Opp. OREB%", "Fouls", "Fouls drawn", "FT rate", "Opp. FT rate", "Opp. TOV%"]);
    expect(hintText(titled[0])).toBe("Effective field-goal percentage: shooting percentage that gives extra weight to threes");
    expect(hintText(titled[1])).toBe(
      "The share of possessions that end in a turnover; possessions are calculated from the official box-score totals: two- and three-point attempts + 0.44 × free-throw attempts − offensive rebounds + turnovers.",
    );
  });

  it("has the 12 columns in order and a table that scrolls sideways with Team pinned", () => {
    const { card } = factors();
    const table = card().querySelector("table")!;
    expect([...table.querySelectorAll("thead th")].map((h) => h.textContent)).toEqual(COLUMNS);
    expect(table.classList.contains("sticky")).toBe(true);
    expect(table.parentElement!.classList.contains("tw")).toBe(true);
  });

  it("lists every club by full name with crest and link, values with one decimal and no % sign, first by eFG% highest first", () => {
    const { header, rows, cells, teams } = factors();
    expect(rows()).toHaveLength(20);
    expect(header("eFG%")).toHaveAttribute("aria-sort", "descending");
    expect(teams().slice(0, 3)).toEqual(["Real Madrid", "LDLC ASVEL Villeurbanne", "Hapoel IBI Tel Aviv"]);
    expect(cells()[0]).toEqual(["Real Madrid", "57.3", "15.8", "31.4", "71.3", "9.8", "28.7", "21.4", "22.1", "32.8", "29.5", "15.2"]);
    const link = rows()[0].querySelector("a.who")!;
    expect(link).toHaveAttribute("href", "/club/mad/");
    expect(link.querySelector(".crest")).not.toBeNull();
  });

  it("breaks a tie on eFG% by club name A to Z", () => {
    const props = clubProps("BAS", (d) => {
      set("ZAL", "efg_pct", 90)(d);
      set("BAR", "efg_pct", 90)(d);
    });
    expect(factors(props).teams().slice(0, 2)).toEqual(["FC Barcelona", "Zalgiris Kaunas"]);
  });

  it("highlights this club's row", () => {
    const { card } = factors();
    expect([...card().querySelectorAll("tr.me")].map((r) => text(r.children[0]))).toEqual(["Kosner Baskonia Vitoria-Gasteiz"]);
  });

  it("sorts by a clicked column, highest first, and reverses on a second click; Team goes A to Z", () => {
    const { header, teams, cells } = factors();
    fireEvent.click(header("Fouls"));
    expect(header("Fouls")).toHaveAttribute("aria-sort", "descending");
    expect(header("eFG%")).not.toHaveAttribute("aria-sort");
    expect(teams()[0]).toBe("Besiktas Fuzul Istanbul");
    expect(cells()[0][7]).toBe("25.2");
    fireEvent.click(header("Fouls"));
    expect(header("Fouls")).toHaveAttribute("aria-sort", "ascending");
    expect(teams()[0]).toBe("Olympiacos Piraeus");
    fireEvent.click(header("Team"));
    expect(header("Team")).toHaveAttribute("aria-sort", "ascending");
    expect(teams()[0]).toBe("Anadolu Efes Istanbul");
    fireEvent.click(header("Team"));
    expect(teams()[0]).toBe("Zalgiris Kaunas");
  });

  it("shows a dash for a missing value and keeps it last in either direction", () => {
    const props = clubProps("BAS", (d) => {
      const mad = d.teamAdvanced.clubs.find((c) => c.club === "MAD")!;
      for (const key of KEYS) mad[key] = { value: null, rank: null };
      mad.games = 0;
    });
    const { header, cells, teams } = factors(props);
    expect(cells()[19]).toEqual(["Real Madrid", ...KEYS.map(() => "–")]);
    fireEvent.click(header("TOV%"));
    expect(teams()[19]).toBe("Real Madrid");
    fireEvent.click(header("TOV%"));
    expect(teams()[19]).toBe("Real Madrid");
  });

  it("starts closed on a phone with the count of clubs in its summary line, and remembers the choice", () => {
    expect(builtClub().querySelector('[data-fold-id="cl-factors"] .fold-sum-pre')!.textContent).toBe(
      "All 20 teams · eFG%, turnovers, rebounds, fouls",
    );
    const { card, unmount } = factors(clubProps(), 400);
    expect(card().classList.contains("is-shut")).toBe(true);
    expect(text(card().querySelector(".fold-sum"))).toBe("All 20 teams · eFG%, turnovers, rebounds, fouls");
    fireEvent.click(card().querySelector(".fold-tg")!);
    unmount();
    const again = factors(clubProps(), 400);
    expect(again.card().classList.contains("is-shut")).toBe(false);
  });
});
