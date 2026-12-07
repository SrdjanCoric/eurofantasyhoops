import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { clubProps, renderClub, text } from "./club-helpers";
import { hintText } from "./hint-helpers";

beforeEach(() => localStorage.clear());

function roster(width = 1280, props = clubProps()) {
  const view = renderClub(props, width);
  const card = () => view.section("cl-roster");
  const headers = () => [...card().querySelectorAll("thead th")];
  const header = (label: string) => headers().find((h) => h.textContent === label)!;
  const column = (label: string) => {
    const i = headers().indexOf(header(label));
    return [...card().querySelectorAll("tbody tr")].map((r) => text(r.children[i]));
  };
  const names = () => [...card().querySelectorAll("tbody tr td:first-child a")].map((a) => a.textContent);
  return { ...view, card, headers, header, column, names };
}

describe("the Roster card", () => {
  it("writes each name word by word, so a phone wraps it between words instead of cutting the surname", () => {
    const { card } = roster(390);
    const link = [...card().querySelectorAll("tbody tr td:first-child a")].find((a) => a.textContent === "Thierry Henry Alves De Souza")!;
    expect([...link.querySelectorAll(".nw")].map((w) => w.textContent)).toEqual(["Thierry", "Henry", "Alves", "De", "Souza"]);
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    const rule = css.match(/#roster-table td:first-child \.who>a\{([^}]*)\}/)![1];
    expect(rule).not.toMatch(/ellipsis|nowrap/);
  });

  it("never lets the table squeeze the name column below the name: a set box on a phone, uncut words in any table", () => {
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    expect(css).toContain("#roster-table td:first-child .who{width:min(46vw,172px);max-width:none}");
    expect(css).toContain("\n.dt .nw{max-width:none;overflow:visible}");
  });

  it("is headed with the club's short name and the sorting hint", () => {
    const { card } = roster();
    expect(text(card().querySelector("h2"))).toBe("Roster Baskonia");
    expect(card().querySelector(".cs")!.textContent).toBe("per-game averages · click a column to sort");
    expect(card()).toHaveClass("card flush");
    expect(card().querySelector(".foot")).toBeNull();
    const heading = (label: string) => [...card().querySelectorAll("thead th")].find((th) => th.querySelector(".hint")?.textContent === label)!;
    expect(hintText(heading("GP"))).toBe("Games played");
    expect(hintText(heading("TS%"))).toBe("True shooting, which counts twos, threes and free throws together");
  });

  it("has the sixteen columns and starts sorted by PIR, highest first, players with no game last by name", () => {
    const { headers, header, names, column } = roster();
    expect(headers().map((h) => h.textContent).slice(0, 11)).toEqual(["Player", "Pos", "GP", "Min", "PIR", "Pts", "Reb", "Ast", "Stl", "Blk", "TS%"]);
    expect(headers()).toHaveLength(16);
    expect(header("PIR")).toHaveAttribute("aria-sort", "descending");
    expect(names().slice(0, 3)).toEqual(["Zacharie Perrin", "Kenan Kamenjas", "Kenneth Faried"]);
    expect(names().slice(-2)).toEqual(["Pedro Souza", "Thierry Henry Alves De Souza"]);
    expect(column("PIR").slice(-2)).toEqual(["–", "–"]);
  });

  it("shows each player's photo, linked name, position letter, numbers to one decimal and the PIR chip", () => {
    const { card } = roster();
    const faried = [...card().querySelectorAll("tbody tr")].find((r) => r.textContent!.includes("Kenneth Faried"))!;
    expect(faried.querySelector("td:first-child a")).toHaveAttribute("href", "/player/kenneth-faried/");
    expect(faried.querySelector("td:first-child .av")).not.toBeNull();
    expect(faried.querySelector(".tag-small")).toBeNull();
    expect([...faried.children].slice(1, 11).map((td) => td.textContent)).toEqual(["C", "11", "22.0", "13.8", "8.7", "6.9", "1.0", "0.7", "1.2", "59.4"]);
    expect(faried.querySelector(".pirchip")!.textContent).toBe("13.8");
  });

  it("shows GP 0 with dashes for a player with no game", () => {
    const { card } = roster();
    const rowOf = (name: string) => [...card().querySelectorAll("tbody tr")].find((r) => r.textContent!.includes(name))!;
    expect([...rowOf("Pedro Souza").children].slice(2, 11).map((td) => td.textContent)).toEqual(["0", "–", "–", "–", "–", "–", "–", "–", "–"]);
  });

  it("shows a dash for a player with no position", () => {
    const props = clubProps("BAS", (d) => (d.players.find((p) => p.slug === "kenneth-faried")!.position = null));
    const { card } = roster(1280, props);
    const faried = [...card().querySelectorAll("tbody tr")].find((r) => r.textContent!.includes("Kenneth Faried"))!;
    expect(faried.children[1].textContent).toBe("–");
  });

  it("sorts by a clicked column highest first, reverses on a second click, and keeps dashes last", () => {
    const { header, column } = roster();
    fireEvent.click(header("Pts"));
    expect(header("Pts")).toHaveAttribute("aria-sort", "descending");
    expect(header("PIR")).not.toHaveAttribute("aria-sort");
    const down = column("Pts").filter((v) => v !== "–").map(Number);
    expect(down).toEqual([...down].sort((a, b) => b - a));
    expect(column("Pts").slice(-2)).toEqual(["–", "–"]);

    fireEvent.click(header("Pts"));
    expect(header("Pts")).toHaveAttribute("aria-sort", "ascending");
    const up = column("Pts").filter((v) => v !== "–").map(Number);
    expect(up).toEqual([...up].sort((a, b) => a - b));
    expect(column("Pts").slice(-2)).toEqual(["–", "–"]);
  });

  it("sorts by games played with zero games first when reversed, as zero is a number", () => {
    const { header, column } = roster();
    fireEvent.click(header("GP"));
    fireEvent.click(header("GP"));
    expect(column("GP").slice(0, 2)).toEqual(["0", "0"]);
  });

  it("puts the phone's column order on a phone: Player, PIR, Pts, Reb, Ast, Min, GP, Pos, then the rest", () => {
    const { headers, card } = roster(400);
    expect(headers().map((h) => h.textContent).slice(0, 11)).toEqual(["Player", "PIR", "Pts", "Reb", "Ast", "Min", "GP", "Pos", "Stl", "Blk", "TS%"]);
    expect(card().querySelector("table")).toHaveClass("dt plain sticky");
  });
});

describe("the Roster card's status pill", () => {
  const rowOf = (card: HTMLElement, name: string) => [...card.querySelectorAll("tbody tr")].find((r) => r.textContent!.includes(name))!;

  it("follows the name of a player whose injury-list status is Out, and not one with no tagged status", () => {
    const { card } = roster();
    const pill = rowOf(card(), "Rodions Kurucs").querySelector("td:first-child .pill")!;
    expect(pill.className).toBe("pill st-out");
    expect(pill.textContent).toBe("Out");
    expect(rowOf(card(), "Kenneth Faried").querySelector(".pill")).toBeNull();
    expect(rowOf(card(), "Pedro Souza").querySelector(".pill")).toBeNull();
  });

  it("comes after the Small sample tag of a player with fewer than 8 games", () => {
    const props = clubProps("BAS", (d) => {
      const perrin = d.players.find((p) => p.name === "Zacharie Perrin")!;
      const kurucs = d.injuries.entries.find((e) => e.player_code === "005713")!;
      d.injuries.entries.push({ ...kurucs, player_code: perrin.code });
      d.clubPages.clubs.BAS.roster.find((r) => r.player_code === perrin.code)!.small_sample = true;
    });
    const { card } = roster(1280, props);
    const who = rowOf(card(), "Zacharie Perrin").querySelector(".who")!;
    expect(who.lastElementChild!.className).toBe("pill st-out");
    const small = who.lastElementChild!.previousElementSibling!;
    expect([small.className, small.textContent]).toEqual(["tag-small", "Small sample"]);
    expect(small.previousElementSibling!.tagName).toBe("A");
  });
});

describe("the Roster card's fantasy columns", () => {
  const rowOf = (card: HTMLElement, name: string) => [...card.querySelectorAll("tbody tr")].find((r) => r.textContent!.includes(name))!;
  const FANTASY = ["Credits", "Fantasy pts", "Last 5", "Fantasy pts/cr", "Own %"];

  it("adds Credits, Fantasy pts, Last 5, Fantasy pts/cr and Own % after the existing columns, named as in the all-players table", () => {
    const { headers } = roster();
    expect(headers().map((h) => h.textContent)).toEqual(["Player", "Pos", "GP", "Min", "PIR", "Pts", "Reb", "Ast", "Stl", "Blk", "TS%", ...FANTASY]);
  });

  it("keeps them after the rest on a phone", () => {
    const { headers } = roster(390);
    expect(headers().map((h) => h.textContent).slice(-5)).toEqual(FANTASY);
  });

  it("shows the player's all-players numbers: credits, fantasy points and last 5 to one decimal, points per credit to two, ownership to one", () => {
    const { card, headers } = roster();
    const at = (label: string) => headers().findIndex((h) => h.textContent === label);
    const perrin = rowOf(card(), "Zacharie Perrin");
    // all-players.json: credits 8.9, fantasy_points 23.65, last5 23.65, points_per_credit 2.6573…, ownership_pct 1.5
    expect(FANTASY.map((label) => perrin.children[at(label)].textContent)).toEqual(["8.9", "23.6", "23.6", "2.66", "1.5"]);
    const kamenjas = rowOf(card(), "Kenan Kamenjas");
    expect(FANTASY.map((label) => kamenjas.children[at(label)].textContent)).toEqual(["6.5", "15.7", "15.7", "2.41", "29.8"]);
  });

  it("writes a dash for a field the all-players row leaves empty", () => {
    const props = clubProps("BAS", (d) => {
      const faried = d.players.find((x) => x.name === "Kenneth Faried")!;
      const row = d.allPlayers.players.find((p) => p.code === faried.code)!;
      faried.credits = null;
      row.ownership_pct = null;
    });
    const { card, headers } = roster(1280, props);
    const at = (label: string) => headers().findIndex((h) => h.textContent === label);
    const faried = rowOf(card(), "Kenneth Faried");
    expect(FANTASY.map((label) => faried.children[at(label)].textContent)).toEqual(["–", "13.9", "17.2", "–", "–"]);
  });

  it("shows the price of a player with no game this season, and a dash in the other new columns", () => {
    const { card } = roster();
    // players.json gives his price in the game's current-round data; he has no all-players row.
    expect([...rowOf(card(), "Pedro Souza").children].slice(-5).map((td) => td.textContent)).toEqual(["4.0", "–", "–", "–", "–"]);
  });

  it.each(FANTASY)("sorts by %s highest first, reverses on a second click, and keeps dashes last", (label) => {
    const { header, column } = roster();
    const numbers = () => column(label).filter((v) => v !== "–").map(Number);
    fireEvent.click(header(label));
    expect(header(label)).toHaveAttribute("aria-sort", "descending");
    expect(numbers()).toEqual([...numbers()].sort((a, b) => b - a));
    const dashesLast = () => {
      const first = column(label).indexOf("–");
      return first === -1 || column(label).slice(first).every((v) => v === "–");
    };
    expect(dashesLast()).toBe(true);
    fireEvent.click(header(label));
    expect(header(label)).toHaveAttribute("aria-sort", "ascending");
    expect(numbers()).toEqual([...numbers()].sort((a, b) => a - b));
    expect(dashesLast()).toBe(true);
  });

  it("sorts by the unrounded value, so two players shown alike keep their true order", () => {
    const props = clubProps("BAS", (d) => {
      const code = (name: string) => d.players.find((x) => x.name === name)!.code;
      // 18.008 / 2 = 9.004 and 18.002 / 2 = 9.001: both show 9.00.
      for (const [name, points] of [["Kenneth Faried", 18.008], ["Chris Duarte", 18.002]] as const) {
        d.players.find((p) => p.code === code(name))!.credits = 2;
        d.clubPages.clubs.BAS.roster.find((r) => r.player_code === code(name))!.fantasy_points = points;
      }
    });
    const { header, names } = roster(1280, props);
    fireEvent.click(header("Fantasy pts/cr"));
    expect(names().slice(0, 2)).toEqual(["Kenneth Faried", "Chris Duarte"]);
  });

  it("keeps the table inside its own scrolling box, so the page never scrolls sideways", () => {
    const { card } = roster(390);
    expect(card().querySelector("#roster-table")!.parentElement).toHaveClass("tw");
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    expect(css).toMatch(/\.tw\{[^}]*overflow-x:auto/);
  });
});

describe("the Roster card's name tags", () => {
  const rowOf = (card: HTMLElement, name: string) => [...card.querySelectorAll("tbody tr")].find((r) => r.textContent!.includes(name))!;
  const tags = (row: Element) => [...row.querySelectorAll("td:first-child .who > span:not(.av)")].map((s) => s.textContent);

  it.each([
    ["out", "Out"],
    ["doubtful", "Doubtful"],
    ["gtd", "Game-time decision"],
  ] as const)("shows one status tag for an injury-list status %s", (status, label) => {
    const props = clubProps("BAS", (d) => {
      const faried = d.players.find((p) => p.name === "Kenneth Faried")!;
      const kurucs = d.injuries.entries.find((e) => e.player_code === "005713")!;
      d.injuries.entries.push({ ...kurucs, player_code: faried.code, status });
    });
    const { card } = roster(1280, props);
    expect(tags(rowOf(card(), "Kenneth Faried"))).toEqual([label]);
  });

  it("shows only the Small sample tag for a player under 8 games with no status, and nothing for a regular", () => {
    const { card } = roster();
    expect(tags(rowOf(card(), "Kenan Kamenjas"))).toEqual(["Small sample"]);
    expect(tags(rowOf(card(), "Kenneth Faried"))).toEqual([]);
  });
});
