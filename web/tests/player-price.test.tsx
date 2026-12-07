import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerPrice from "@/components/PlayerPrice";
import { priceCardProps, signedOneDecimal, type PriceBlock } from "@/lib/player-season";
import { sampleData } from "./standings-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

const BLOCK: PriceBlock = {
  current: 15.1,
  season_change: 1.0999999999999996,
  highest: 15.1,
  lowest: 13.0,
  rounds: [
    { round: 4, price: 14, move: "same" },
    { round: 5, price: 14.7, move: "rose" },
    { round: 6, price: null, move: null },
    { round: 7, price: 14.6, move: "fell" },
    { round: 8, price: 13, move: "fell" },
    { round: 9, price: 15.1, move: "rose" },
  ],
};
const EMPTY: PriceBlock = { current: null, season_change: null, highest: null, lowest: null, rounds: [] };

function card(block: PriceBlock, fantasyId: number | null = 4096) {
  const { container } = render(
    <FoldPage kind="player">
      <PlayerPrice {...priceCardProps(block, fantasyId)} asOf={null} />
    </FoldPage>,
  );
  const section = container.querySelector("section")!;
  const kpis = [...section.querySelectorAll(".kpis > div")].map((d) => `${d.querySelector("span")!.textContent}=${d.querySelector("b")!.textContent}`);
  return { section, kpis, svg: section.querySelector("svg.chart") };
}

describe("the price KPI row", () => {
  it("shows current price, the signed change over the season, and the highest and lowest of the charted rounds", () => {
    expect(card(BLOCK).kpis).toEqual(["Current price=15.1", "Over the season=+1.1", "Highest (last 6)=15.1", "Lowest (last 6)=13.0"]);
  });

  it("signs the change with one decimal, a minus sign for a fall and none for no change", () => {
    expect([1.1, -0.4, 0, -1e-12, 2.0000000001, null].map(signedOneDecimal)).toEqual(["+1.1", "−0.4", "0.0", "0.0", "+2.0", "—"]);
  });

  it("names the number of charted rounds in the labels, 12 once the season is that old", () => {
    const twelve = { ...BLOCK, rounds: Array.from({ length: 12 }, (_, i) => ({ round: i + 4, price: 14, move: "same" as const })) };
    expect(card(twelve).kpis.slice(2).map((k) => k.split("=")[0])).toEqual(["Highest (last 12)", "Lowest (last 12)"]);
  });
});

describe("the price chart", () => {
  it("prints each price with one decimal and colours its dot by the move from his previous priced round", () => {
    const { section, svg } = card(BLOCK);
    expect(svg!.getAttribute("aria-label")).toBe("Price in credits, rounds 4 to 9");
    expect([...svg!.querySelectorAll("text.val")].map((t) => t.textContent)).toEqual(["14.0", "14.7", "14.6", "13.0", "15.1"]);
    expect([...svg!.querySelectorAll("circle.dot")].map((d) => (d as SVGElement).style.stroke)).toEqual([
      "var(--ink)", "var(--green)", "var(--red)", "var(--red)", "var(--green)",
    ]);
    expect([...svg!.querySelectorAll("text.ax")].map((t) => t.textContent)).toEqual(["R4", "R5", "R6", "R7", "R8", "R9"]);
    expect(svg!.querySelectorAll("polyline.ln")).toHaveLength(2);
    expect([...section.querySelectorAll(".legend > span")].map((s) => s.textContent)).toEqual(["rose that round", "fell that round", "no change"]);
    expect(svg!.getAttribute("height")).toBe("258");
  });

  it("is headed as the mock-up", () => {
    const { section } = card(BLOCK);
    expect(section.querySelector("h2")!.textContent).toBe("Price through the season credits per round");
    expect(section.querySelector(".cs")!.textContent).toBe("regular season");
  });
});

describe("when there is nothing to show", () => {
  it("says the fantasy game does not list a player with no fantasy id", () => {
    const { section, kpis, svg } = card(EMPTY, null);
    expect(svg).toBeNull();
    expect(kpis.map((k) => k.split("=")[1])).toEqual(["—", "—", "—", "—"]);
    expect(section.querySelector(".empty-line")!.textContent).toBe("The fantasy game does not list this player.");
    expect(section.querySelector(".legend")).toBeNull();
    expect(priceCardProps(EMPTY, null).summary).toBe("The fantasy game does not list this player");
  });

  it("says there is no price history yet for a fantasy id with no priced round", () => {
    const { section, kpis, svg } = card(EMPTY, 4096);
    expect(svg).toBeNull();
    expect(kpis.map((k) => k.split("=")[1])).toEqual(["—", "—", "—", "—"]);
    expect(section.querySelector(".empty-line")!.textContent).toBe("No price history yet.");
    expect(priceCardProps(EMPTY, 4096).summary).toBe("No price history yet");
  });

  it("shows dashes for the current price and the change when the latest round has no price, and the chart with what exists", () => {
    const block = { ...BLOCK, current: null, season_change: null, rounds: [...BLOCK.rounds, { round: 10, price: null, move: null }] };
    const { kpis, svg } = card(block);
    expect(kpis).toEqual(["Current price=—", "Over the season=—", "Highest (last 7)=15.1", "Lowest (last 7)=13.0"]);
    expect(svg!.querySelectorAll("circle.dot")).toHaveLength(5);
    expect(priceCardProps(block, 4096).summary).toBe("— cr · — this season");
  });

  it("shows one unchanged dot and 0.0 over the season for one priced round that is the latest", () => {
    const { kpis, svg } = card({ current: 7, season_change: 0, highest: 7, lowest: 7, rounds: [{ round: 15, price: 7, move: "same" }] });
    expect(kpis.slice(0, 2)).toEqual(["Current price=7.0", "Over the season=0.0"]);
    expect([...svg!.querySelectorAll("circle.dot")].map((d) => (d as SVGElement).style.stroke)).toEqual(["var(--ink)"]);
  });
});

describe("the price card on the built page", () => {
  it("has the chart and its texts for a sample player with a fantasy id", async () => {
    const player = sampleData().players.find((p) => p.slug === "moses-wright")!;
    expect(player.fantasy_id).not.toBeNull();
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug: player.slug }) })), "text/html");
    const section = doc.querySelector('[data-fold-id="pl-price"]')!;
    expect(section.querySelector("svg[role='img']")!.getAttribute("aria-label")).toMatch(/^Price in credits, rounds \d+ to \d+$/);
    for (const text of ["Current price", "Over the season", "rose that round"]) expect(section.textContent).toContain(text);
  });

  it("summarises the price on a phone as '<price> cr · <change> this season'", () => {
    expect(priceCardProps(BLOCK, 4096).summary).toBe("15.1 cr · +1.1 this season");
  });
});
