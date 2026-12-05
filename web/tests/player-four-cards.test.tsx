import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerConsistency from "@/components/PlayerConsistency";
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
const CONSISTENCY: ConsistencyBlock = { captain_score: 11.96, min_pir: -2, max_pir: 36, spread: 10.7, above_average_pct: 42.857 };
const SHOOTING: ShootingBlock = {
  points_per_shot: 1.2149,
  two_pct: 67.04,
  three_pct: 7.142,
  ft_pct: 76.36,
  true_shooting_pct: 64.81,
  effective_fg_pct: 60.37,
};
const SPLITS: SplitsBlock = {
  home: { games: 8, pir: 14.625, points: 10.875 },
  away: { games: 6, pir: 19.1666, points: 16.6666 },
  wins: { games: 4, pir: 26, points: 18 },
  losses: { games: 10, pir: 12.8, points: 11.5 },
};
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
const EMPTY_SPLIT = { games: 0, pir: null, points: null };
const NO_SPLITS: SplitsBlock = { home: EMPTY_SPLIT, away: EMPTY_SPLIT, wins: EMPTY_SPLIT, losses: EMPTY_SPLIT };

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

describe("the Role minutes trend card", () => {
  it("is headed as the mock-up and shows its four tiles with the stated rounding", () => {
    const { section, tiles } = card(<PlayerMinutes {...minutesCardProps(MINUTES)} />);
    expect(section.querySelector("h2")!.textContent).toBe("Role minutes trend");
    expect(tiles()).toEqual(["Min · last 5=25.0", "Min · season=23.5", "Games started=100%", "+/- per game=−6.4"]);
    expect(section.querySelector(".tile b.neg")!.textContent).toBe("−6.4");
  });

  it("colours plus-minus by its rounded value: green with + above 0, plain 0.0 at 0, a dash when no game has one", () => {
    const pm = (plus_minus: number | null) => minutesCardProps({ ...MINUTES, plus_minus }).tiles[3];
    expect(pm(2.25)).toEqual({ label: "+/- per game", value: "+2.3", tone: "pos" });
    expect(pm(-0.04)).toEqual({ label: "+/- per game", value: "0.0" });
    expect(pm(0.04)).toEqual({ label: "+/- per game", value: "0.0" });
    expect(pm(null)).toEqual({ label: "+/- per game", value: "—" });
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
    expect(chip(1.52)).toEqual(["● +1.5", "cs up-t"]);
    expect(chip(-0.96)).toEqual(["● −1.0", "cs dn-t"]);
    expect(chip(0.03)).toEqual(["● 0.0", "cs"]);
  });

  it("has dashes and no chip for a player with no game played", () => {
    const { section, tiles } = card(<PlayerMinutes {...minutesCardProps(NO_MINUTES)} />);
    expect(tiles()).toEqual(["Min · last 5=—", "Min · season=—", "Games started=—", "+/- per game=—"]);
    expect(section.querySelector(".ch .cs")).toBeNull();
  });

  it("has the mock-up's summary line for a phone", () => {
    expect(minutesCardProps(MINUTES).summary).toBe("25.0 min over the last 5 · up 1.5");
    expect(minutesCardProps({ ...MINUTES, trend: -2.04 }).summary).toBe("25.0 min over the last 5 · down 2.0");
    expect(minutesCardProps({ ...MINUTES, trend: 0.04 }).summary).toBe("25.0 min over the last 5 · no change");
    expect(minutesCardProps(NO_MINUTES).summary).toBe("No games played this season");
  });
});

describe("the Consistency captain card", () => {
  it("is headed as the mock-up with the tag pill, five tiles (the last full width) and the note line", () => {
    const { section, tiles } = card(<PlayerConsistency {...consistencyCardProps(CONSISTENCY, "safe")} />);
    expect(section.querySelector("h2")!.textContent).toBe("Consistency captain");
    const pill = section.querySelector(".ch .tag")!;
    expect([pill.textContent, pill.className]).toEqual(["SAFE", "tag tag-safe"]);
    expect(tiles()).toEqual(["Captain score=12.0", "Min PIR=-2", "Max PIR=36", "Spread=±10.7", "Above average=43%"]);
    expect(section.querySelector(".tile.wide span")!.textContent).toBe("Above average");
    expect(section.querySelector("p.foot")!.textContent).toBe("Captain score is our own: average fantasy points minus half the spread.");
  });

  it("shows BAL and BOOM pills in their colours and no pill without an all-players row", () => {
    const pill = (tag: "bal" | "boom" | null) => card(<PlayerConsistency {...consistencyCardProps(CONSISTENCY, tag)} />).section.querySelector(".ch .tag");
    expect([pill("bal")!.textContent, pill("bal")!.className]).toEqual(["BAL", "tag tag-bal"]);
    expect([pill("boom")!.textContent, pill("boom")!.className]).toEqual(["BOOM", "tag tag-boom"]);
    expect(pill(null)).toBeNull();
  });

  it("shows dashes for what needs 5 games, and for everything with no game played", () => {
    const few = consistencyCardProps({ ...NO_CONSISTENCY, min_pir: 3, max_pir: 12 }, "bal");
    expect(tileValues(few.tiles)).toEqual(["Captain score=—", "Min PIR=3", "Max PIR=12", "Spread=—", "Above average=—"]);
    expect(tileValues(consistencyCardProps(NO_CONSISTENCY, null).tiles)).toEqual([
      "Captain score=—",
      "Min PIR=—",
      "Max PIR=—",
      "Spread=—",
      "Above average=—",
    ]);
  });

  it("has the summary line: tag in words and captain score, the part that exists, or no games", () => {
    expect(consistencyCardProps(CONSISTENCY, "safe").summary).toBe("Safe · captain score 12.0");
    expect(consistencyCardProps(CONSISTENCY, "bal").summary).toBe("Balanced · captain score 12.0");
    expect(consistencyCardProps(CONSISTENCY, "boom").summary).toBe("Boom · captain score 12.0");
    expect(consistencyCardProps({ ...CONSISTENCY, captain_score: null }, "bal").summary).toBe("Balanced");
    expect(consistencyCardProps(CONSISTENCY, null).summary).toBe("Captain score 12.0");
    expect(consistencyCardProps(NO_CONSISTENCY, null).summary).toBe("No games played this season");
  });
});

describe("the Shooting percentages card", () => {
  it("is headed as the mock-up and shows six tiles, two decimals for points per shot and one for the rest", () => {
    const { section, tiles } = card(<PlayerShooting {...shootingCardProps(SHOOTING)} />);
    expect(section.querySelector("h2")!.textContent).toBe("Shooting percentages");
    expect(tiles()).toEqual(["Points per shot=1.21", "2P%=67.0", "3P%=7.1", "FT%=76.4", "TS%=64.8", "eFG%=60.4"]);
  });

  it("shows 0.0 (0.00 for points per shot) where the export gave 0 for a zero divisor, and dashes with no game", () => {
    const zero = shootingCardProps({ ...SHOOTING, points_per_shot: 0, three_pct: 0 });
    expect(tileValues(zero.tiles).filter((t) => t.startsWith("Points") || t.startsWith("3P"))).toEqual(["Points per shot=0.00", "3P%=0.0"]);
    expect(shootingCardProps(NO_SHOOTING).tiles.map((t) => t.value)).toEqual(Array(6).fill("—"));
  });

  it("has the summary line for a phone", () => {
    expect(shootingCardProps(SHOOTING).summary).toBe("TS% 64.8 · 1.21 points per shot");
    expect(shootingCardProps(NO_SHOOTING).summary).toBe("No games played this season");
  });
});

describe("the Splits card", () => {
  it("is headed as the mock-up and shows the four rows in order with PIR in the chip", () => {
    const { section } = card(<PlayerSplits {...splitsCardProps(SPLITS)} />);
    expect(section.querySelector("h2")!.textContent).toBe("Splits home/away · wins/losses");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("PIR · PTS");
    expect([...section.querySelectorAll("thead th")].map((h) => h.textContent)).toEqual(["Split", "Games", "PIR", "PTS"]);
    const rows = [...section.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].map((td) => td.textContent));
    expect(rows).toEqual([
      ["Home", "8", "14.6", "10.9"],
      ["Away", "6", "19.2", "16.7"],
      ["In wins", "4", "26.0", "18.0"],
      ["In losses", "10", "12.8", "11.5"],
    ]);
    expect(section.querySelector("tbody tr td:nth-child(3) .pirchip")!.textContent).toBe("14.6");
    expect(section.querySelector("table")!.className).toBe("dt plain");
  });

  it("shows 0 and dashes for a split with no games, and does not sort", () => {
    const { section } = card(<PlayerSplits {...splitsCardProps({ ...SPLITS, wins: EMPTY_SPLIT })} />);
    const wins = [...section.querySelectorAll("tbody tr")][2];
    expect([...wins.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["In wins", "0", "—", "—"]);
    expect(section.querySelector("th[aria-sort]")).toBeNull();
    (section.querySelector("thead th:nth-child(3)") as HTMLElement).click();
    expect(section.querySelector("tbody tr td")!.textContent).toBe("Home");
  });

  it("has the summary line: home and away, the higher PIR first, a split with no games left out", () => {
    expect(splitsCardProps(SPLITS).summary).toBe("Away 19.2 PIR · home 14.6");
    expect(splitsCardProps({ ...SPLITS, away: { games: 6, pir: 9, points: 5 } }).summary).toBe("Home 14.6 PIR · away 9.0");
    expect(splitsCardProps({ ...SPLITS, home: EMPTY_SPLIT }).summary).toBe("Away 19.2 PIR");
    expect(splitsCardProps(NO_SPLITS).summary).toBe("No games played this season");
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

  it("show the labels and the note line in the built HTML of a player with 5 games or more", async () => {
    const file = readPlayerFile("moses-wright", SAMPLE);
    expect(file.consistency.captain_score).not.toBeNull();
    const text = (await route("moses-wright")).body.textContent!;
    for (const label of ["Captain score", "Games started", "Points per shot", "eFG%", "In losses"]) expect(text).toContain(label);
    expect(text).toContain("Captain score is our own: average fantasy points minus half the spread.");
  });

  it("take the consistency tag from his all-players row", () => {
    const { active } = samplePlayers();
    const data = sampleData();
    const tag = data.allPlayers.players.find((r) => r.code === active.code)!.consistency;
    const props = playerPageProps(data, active.slug, image, SAMPLE)!;
    expect(props.consistency.tag!.text).toBe(tag.toUpperCase());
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
    expect(rows).toEqual(Array(4).fill(["0", "—", "—"]));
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
    expect(sum("pl-consistency")).toMatch(/^(Safe|Balanced|Boom) · captain score -?\d+\.\d$/);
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
