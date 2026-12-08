import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerMinutes from "@/components/PlayerMinutes";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import PlayerShooting from "@/components/PlayerShooting";
import PlayerSplits from "@/components/PlayerSplits";
import {
  consistencyCardProps,
  minutesCardProps,
  shootingCardProps,
  splitsCardProps,
  type ConsistencyBlock,
  type MinutesTrendBlock,
  type ShootingBlock,
  type SplitsBlock,
} from "@/lib/player-cards";
import { playerPageProps, readPlayerFile } from "@/lib/player-page";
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

const MINUTES: MinutesTrendBlock = { last5: 25.04, season: 23.52, started_pct: 100, plus_minus: -6.43, trend: 25.04 - 23.52 };
const SHOOTING: ShootingBlock = {
  points_per_shot: 1.2149,
  two_pct: 67.04,
  three_pct: 7.142,
  ft_pct: 76.36,
  true_shooting_pct: 64.81,
  effective_fg_pct: 60.37,
};
const SPLITS: SplitsBlock = {
  home: { games: 8, pir: 14.625, points: 10.875, fantasy_points: 15.4875 },
  away: { games: 6, pir: 19.1666, points: 16.6666, fantasy_points: 20.8571 },
  wins: { games: 4, pir: 26, points: 18, fantasy_points: 28.6 },
  losses: { games: 10, pir: 12.8, points: 11.5, fantasy_points: 12.8 },
  starter: { games: 12, pir: 17.96, points: 14.04, fantasy_points: 18.81 },
  bench: { games: 2, pir: 6.5, points: 4, fantasy_points: 7.15 },
  top_half: { games: 9, pir: 13.3333, points: 11.2222, fantasy_points: 13.9222 },
  bottom_half: { games: 5, pir: 22.8333, points: 17.5, fantasy_points: 24.1 },
};
/** The sample standings: 20 clubs, after round 15. */
const STANDINGS = sampleData().standings;
const NO_TABLE = { ...STANDINGS, after_round: null };
const NO_MINUTES: MinutesTrendBlock = { last5: null, season: null, started_pct: null, plus_minus: null, trend: null };
const NO_CONSISTENCY: ConsistencyBlock = { captain_score: null, min_pir: null, max_pir: null, spread: null, above_average_pct: null };
const NO_SHOOTING: ShootingBlock = {
  points_per_shot: null,
  two_pct: null,
  three_pct: null,
  ft_pct: null,
  true_shooting_pct: null,
  effective_fg_pct: null,
};
const EMPTY_SPLIT = { games: 0, pir: null, points: null, fantasy_points: null };
const NO_SPLITS: SplitsBlock = {
  home: EMPTY_SPLIT,
  away: EMPTY_SPLIT,
  wins: EMPTY_SPLIT,
  losses: EMPTY_SPLIT,
  starter: EMPTY_SPLIT,
  bench: EMPTY_SPLIT,
  top_half: EMPTY_SPLIT,
  bottom_half: EMPTY_SPLIT,
};

const image = (file: string | null) => (file === null ? null : `/${file}`);
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

function card(node: ReactNode) {
  const { container } = render(<FoldPage kind="player">{node}</FoldPage>);
  const section = container.querySelector("section")!;
  const tiles = () => [...section.querySelectorAll(".tiles > .tile")].map((t) => `${t.querySelector("span")!.textContent}=${t.querySelector("b")!.textContent}`);
  return { section, tiles };
}

const tileValues = (tiles: { label: string; value: string }[]) => tiles.map((t) => `${t.label}=${t.value}`);

/** A sample player with no game played, and Moses Wright, who has played at least 5. */
function samplePlayers() {
  const data = sampleData();
  const played = new Set(data.allPlayers.players.map((r) => r.code));
  const idle = data.players.find((p) => !played.has(p.code))!;
  return { idle, active: data.players.find((p) => p.slug === "moses-wright")! };
}

describe("the Minutes card", () => {
  it("is headed Minutes, not a second Role card, and shows its four tiles with the stated rounding", () => {
    const { section, tiles } = card(<PlayerMinutes {...minutesCardProps(MINUTES)} />);
    expect(section.querySelector("h2")!.textContent).toBe("Minutes");
    expect(tiles()).toEqual(["Min · last 5=25.0", "Min · season=23.5", "Games started=100%", "+/− per game=−6.4"]);
    expect(section.querySelector(".tile b.neg")!.textContent).toBe("−6.4");
  });

  it("colours plus-minus by its rounded value: green with + above 0, plain 0.0 at 0, a dash when no game has one", () => {
    const pm = (plus_minus: number | null) => minutesCardProps({ ...MINUTES, plus_minus }).tiles[3];
    expect(pm(2.25)).toEqual({ label: "+/− per game", value: "+2.3", tone: "pos" });
    expect(pm(-0.04)).toEqual({ label: "+/− per game", value: "0.0" });
    expect(pm(0.04)).toEqual({ label: "+/− per game", value: "0.0" });
    expect(pm(null)).toEqual({ label: "+/− per game", value: "—" });
    const { section } = card(<PlayerMinutes {...minutesCardProps({ ...MINUTES, plus_minus: 2.25 })} />);
    expect(section.querySelector(".tile b.pos-t")!.textContent).toBe("+2.3");
  });

  it("rounds games started to a whole percent", () => {
    expect(minutesCardProps({ ...MINUTES, started_pct: 100 * 5 / 7 }).tiles[2].value).toBe("71%");
  });

  it("shows the trend chip, green above 0, red below 0 and plain at 0.0, by its rounded value", () => {
    const chip = (trend: number) => {
      const { section } = card(<PlayerMinutes {...minutesCardProps({ ...MINUTES, trend })} />);
      const el = section.querySelector(".ch .cs")!;
      return [el.textContent, el.className];
    };
    expect(chip(1.52)).toEqual(["● +1.5 min vs season", "cs up-t"]);
    expect(chip(-0.96)).toEqual(["● −1.0 min vs season", "cs dn-t"]);
    expect(chip(0.03)).toEqual(["● 0.0 min vs season", "cs"]);
  });

  it("has dashes and no chip for a player with no game played", () => {
    const { section, tiles } = card(<PlayerMinutes {...minutesCardProps(NO_MINUTES)} />);
    expect(tiles()).toEqual(["Min · last 5=—", "Min · season=—", "Games started=—", "+/− per game=—"]);
    expect(section.querySelector(".ch .cs")).toBeNull();
  });

  it("has the mock-up's summary line for a phone", () => {
    expect(minutesCardProps(MINUTES).summary).toBe("25.0 min over the last 5 · up 1.5");
    expect(minutesCardProps({ ...MINUTES, trend: -2.04 }).summary).toBe("25.0 min over the last 5 · down 2.0");
    expect(minutesCardProps({ ...MINUTES, trend: 0.04 }).summary).toBe("25.0 min over the last 5 · no change");
    expect(minutesCardProps(NO_MINUTES).summary).toBe("No games played this season");
  });
});

describe("the Consistency card", () => {
  it("shows dashes for everything with no game played", () => {
    expect(tileValues(consistencyCardProps(NO_CONSISTENCY).tiles)).toEqual(["Min PIR=—", "Max PIR=—", "Spread=—", "Above average=—"]);
  });
});

describe("the Shooting percentages card", () => {
  it("is headed as the mock-up and shows six tiles, two decimals for points per shot and one for the rest", () => {
    const { section, tiles } = card(<PlayerShooting {...shootingCardProps(SHOOTING, 15)} />);
    expect(section.querySelector("h2")!.textContent).toBe("Shooting percentages");
    expect(tiles()).toEqual(["Points per shot=1.21", "2P%=67.0", "3P%=7.1", "FT%=76.4", "TS%=64.8", "eFG%=60.4"]);
  });

  it("shows a dash for a shot never tried, as the export gives no percentage for it, and dashes with no game", () => {
    const noThree = shootingCardProps({ ...SHOOTING, three_pct: null }, 15);
    expect(tileValues(noThree.tiles).filter((t) => t.startsWith("Points") || t.startsWith("3P"))).toEqual(["Points per shot=1.21", "3P%=—"]);
    expect(shootingCardProps(NO_SHOOTING, 0).tiles.map((t) => t.value)).toEqual(Array(6).fill("—"));
  });

  it("has the summary line for a phone", () => {
    expect(shootingCardProps(SHOOTING, 15).summary).toBe("TS% 64.8 · 1.21 points per shot");
    expect(shootingCardProps(NO_SHOOTING, 0).summary).toBe("No games played this season");
    // He played (4 seconds) and never shot: no percentages, and no claim that he has not played.
    expect(shootingCardProps(NO_SHOOTING, 1).summary).toBe("No shot tried this season");
  });
});

describe("the Splits card", () => {
  const cells = (section: Element) =>
    [...section.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].map((td) => td.textContent));

  it("is headed as the mock-up and shows the eight rows in order with PIR in the chip and an FPT column", () => {
    const { section } = card(<PlayerSplits {...splitsCardProps(SPLITS, STANDINGS)} />);
    expect(section.querySelector("h2")!.textContent).toBe("Splits home/away · wins/losses");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("PIR · PTS");
    const headers = [...section.querySelectorAll("thead tr")];
    expect(headers.map((r) => [...r.querySelectorAll("th")].map((h) => h.textContent))).toEqual([
      ["Split", "Games", "PIR", "PTS", "FPT"],
      ["Split", "Games", "PIR", "PTS", "FPT"],
    ]);
    // The second header row only heads the right half on a wide screen: hidden from screen readers.
    expect(headers[0]!.getAttribute("aria-hidden")).toBeNull();
    expect(headers[1]!.className).toBe("dup");
    expect(headers[1]!.getAttribute("aria-hidden")).toBe("true");
    expect(cells(section)).toEqual([
      ["Home", "8", "14.6", "10.9", "15.5"],
      ["Away", "6", "19.2", "16.7", "20.9"],
      ["In wins", "4", "26.0", "18.0", "28.6"],
      ["In losses", "10", "12.8", "11.5", "12.8"],
      ["As starter", "12", "18.0", "14.0", "18.8"],
      ["Off the bench small sample", "2", "6.5", "4.0", "7.2"],
      ["Vs top half", "9", "13.3", "11.2", "13.9"],
      ["Vs bottom half", "5", "22.8", "17.5", "24.1"],
    ]);
    expect(section.querySelector("tbody tr td:nth-child(3) .pirchip")!.textContent).toBe("14.6");
    expect(section.querySelector("table")!.className).toBe("dt plain");
  });

  it("names the standings the halves use in one line under the table", () => {
    const { section } = card(<PlayerSplits {...splitsCardProps(SPLITS, STANDINGS)} />);
    const line = section.querySelector(".tw + p.foot")!;
    expect(line.textContent).toBe("Top half: places 1–10 after round 15.");
    const odd = { ...STANDINGS, after_round: 3, tables: { ...STANDINGS.tables, all: STANDINGS.tables.all.slice(0, 7) } };
    expect(splitsCardProps(SPLITS, odd).standings).toBe("Top half: places 1–3 after round 3.");
  });

  it("marks a row of 1 or 2 games with a small sample note, and no row of 0 or 3 games", () => {
    const one = { games: 1, pir: 9, points: 7, fantasy_points: 9.9 };
    const three = { games: 3, pir: 9, points: 7, fantasy_points: 9.9 };
    const { section } = card(<PlayerSplits {...splitsCardProps({ ...SPLITS, wins: one, losses: three, top_half: EMPTY_SPLIT }, STANDINGS)} />);
    const notes = [...section.querySelectorAll("tbody tr")].map((r) => r.querySelector("td:first-child .tag-small")?.textContent ?? null);
    expect(notes).toEqual([null, null, "small sample", null, null, "small sample", null, null]);
  });

  it("lets a label wrap and puts the small sample note under it, so the five columns fit the card", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    expect(css).toContain("#splits-tabletd:first-child{white-space:normal}");
    expect(css).toContain("#splits-tabletd:first-child.tag-small{display:block;width:fit-content;margin-top:3px;white-space:normal;font-size:var(--fs-label);line-height:1.45;padding:03px;letter-spacing:0;border-radius:5px}");
  });

  it("shows 0 and dashes for a split with no games, and does not sort", () => {
    const { section } = card(<PlayerSplits {...splitsCardProps({ ...SPLITS, wins: EMPTY_SPLIT }, STANDINGS)} />);
    expect(cells(section)[2]).toEqual(["In wins", "0", "—", "—", "—"]);
    expect(section.querySelector("th[aria-sort]")).toBeNull();
    (section.querySelector("thead th:nth-child(3)") as HTMLElement).click();
    expect(section.querySelector("tbody tr td")!.textContent).toBe("Home");
  });

  it("leaves out the half rows and the standings line when no game has been played", () => {
    const { section } = card(<PlayerSplits {...splitsCardProps(NO_SPLITS, NO_TABLE)} />);
    expect(cells(section).map((r) => r[0])).toEqual(["Home", "Away", "In wins", "In losses", "As starter", "Off the bench"]);
    expect(section.querySelector("p.foot")).toBeNull();
  });

  it("has the summary line: home and away, the higher PIR first, a split with no games left out", () => {
    expect(splitsCardProps(SPLITS, STANDINGS).summary).toBe("Away 19.2 PIR · home 14.6");
    expect(splitsCardProps({ ...SPLITS, away: { games: 6, pir: 9, points: 5, fantasy_points: 9 } }, STANDINGS).summary).toBe(
      "Home 14.6 PIR · away 9.0",
    );
    expect(splitsCardProps({ ...SPLITS, home: EMPTY_SPLIT }, STANDINGS).summary).toBe("Away 19.2 PIR");
    expect(splitsCardProps(NO_SPLITS, STANDINGS).summary).toBe("No games played this season");
  });
});

describe("the four cards on the player page", () => {
  it("sit in row 3, each 3 wide, in the stated order, closed in the built HTML", async () => {
    const doc = await route("moses-wright");
    const ids = ["pl-minutes", "pl-consistency", "pl-shooting", "pl-splits"];
    const cards = ids.map((id) => doc.querySelector(`[data-fold-id="${id}"]`)!);
    expect(cards.map((c) => c.getAttribute("data-fold"))).toEqual(["closed", "closed", "closed", "closed"]);
    const row = cards[0].closest(".grid")!;
    expect([...row.children].map((slot) => slot.firstElementChild!.getAttribute("data-fold-id"))).toEqual(ids);
    expect([...row.children].map((slot) => slot.className)).toEqual(Array(4).fill("slot s3"));
    const rows = [...doc.querySelectorAll("main .grid.eq")];
    const fpts = doc.querySelector('[data-fold-id="pl-fpts"]')!.closest(".grid")!;
    expect(rows.indexOf(row)).toBe(rows.indexOf(fpts) + 1);
  });

  it("show the labels in the built HTML of a player with 5 games or more", async () => {
    const file = readPlayerFile("moses-wright", SAMPLE);
    expect(file.consistency.spread).not.toBeNull();
    const text = (await route("moses-wright")).body.textContent!;
    for (const label of ["Above average", "Games started", "Points per shot", "eFG%", "In losses", "Vs bottom half"]) expect(text).toContain(label);
  });

  it("show dashes, 0 games and no pill or chip for a player with no game played", async () => {
    const { idle } = samplePlayers();
    const doc = await route(idle.slug);
    const section = (id: string) => doc.querySelector(`[data-fold-id="${id}"]`)!;
    for (const id of ["pl-minutes", "pl-consistency", "pl-shooting"]) {
      expect([...section(id).querySelectorAll(".tile b")].every((b) => b.textContent === "—")).toBe(true);
    }
    expect(section("pl-minutes").querySelector(".ch .cs")).toBeNull();
    expect(section("pl-consistency").querySelector(".ch .tag")).toBeNull();
    const rows = [...section("pl-splits").querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].slice(1).map((td) => td.textContent));
    expect(rows).toEqual(Array(8).fill(["0", "—", "—", "—"]));
    expect(section("pl-splits").querySelector("p.foot")!.textContent).toBe("Top half: places 1–10 after round 15.");
  });

  it("start closed on a phone, each with its summary line from the live data, and remember the visitor's choice", () => {
    fakeMedia({ width: 390 });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE)!;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    const toggle = (c: HTMLElement, id: string) => c.querySelector(`[data-fold-id="${id}"] .fold-tg`) as HTMLButtonElement;
    const ids = ["pl-minutes", "pl-consistency", "pl-shooting", "pl-splits"];
    expect(ids.map((id) => toggle(first.container, id).getAttribute("aria-expanded"))).toEqual(Array(4).fill("false"));
    const sum = (id: string) => toggle(first.container, id).querySelector(".fold-sum")!.textContent;
    expect(sum("pl-minutes")).toBe(props.minutes.summary);
    expect(sum("pl-minutes")).toMatch(/^\d+\.\d min over the last 5 · (up \d+\.\d|down \d+\.\d|no change)$/);
    expect(sum("pl-consistency")).toMatch(/^Spread ±\d+\.\d · \d+% above average$/);
    expect(sum("pl-shooting")).toMatch(/^TS% \d+\.\d · \d\.\d\d points per shot$/);
    expect(sum("pl-splits")).toMatch(/^(Home|Away) -?\d+\.\d PIR · (home|away) -?\d+\.\d$/);
    toggle(first.container, "pl-splits").click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(again.container, "pl-splits").getAttribute("aria-expanded")).toBe("true");
  });

  it("stack full width on a phone with their tiles kept in two columns", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    expect(css).toContain(".tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}");
    expect(css).toContain(".tile.wide{grid-column:1/-1}");
    // The 720px rule that widens every 3-wide card is checked with the slot table in player-layout.test.tsx.
    expect(css).toContain(".s3,.s4,.s5,.s6{grid-column:span12}");
  });
});
