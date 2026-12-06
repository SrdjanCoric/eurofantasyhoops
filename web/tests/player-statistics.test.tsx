import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import PlayerStatistics from "@/components/PlayerStatistics";
import { playerPageProps, readPlayerFile } from "@/lib/player-page";
import { statsCardProps, type StatPercentilesBlock } from "@/lib/player-percentiles";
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

const PER_GAME = [
  { label: "PIR", value: "16.6" },
  { label: "PTS", value: "13.4" },
  { label: "REB", value: "5.9" },
  { label: "AST", value: "1.1" },
  { label: "MIN", value: "23.5" },
  { label: "GP", value: "14" },
];
const NO_GAME_PER_GAME = PER_GAME.map((t) => ({ ...t, value: "—" }));

const entry = (value: number | null, percentile: number | null, grade: StatPercentilesBlock["points"]["grade"] = null) => ({
  value,
  percentile,
  grade,
});
/** The mock-up's rows. */
const BLOCK: StatPercentilesBlock = {
  points: entry(13.4333, 95, "league_best"),
  threes_made: entry(0.0714, 9, "weak"),
  free_throws_made: entry(3.0, 95, "league_best"),
  three_pct: entry(7.1428, 9, "weak"),
  rebounds: entry(5.9285, 95, "league_best"),
  off_rebounds: entry(2.2857, 95, "league_best"),
  def_rebounds: entry(3.6428, 92, "league_best"),
  assists: entry(1.0714, 45, "average"),
  assists_per_turnover: entry(0.4, 12, "weak"),
  steals: entry(0.9285, 92, "league_best"),
  blocks: entry(0.6428, 93, "league_best"),
  pir: entry(16.5714, 95, "league_best"),
  true_shooting_pct: entry(64.81, 75, "very_good"),
  effective_fg_pct: entry(60.37, 72, "very_good"),
  plus_minus: entry(-6.43, 14, "weak"),
};
const NO_GAME = Object.fromEntries(Object.keys(BLOCK).map((k) => [k, entry(null, null)])) as StatPercentilesBlock;

const image = (file: string | null) => (file === null ? null : `/${file}`);
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

function card(node: ReactNode) {
  const { container } = render(<FoldPage kind="player">{node}</FoldPage>);
  const section = container.querySelector("section")!;
  const visible = () => [...section.querySelectorAll(".prow")].filter((r) => !r.closest("[hidden]"));
  const rows = () =>
    visible().map((r) => {
      const fill = r.querySelector(".track i") as HTMLElement | null;
      return [r.firstChild!.textContent, fill?.style.width ?? "", r.querySelector("b")!.textContent, r.querySelector(".tag")!.textContent, r.className];
    });
  const button = (name: string) => [...section.querySelectorAll(".seg button")].find((b) => b.textContent === name) as HTMLButtonElement;
  return { section, rows, visible, button };
}

const props = (block: StatPercentilesBlock = BLOCK, position: "Guard" | "Forward" | "Center" | null = "Forward") =>
  statsCardProps(block, PER_GAME, position, 14);

describe("the Player statistics card", () => {
  it("is headed as the mock-up with the season averages caption and the Per game band of six tiles", () => {
    const { section } = card(<PlayerStatistics {...props()} />);
    expect(section.getAttribute("data-fold-id")).toBe("pl-stats");
    expect(section.querySelector("h2")!.textContent).toBe("Player statistics");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("season averages");
    const band = section.querySelector(".hero.perf")!;
    expect(band.querySelector("h3")!.textContent).toBe("Per game");
    expect([...band.querySelectorAll(".fact")].map((f) => `${f.querySelector("span")!.textContent}=${f.querySelector("b")!.textContent}`)).toEqual(
      PER_GAME.map((t) => `${t.label}=${t.value}`),
    );
  });

  it("has five buttons with Attack pressed at first, and shows only the Attack rows", () => {
    const { section, rows } = card(<PlayerStatistics {...props()} />);
    const seg = section.querySelector(".seg")!;
    expect(seg.getAttribute("role")).toBe("group");
    expect([...seg.querySelectorAll("button")].map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["Attack", "true"],
      ["Rebounding", "false"],
      ["Playmaking", "false"],
      ["Defence", "false"],
      ["Efficiency", "false"],
    ]);
    expect(rows().map((r) => r[0])).toEqual(["Points", "Threes made", "Free throws made", "Three-point %"]);
  });

  it("switches rows when another button is pressed", () => {
    const { rows, button } = card(<PlayerStatistics {...props()} />);
    const shown = (name: string) => {
      fireEvent.click(button(name));
      expect(button(name).getAttribute("aria-pressed")).toBe("true");
      return rows().map((r) => r[0]);
    };
    expect(shown("Rebounding")).toEqual(["Rebounds", "Offensive", "Defensive"]);
    expect(button("Attack").getAttribute("aria-pressed")).toBe("false");
    expect(shown("Playmaking")).toEqual(["Assists", "Assists per turnover"]);
    expect(shown("Defence")).toEqual(["Steals", "Blocks"]);
    expect(shown("Efficiency")).toEqual(["PIR", "TS%", "eFG%", "+/-"]);
    expect(shown("Attack")).toEqual(["Points", "Threes made", "Free throws made", "Three-point %"]);
  });

  it("shows each row's name, bar width, value and grade tag in the grade's colour", () => {
    const { rows, button } = card(<PlayerStatistics {...props()} />);
    expect(rows()).toEqual([
      ["Points", "95%", "13.4", "league best", "prow g-best"],
      ["Threes made", "9%", "0.1", "weak", "prow g-weak"],
      ["Free throws made", "95%", "3.0", "league best", "prow g-best"],
      ["Three-point %", "9%", "7.1", "weak", "prow g-weak"],
    ]);
    fireEvent.click(button("Playmaking"));
    expect(rows()).toEqual([
      ["Assists", "45%", "1.1", "average", "prow g-mid"],
      ["Assists per turnover", "12%", "0.40", "weak", "prow g-weak"],
    ]);
    fireEvent.click(button("Efficiency"));
    expect(rows()).toEqual([
      ["PIR", "95%", "16.6", "league best", "prow g-best"],
      ["TS%", "75%", "64.8", "very good", "prow g-good"],
      ["eFG%", "72%", "60.4", "very good", "prow g-good"],
      ["+/-", "14%", "−6.4", "weak", "prow g-weak"],
    ]);
    const tags = (name: string) => card(<PlayerStatistics {...props({ ...BLOCK, points: entry(1, 50, name as never) })} />).section.querySelector(".prow .tag")!.className;
    expect(tags("league_best")).toBe("tag tag-best");
    expect(tags("very_good")).toBe("tag tag-safe");
    expect(tags("average")).toBe("tag tag-bal");
    expect(tags("weak")).toBe("tag tag-boom");
  });

  it("shows 'not ranked' with an empty track, 0.0 for a percentage with no attempt, and dashes with nothing to divide by", () => {
    const block = {
      ...BLOCK,
      three_pct: entry(0, null),
      assists_per_turnover: entry(null, null),
      plus_minus: entry(null, null),
    };
    const { rows, button } = card(<PlayerStatistics {...props(block)} />);
    expect(rows()[3]).toEqual(["Three-point %", "", "0.0", "not ranked", "prow"]);
    fireEvent.click(button("Playmaking"));
    expect(rows()[1]).toEqual(["Assists per turnover", "", "—", "not ranked", "prow"]);
    fireEvent.click(button("Efficiency"));
    expect(rows()[3]).toEqual(["+/-", "", "—", "not ranked", "prow"]);
  });

  it("shows a dash in every row and tile for a player with no game", () => {
    const { section } = card(<PlayerStatistics {...statsCardProps(NO_GAME, NO_GAME_PER_GAME, "Guard", 0)} />);
    expect([...section.querySelectorAll(".prow b, .fact b")].every((b) => b.textContent === "—")).toBe(true);
    expect([...section.querySelectorAll(".prow .tag")].every((t) => t.textContent === "not ranked")).toBe(true);
  });

  it("names his position in the plural, all players when it is not known, and has the legend", () => {
    const vs = (position: "Guard" | "Forward" | "Center" | null) =>
      card(<PlayerStatistics {...props(BLOCK, position)} />).section.querySelector(".rowbar .lab")!.textContent;
    expect(vs("Guard")).toBe("Percentile vs guards");
    expect(vs("Forward")).toBe("Percentile vs forwards");
    expect(vs("Center")).toBe("Percentile vs centers");
    expect(vs(null)).toBe("Percentile vs all players");
    const legend = card(<PlayerStatistics {...props()} />).section.querySelector(".rowbar .legend")!;
    expect([...legend.querySelectorAll(":scope > span")].map((s) => [s.textContent, (s.querySelector("i") as HTMLElement).style.background])).toEqual([
      ["Weak", "var(--red)"],
      ["Average", "var(--amber)"],
      ["Very good", "var(--green2)"],
      ["League best", "var(--accent)"],
    ]);
  });

  it("has the summary line: PIR, PTS and REB per game, or no games", () => {
    expect(props().summary).toBe("16.6 PIR · 13.4 PTS · 5.9 REB");
    expect(statsCardProps(NO_GAME, NO_GAME_PER_GAME, "Guard", 0).summary).toBe("No games played this season");
  });
});

describe("the two percentile cards on the player page", () => {
  it("sit in their slots: role in row 3 right (width 4), statistics in row 5 middle, between the shot map and shot choice", async () => {
    const doc = await route("moses-wright");
    const role = doc.querySelector('[data-fold-id="pl-role"]')!;
    const roleRow = role.closest(".grid")!;
    expect([...roleRow.children].map((slot) => slot.firstElementChild!.getAttribute("data-fold-id"))).toEqual(["pl-next", "pl-dvp", "pl-role"]);
    expect([...roleRow.children].map((slot) => slot.className)).toEqual(["slot s5", "slot s3", "slot s4"]);
    const stats = doc.querySelector('[data-fold-id="pl-stats"]')!;
    const statsRow = stats.closest(".grid")!;
    expect([...statsRow.children].map((slot) => slot.firstElementChild!.getAttribute("data-fold-id"))).toEqual(["pl-shotmap", "pl-stats", "pl-shotchoice"]);
    expect(statsRow.className).toBe("grid eq");
    const rows = [...doc.querySelectorAll("main .grid.eq")];
    const games = doc.querySelector('[data-fold-id="pl-games"]')!.closest(".grid")!;
    expect(rows.indexOf(roleRow)).toBe(rows.indexOf(games) - 1);
    expect(rows.indexOf(statsRow)).toBe(rows.indexOf(games) + 1);
  });

  it("carry the collapsible-section marking, closed at first, with the labels in the built HTML of a ranked player", async () => {
    expect(readPlayerFile("moses-wright", SAMPLE).role_profile.ranked).toBe(true);
    const doc = await route("moses-wright");
    for (const id of ["pl-role", "pl-stats"]) expect(doc.querySelector(`[data-fold-id="${id}"]`)!.getAttribute("data-fold")).toBe("closed");
    const text = doc.body.textContent!;
    for (const label of ["Inside scorer", "Ball thief", "Percentile vs", "Assists per turnover"]) expect(text).toContain(label);
    expect(text).toMatch(/league best|very good|average|weak/);
  });

  it("start closed on a phone with their summary lines from the live data, and remember the visitor's choice", () => {
    fakeMedia({ width: 390 });
    const data = sampleData();
    const props = playerPageProps(data, "moses-wright", image, SAMPLE)!;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    const toggle = (c: HTMLElement, id: string) => c.querySelector(`[data-fold-id="${id}"] .fold-tg`) as HTMLButtonElement;
    expect(["pl-role", "pl-stats"].map((id) => toggle(first.container, id).getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    const sum = (id: string) => toggle(first.container, id).querySelector(".fold-sum")!.textContent;
    expect(sum("pl-role")).toBe(props.role.summary);
    expect(sum("pl-role")).toMatch(/^[A-Z][a-z -]+ \d+ · [a-z -]+ \d+$/);
    expect(sum("pl-stats")).toBe(props.statistics.summary);
    expect(sum("pl-stats")).toMatch(/^-?\d+\.\d PIR · \d+\.\d PTS · \d+\.\d REB$/);
    toggle(first.container, "pl-role").click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(again.container, "pl-role").getAttribute("aria-expanded")).toBe("true");
  });

  it("use the header band's per-game values and the players.json position", () => {
    const data = sampleData();
    const props = playerPageProps(data, "moses-wright", image, SAMPLE)!;
    expect(props.statistics.perGame).toEqual(props.header.card.back);
    const position = data.players.find((p) => p.slug === "moses-wright")!.position!;
    expect(props.statistics.vs).toBe(`Percentile vs ${position.toLowerCase()}s`);
  });

  it("show the not-ranked text for a sample player with fewer than five games", async () => {
    const data = sampleData();
    const few = data.allPlayers.players.find((r) => r.games < 5)!;
    const slug = data.players.find((p) => p.code === few.code)!.slug;
    const doc = await route(slug);
    expect(doc.querySelector('[data-fold-id="pl-role"] .empty-line')!.textContent).toContain("Not enough games for percentiles yet");
  });
});

describe("a statistic row on a phone", () => {
  it("gives the grade tag the same 76px column as on a wide screen, so 'league best' stays inside the row", () => {
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    expect(css).toMatch(/\n\.prow\{display:grid;grid-template-columns:[^;]* 76px;/);
    expect(css).toContain("  .prow{grid-template-columns:minmax(90px,1.2fr) minmax(34px,1fr) 40px 76px;gap:8px}");
  });
});
