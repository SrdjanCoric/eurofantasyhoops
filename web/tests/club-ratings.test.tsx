import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { clubProps, renderClub, text } from "./club-helpers";
import { hintText } from "./hint-helpers";

beforeEach(() => localStorage.clear());

function ratings(props = clubProps(), width = 1280) {
  const view = renderClub(props, width);
  const card = () => view.section("cl-team-ratings");
  const rows = () => [...card().querySelectorAll("tbody tr")];
  const cells = () => rows().map((r) => [...r.children].map((c) => text(c)));
  const teams = () => cells().map((c) => c[0]);
  const header = (label: string) => [...card().querySelectorAll("thead th")].find((h) => h.textContent === label)!;
  return { ...view, card, rows, cells, teams, header };
}

describe("the Ratings tab's Team ratings card", () => {
  it("is headed Team ratings with the points-per-game note", () => {
    const { card } = ratings();
    expect(text(card().querySelector("h2"))).toBe("Team ratings offence, defence, pace");
    expect(card().querySelector(".cs")!.textContent).toBe("points per game, overtime included");
  });

  it("explains the possessions formula on the Pace heading's hover (long-press), and on no other heading", () => {
    const { card } = ratings();
    expect([...card().querySelectorAll("thead th[title]")]).toEqual([]);
    const titled = [...card().querySelectorAll("thead th")].filter((h) => hintText(h) !== null);
    expect(titled.map((h) => [h.textContent, hintText(h)])).toEqual([
      ["Pace", "Pace: possessions per game; possessions are calculated from the official box-score totals: two- and three-point attempts + 0.44 × free-throw attempts − offensive rebounds + turnovers."],
    ]);
  });

  it("lists all 20 clubs by full name with crest and link, opening sorted by Net, highest first", () => {
    const { header, rows, cells, teams } = ratings();
    expect([...rows()[0].closest("table")!.querySelectorAll("thead th")].map((h) => h.textContent)).toEqual(["Team", "Off", "Def", "Net", "Pace"]);
    expect(rows()).toHaveLength(20);
    expect(header("Net")).toHaveAttribute("aria-sort", "descending");
    expect(teams().slice(0, 3)).toEqual(["Olympiacos Piraeus", "Panathinaikos AKTOR Athens", "Real Madrid"]);
    expect(teams()[19]).toBe("Kosner Baskonia Vitoria-Gasteiz");
    expect(cells()[0]).toEqual(["Olympiacos Piraeus", "90.4", "81.3", "+9.1", "76.7"]);
    const link = rows()[0].querySelector("a.who")!;
    expect(link).toHaveAttribute("href", "/club/oly/");
    expect(link.querySelector(".crest")).not.toBeNull();
  });

  it("shows the short club name on a phone, so the numbers fit beside it", () => {
    const { teams } = ratings(clubProps(), 390);
    expect(teams().slice(0, 3)).toEqual(["Olympiacos", "Panathinaikos", "Real Madrid"]);
    expect(teams()[19]).toBe("Baskonia");
  });

  it("highlights this club's row", () => {
    const { card } = ratings();
    expect([...card().querySelectorAll("tr.me")].map((r) => text(r.children[0]))).toEqual(["Kosner Baskonia Vitoria-Gasteiz"]);
  });

  it("writes Net bold with a sign, up colour above zero, down colour below and plain at zero", () => {
    const props = clubProps("BAS", (d) => (d.teamRatings.clubs.find((c) => c.club === "MAD")!.net.value = 0));
    const { rows } = ratings(props);
    const net = (name: string) => rows().find((r) => text(r.children[0]) === name)!.children[3].querySelector("b")!;
    expect(net("Olympiacos Piraeus")).toHaveClass("up-t");
    expect(net("Kosner Baskonia Vitoria-Gasteiz").className).toBe("dn-t");
    expect(net("Kosner Baskonia Vitoria-Gasteiz").textContent).toBe("−8.3");
    expect(net("Real Madrid").textContent).toBe("0.0");
    expect(net("Real Madrid").className).toBe("");
  });

  it("breaks a tie on Net by club name A to Z", () => {
    const props = clubProps("BAS", (d) => {
      for (const c of d.teamRatings.clubs) if (c.club === "OLY" || c.club === "BAR") c.net.value = 20;
    });
    expect(ratings(props).teams().slice(0, 2)).toEqual(["FC Barcelona", "Olympiacos Piraeus"]);
  });

  it("sorts by a clicked column, highest first, and reverses on a second click; Team goes A to Z", () => {
    const { header, teams, cells } = ratings();
    fireEvent.click(header("Off"));
    expect(header("Off")).toHaveAttribute("aria-sort", "descending");
    expect(teams()[0]).toBe("Real Madrid");
    fireEvent.click(header("Off"));
    expect(header("Off")).toHaveAttribute("aria-sort", "ascending");
    expect(teams()[0]).toBe("Partizan Mozzart Bet Belgrade");
    fireEvent.click(header("Team"));
    expect(teams()[0]).toBe("Anadolu Efes Istanbul");
    expect(cells()).toHaveLength(20);
  });

  it("shows a dash for a club with no played games and keeps it last either way", () => {
    const props = clubProps("BAS", (d) => {
      const oly = d.teamRatings.clubs.find((c) => c.club === "OLY")!;
      for (const key of ["offence", "defence", "net", "pace"] as const) oly[key] = { value: null, rank: null };
    });
    const { header, cells, teams } = ratings(props);
    expect(cells()[19]).toEqual(["Olympiacos Piraeus", "–", "–", "–", "–"]);
    fireEvent.click(header("Net"));
    expect(teams()[19]).toBe("Olympiacos Piraeus");
    fireEvent.click(header("Pace"));
    expect(teams()[19]).toBe("Olympiacos Piraeus");
  });
});
