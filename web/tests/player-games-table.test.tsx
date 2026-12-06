import { fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import FoldPage from "@/components/FoldPage";
import PlayerGames from "@/components/PlayerGames";
import { gamesCardProps, type GameEntry } from "@/lib/player-season";
import { sampleData } from "./standings-helpers";

const game = (round: number, opponent: string, home: boolean, pir: number, extra: Partial<GameEntry> = {}): GameEntry => ({
  round,
  opponent,
  home,
  minutes: 20 + round / 10,
  pir,
  points: pir + 1,
  rebounds: 3,
  assists: 2,
  steals: 1,
  blocks: 0,
  ...extra,
});

// Newest first, as the export writes them. ASV and PAR are league codes the clubs file names.
const GAMES = [
  game(14, "ASV", false, 35, { minutes: 30.7166, points: 29, rebounds: 8, assists: 2, steals: 3, blocks: 1 }),
  game(13, "BAS", true, 36),
  game(11, "PAR", true, -2),
  game(9, "ULK", false, 13),
];

function table(games: GameEntry[] = GAMES) {
  const { container } = render(
    <FoldPage kind="player">
      <PlayerGames {...gamesCardProps(games, sampleData().clubs)} />
    </FoldPage>,
  );
  const section = container.querySelector("section")!;
  const heads = () => [...section.querySelectorAll("thead th")];
  const rows = () => [...section.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].map((td) => td.textContent));
  const head = (label: string) => heads().find((h) => h.textContent === label)!;
  return { section, heads, rows, head };
}

const abbr = (code: string) => sampleData().clubs.find((c) => c.code === code)!.fantasy_code;

describe("the game-by-game table", () => {
  it("is headed as the mock-up", () => {
    const { section } = table();
    expect(section.querySelector("h2")!.textContent).toBe("Game by game latest rounds");
    expect(section.querySelector(".cs")!.textContent).toBe("scroll for more");
  });

  it("shows one row per game played, newest first, with the stated columns and rounding", () => {
    const { heads, rows, section } = table();
    expect(heads().map((h) => h.textContent)).toEqual(["Round", "Opponent", "Min", "PIR", "PTS", "REB", "AST", "STL", "BLK"]);
    expect(rows()).toEqual([
      ["R14", `${abbr("ASV")} (A)`, "30.7", "35", "29", "8", "2", "3", "1"],
      ["R13", `${abbr("BAS")} (H)`, "21.3", "36", "37", "3", "2", "1", "0"],
      ["R11", `${abbr("PAR")} (H)`, "21.1", "−2", "−1", "3", "2", "1", "0"],
      ["R9", `${abbr("ULK")} (A)`, "20.9", "13", "14", "3", "2", "1", "0"],
    ]);
    const first = section.querySelector("tbody tr")!;
    expect(first.children[1].querySelector("b")!.textContent).toBe(`${abbr("ASV")} (A)`);
    expect((first.children[1] as HTMLElement).style.textAlign).toBe("left");
    expect(first.children[3].querySelector(".pirchip")!.textContent).toBe("35");
  });

  it("scrolls inside a box about 370px tall with the header row kept in view", () => {
    const { section } = table();
    const box = section.querySelector(".tw.scroll") as HTMLElement;
    expect(box.style.maxHeight).toBe("372px");
    expect(box.querySelector("table")!.className).toBe("dt plain headfix");
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    expect(css).toContain(".headfixth{position:sticky;top:0;");
  });

  it("sorts by a clicked column, highest first, then lowest first, and marks that column only", () => {
    const { head, heads, rows } = table();
    fireEvent.click(head("PIR"));
    expect(rows().map((r) => r[3])).toEqual(["36", "35", "13", "−2"]);
    expect(heads().map((h) => h.getAttribute("aria-sort"))).toEqual([null, null, null, "descending", null, null, null, null, null]);
    fireEvent.click(head("PIR"));
    expect(rows().map((r) => r[3])).toEqual(["−2", "13", "35", "36"]);
    expect(head("PIR").getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(head("Round"));
    expect(rows().map((r) => r[0])).toEqual(["R14", "R13", "R11", "R9"]);
    fireEvent.click(head("Round"));
    expect(rows().map((r) => r[0])).toEqual(["R9", "R11", "R13", "R14"]);
    expect(heads().filter((h) => h.hasAttribute("aria-sort")).map((h) => h.textContent)).toEqual(["Round"]);
  });

  it("sorts the round by its number, not its text", () => {
    const { head, rows } = table([game(9, "ULK", false, 1), game(10, "ASV", true, 1), game(2, "BAS", true, 1)]);
    fireEvent.click(head("Round"));
    expect(rows().map((r) => r[0])).toEqual(["R10", "R9", "R2"]);
  });

  it("shows a line instead of the table with no game played", () => {
    const { section } = table([]);
    expect(section.querySelector("table")).toBeNull();
    expect(section.querySelector(".empty-line")!.textContent).toBe("No games played this season.");
  });
});

describe("the game-by-game summary line", () => {
  it("names his latest game, 'at' away and 'vs' at home, with its PIR and points", () => {
    expect(gamesCardProps(GAMES, sampleData().clubs).summary).toBe(`Last: R14 at ${abbr("ASV")} · 35 PIR, 29 PTS`);
    expect(gamesCardProps(GAMES.slice(1), sampleData().clubs).summary).toBe(`Last: R13 vs ${abbr("BAS")} · 36 PIR, 37 PTS`);
    expect(gamesCardProps([], sampleData().clubs).summary).toBe("No games played this season");
  });
});
