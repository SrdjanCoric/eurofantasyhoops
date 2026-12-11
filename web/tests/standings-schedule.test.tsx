import { roundInProgress } from "./status-fixtures";
import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import StandingsCard from "@/components/StandingsCard";
import { CET_ZONE, formatClock, formatDay } from "@/lib/fixtures";
import { renderCard, sampleData, sampleProps, text } from "./standings-helpers";

afterEach(() => vi.unstubAllGlobals());

async function onSchedule(props = sampleProps()) {
  const user = userEvent.setup();
  const view = renderCard(props);
  await user.click(view.button("Schedule"));
  const picker = () => view.schedulePanel().querySelector(".rpick") as HTMLElement;
  const roundButtons = () => [...picker().querySelectorAll<HTMLButtonElement>(".rs button")];
  const pressed = () => roundButtons().filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
  const games = () => [...view.schedulePanel().querySelectorAll<HTMLAnchorElement>("a.sgame")];
  const days = () => [...view.schedulePanel().querySelectorAll(".sday")].map((d) => d.textContent);
  return { ...view, user, picker, roundButtons, pressed, games, days };
}

describe("the standings card's Schedule tab", () => {
  it("swaps the table for the fixture list, hides the home and away buttons and the legend, and heads it with the round", async () => {
    const { button, heading, tablePanel, schedulePanel, section } = await onSchedule();
    expect(button("Schedule")).toHaveAttribute("aria-pressed", "true");
    expect(tablePanel()).not.toBeVisible();
    expect(schedulePanel()).toBeVisible();
    expect(heading()).toBe("Schedule R16");
    expect(within(section()).queryByRole("button", { name: "Home games only" })).toBeNull();
    expect(within(section()).queryByRole("button", { name: "Away games only" })).toBeNull();
    expect(section().querySelector(".legend")).not.toBeVisible();
    expect(within(section()).getByRole("button", { name: "Full table" })).toBeVisible();
  });

  it("goes back to the table with its buttons and legend", async () => {
    const { button, heading, tablePanel, section, user } = await onSchedule();
    await user.click(button("Table"));
    expect(heading()).toBe("Standings season");
    expect(tablePanel()).toBeVisible();
    expect(button("Home games only")).toBeVisible();
    expect(section().querySelector(".legend")).toBeVisible();
  });

  it("first shows the next round, which the data names", async () => {
    const { pressed, games } = await onSchedule();
    const data = sampleData();
    expect(data.status.next_round).toBe(16);
    expect(pressed()).toEqual(["R16"]);
    const ids = data.games.filter((g) => g.round === 16).map((g) => g.id);
    expect(games().map((a) => a.getAttribute("href")).sort()).toEqual(ids.map((id) => `/match/${id}/`).sort());
  });

  it("first stays on the round in progress, not the next", async () => {
    const { pressed } = await onSchedule(sampleProps(roundInProgress));
    expect(pressed()).toEqual(["R15"]);
  });

  it("first shows the last round when the season's last round has started", async () => {
    const { pressed, heading } = await onSchedule(sampleProps((d) => (d.status.next_round = null)));
    expect(pressed()).toEqual(["R38"]);
    expect(heading()).toBe("Schedule R38");
  });

  it("has one button per round in order between the earlier and later arrows, and shows the round picked", async () => {
    const { picker, roundButtons, pressed, heading, user, games } = await onSchedule();
    const buttons = [...picker().children];
    expect(buttons[0]).toHaveAccessibleName("Earlier round");
    expect(buttons.at(-1)).toHaveAccessibleName("Later round");
    expect(roundButtons().map((b) => b.textContent)).toEqual(Array.from({ length: 38 }, (_, i) => `R${i + 1}`));

    await user.click(roundButtons()[2]);
    expect(pressed()).toEqual(["R3"]);
    expect(heading()).toBe("Schedule R3");
    const round3 = sampleData().games.filter((g) => g.round === 3).map((g) => `/match/${g.id}/`);
    expect(games().map((a) => a.getAttribute("href")).sort()).toEqual(round3.sort());

    await user.click(within(picker()).getByRole("button", { name: "Earlier round" }));
    expect(pressed()).toEqual(["R2"]);
    await user.click(within(picker()).getByRole("button", { name: "Earlier round" }));
    await user.click(within(picker()).getByRole("button", { name: "Earlier round" }));
    expect(pressed()).toEqual(["R1"]);

    await user.click(roundButtons()[37]);
    await user.click(within(picker()).getByRole("button", { name: "Later round" }));
    expect(pressed()).toEqual(["R38"]);
    await user.click(within(picker()).getByRole("button", { name: "Earlier round" }));
    expect(pressed()).toEqual(["R37"]);
  });

  it("scrolls the picked round into view", async () => {
    const { roundButtons, user, picker } = await onSchedule();
    const list = picker().querySelector(".rs") as HTMLElement;
    Object.defineProperty(list, "clientWidth", { value: 200, configurable: true });
    const target = roundButtons()[29];
    Object.defineProperty(target, "offsetLeft", { value: 1200, configurable: true });
    Object.defineProperty(target, "offsetWidth", { value: 40, configurable: true });
    await user.click(target);
    expect(list.scrollLeft).toBe(1200 - list.offsetLeft - 100 + 20);
  });

  it("lists a played round by tip-off under day headings, with the final score home first in bold", async () => {
    const { roundButtons, user, games, days } = await onSchedule();
    await user.click(roundButtons()[0]);
    const round1 = sampleData().games.filter((g) => g.round === 1);
    expect(days()).toEqual([...new Set(round1.map((g) => formatDay(g.date!)))]);
    const first = games()[0];
    expect(first).toHaveAttribute("href", "/match/E2026-2/");
    expect(text(first)).toBe("DUB78–77RMB");
    expect(first.querySelector(".mid b")).toHaveTextContent(/^78–77$/);
    expect(first.querySelectorAll(".crest")).toHaveLength(2);
    expect(games().map((a) => a.getAttribute("href"))).toEqual(
      [...round1]
        .sort((a, b) => (a.date === b.date ? a.game_code - b.game_code : a.date! < b.date! ? -1 : 1))
        .map((g) => `/match/${g.id}/`),
    );
  });

  it("shows an unplayed game's tip-off time in the visitor's own zone", async () => {
    const { games } = await onSchedule();
    const first = games()[0];
    expect(first).toHaveAttribute("href", "/match/E2026-155/");
    expect(first.querySelector(".mid b")).toBeNull();
    expect(first.querySelector(".mid")).toHaveTextContent(new RegExp(`^${formatClock("2026-12-10T17:45:00Z")}$`));
  });

  it("lists games with no tip-off time last, under Date to be set, with a dash for the time", async () => {
    const props = sampleProps((d) => {
      const g = d.games.find((x) => x.id === "E2026-155")!;
      g.date = null;
    });
    const { games, days } = await onSchedule(props);
    expect(days().at(-1)).toBe("Date to be set");
    const last = games().at(-1)!;
    expect(last).toHaveAttribute("href", "/match/E2026-155/");
    expect(last.querySelector(".mid")).toHaveTextContent(/^–$/);
  });

  it("shows Central European time in the built page", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <StandingsCard {...sampleProps()} />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const panel = doc.querySelector(".st-sched")!;
    expect(formatDay("2026-12-10T17:45:00Z", CET_ZONE)).toBe("Thu 10 Dec");
    expect(panel.querySelector(".sday")!.textContent).toBe(formatDay("2026-12-10T17:45:00Z", CET_ZONE));
    expect(panel.querySelector("a.sgame .mid")!.textContent).toBe("18:45");
  });
});
