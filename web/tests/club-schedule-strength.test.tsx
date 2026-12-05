import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteData } from "@/lib/site-data";
import { builtClub, clubProps, renderClub, text } from "./club-helpers";
import { sampleData } from "./standings-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

beforeEach(() => localStorage.clear());

const POSITIONS = ["guards", "forwards", "centers"] as const;

function schedule(props = clubProps(), width = 1280) {
  const view = renderClub(props, width);
  const card = () => view.section("cl-schedule");
  const rows = () => [...card().querySelectorAll("tbody tr")];
  const cells = () => rows().map((r) => [...r.children].map((c) => text(c)));
  const teams = () => cells().map((c) => c[0]);
  const header = (label: string) => [...card().querySelectorAll("thead th")].find((h) => h.textContent === label)!;
  return { ...view, card, rows, cells, teams, header };
}

/** Sets one club's value for one position in a copy of the sample. */
const set = (club: string, position: (typeof POSITIONS)[number], value: number | null) => (d: SiteData) => {
  d.defenceVsPosition.clubs.find((c) => c.club === club)![position] = { value, rank: value === null ? null : 1 };
};

describe("the Ratings tab's Schedule strength card", () => {
  it("sits beside Team ratings in the Ratings grid, each half width", () => {
    const doc = builtClub();
    const grid = doc.querySelector("#tab-ratings > .grid")!;
    expect([...grid.children].map((c) => [c.getAttribute("data-fold-id"), c.classList.contains("s6")])).toEqual([
      ["cl-team-ratings", true],
      ["cl-schedule", true],
    ]);
  });

  it("has the heading, sub-heading, explaining line and columns", () => {
    const { card } = schedule();
    expect(text(card().querySelector("h2"))).toBe("Schedule strength points allowed by position");
    expect(card().querySelector("h2 .r")!.textContent).toBe("points allowed by position");
    expect(text(card().querySelector(".cs"))).toBe("vs guards, forwards, centers");
    expect(text(card().querySelector("p.small.muted"))).toBe(
      "A higher number means the team gives up points to that position more easily, which is a good matchup for opposing players there.",
    );
    expect([...card().querySelectorAll("thead th")].map((h) => h.textContent)).toEqual(["Team (defence)", "vs Guards", "vs Forwards", "vs Centers"]);
    expect(card().querySelector("table")!.parentElement!.classList.contains("tw")).toBe(true);
  });

  it("lists one row per club of defence-vs-position.json, full name with crest and lower-case link, values to one decimal", () => {
    const data = sampleData();
    const { rows, cells } = schedule();
    expect(rows()).toHaveLength(data.defenceVsPosition.clubs.length);
    const byName = new Map(cells().map((c) => [c[0], c.slice(1)]));
    for (const r of data.defenceVsPosition.clubs) {
      const name = data.clubs.find((c) => c.code === r.club)!.name;
      expect(byName.get(name)).toEqual(POSITIONS.map((p) => r[p].value!.toFixed(1)));
    }
    expect(byName.get("LDLC ASVEL Villeurbanne")).toEqual(["46.8", "43.3", "27.4"]);
    const link = rows().find((r) => text(r.children[0]) === "FC Bayern Munich")!.querySelector("a.who")!;
    expect(link).toHaveAttribute("href", "/club/mun/");
    expect(link.querySelector(".crest")).not.toBeNull();
  });

  it("has no row for a club missing from defence-vs-position.json", () => {
    const props = clubProps("BAS", (d) => {
      d.defenceVsPosition.clubs = d.defenceVsPosition.clubs.filter((c) => c.club !== "MAD");
    });
    const { rows, teams } = schedule(props);
    expect(rows()).toHaveLength(19);
    expect(teams()).not.toContain("Real Madrid");
  });

  it("highlights this club's row", () => {
    const { card } = schedule(clubProps("MAD"));
    expect([...card().querySelectorAll("tr.me")].map((r) => text(r.children[0]))).toEqual(["Real Madrid"]);
  });
});

describe("the Schedule strength table's order", () => {
  it("opens by club name A to Z, Team marked ascending", () => {
    const { header, teams } = schedule();
    expect(header("Team (defence)")).toHaveAttribute("aria-sort", "ascending");
    expect(teams().slice(0, 4)).toEqual(["LDLC ASVEL Villeurbanne", "FC Barcelona", "Kosner Baskonia Vitoria-Gasteiz", "FC Bayern Munich"]);
    expect(teams()[7]).toBe("Anadolu Efes Istanbul");
    expect(teams()[19]).toBe("Zalgiris Kaunas");
  });

  it("compares club names without case or accents", () => {
    const props = clubProps("BAS", (d) => {
      d.clubs.find((c) => c.code === "ZAL")!.short_name = "Ásvel";
    });
    expect(schedule(props).teams().slice(0, 2)).toEqual(["LDLC ASVEL Villeurbanne", "Zalgiris Kaunas"]);
  });

  it("sorts a clicked value column highest first, reverses on a second click, and Team goes back to A to Z", () => {
    const { header, teams, cells } = schedule();
    fireEvent.click(header("vs Guards"));
    expect(header("vs Guards")).toHaveAttribute("aria-sort", "descending");
    expect(header("Team (defence)")).not.toHaveAttribute("aria-sort");
    expect(teams()[0]).toBe("FC Bayern Munich");
    expect(cells()[0][1]).toBe("53.4");
    fireEvent.click(header("vs Guards"));
    expect(header("vs Guards")).toHaveAttribute("aria-sort", "ascending");
    expect(teams()[0]).toBe("Panathinaikos AKTOR Athens");
    fireEvent.click(header("vs Forwards"));
    expect(teams()[0]).toBe("LDLC ASVEL Villeurbanne");
    fireEvent.click(header("vs Centers"));
    expect(teams()[0]).toBe("FC Bayern Munich");
    expect(teams()[19]).toBe("Olympiacos Piraeus");
    fireEvent.click(header("Team (defence)"));
    expect(header("Team (defence)")).toHaveAttribute("aria-sort", "ascending");
    expect(teams()[0]).toBe("LDLC ASVEL Villeurbanne");
    fireEvent.click(header("Team (defence)"));
    expect(header("Team (defence)")).toHaveAttribute("aria-sort", "descending");
    expect(teams()[0]).toBe("Zalgiris Kaunas");
  });

  it("shows a dash for a club with no value and keeps it last in either direction", () => {
    const props = clubProps("BAS", (d) => {
      for (const p of POSITIONS) set("MUN", p, null)(d);
      d.defenceVsPosition.clubs.find((c) => c.club === "MUN")!.all = null;
    });
    const { header, cells, teams } = schedule(props);
    expect(cells().find((c) => c[0] === "FC Bayern Munich")).toEqual(["FC Bayern Munich", "–", "–", "–"]);
    fireEvent.click(header("vs Guards"));
    expect(teams()[19]).toBe("FC Bayern Munich");
    fireEvent.click(header("vs Guards"));
    expect(teams()[19]).toBe("FC Bayern Munich");
  });

  it("still lists every club, all dashes, when no club has played a game", () => {
    const props = clubProps("BAS", (d) => {
      for (const c of d.defenceVsPosition.clubs) {
        for (const p of POSITIONS) c[p] = { value: null, rank: null };
        c.all = null;
        c.games = 0;
      }
    });
    const { cells } = schedule(props);
    expect(cells()).toHaveLength(20);
    expect(cells().every((c) => c.slice(1).every((v) => v === "–"))).toBe(true);
  });
});

describe("the Schedule strength card on a phone", () => {
  it("is a collapsible section marked closed in the built page, with its summary line", () => {
    const card = builtClub().querySelector('[data-fold-id="cl-schedule"]')!;
    expect(card.getAttribute("data-fold")).toBe("closed");
    expect(card.querySelector(".fold-sum-pre")!.textContent).toBe("Points allowed to guards, forwards, centers");
  });

  it("starts closed showing the summary line, and remembers the visitor's choice", () => {
    const first = schedule(clubProps(), 400);
    expect(first.card().classList.contains("is-shut")).toBe(true);
    expect(text(first.card().querySelector(".fold-sum"))).toBe("Points allowed to guards, forwards, centers");
    fireEvent.click(first.card().querySelector("button.fold-tg")!);
    first.unmount();
    const again = schedule(clubProps(), 400);
    expect(again.card().classList.contains("is-shut")).toBe(false);
  });

  it("stays open on a wide screen", () => {
    expect(schedule().card().classList.contains("is-shut")).toBe(false);
  });
});
