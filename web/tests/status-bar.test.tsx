import { act, render, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import SeasonStatus, { statusBarProps } from "@/components/SeasonStatus";
import StatusBar from "@/components/StatusBar";
import { fakeMedia } from "./fold-helpers";
import { leaderChips, roundInProgress } from "./status-fixtures";
import { sampleData } from "./standings-helpers";
import { hintText } from "./hint-helpers";

afterEach(() => vi.unstubAllGlobals());

const bar = (props: Partial<Parameters<typeof StatusBar>[0]> = {}) => {
  fakeMedia({ width: 1280, reduce: true });
  const { container } = render(
    <StatusBar
      latestRound={14}
      nextRound={15}
      firstTipoff="2030-01-01T18:00:00Z"
      inProgress={null}
      nextTipoff={null}
      avgPir={8.6}
      leaders={leaderChips(12)}
      minGames={5}
      {...props}
    />,
  );
  const section = container.querySelector("section.statusbar") as HTMLElement;
  const cells = [...section.querySelectorAll<HTMLElement>(":scope > .cell")];
  return { section, cells };
};

const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
/** A cell's label and value as "label | value". */
const kv = (cell: Element) => `${text(cell.querySelector(".k") as Element)} | ${text(cell.querySelector(".v") as Element)}`;

describe("the status bar", () => {
  it("is a labelled section with the round, the countdown, the two averages and the leaders, left to right", () => {
    const { section, cells } = bar();
    expect(section).toHaveAttribute("aria-label", "Season status");
    expect(cells).toHaveLength(3);
    expect(kv(cells[0])).toBe("Round | R14");
    expect(within(cells[1]).getByText("Until round 15")).toHaveClass("k");
    expect(cells[2]).toHaveClass("two");
    expect([...cells[2].querySelectorAll(".k")].map(text)).toEqual(["Season avg PIR", "Best season avg"]);
    expect([...cells[2].querySelectorAll(".v")].map(text)).toEqual(["8.6", "24.0 · Last1"]);
    expect(text(section.querySelector(".ticker .lab") as Element)).toBe("PIR leaders min 5 games");
  });

  it("keeps each label with its value and explains each one in a sentence on hover", () => {
    const { cells } = bar({ minGames: 5 });
    const pairs = [...cells[2].querySelectorAll(".pair")];
    expect(pairs.map((p) => `${text(p.querySelector(".k") as Element)} | ${text(p.querySelector(".v") as Element)}`)).toEqual([
      "Season avg PIR | 8.6",
      "Best season avg | 24.0 · Last1",
    ]);
    expect(pairs.map(hintText)).toEqual(["Average PIR of every player game this season.", "Highest per-game PIR average this season, min 5 games."]);
    expect(pairs.map((p) => hintText(p.querySelector(".k")!))).toEqual(pairs.map(hintText));
    expect(pairs.filter((p) => p.hasAttribute("title"))).toEqual([]);
    const one = bar({ minGames: 1 });
    expect(hintText(one.cells[2].querySelectorAll(".pair")[1])).toBe("Highest per-game PIR average this season, min 1 game.");
  });

  it("states the games a player needs on the best season average tile and on the leaders row", () => {
    const { section, cells } = bar({ minGames: 5 });
    expect(text(cells[2].querySelector(".min") as Element)).toBe("Best season avg: min 5 games");
    expect(text(section.querySelector(".ticker .lab .min") as Element)).toBe("min 5 games");
    const one = bar({ minGames: 1 });
    expect(text(one.cells[2].querySelector(".min") as Element)).toBe("Best season avg: min 1 game");
  });

  it("shows one decimal even for a whole number", () => {
    const { cells } = bar({ avgPir: 9, leaders: leaderChips(1).map((l) => ({ ...l, avgPir: 17 })) });
    expect([...cells[2].querySelectorAll(".v")].map(text)).toEqual(["9.0", "17.0 · Last1"]);
  });

  it("gives each leader a chip with his photo, name and average PIR, linking to his page", () => {
    const { section } = bar();
    const chips = within(section.querySelector(".ticker") as HTMLElement).getAllByRole("link");
    expect(chips).toHaveLength(12);
    expect(chips[0]).toHaveAttribute("href", "/player/player-1/");
    expect(chips[0]).toHaveClass("tchip");
    expect(text(chips[0])).toBe("First1 Last1 24.0");
    expect(chips[0].querySelector("em")).toHaveTextContent(/^24\.0$/);
    expect(chips[0].querySelector("img.av.sm")).toHaveAttribute("src", "/images/players/000001.png");
    expect(chips[1].querySelector(".av.ph.sm")).toHaveTextContent(/^FL$/);
    expect(chips[11]).toHaveAttribute("href", "/player/player-12/");
  });

  it("shows – for the round before the season's first game", () => {
    const { cells } = bar({ latestRound: null, nextRound: 1 });
    expect(kv(cells[0])).toBe("Round | –");
  });

  it("says 'Until next round' with – when there is no next round", () => {
    const { cells } = bar({ nextRound: null, firstTipoff: null });
    expect(kv(cells[1])).toBe("Until next round | –");
  });

  it("says 'Until next round' with – when no game of the next round has a known tip-off", () => {
    const { cells } = bar({ nextRound: 15, firstTipoff: null });
    expect(kv(cells[1])).toBe("Until next round | –");
  });

  it("while a round is in progress, says how many of its games are played and counts to the next game", () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-11T15:00:00Z") });
    const { cells } = bar({ latestRound: 16, nextRound: 17, inProgress: { round: 16, played: 6, total: 10 }, nextTipoff: "2026-12-11T16:00:00Z" });
    act(() => vi.advanceTimersByTime(1000));
    expect(kv(cells[0])).toBe("Round · 6/10 played | R16");
    expect(kv(cells[1])).toBe("Until next game | 00:59:59");
    vi.useRealTimers();
  });

  it("while a round is in progress with no known tip-off left, says 'Until next game' with –", () => {
    const { cells } = bar({ inProgress: { round: 16, played: 9, total: 10 }, nextTipoff: null });
    expect(kv(cells[1])).toBe("Until next game | –");
  });

  it("shows – for both averages with no player games, and keeps the empty leaders row", () => {
    const { section, cells } = bar({ avgPir: null, leaders: [] });
    expect([...cells[2].querySelectorAll(".v")].map(text)).toEqual(["–", "–"]);
    expect(text(section.querySelector(".ticker .lab") as Element)).toBe("PIR leaders min 5 games");
    expect(section.querySelector(".ticker .run")).toBeEmptyDOMElement();
  });

  it("shows – and no name for the best season average when nobody qualifies", () => {
    const { cells } = bar({ avgPir: 8.2, leaders: [] });
    expect([...cells[2].querySelectorAll(".v")].map(text)).toEqual(["8.2", "–"]);
  });
});

describe("the status bar built from the sample data", () => {
  const sample = (name: string) => JSON.parse(readFileSync(path.resolve("sample-data", name), "utf8"));
  const status = sample("status.json");
  const players = new Map(sample("players.json").players.map((p: { code: string }) => [p.code, p]));
  const html = renderToStaticMarkup(<SeasonStatus />);
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("shows the latest round, the countdown placeholder and the next round's label", () => {
    expect(doc.querySelector(".statusbar .cell .v")?.textContent).toBe(`R${status.latest_round}`);
    expect(html).toContain("--:--:--");
    expect(html).toContain(`Until round ${status.next_round}`);
  });

  it("links each leader's chip to his page, in the export's order, with his display name", () => {
    const chips = [...doc.querySelectorAll(".ticker a.tchip:not(.dup)")];
    expect(chips.map((a) => a.getAttribute("href"))).toEqual(
      status.leaders.map((l: { code: string }) => `/player/${(players.get(l.code) as { slug: string }).slug}/`),
    );
    expect(chips[0].textContent).toContain((players.get(status.leaders[0].code) as { name: string }).name);
    expect(chips[0].querySelector("em")?.textContent).toBe(status.leaders[0].avg_pir.toFixed(1));
  });

  it("names the best season average's player by his surname from the export", () => {
    const best = players.get(status.leaders[0].code) as { surname: string };
    expect(doc.querySelectorAll(".statusbar .cell.two .v")[1]?.textContent).toBe(`${status.leaders[0].avg_pir.toFixed(1)} · ${best.surname}`);
  });

  it("states the export's minimum games on the tile and the leaders row", () => {
    expect(doc.querySelector(".statusbar .cell.two .min")?.textContent).toBe(`Best season avg: min ${status.min_games} games`);
    expect(doc.querySelector(".ticker .lab .min")?.textContent).toBe(`min ${status.min_games} games`);
  });

  it("between rounds says nothing of a round in progress", () => {
    expect(status.current_round).toBeNull();
    expect(html).not.toContain("played");
    expect(html).not.toContain("Until next game");
  });

  it("has no fixtures strip: the dashboard's round preview card lists the games", () => {
    expect(doc.querySelector(".fxstrip")).toBeNull();
  });
});

describe("the status bar built from data with a round in progress", () => {
  it("reads the round, its played and total games and the next tip-off from status.json", () => {
    const html = renderToStaticMarkup(<StatusBar {...statusBarProps(sampleData(roundInProgress))} />);
    const doc = new DOMParser().parseFromString(html, "text/html");
    const labels = [...doc.querySelectorAll(".statusbar > .cell > .k")].map((k) => k.textContent);
    expect(labels.slice(0, 2)).toEqual(["Round · 7/10 played", "Until next game"]);
    expect(doc.querySelector(".statusbar .cell .v")?.textContent).toBe("R15");
  });
});

describe("the status bar on a phone", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");
  const phone = [...css.matchAll(/@media \(max-width:720px\)\{\n([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  /** The declarations of the phone rule whose selector list is exactly `selector`. */
  const phoneRule = (selector: string) => {
    const at = phone.indexOf(`\n  ${selector}{`);
    return at < 0 ? "" : phone.slice(at + selector.length + 4, phone.indexOf("}", at));
  };

  it("puts Round and the countdown side by side on the first row, at a readable 24px", () => {
    expect(phoneRule(".statusbar .cell")).toContain("flex:1 1 0");
    expect(phoneRule(".statusbar .cell .v")).toBe("font-size:24px");
  });

  it("gives the averages tile the whole second row, its two pairs side by side, label over value, the minimum under the second", () => {
    const tile = phoneRule(".statusbar .cell.two");
    expect(tile).toContain("flex:1 1 100%");
    expect(tile).toContain("grid-template-columns:minmax(0,1fr) minmax(0,1fr)");
    expect(phoneRule(".statusbar .cell.two .k")).toContain("grid-row:1");
    expect(phoneRule(".statusbar .cell.two .v")).toContain("grid-row:2");
    expect(phoneRule(".statusbar .cell.two .pair:first-child>*")).toBe("grid-column:1");
    expect(phoneRule(".statusbar .cell.two .pair+.pair>*")).toBe("grid-column:2;text-align:right");
    expect(phoneRule(".statusbar .cell.two .min")).toBe("grid-column:2;grid-row:3;text-align:right");
  });

  it("keeps the markup the layout relies on: two pairs, then the minimum", () => {
    const { cells } = bar();
    const two = cells.find((c) => c.classList.contains("two"))!;
    expect([...two.children].map((c) => c.className)).toEqual(["pair", "pair", "min"]);
  });
});
