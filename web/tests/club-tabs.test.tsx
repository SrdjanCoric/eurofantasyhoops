import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { builtClub, clubProps, renderClub } from "./club-helpers";

beforeEach(() => localStorage.clear());

const PANELS = ["tab-overview", "tab-standings", "tab-ratings"];

describe("the tab bar", () => {
  it("has Overview, Standings and Ratings in that order, Overview selected, the band above it", () => {
    const doc = builtClub();
    const bar = doc.querySelector("section.phero.cband")!.nextElementSibling!;
    expect(bar.getAttribute("class")).toBe("rowbar");
    const buttons = [...bar.querySelectorAll(".seg button")];
    expect(buttons.map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["Overview", "true"],
      ["Standings", "false"],
      ["Ratings", "false"],
    ]);
    expect(PANELS.map((id) => doc.getElementById(id)!.hasAttribute("hidden"))).toEqual([false, true, true]);
    expect(PANELS.map((id) => doc.getElementById(id)!.previousElementSibling!.id || doc.getElementById(id)!.previousElementSibling!.className)).toEqual([
      "rowbar",
      "tab-overview",
      "tab-standings",
    ]);
  });

  it("shows only the clicked tab's panel and marks its button pressed", () => {
    const { container } = renderClub();
    const button = (label: string) => [...container.querySelectorAll(".seg button")].find((b) => b.textContent === label)!;
    const shown = () => PANELS.filter((id) => !container.querySelector(`#${id}`)!.hasAttribute("hidden"));
    const pressed = () => [...container.querySelectorAll(".seg button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);

    fireEvent.click(button("Standings"));
    expect(shown()).toEqual(["tab-standings"]);
    expect(pressed()).toEqual(["Standings"]);

    fireEvent.click(button("Ratings"));
    expect(shown()).toEqual(["tab-ratings"]);
    expect(pressed()).toEqual(["Ratings"]);

    fireEvent.click(button("Overview"));
    expect(shown()).toEqual(["tab-overview"]);
    expect(pressed()).toEqual(["Overview"]);
    expect(container.querySelector("section.cband")).not.toBeNull();
  });

  it("puts the Team ratings card first in a grid on the Ratings tab, with Schedule strength beside it", () => {
    const doc = builtClub();
    const grid = doc.querySelector("#tab-ratings > .grid")!;
    expect([...grid.children].map((c) => [c.getAttribute("data-fold-id"), c.className])).toEqual([
      ["cl-team-ratings", "card s6"],
      ["cl-schedule", "card s6 cl-schedule"],
    ]);
    expect(doc.querySelector("#tab-standings > [data-fold-id]")!.getAttribute("data-fold-id")).toBe("cl-standings");
  });
});

describe("the three cards of the tabs on a phone", () => {
  it("are collapsible sections with the mock-up's start states in the built page", () => {
    const doc = builtClub();
    const state = (id: string) => doc.querySelector(`[data-fold-id="${id}"]`)!.getAttribute("data-fold");
    expect(["cl-injuries", "cl-standings", "cl-team-ratings"].map(state)).toEqual(["closed", "open", "open"]);
  });

  it("start open or closed and show the summary built from the data while closed", () => {
    const { section } = renderClub(clubProps(), 400);
    const shut = (id: string) => section(id).classList.contains("is-shut");
    const sum = (id: string) => section(id).querySelector(".fold-sum")!.textContent;
    expect(["cl-injuries", "cl-standings", "cl-team-ratings"].map(shut)).toEqual([true, false, false]);
    expect(sum("cl-injuries")).toBe("6 listed · 1 out");
    fireEvent.click(section("cl-standings").querySelector("button.fold-tg")!);
    fireEvent.click(section("cl-team-ratings").querySelector("button.fold-tg")!);
    expect(sum("cl-standings")).toBe("Baskonia 20th · 3–12");
    expect(sum("cl-team-ratings")).toBe("All 20 teams · offence, defence, pace");
  });

  it("remember the visitor's choice", () => {
    const first = renderClub(clubProps(), 400);
    fireEvent.click(first.section("cl-injuries").querySelector("button.fold-tg")!);
    first.unmount();
    const again = renderClub(clubProps(), 400);
    expect(again.section("cl-injuries").classList.contains("is-shut")).toBe(false);
  });

  it("use the empty-state summaries", () => {
    const props = clubProps("BAS", (d) => {
      d.clubPages.clubs.BAS.injuries = [];
      for (const row of d.standings.tables.all) Object.assign(row, { wins: 0, losses: 0 });
    });
    const doc = builtClub(props);
    const sum = (id: string) => doc.querySelector(`[data-fold-id="${id}"] .fold-sum-pre`)!.textContent;
    expect(sum("cl-injuries")).toBe("No players listed");
    expect(sum("cl-standings")).toBe("No games played yet");
  });

  it("leave '· m out' off the injury summary when nobody is Out", () => {
    const props = clubProps("BAS", (d) => {
      for (const e of d.injuries.entries) if (e.club === "BAS" && e.status === "out") e.status = "doubtful";
    });
    expect(builtClub(props).querySelector('[data-fold-id="cl-injuries"] .fold-sum-pre')!.textContent).toBe("6 listed");
  });
});
