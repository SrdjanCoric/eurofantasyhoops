import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import FoldPage from "@/components/FoldPage";
import PlayerAverages from "@/components/PlayerAverages";
import { averagesCardProps, type AveragesBlock } from "@/lib/player-records";

const AVERAGES: AveragesBlock = {
  games: 14,
  points: 13.43,
  rebounds: 5.96,
  off_rebounds: 2.35,
  def_rebounds: 3.61,
  assists: 1.14,
  steals: 0.857,
  blocks: 0.571,
  turnovers: 2.43,
  fouls: 2.29,
  minutes: 23.52,
  pir: 16.64,
  assists_per_turnover: 0.4,
  two_pct: 67.04,
  three_pct: 7.142,
  ft_pct: 76.36,
  effective_fg_pct: 60.37,
};

function card(props: ReturnType<typeof averagesCardProps>) {
  const { container } = render(
    <FoldPage kind="player">
      <PlayerAverages {...props} />
    </FoldPage>,
  );
  const section = container.querySelector("section")!;
  const tiles = [...section.querySelectorAll(".kpis > div")].map((d) => `${d.querySelector("span")!.textContent}=${d.querySelector("b")!.textContent}`);
  return { section, tiles };
}

describe("the Per-game averages card", () => {
  it("is headed as the mock-up with the games chip and sixteen tiles in order", () => {
    const { section, tiles } = card(averagesCardProps(AVERAGES));
    expect(section.querySelector("h2")!.textContent).toBe("Per-game averages all stats");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("14 games");
    expect(tiles).toEqual([
      "PTS=13.4", "REB=6.0", "OREB=2.4", "DREB=3.6", "AST=1.1", "STL=0.9", "BLK=0.6", "TOV=2.4", "Fouls=2.3",
      "MIN=23.5", "PIR=16.6", "AST/TO=0.40", "2P%=67.0", "3P%=7.1", "FT%=76.4", "eFG%=60.4",
    ]);
  });

  it("says 1 game for one game", () => {
    expect(averagesCardProps({ ...AVERAGES, games: 1 }).chip).toBe("1 game");
  });

  it("shows 0.0 for a shot never tried and a dash for AST/TO with no turnover", () => {
    const { tiles } = card(averagesCardProps({ ...AVERAGES, assists_per_turnover: null, three_pct: 0, ft_pct: 0 }));
    expect(tiles.filter((t) => /^(AST\/TO|3P%|FT%)=/.test(t))).toEqual(["AST/TO=—", "3P%=0.0", "FT%=0.0"]);
  });

  it("shows 0 games and dashes for a player with no game", () => {
    const none = Object.fromEntries(Object.keys(AVERAGES).map((k) => [k, null])) as unknown as AveragesBlock;
    const { section, tiles } = card(averagesCardProps({ ...none, games: 0 }));
    expect(section.querySelector(".ch .cs")!.textContent).toBe("0 games");
    expect(tiles.every((t) => t.endsWith("=—"))).toBe(true);
    expect(tiles).toHaveLength(16);
  });

  it("has the mock-up's summary line for a phone, or the no-games line", () => {
    expect(averagesCardProps(AVERAGES).summary).toBe("13.4 PTS · 6.0 REB · 1.1 AST · 23.5 MIN");
    const none = Object.fromEntries(Object.keys(AVERAGES).map((k) => [k, null])) as unknown as AveragesBlock;
    expect(averagesCardProps({ ...none, games: 0 }).summary).toBe("No games played this season");
  });

  it("lays its tiles out as an even three-column grid on a phone", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    expect(css).toContain(".kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px12px}");
  });
});
