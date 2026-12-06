import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import PlayerShotZones from "@/components/PlayerShotZones";
import { playerPageProps } from "@/lib/player-page";
import { shotZonesProps } from "@/lib/shot-zones";
import type { ShotZoneRow, ShotZones, ShotsFile } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";
import { lockFor, playerLocks, readPlayerMemberFiles } from "./member-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const row = (zone: ShotZoneRow["zone"], fields: Partial<ShotZoneRow>): ShotZoneRow => ({
  zone,
  shots: 0,
  made: 0,
  share: 0,
  made_pct: null,
  points_per_shot: null,
  league_points_per_shot: 1.0,
  versus_league: null,
  frequency_percentile: null,
  payoff_percentile: null,
  ...fields,
});

/** The mock-up's sample player, with ranks at the rim and in the paint and a pool too small at mid-range. */
const ZONES: ShotZones = {
  total_shots: 120,
  placed_shots: 117,
  points_per_shot: 1.21,
  by_zone: [
    row("at_the_rim", { shots: 29, made: 28, share: 24.8, made_pct: 96.6, points_per_shot: 1.93, league_points_per_shot: 1.89, versus_league: "level", frequency_percentile: 62, payoff_percentile: 50 }),
    row("paint", { shots: 56, made: 35, share: 47.9, made_pct: 62.5, points_per_shot: 1.25, league_points_per_shot: 1.16, versus_league: "above", frequency_percentile: 76, payoff_percentile: 73 }),
    row("mid_range", { shots: 20, made: 6, share: 17.1, made_pct: 30, points_per_shot: 0.6, league_points_per_shot: 0.77, versus_league: "below" }),
    row("long_two", { shots: 0, made: 0, share: 0, league_points_per_shot: 0.87 }),
    row("three", { shots: 12, made: 1, share: 10.3, made_pct: 8.3, points_per_shot: 0.25, league_points_per_shot: 1.07, versus_league: "below" }),
  ],
};

const NO_SHOTS: ShotZones = {
  total_shots: 0,
  placed_shots: 0,
  points_per_shot: null,
  by_zone: ZONES.by_zone.map((z) => row(z.zone, { share: null, league_points_per_shot: z.league_points_per_shot })),
};

const image = (file: string | null) => (file === null ? null : `/${file}`);
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

function card(zones: ShotZones = ZONES) {
  const { container } = render(<FoldPage kind="player">{<PlayerShotZones lock={lockFor("shot-zones", "/player/moses-wright/")} data={shotZonesProps(zones)} /> as ReactNode}</FoldPage>);
  const section = container.querySelector("section")!;
  const blocks = () =>
    [...section.querySelectorAll(".zone")].map((z) => ({
      name: z.querySelector(".zt b")!.textContent,
      line: z.querySelector(".zt")!.textContent!.slice(z.querySelector(".zt b")!.textContent!.length),
      pps: z.querySelector(".pps")!.firstChild!.textContent,
      league: z.querySelector(".pps small")!.textContent,
      tone: z.querySelector(".pps")!.className,
      bars: [...z.querySelectorAll(".mini")].map((m) => [
        m.className,
        m.querySelector("span")!.textContent,
        (m.querySelector(".track i") as HTMLElement).style.width,
        m.querySelector("b")!.textContent,
      ]),
      none: z.querySelector(".none")?.textContent ?? null,
    }));
  return { section, blocks };
}

describe("the Shot choice card", () => {
  it("is headed 'Shot choice' with 'by zone' and his points per shot on the right", () => {
    const { section } = card();
    expect(section.querySelector(".ch .ct")!.textContent).toBe("Shot choice by zone Login");
    expect(section.querySelector(".ch .ct .r")!.textContent).toBe("by zone");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("1.21 points per shot");
    expect(section.querySelector(".ch .ct .tag-small")!.textContent).toBe("Login");
  });

  it("opens with the intro line naming the shots with no court position", () => {
    const { section } = card();
    expect(section.querySelector(".foot")!.textContent).toBe(
      "120 shots this season at 1.21 points each. The zones cover 117 of them; 3 had no court position recorded. Free throws are left out.",
    );
  });

  it("says the zones cover all of them when every shot has a position", () => {
    const { section } = card({ ...ZONES, total_shots: 117 });
    expect(section.querySelector(".foot")!.textContent).toBe(
      "117 shots this season at 1.21 points each. The zones cover all of them. Free throws are left out.",
    );
  });

  it("lists the five zones in order, each with its line, his points per shot coloured by versus_league and the league's", () => {
    const got = card().blocks();
    expect(got.map((b) => [b.name, b.line, b.pps, b.league, b.tone])).toEqual([
      ["At the rim", "29 shots · 24.8% of his shots · 96.6% made", "1.93", "league 1.89", "pps"],
      ["Paint", "56 shots · 47.9% of his shots · 62.5% made", "1.25", "league 1.16", "pps up-t"],
      ["Mid-range", "20 shots · 17.1% of his shots · 30% made", "0.60", "league 0.77", "pps dn-t"],
      ["Long two", "0 shots", "—", "league 0.87", "pps"],
      ["Three", "12 shots · 10.3% of his shots · 8.3% made", "0.25", "league 1.07", "pps dn-t"],
    ]);
  });

  it("shows the two bars with their numbers when he has ranks, and the right line when he has none", () => {
    const got = card().blocks();
    expect(got[0].bars).toEqual([
      ["mini freq", "How often", "62%", "62"],
      ["mini", "Payoff", "50%", "50"],
    ]);
    expect(got[1].bars).toEqual([
      ["mini freq", "How often", "76%", "76"],
      ["mini", "Payoff", "73%", "73"],
    ]);
    expect(got.map((b) => b.none)).toEqual([
      null,
      null,
      "Not enough players for a league rank yet.",
      "Too few attempts for a league rank.",
      "Too few attempts for a league rank.",
    ]);
    expect(got.slice(2).every((b) => b.bars.length === 0)).toBe(true);
  });

  it("reads '1 shot' for a single shot and shows a missing league value as a dash", () => {
    const zones = { ...ZONES, by_zone: ZONES.by_zone.map((z) => (z.zone === "long_two" ? row("long_two", { shots: 1, made: 1, share: 0.9, made_pct: 100, points_per_shot: 2, league_points_per_shot: null }) : z)) };
    const long = card(zones).blocks()[3];
    expect([long.line, long.pps, long.league]).toEqual(["1 shot · 0.9% of his shots · 100% made", "2.00", "league —"]);
  });

  it("ends with the closing note", () => {
    const notes = [...card().section.querySelectorAll(".foot")];
    expect(notes.at(-1)!.textContent).toBe(
      "The big number is points per shot from that zone. The bars rank him (0–100) against players with 20 or more shots from there. Payoff ranks are pulled toward the league average when the sample is small.",
    );
  });

  it("shows only its header without the figure and 'No shots recorded this season.' for a player with no shots", () => {
    const { section } = card(NO_SHOTS);
    expect(section.querySelector(".ch .ct")!.textContent).toBe("Shot choice by zone Login");
    expect(section.querySelector(".ch .cs")).toBeNull();
    expect(section.textContent).toContain("No shots recorded this season.");
    expect(section.querySelector(".zone")).toBeNull();
    expect(section.querySelector(".foot")).toBeNull();
  });
});

describe("the Shot choice card on a phone", () => {
  const summary = (zones: ShotZones) => {
    fakeMedia({ width: 390 });
    const { section } = card(zones);
    const toggle = section.querySelector(".fold-tg") as HTMLButtonElement;
    return { section, toggle, text: toggle.querySelector(".fold-sum")!.textContent };
  };

  it("is a collapsible section that starts closed with his points per shot and his biggest zone", () => {
    const { section, toggle, text } = summary(ZONES);
    expect(section.getAttribute("data-fold-id")).toBe("pl-shotchoice");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(text).toBe("1.21 points per shot · paint 48% of shots");
  });

  it("takes the zone listed first when two shares tie, and names zones in lower case", () => {
    const tied = { ...ZONES, by_zone: ZONES.by_zone.map((z) => ({ ...z, share: z.zone === "at_the_rim" || z.zone === "three" ? 40.2 : 5 })) };
    expect(summary(tied).text).toBe("1.21 points per shot · at the rim 40% of shots");
  });

  it("reads 'No shots recorded' when he has none, and only his points per shot when no shot has a position", () => {
    expect(summary(NO_SHOTS).text).toBe("No shots recorded");
    vi.unstubAllGlobals();
    const unplaced = { ...NO_SHOTS, total_shots: 4, points_per_shot: 1.5 };
    expect(summary(unplaced).text).toBe("1.50 points per shot");
  });

  it("remembers the visitor's choice on the player page", () => {
    fakeMedia({ width: 390 });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE, readPlayerMemberFiles(SAMPLE, "moses-wright"))!;
    const toggle = (c: HTMLElement) => c.querySelector('[data-fold-id="pl-shotchoice"] .fold-tg') as HTMLButtonElement;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(first.container).getAttribute("aria-expanded")).toBe("false");
    expect(toggle(first.container).querySelector(".fold-sum")!.textContent).toBe(props.shotZones!.foldSummary);
    toggle(first.container).click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(again.container).getAttribute("aria-expanded")).toBe("true");
  });
});

describe("the Shot choice card on the built player page", () => {
  it("is the right card of the shot map's row, marked as a collapsible section that starts closed", async () => {
    const doc = await route("moses-wright");
    const zones = doc.querySelector('[data-fold-id="pl-shotchoice"]')!;
    expect(zones.getAttribute("data-fold")).toBe("closed");
    const row = zones.closest(".grid")!;
    expect(row.className).toBe("grid eq");
    expect([...row.children].map((slot) => [slot.className, slot.firstElementChild!.getAttribute("data-fold-id")])).toEqual([
      ["slot s5", "pl-shotmap"],
      ["slot s4", "pl-stats"],
      ["slot s3", "pl-shotchoice"],
    ]);
    expect(zones.textContent).toContain("Shot choice");
    // Accounts are switched off: the built card draws his zones, with no lock.
    expect(zones.querySelector(".locked")).toBeNull();
    expect(zones.querySelectorAll(".zone")).toHaveLength(5);
  });

  it("reads the sample player's zones from member/shots/<slug>.json when handed it", () => {
    const file = JSON.parse(readFileSync(path.join(SAMPLE, "member", "shots", "moses-wright.json"), "utf8")) as ShotsFile;
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE, readPlayerMemberFiles(SAMPLE, "moses-wright"))!;
    expect(file.zones.total_shots).toBeGreaterThan(0);
    expect(props.shotZones).toEqual(shotZonesProps(file.zones));
  });
});

describe("the stylesheet", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");

  it("lets each zone's heading line wrap at 720px and narrower, as the mock-up does", () => {
    expect(css).toMatch(/@media\(max-width:720px\)\{[^@]*\.zone\.zh\{font-size:12px;flex-wrap:wrap\}/);
  });
});
