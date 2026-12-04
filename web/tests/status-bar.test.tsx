import { render, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import SeasonStatus from "@/components/SeasonStatus";
import StatusBar from "@/components/StatusBar";
import { fakeMedia } from "./fold-helpers";
import { leaderChips } from "./status-fixtures";

afterEach(() => vi.unstubAllGlobals());

const bar = (props: Partial<Parameters<typeof StatusBar>[0]> = {}) => {
  fakeMedia({ width: 1280, reduce: true });
  const { container } = render(
    <StatusBar latestRound={14} nextRound={15} firstTipoff="2030-01-01T18:00:00Z" avgPir={8.6} leaders={leaderChips(12)} {...props} />,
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
    expect([...cells[2].querySelectorAll(".k")].map(text)).toEqual(["Avg PIR", "Best PIR"]);
    expect([...cells[2].querySelectorAll(".v")].map(text)).toEqual(["8.6", "24.0"]);
    expect(text(section.querySelector(".ticker .lab") as Element)).toBe("PIR leaders");
  });

  it("shows one decimal even for a whole number", () => {
    const { cells } = bar({ avgPir: 9, leaders: leaderChips(1).map((l) => ({ ...l, avgPir: 17 })) });
    expect([...cells[2].querySelectorAll(".v")].map(text)).toEqual(["9.0", "17.0"]);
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

  it("shows – for both averages with no player games, and keeps the empty leaders row", () => {
    const { section, cells } = bar({ avgPir: null, leaders: [] });
    expect([...cells[2].querySelectorAll(".v")].map(text)).toEqual(["–", "–"]);
    expect(text(section.querySelector(".ticker .lab") as Element)).toBe("PIR leaders");
    expect(section.querySelector(".ticker .run")).toBeEmptyDOMElement();
  });

  it("shows – for Best PIR when nobody qualifies", () => {
    const { cells } = bar({ avgPir: 8.2, leaders: [] });
    expect([...cells[2].querySelectorAll(".v")].map(text)).toEqual(["8.2", "–"]);
  });
});

describe("the status bar and strip built from the sample data", () => {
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

  it("writes out the next round's games in the export's order and not the results", () => {
    const links = [...doc.querySelectorAll(".fxstrip a.fx:not(.dup)")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(status.next_round_games.map((id: string) => `/match/${id}/`));
  });

  it("names each club by the fantasy game's abbreviation", () => {
    const clubs = new Map(sample("clubs.json").clubs.map((c: { code: string; fantasy_code: string }) => [c.code, c.fantasy_code]));
    const first = sample("games.json").games.find((g: { id: string }) => g.id === status.next_round_games[0]);
    const item = doc.querySelector(".fxstrip a.fx") as Element;
    const shown = [...item.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent);
    expect(shown).toEqual([clubs.get(first.home), clubs.get(first.away)]);
  });
});
