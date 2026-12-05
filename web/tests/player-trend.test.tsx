import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FoldPage from "@/components/FoldPage";
import PlayerTrend from "@/components/PlayerTrend";
import { trendCardProps, type TrendPoint } from "@/lib/player-records";

const STATS = ["pir", "points", "rebounds", "assists", "steals", "blocks", "turnovers", "minutes", "threes_made"] as const;

/** A game played in round `round`; each statistic's value is its position in STATS plus `base`. */
function game(round: number, numbers: Partial<Record<(typeof STATS)[number], number>> = {}): TrendPoint {
  const point = { round, missed: false } as TrendPoint;
  STATS.forEach((s, i) => (point[s] = numbers[s] ?? round + i));
  return point;
}
const missed = (round: number): TrendPoint => ({ round, missed: true, ...Object.fromEntries(STATS.map((s) => [s, null])) }) as TrendPoint;

// 14 rounds, more than the fantasy points chart's 12; round 4 missed.
const TREND: TrendPoint[] = [
  ...[1, 2, 3].map((r) => game(r)),
  missed(4),
  ...[5, 6, 7, 8, 9, 10, 11].map((r) => game(r)),
  game(12, { pir: 17, minutes: 25.6 }),
  game(13, { pir: 36, minutes: 29.4 }),
  game(14, { pir: 35, minutes: 30.5 }),
];

function card(points: TrendPoint[]) {
  const { container } = render(
    <FoldPage kind="player">
      <PlayerTrend {...trendCardProps(points)} />
    </FoldPage>,
  );
  return container.querySelector("section")!;
}

const svg = (section: Element) => section.querySelector(".chartbox svg[role='img']")!;
const values = (section: Element) => [...svg(section).querySelectorAll("text.val")].map((t) => t.textContent);
const pressed = (section: Element) => [...section.querySelectorAll(".seg button[aria-pressed='true']")].map((b) => b.textContent);

describe("the Form trend card", () => {
  it("is headed as the mock-up, with nine buttons, PIR pressed and in the caption", () => {
    const section = card(TREND);
    expect(section.querySelector("h2")!.textContent).toBe("Form trend per round");
    expect([...section.querySelectorAll(".seg button")].map((b) => b.textContent)).toEqual(["PIR", "PTS", "REB", "AST", "STL", "BLK", "TOV", "MIN", "3PM"]);
    expect(section.querySelector(".seg")!.getAttribute("role")).toBe("group");
    expect(pressed(section)).toEqual(["PIR"]);
    expect(section.querySelector(".ch .cs")!.textContent).toBe("PIR");
  });

  it("draws the PIR chart as SVG in the built HTML, with scripts off", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="player">
        <PlayerTrend {...trendCardProps(TREND)} />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("svg[role='img']")!.getAttribute("aria-label")).toBe("PIR per round, rounds 1 to 14");
    expect(doc.querySelectorAll("svg[role='img']")).toHaveLength(1);
  });

  it("charts the whole season, one point per round, with a gap for a missed game", () => {
    const section = card(TREND);
    const labels = [...svg(section).querySelectorAll("text.ax")].map((t) => t.textContent);
    expect(labels).toEqual(Array.from({ length: 14 }, (_, i) => `R${i + 1}`));
    expect(svg(section).querySelectorAll("circle.dot")).toHaveLength(13);
    expect(svg(section).querySelectorAll("polyline.ln")).toHaveLength(2);
    expect(values(section)).toEqual(["1", "2", "3", "5", "6", "7", "8", "9", "10", "11", "17", "36", "35"]);
  });

  it("uses the accent colour for every dot, with no rings and no legend, about 170px high", () => {
    const section = card(TREND);
    const dots = [...svg(section).querySelectorAll("circle.dot")] as SVGCircleElement[];
    expect(new Set(dots.map((d) => d.style.stroke))).toEqual(new Set(["var(--accent)"]));
    expect(svg(section).querySelector("circle.ring")).toBeNull();
    expect(section.querySelector(".legend")).toBeNull();
    expect(svg(section).getAttribute("height")).toBe("170");
  });

  it("redraws the chart for a pressed button, moves the pressed state and updates the caption", async () => {
    const user = userEvent.setup();
    const section = card(TREND);
    await user.click([...section.querySelectorAll(".seg button")].find((b) => b.textContent === "MIN")!);
    expect(pressed(section)).toEqual(["MIN"]);
    expect(section.querySelector(".ch .cs")!.textContent).toBe("MIN");
    expect(svg(section).getAttribute("aria-label")).toBe("MIN per round, rounds 1 to 14");
    // Minutes are rounded to whole minutes.
    expect(values(section).slice(-3)).toEqual(["26", "29", "31"]);
    await user.click([...section.querySelectorAll(".seg button")].find((b) => b.textContent === "3PM")!);
    expect(pressed(section)).toEqual(["3PM"]);
    expect(svg(section).getAttribute("aria-label")).toBe("3PM per round, rounds 1 to 14");
    expect(values(section)[0]).toBe(String(1 + 8));
  });

  it("shows a line instead of the buttons and chart for a player with no game", () => {
    const section = card([]);
    expect(section.textContent).toContain("No games played this season.");
    expect(section.querySelector(".seg")).toBeNull();
    expect(section.querySelector("svg")).toBeNull();
  });

  it("has a summary line of his last three PIRs, oldest first, skipping missed games", () => {
    expect(trendCardProps(TREND).summary).toBe("PIR 17, 36, 35 in his last 3 games");
    expect(trendCardProps([...TREND, missed(15)]).summary).toBe("PIR 17, 36, 35 in his last 3 games");
    expect(trendCardProps([game(1, { pir: 9 }), missed(2), game(3, { pir: -2 })]).summary).toBe("PIR 9, -2 in his last 2 games");
    expect(trendCardProps([game(1, { pir: 9 }), missed(2)]).summary).toBe("PIR 9 in his last game");
    expect(trendCardProps([]).summary).toBe("No games played this season");
  });
});
