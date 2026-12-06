import { fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import PlayerShotMap from "@/components/PlayerShotMap";
import { playerPageProps } from "@/lib/player-page";
import { shotMapProps } from "@/lib/shot-map";
import type { ShotsFile } from "@/lib/site-data";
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

const ZERO = [
  { situation: "half_court", baskets: 0, points: 0 },
  { situation: "fast_break", baskets: 0, points: 0 },
  { situation: "second_chance", baskets: 0, points: 0 },
  { situation: "off_turnover", baskets: 0, points: 0 },
] as ShotsFile["situations"];

/** A made two, a made three, a missed two and a missed three, then four shots beyond the drawn court. */
const FILE: ShotsFile = {
  code: "000001",
  season: "E2026",
  shots: [
    { x: 150, y: 300, made: true, three: false },
    { x: -600, y: 450, made: true, three: true },
    { x: 0, y: 0, made: false, three: false },
    { x: 690, y: 0, made: false, three: true },
    { x: 900, y: 100, made: false, three: true },
    { x: -800, y: 100, made: false, three: true },
    { x: 0, y: -200, made: false, three: false },
    { x: 30, y: 1200, made: false, three: true },
  ],
  unplaced: [],
  situations: [
    { situation: "half_court", baskets: 48, points: 97 },
    { situation: "fast_break", baskets: 8, points: 16 },
    { situation: "second_chance", baskets: 10, points: 20 },
    { situation: "off_turnover", baskets: 10, points: 21 },
  ],
  // The shot map does not read the zones block (the Shot choice card does).
  zones: { total_shots: 0, placed_shots: 0, points_per_shot: null, by_zone: [] },
};

const image = (file: string | null) => (file === null ? null : `/${file}`);
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

function card(file: ShotsFile = FILE) {
  const { container } = render(<FoldPage kind="player">{<PlayerShotMap lock={lockFor("shot-map", "/player/moses-wright/")} season="2026-27" data={shotMapProps(file, "2026-27")} /> as ReactNode}</FoldPage>);
  const section = container.querySelector("section")!;
  const marks = () =>
    [...section.querySelectorAll("svg.court circle.made, svg.court circle.miss")].map((c) => [
      c.getAttribute("class"),
      Number(c.getAttribute("cx")),
      Number(c.getAttribute("cy")),
      Number(c.getAttribute("r")),
    ]);
  const button = (name: string) => [...section.querySelectorAll(".seg button")].find((b) => b.textContent === name) as HTMLButtonElement;
  const summary = () => section.querySelector(".shot-sum")!.textContent;
  const rows = () => [...section.querySelectorAll("table tbody tr")].map((tr) => [...tr.children].map((td) => td.textContent));
  return { section, marks, button, summary, rows };
}

describe("the Shot map card: the court", () => {
  it("draws the mock-up's half court at full card width in its drawing space", () => {
    const { section } = card();
    const svg = section.querySelector("svg.court")!;
    expect(svg.getAttribute("viewBox")).toBe("-2 -2.5 104 81");
    expect(svg.getAttribute("width")).toBeNull();
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.querySelectorAll("rect.floor")).toHaveLength(1);
    expect(svg.querySelectorAll("rect.plank")).toHaveLength(5);
    expect(svg.querySelectorAll("rect.paint")).toHaveLength(1);
    const mockup = readFileSync(path.resolve("..", "design", "mockup", "player.html"), "utf8");
    const court = mockup.slice(mockup.indexOf('<svg class="court"'), mockup.indexOf('<g id="shots">'));
    const lines = [...court.matchAll(/<(path|rect|circle) class="ln" ([^/]*)\/>/g)].map((m) => `${m[1]} ${m[2].trim()}`);
    const drawn = [...svg.querySelectorAll(".ln")].map(
      (el) => `${el.tagName} ${[...el.attributes].filter((a) => a.name !== "class").map((a) => `${a.name}="${a.value}"`).join(" ")}`,
    );
    expect(lines).toHaveLength(7);
    expect(drawn).toEqual(lines);
  });

  it("places each shot at 50 + x / 15 across and 10.5 + y / 15 down, makes filled, misses ringed, threes larger", () => {
    const [two, three, miss, missedThree] = card().marks();
    expect(two).toEqual(["made", 60, 30.5, 1.2]);
    expect(three).toEqual(["made", 10, 40.5, 1.7]);
    expect(miss).toEqual(["miss", 50, 10.5, 1.2]);
    expect(missedThree).toEqual(["miss", 96, 10.5, 1.7]);
  });

  it("puts a shot beyond the drawn court on its nearest edge", () => {
    const edges = card().marks().slice(4);
    expect(edges).toEqual([
      ["miss", 100, 17.17, 1.7],
      ["miss", 0, 17.17, 1.7],
      ["miss", 50, 0, 1.2],
      ["miss", 52, 78.5, 1.7],
    ]);
  });
});

describe("the Shot map card: filters and summary line", () => {
  it("has five buttons with All pressed at first, showing every shot and its summary", () => {
    const { section, button, marks, summary } = card();
    expect([...section.querySelectorAll(".seg button")].map((b) => b.textContent)).toEqual(["All", "Makes", "Misses", "Twos", "Threes"]);
    expect(section.querySelector(".seg")!.getAttribute("aria-label")).toBe("Filter shots");
    expect(button("All").getAttribute("aria-pressed")).toBe("true");
    expect(marks()).toHaveLength(8);
    expect(summary()).toBe("8 shots · 2 made · 25% · 5 points");
  });

  it("shows only the shots that pass the pressed filter, and the summary follows", () => {
    const { button, marks, summary } = card();
    const cases: [string, string, number][] = [
      ["Makes", "2 shots · 2 made · 100% · 5 points", 2],
      ["Misses", "6 shots · 0 made · 0% · 0 points", 6],
      ["Twos", "3 shots · 1 made · 33% · 2 points", 3],
      ["Threes", "5 shots · 1 made · 20% · 3 points", 5],
      ["All", "8 shots · 2 made · 25% · 5 points", 8],
    ];
    for (const [name, line, count] of cases) {
      fireEvent.click(button(name));
      expect(button(name).getAttribute("aria-pressed")).toBe("true");
      expect([...button(name).parentElement!.children].filter((b) => b.getAttribute("aria-pressed") === "true")).toHaveLength(1);
      expect(marks()).toHaveLength(count);
      expect(summary()).toBe(line);
    }
    fireEvent.click(button("Threes"));
    expect(marks().every(([, , , r]) => r === 1.7)).toBe(true);
  });

  it("reads 'No shots' when the filter leaves none", () => {
    const { button, marks, summary } = card({ ...FILE, shots: FILE.shots.filter((s) => !s.three) });
    fireEvent.click(button("Threes"));
    expect(marks()).toEqual([]);
    expect(summary()).toBe("No shots");
  });
});

describe("the Shot map card: under the court", () => {
  it("has the legend, the situation table in its order, and the note", () => {
    const { section, rows } = card();
    const legend = [...section.querySelectorAll(".legend > span")].map((s) => s.textContent);
    expect(legend).toEqual(["made", "missed", "bigger circle = three", "free throws not shown · court shown to just past the three-point line"]);
    expect([...section.querySelectorAll("table thead th")].map((th) => th.textContent)).toEqual(["Situation", "Baskets", "Points"]);
    expect(section.querySelector("table")!.hasAttribute("data-nosort")).toBe(true);
    expect(rows()).toEqual([
      ["Half court", "48", "97"],
      ["Fast break", "8", "16"],
      ["Second chance", "10", "20"],
      ["Off turnovers", "10", "21"],
    ]);
    expect(section.textContent).toContain(
      "One basket can count in two rows (a fast break after a steal, say), so the rows add up to more than his total. Free throws are left out.",
    );
  });

  it("keeps the situation table whatever the filter", () => {
    const { button, rows } = card();
    const before = rows();
    for (const name of ["Makes", "Misses", "Twos", "Threes"]) {
      fireEvent.click(button(name));
      expect(rows()).toEqual(before);
    }
  });

  it("says how many shots have no position, only when there are any", () => {
    expect(card(WITH_UNPLACED).section.textContent).toContain("3 without a position: counted above, not on the map.");
    expect(card().section.textContent).not.toContain("without a position");
  });
});

/** FILE with three shots the feed gives no court position: a made two, a missed two and a missed three. */
const WITH_UNPLACED: ShotsFile = {
  ...FILE,
  unplaced: [
    { made: true, three: false },
    { made: false, three: false },
    { made: false, three: true },
  ],
};

describe("the Shot map card: shots with no court position", () => {
  it("counts them in the summary under every filter but does not draw them", () => {
    // TJ Shorts' case: 187 shots in the box score, one missed two with no position. The headline
    // counts all of them, so his made % is the box score's.
    const { button, marks, summary } = card(WITH_UNPLACED);
    expect(marks()).toHaveLength(8);
    expect(summary()).toBe("11 shots · 3 made · 27% · 7 points");
    for (const [name, line] of [
      ["Makes", "3 shots · 3 made · 100% · 7 points"],
      ["Misses", "8 shots · 0 made · 0% · 0 points"],
      ["Twos", "5 shots · 2 made · 40% · 4 points"],
      ["Threes", "6 shots · 1 made · 17% · 3 points"],
    ] as const) {
      fireEvent.click(button(name));
      expect(summary()).toBe(line);
    }
  });

  it("counts them in the closed phone section's line", () => {
    fakeMedia({ width: 390 });
    const { section } = card(WITH_UNPLACED);
    expect(section.querySelector(".fold-tg .fold-sum")!.textContent).toBe("11 shots · 27% made");
  });
});

describe("the Shot map card: header and no shots", () => {
  it("is headed 'Shot map' with 'points by situation' and the season on the right", () => {
    const { section } = card();
    expect(section.querySelector(".ch .ct")!.textContent).toBe("Shot map points by situation Login");
    expect(section.querySelector(".ch .ct .r")!.textContent).toBe("points by situation");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("2026-27");
  });

  it("shows only its header and 'No shots recorded this season.' for a player with no shots", () => {
    const { section } = card({ ...FILE, shots: [], unplaced: [], situations: ZERO });
    expect(section.querySelector(".ch .ct")!.textContent).toBe("Shot map points by situation Login");
    expect(section.textContent).toContain("No shots recorded this season.");
    expect(section.querySelector(".seg")).toBeNull();
    expect(section.querySelector("svg.court")).toBeNull();
    expect(section.querySelector("table")).toBeNull();
  });

  it("keeps the court and table when he has made baskets but none with a court position", () => {
    const { section, summary } = card({ ...FILE, shots: [], unplaced: WITH_UNPLACED.unplaced.slice(0, 2) });
    expect(section.querySelector("svg.court")).not.toBeNull();
    expect(summary()).toBe("2 shots · 1 made · 50% · 2 points");
    expect(section.textContent).not.toContain("No shots recorded this season.");
  });
});

describe("the Shot map card on a phone", () => {
  it("is a collapsible section that starts closed with '<shots> shots · <percent>% made' whatever the filter", () => {
    fakeMedia({ width: 390 });
    const { section, button } = card();
    const toggle = section.querySelector(".fold-tg") as HTMLButtonElement;
    expect(section.getAttribute("data-fold-id")).toBe("pl-shotmap");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.querySelector(".fold-sum")!.textContent).toBe("8 shots · 25% made");
    toggle.click();
    fireEvent.click(button("Makes"));
    toggle.click();
    expect(toggle.querySelector(".fold-sum")!.textContent).toBe("8 shots · 25% made");
  });

  it("reads 'No shots recorded' while closed when he has no placed shot", () => {
    fakeMedia({ width: 390 });
    const { section } = card({ ...FILE, shots: [], unplaced: [], situations: ZERO });
    expect(section.querySelector(".fold-tg .fold-sum")!.textContent).toBe("No shots recorded");
  });

  it("remembers the visitor's choice on the player page", () => {
    fakeMedia({ width: 390 });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE, readPlayerMemberFiles(SAMPLE, "moses-wright"))!;
    const toggle = (c: HTMLElement) => c.querySelector('[data-fold-id="pl-shotmap"] .fold-tg') as HTMLButtonElement;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(first.container).getAttribute("aria-expanded")).toBe("false");
    expect(toggle(first.container).querySelector(".fold-sum")!.textContent).toBe(props.shotMap!.foldSummary);
    toggle(first.container).click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(again.container).getAttribute("aria-expanded")).toBe("true");
  });
});

describe("the Shot map card on the built player page", () => {
  it("sits left of the player statistics card at the start of their row, marked as a collapsible section that starts closed", async () => {
    const doc = await route("moses-wright");
    const map = doc.querySelector('[data-fold-id="pl-shotmap"]')!;
    expect(map.getAttribute("data-fold")).toBe("closed");
    const row = map.closest(".grid")!;
    expect([...row.children].map((slot) => slot.firstElementChild!.getAttribute("data-fold-id"))).toEqual(["pl-shotmap", "pl-stats", "pl-shotchoice"]);
    expect(map.textContent).toContain("Shot map");
    // Accounts are switched off: the built card draws his shots, with no lock.
    expect(map.querySelector(".locked")).toBeNull();
    expect(map.querySelector("svg.court")).not.toBeNull();
  });

  it("draws the sample player's own shots from member/shots/<slug>.json when handed it", () => {
    const file = JSON.parse(readFileSync(path.join(SAMPLE, "member", "shots", "moses-wright.json"), "utf8")) as ShotsFile;
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE, readPlayerMemberFiles(SAMPLE, "moses-wright"))!;
    expect(file.shots.length).toBeGreaterThan(0);
    expect(props.shotMap).toEqual(shotMapProps(file, sampleData().meta.season_label));
  });
});
