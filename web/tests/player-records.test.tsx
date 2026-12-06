import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import PlayerRecords from "@/components/PlayerRecords";
import { playerPageProps, readPlayerFile } from "@/lib/player-page";
import { recordsCardProps, type RecordsBlock } from "@/lib/player-records";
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

const form = (season: number, last5: number) => ({ season, last5, change: last5 - season });
export const RECORDS: RecordsBlock = {
  double_doubles: 1,
  max_pir: 36,
  max_points: 29,
  max_rebounds: 11,
  max_assists: 3,
  form: {
    pir: form(16.64, 18.6),
    points: form(13.43, 14.4),
    rebounds: form(5.96, 5.92),
    assists: form(1.14, 1.0),
    minutes: form(23.5, 23.54),
  },
};
const NO_FORM = { season: null, last5: null, change: null };
export const NO_RECORDS: RecordsBlock = {
  double_doubles: 0,
  max_pir: null,
  max_points: null,
  max_rebounds: null,
  max_assists: null,
  form: { pir: NO_FORM, points: NO_FORM, rebounds: NO_FORM, assists: NO_FORM, minutes: NO_FORM },
};

const image = (file: string | null) => (file === null ? null : `/${file}`);
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

function card(node: ReactNode) {
  const { container } = render(<FoldPage kind="player">{node}</FoldPage>);
  return container.querySelector("section")!;
}

const kpis = (section: Element) => [...section.querySelectorAll(".kpis > div")].map((d) => `${d.querySelector("span")!.textContent}=${d.querySelector("b")!.textContent}`);
const rows = (section: Element) => [...section.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].map((td) => td.textContent));

function samplePlayers() {
  const data = sampleData();
  const played = new Set(data.allPlayers.players.map((r) => r.code));
  return { idle: data.players.find((p) => !played.has(p.code))! };
}

describe("the Season records card", () => {
  it("is headed as the mock-up with the double-double chip, the four highs and the five form rows", () => {
    const section = card(<PlayerRecords {...recordsCardProps(RECORDS)} />);
    expect(section.querySelector("h2")!.textContent).toBe("Season records form vs average");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("1 double-double");
    expect(kpis(section)).toEqual(["Max PIR=36", "Max points=29", "Max rebounds=11", "Max assists=3"]);
    expect([...section.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Stat", "Season", "Last 5", "Change"]);
    expect(rows(section)).toEqual([
      ["PIR", "16.6", "18.6", "+2.0"],
      ["PTS", "13.4", "14.4", "+1.0"],
      ["REB", "6.0", "5.9", "0.0"],
      ["AST", "1.1", "1.0", "−0.1"],
      ["MIN", "23.5", "23.5", "0.0"],
    ]);
    expect(section.querySelector("th[aria-sort], th button")).toBeNull();
  });

  it("colours the change by its rounded value: green above 0.0, red below, plain at 0.0", () => {
    const section = card(<PlayerRecords {...recordsCardProps(RECORDS)} />);
    const change = [...section.querySelectorAll("tbody tr td:last-child b")].map((b) => b.className);
    expect(change).toEqual(["up-t", "up-t", "", "dn-t", ""]);
  });

  it("counts double-doubles with the right singular and plural", () => {
    const chip = (n: number) => recordsCardProps({ ...RECORDS, double_doubles: n }).chip;
    expect([chip(0), chip(1), chip(3)]).toEqual(["0 double-doubles", "1 double-double", "3 double-doubles"]);
  });

  it("shows dashes everywhere and 0 double-doubles for a player with no game", () => {
    const section = card(<PlayerRecords {...recordsCardProps(NO_RECORDS)} />);
    expect(section.querySelector(".ch .cs")!.textContent).toBe("0 double-doubles");
    expect(kpis(section)).toEqual(["Max PIR=—", "Max points=—", "Max rebounds=—", "Max assists=—"]);
    expect(rows(section).map((r) => r.slice(1))).toEqual(Array(5).fill(["—", "—", "—"]));
    expect(section.querySelector("tbody .up-t, tbody .dn-t")).toBeNull();
  });

  it("has the mock-up's summary line for a phone, or the no-games line", () => {
    expect(recordsCardProps(RECORDS).summary).toBe("Max PIR 36 · last 5 PIR 18.6 (+2.0)");
    expect(recordsCardProps(NO_RECORDS).summary).toBe("No games played this season");
  });
});

describe("the three cards on the player page", () => {
  it("sit in their slots: records at row 5 right beside the games table, averages and trend in row 7", async () => {
    const doc = await route("moses-wright");
    const slotOf = (id: string) => doc.querySelector(`[data-fold-id="${id}"]`)!.parentElement!;
    const records = slotOf("pl-records");
    const gamesRow = doc.querySelector('[data-fold-id="pl-games"]')!.closest(".grid")!;
    expect(records.parentElement).toBe(gamesRow);
    expect([...gamesRow.children].map((s) => s.firstElementChild!.getAttribute("data-fold-id"))).toEqual(["pl-games", "pl-records"]);
    expect([...gamesRow.children].map((s) => s.className)).toEqual(["slot s7", "slot s5"]);

    const row7 = slotOf("pl-averages").parentElement!;
    expect([...row7.children].map((s) => s.firstElementChild!.getAttribute("data-fold-id"))).toEqual(["pl-averages", "pl-trend"]);
    expect([...row7.children].map((s) => s.className)).toEqual(["slot s6", "slot s6"]);
    const rows = [...doc.querySelectorAll("main .grid")];
    const statsRow = doc.querySelector('[data-fold-id="pl-stats"]')!.closest(".grid")!;
    expect(rows.indexOf(row7)).toBe(rows.indexOf(statsRow) + 1);
  });

  it("carry the collapsible-section marking, closed, in the built HTML", async () => {
    const doc = await route("moses-wright");
    const marks = ["pl-records", "pl-averages", "pl-trend"].map((id) => doc.querySelector(`[data-fold-id="${id}"]`)!.getAttribute("data-fold"));
    expect(marks).toEqual(["closed", "closed", "closed"]);
  });

  it("show the labels, the switcher and the PIR chart in the built HTML of a player with games", async () => {
    const file = readPlayerFile("moses-wright", SAMPLE);
    expect(file.averages.games).toBeGreaterThan(0);
    const doc = await route("moses-wright");
    const text = doc.body.textContent!;
    for (const label of ["Max rebounds", "double-double", "AST/TO"]) expect(text).toContain(label);
    const buttons = [...doc.querySelectorAll('[data-fold-id="pl-trend"] .seg button')].map((b) => b.textContent);
    expect(buttons).toEqual(["PIR", "PTS", "REB", "AST", "STL", "BLK", "TOV", "MIN", "3PM"]);
    const svg = doc.querySelector('[data-fold-id="pl-trend"] svg[role="img"]')!;
    expect(svg.getAttribute("aria-label")).toMatch(/^PIR per round, rounds \d+ to \d+$/);
  });

  it("show their empty states for a player with no game", async () => {
    const { idle } = samplePlayers();
    const doc = await route(idle.slug);
    const section = (id: string) => doc.querySelector(`[data-fold-id="${id}"]`)!;
    expect(section("pl-records").querySelector(".ch .cs")!.textContent).toBe("0 double-doubles");
    expect([...section("pl-records").querySelectorAll(".kpis b, tbody td:not(:first-child)")].every((c) => c.textContent === "—")).toBe(true);
    expect(section("pl-averages").querySelector(".ch .cs")!.textContent).toBe("0 games");
    expect(section("pl-trend").textContent).toContain("No games played this season.");
    expect(section("pl-trend").querySelector(".seg, svg")).toBeNull();
  });

  it("start closed on a phone, each with its summary line from the live data, and remember the visitor's choice", () => {
    fakeMedia({ width: 390 });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE)!;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    const toggle = (c: HTMLElement, id: string) => c.querySelector(`[data-fold-id="${id}"] .fold-tg`) as HTMLButtonElement;
    const ids = ["pl-records", "pl-averages", "pl-trend"];
    expect(ids.map((id) => toggle(first.container, id).getAttribute("aria-expanded"))).toEqual(Array(3).fill("false"));
    const sum = (id: string) => toggle(first.container, id).querySelector(".fold-sum")!.textContent;
    expect(sum("pl-records")).toBe(props.records.summary);
    expect(sum("pl-records")).toMatch(/^Max PIR -?\d+ · last 5 PIR -?\d+\.\d \((\+|−)?\d+\.\d\)$/);
    expect(sum("pl-averages")).toMatch(/^\d+\.\d PTS · \d+\.\d REB · \d+\.\d AST · \d+\.\d MIN$/);
    expect(sum("pl-trend")).toMatch(/^PIR -?\d+, -?\d+, -?\d+ in his last 3 games$/);
    toggle(first.container, "pl-trend").click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(again.container, "pl-trend").getAttribute("aria-expanded")).toBe("true");
  });
});
