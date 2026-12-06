import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { clubProps, renderClub, text } from "./club-helpers";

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

  it("never lets the table squeeze the name column below the name: a set 136px box on a phone, uncut words in any table", () => {
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    expect(css).toMatch(/#roster-table td:first-child \.who\{[^}]*;width:136px\}/);
    expect(css).not.toMatch(/#roster-table td:first-child \.who\{[^}]*max-width/);
    expect(css).toContain("\n.dt .nw{max-width:none;overflow:visible}");
  });

  it("is headed with the club's short name and the sorting hint", () => {
    const { card } = roster();
    expect(text(card().querySelector("h2"))).toBe("Roster Baskonia");
    expect(card().querySelector(".cs")!.textContent).toBe("per-game averages · click a column to sort");
    expect(card()).toHaveClass("card flush");
    expect(card().querySelector(".foot")!.textContent).toBe("GP = games played. TS% = true shooting, which counts twos, threes and free throws together.");
  });

  it("has the eleven columns and starts sorted by PIR, highest first, players with no game last by name", () => {
    const { headers, header, names, column } = roster();
    expect(headers().map((h) => h.textContent)).toEqual(["Player", "Pos", "GP", "Min", "PIR", "Pts", "Reb", "Ast", "Stl", "Blk", "TS%"]);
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
    expect([...faried.children].slice(1).map((td) => td.textContent)).toEqual(["C", "11", "22.0", "13.8", "8.7", "6.9", "1.0", "0.7", "1.2", "59.4"]);
    expect(faried.querySelector(".pirchip")!.textContent).toBe("13.8");
  });

  it("shows GP 0 with dashes for a player with no game", () => {
    const { card } = roster();
    const rowOf = (name: string) => [...card().querySelectorAll("tbody tr")].find((r) => r.textContent!.includes(name))!;
    expect([...rowOf("Pedro Souza").children].slice(2).map((td) => td.textContent)).toEqual(["0", "–", "–", "–", "–", "–", "–", "–", "–"]);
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
    expect(headers().map((h) => h.textContent)).toEqual(["Player", "PIR", "Pts", "Reb", "Ast", "Min", "GP", "Pos", "Stl", "Blk", "TS%"]);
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
