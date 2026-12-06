import { render, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PlayerFantasyPoints from "@/components/PlayerFantasyPoints";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import FoldPage from "@/components/FoldPage";
import { playerPageProps, readPlayerFile } from "@/lib/player-page";
import { fantasyPointsCardProps, type FantasyPointsBlock } from "@/lib/player-season";
import { fakeMedia } from "./fold-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";
import { playerLocks } from "./member-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const BLOCK: FantasyPointsBlock = {
  average: 17.345,
  last3: 32.26,
  last5: 20.4,
  last10: 16.5,
  best: 39.6,
  credits: 15.1,
  points_per_credit: 17.345 / 15.1,
  chart: [
    { round: 13, missed: false, fantasy_points: 39.6, won: true },
    { round: 14, missed: false, fantasy_points: 38.5, won: true },
  ],
};

const image = (file: string | null) => (file === null ? null : `/${file}`);
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

function kpis(block: FantasyPointsBlock) {
  return fantasyPointsCardProps(block).kpis.map((k) => `${k.label}=${k.value}`);
}

/** A sample player with no game played, and one with games; the second has a fantasy id. */
function samplePlayers() {
  const data = sampleData();
  const played = new Set(data.allPlayers.players.map((r) => r.code));
  const idle = data.players.find((p) => !played.has(p.code))!;
  return { idle, active: data.players.find((p) => p.slug === "moses-wright")! };
}

describe("the fantasy points KPI row", () => {
  it("shows the seven values in order, one decimal each and two for points per credit", () => {
    expect(kpis(BLOCK)).toEqual([
      "Average=17.3",
      "Last 3=32.3",
      "Last 5=20.4",
      "Last 10=16.5",
      "Best round=39.6",
      "Price (credits)=15.1",
      "Points per credit=1.15",
    ]);
  });

  it("shows a dash for a price it does not know and for a ratio the export could not work out", () => {
    expect(kpis({ ...BLOCK, credits: null, points_per_credit: null }).slice(5)).toEqual(["Price (credits)=—", "Points per credit=—"]);
    expect(kpis({ ...BLOCK, credits: 0, points_per_credit: null }).slice(5)).toEqual(["Price (credits)=0.0", "Points per credit=—"]);
  });

  it("with no game played shows a dash for every KPI but the price, and a line instead of the chart", () => {
    const props = fantasyPointsCardProps({
      average: null, last3: null, last5: null, last10: null, best: null, credits: 4.2, points_per_credit: null, chart: [],
    });
    expect(props.kpis.map((k) => k.value)).toEqual(["—", "—", "—", "—", "—", "4.2", "—"]);
    expect(props.chart).toBeNull();
    expect(props.empty).toBe("No games played this season.");
    expect(props.summary).toBe("No games played this season");
  });

  it("is rendered as the mock-up's KPI row: value in bold above its label", () => {
    const { container } = render(
      <FoldPage kind="player">
        <PlayerFantasyPoints {...fantasyPointsCardProps(BLOCK)} />
      </FoldPage>,
    );
    const row = container.querySelector(".kpis")!;
    expect([...row.children].map((d) => [d.querySelector("b")!.textContent, d.querySelector("span")!.textContent])).toEqual([
      ["17.3", "Average"],
      ["32.3", "Last 3"],
      ["20.4", "Last 5"],
      ["16.5", "Last 10"],
      ["39.6", "Best round"],
      ["15.1", "Price (credits)"],
      ["1.15", "Points per credit"],
    ]);
    const card = container.querySelector("section")!;
    expect(within(card).getByRole("heading").textContent).toBe("Fantasy points per round");
    expect(card.querySelector(".cs")!.textContent).toBe("the fantasy game's own scores");
    expect(card.querySelector(".chartbox svg[role='img']")!.getAttribute("aria-label")).toBe("Fantasy points per round, rounds 13 to 14");
    expect([...card.querySelectorAll(".legend > span")].map((s) => s.textContent)).toEqual(["0–6", "7–14", "15–24", "25+", "win"]);
  });
});

describe("the three season cards on the player page", () => {
  it("sit in row 2 left and right and row 5 left, with their collapsible marking and start state", async () => {
    const doc = await route("moses-wright");
    const fpts = doc.querySelector('[data-fold-id="pl-fpts"]')!;
    const price = doc.querySelector('[data-fold-id="pl-price"]')!;
    const games = doc.querySelector('[data-fold-id="pl-games"]')!;
    expect([fpts, price, games].map((c) => c.getAttribute("data-fold"))).toEqual(["open", "closed", "closed"]);
    expect(fpts.parentElement!.className).toBe("slot s7");
    expect(price.parentElement!.className).toBe("slot s5");
    expect(fpts.parentElement!.parentElement).toBe(price.parentElement!.parentElement);
    expect(games.parentElement!.className).toBe("slot s7");
    const rows = [...doc.querySelectorAll("main .grid.eq")];
    expect(rows.indexOf(fpts.closest(".grid")!)).toBeLessThan(rows.indexOf(games.closest(".grid")!));
  });

  it("show the chart, the KPI labels and his latest game in the built HTML", async () => {
    const doc = await route("moses-wright");
    const svg = doc.querySelector('[data-fold-id="pl-fpts"] svg[role="img"]')!;
    expect(svg.getAttribute("aria-label")).toMatch(/^Fantasy points per round, rounds \d+ to \d+$/);
    const text = doc.body.textContent!;
    for (const label of ["Last 10", "Best round", "Points per credit"]) expect(text).toContain(label);
    const latest = readPlayerFile("moses-wright", SAMPLE).games[0];
    const first = doc.querySelector('[data-fold-id="pl-games"] tbody tr')!;
    expect(first.querySelector("td")!.textContent).toBe(`R${latest.round}`);
  });

  it("show the empty states for a player with no game played", async () => {
    const { idle } = samplePlayers();
    const doc = await route(idle.slug);
    const fpts = doc.querySelector('[data-fold-id="pl-fpts"]')!;
    expect(fpts.querySelector("svg.chart")).toBeNull();
    expect(fpts.textContent).toContain("No games played this season.");
    const games = doc.querySelector('[data-fold-id="pl-games"]')!;
    expect(games.querySelector("table")).toBeNull();
    expect(games.textContent).toContain("No games played this season.");
  });

  it("start open, closed and closed on a phone, each with its summary line from the live data", () => {
    fakeMedia({ width: 390 });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE)!;
    const { container } = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    const toggle = (id: string) => container.querySelector(`[data-fold-id="${id}"] .fold-tg`)!;
    expect(["pl-fpts", "pl-price", "pl-games"].map((id) => toggle(id).getAttribute("aria-expanded"))).toEqual(["true", "false", "false"]);
    const sum = (id: string) => toggle(id).querySelector(".fold-sum")!.textContent;
    expect(sum("pl-fpts")).toBe(props.fantasyPoints.summary);
    expect(sum("pl-fpts")).toMatch(/^\d+\.\d a game · \d+\.\d over the last 3$/);
    expect(sum("pl-price")).toMatch(/^\d+\.\d cr · ([+−]\d+\.\d|0\.0) this season$/);
    expect(sum("pl-games")).toMatch(/^Last: R\d+ (at|vs) [A-Z]{3} · -?\d+ PIR, \d+ PTS$/);
  });

  it("remember the visitor's choice on a phone", () => {
    fakeMedia({ width: 390 });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE)!;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    (first.container.querySelector('[data-fold-id="pl-price"] .fold-tg') as HTMLButtonElement).click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(again.container.querySelector('[data-fold-id="pl-price"] .fold-tg')!.getAttribute("aria-expanded")).toBe("true");
  });
});
