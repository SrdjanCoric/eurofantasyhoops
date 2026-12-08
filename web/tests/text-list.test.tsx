import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { orderKey } from "@/lib/all-players";
import { monthName, weekdayName } from "@/lib/format-language";
import { NEVER_TRANSLATED, dataTerms, termPattern } from "@/lib/never-translate";
import { readSiteData } from "@/lib/site-data";
import { X_HANDLE } from "@/lib/social";
import { makeText, t, textParts, type TextList } from "@/lib/text";
import { EN } from "@/lib/text-en";
import { fakeMedia } from "./fold-helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

afterEach(() => vi.unstubAllGlobals());

describe("the English text list", () => {
  it("fills a text's placeholders by name", () => {
    expect(t("status.untilRound", { round: 16 })).toBe("Until round 16");
    expect(t("header.season", { season: "26/27" })).toBe("Season 26/27");
    expect(t("countdown.long", { days: 4, time: "21:55" })).toBe("4d 21:55");
    expect(t("players.nextHome", { club: "OLY", day: "Fri" })).toBe("vs OLY · Fri");
    expect(t("search.nothing", { query: "zzz" })).toBe("Nothing found for “zzz”.");
  });

  it("picks the plural form by the count", () => {
    expect(t("news.changes", { count: 1 })).toBe("1 status change");
    expect(t("news.changes", { count: 3 })).toBe("3 status changes");
    expect(t("games.min", { count: 1 })).toBe("min 1 game");
    expect(t("games.min", { count: 8 })).toBe("min 8 games");
    expect([t("preview.games", { count: 1 }), t("preview.games", { count: 9 })]).toEqual(["1 game", "9 games"]);
    expect(t("preview.gamesFirst", { count: 1, time: "Thu 18:30" })).toBe("1 game · tip-off Thu 18:30");
    expect(t("preview.gamesFirst", { count: 9, time: "Thu 18:30" })).toBe("9 games · first tip-off Thu 18:30");
    expect([t("roundPreview.listedAt", { players: 2, count: 1 }), t("roundPreview.listedAt", { players: 30, count: 12 })]).toEqual([
      "2 listed at 1 club",
      "30 listed at 12 clubs",
    ]);
    expect(t("mates.option", { name: "Doe", missed: 1, count: 1 })).toBe("Doe (1 missed)");
    expect([t("shots.mapCount", { count: 1 }), t("shots.mapCount", { count: 8 })]).toEqual(["1 shot", "8 shots"]);
    expect(() => (t as (key: string) => string)("news.changes")).toThrow(/needs a count/);
  });

  it("cuts a text at its placeholders so part of it can be marked up", () => {
    expect(textParts("footer.followX", { handle: { bold: "@EFHoops" } })).toEqual(["Follow ", { bold: "@EFHoops" }, " on X"]);
    expect(textParts("news.alsoOnX", { handle: 1 })).toEqual(["Also posted on X ", "1"]);
  });

  it("refuses a placeholder with no value", () => {
    expect(() => (t as (key: string, p: object) => string)("status.untilRound", {})).toThrow(/no value for \{round\}/);
  });
});

/** The button in `root` whose whole text is `label`. */
function screenButton(root: Element, label: string): HTMLButtonElement {
  return [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label)!;
}

describe("another language's list", () => {
  // Serbian-style forms: one (1, 21), few (2-4, 22-24) and other (5-20), and its own word order.
  const sr = makeText("sr", {
    ...EN,
    "news.changes": { one: "{count} promena statusa", few: "{count} promene statusa", other: "{count} promena statusa" },
    "players.nextHome": "{day} · protiv {club}",
  } as TextList);

  it("can put the placeholders in its own order", () => {
    expect(sr.t("players.nextHome", { club: "OLY", day: "Pet" })).toBe("Pet · protiv OLY");
  });

  it("can have more plural forms than English, chosen by its own rules", () => {
    expect([1, 2, 5, 21, 22, 25].map((count) => sr.t("news.changes", { count }))).toEqual([
      "1 promena statusa",
      "2 promene statusa",
      "5 promena statusa",
      "21 promena statusa",
      "22 promene statusa",
      "25 promena statusa",
    ]);
  });

  it("writes its numbers with its own digits grouping", () => {
    expect(sr.t("players.showAll", { count: 1234 })).toBe("Show all 1.234 players");
  });
});

// ---------------------------------------------------------------------------------------------------
// Every text of the header, footer and dashboard comes from the list: with each English entry wrapped
// in ⟦ ⟧, nothing a visitor reads is left outside the marks except data (names, codes, notes, numbers),
// the terms that are never translated, and day and month names (lib/format-language writes those).

const marked = (list: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(list).map(([key, entry]) => [
      key,
      typeof entry === "string" ? `⟦${entry}⟧` : Object.fromEntries(Object.entries(entry as object).map(([form, text]) => [form, `⟦${text}⟧`])),
    ]),
  );

const data = readSiteData();
/** Data the page shows as it is: names and codes, injury and news notes and their first sentences, sources. */
const fromData = [
  ...dataTerms(data),
  ...data.injuries.entries.flatMap((e) => [e.note, ...e.note.split(/(?<=\.)\s/).map((s) => s.replace(/\.$/, ""))]),
  ...data.news.items.flatMap((i) => [i.player_name, i.note ?? "", i.source?.name ?? ""]),
  X_HANDLE,
]
  .filter((s) => s.trim() !== "")
  .sort((a, b) => b.length - a.length);
const dayAndMonthNames = [...Array(7).keys()].flatMap((d) => [weekdayName(d, "en"), weekdayName(d, "en", "short")])
  .concat([...Array(12).keys()].flatMap((m) => [monthName(m, "en"), monthName(m, "en", "short")]))
  .sort((a, b) => b.length - a.length);

/** The words of `text` that come from neither the list nor the data: none, when every text is in the list. */
function unlisted(text: string): string {
  let rest = text;
  // Marks nest ("⟦What ⟦Pos⟧ means⟧"): take the innermost first.
  while (/⟦[^⟦⟧]*⟧/.test(rest)) rest = rest.replace(/⟦[^⟦⟧]*⟧/g, " ");
  for (const s of fromData) rest = rest.split(s).join(" ");
  for (const term of NEVER_TRANSLATED) rest = rest.replace(termPattern(term, true), " ");
  for (const name of dayAndMonthNames) rest = rest.replace(new RegExp(`(?<!\\p{L})${name}(?!\\p{L})`, "gu"), " ");
  return rest.replace(/[^\p{L}]+/gu, " ").trim();
}

const ATTRIBUTES = ["title", "aria-label", "placeholder", "alt", "data-hint"];

/** Every visible text node and every read attribute of `root`, with what is unlisted in each. */
function leftovers(root: ParentNode): string[] {
  const found: string[] = [];
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // Photo and crest placeholders show a name's initials.
    if (node.parentElement?.closest("script, style, .av.ph, .crest.ph, [data-as-written]")) continue;
    // A marked-up part of a text ("⟦Follow <b>@EFHoops</b> on X⟧") is inside the marks of an element around it.
    let left = unlisted(node.textContent ?? "");
    for (let up = node.parentElement; left && up && up !== root; up = up.parentElement) {
      if (!unlisted(up.textContent ?? "")) left = "";
    }
    if (left) found.push(`text "${node.textContent}" → ${left}`);
  }
  for (const el of root.querySelectorAll("*")) {
    for (const name of ATTRIBUTES) {
      const value = el.getAttribute(name);
      const left = value === null ? "" : unlisted(value);
      if (left) found.push(`${name}="${value}" → ${left}`);
    }
  }
  return found;
}

describe("every header, footer and dashboard text comes from the text list", () => {
  type Page = { default: ComponentType; metadata: { title?: unknown; description?: unknown } };
  let Layout: ComponentType<{ children: ReactNode }>;
  let page: Page;
  let Header: ComponentType<{ season: string }>;

  beforeAll(async () => {
    vi.resetModules();
    vi.doMock("@/lib/text-en.ts", async (original) => ({ EN: marked((await original<{ EN: Record<string, unknown> }>()).EN) }));
    vi.doMock("@/lib/text-en", async (original) => ({ EN: marked((await original<{ EN: Record<string, unknown> }>()).EN) }));
    Layout = (await import("@/app/(site)/layout")).default;
    page = (await import("@/app/(site)/page")) as unknown as Page;
    Header = (await import("@/components/SiteHeader")).default;
  });

  it("marks the dashboard's page title and description", () => {
    expect(page.metadata.title).toBe("⟦⟦EuroLeague Fantasy Dashboard⟧ | Euro Fantasy Hoops⟧");
    expect(page.metadata.description).toBe("⟦Stats, form, prices and injuries for EuroLeague fantasy managers. Updated after every game.⟧");
  });

  it("leaves nothing unlisted in the built header, dashboard and footer", () => {
    const html = renderToStaticMarkup(createElement(Layout, null, createElement(page.default)));
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("header")?.textContent).toContain("⟦EuroLeague dashboard⟧");
    expect(doc.querySelector("footer")?.textContent).toContain("⟦Privacy⟧");
    expect(doc.querySelector("#all-players")?.textContent).toContain("⟦All players⟧");
    expect(leftovers(doc.body)).toEqual([]);
  });

  it("leaves nothing unlisted once the page runs on a phone", async () => {
    fakeMedia({ width: 400 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const { container } = render(createElement(page.default));
    await act(async () => {});
    expect(container.querySelector(".foldall-btn")?.textContent).toMatch(/^⟦(Expand|Collapse) all⟧$/);
    expect(container.querySelector(".players-more")?.textContent).toMatch(/^⟦Show all \d+ players⟧$/);
    // Times ago and countdowns are written by lib/format-language, not taken from the list.
    container.querySelectorAll("time, .statusbar .cd .v").forEach((el) => el.remove());
    expect(leftovers(container)).toEqual([]);
  });

  it("leaves nothing unlisted in the search box's answers", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { headers: { "content-type": "application/json" } })));
    const { container } = render(createElement(Header, { season: "E2026" }));
    await user.type(screen.getByRole("searchbox"), "zzzz");
    expect(container.querySelector(".sugg")?.textContent).toBe("⟦Nothing found for “zzzz”.⟧");
    expect(leftovers(container)).toEqual([]);
  });

  it("takes the players table's Columns picker and Reset column order button from the list", async () => {
    const user = userEvent.setup();
    localStorage.setItem(orderKey(true), JSON.stringify(["name", "minl3", "pos"]));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    try {
      const { container } = render(createElement(page.default));
      await act(async () => {});
      const head = () => container.querySelector("#all-players .players-head")!;
      await user.click(head().querySelector<HTMLButtonElement>(".colpick > button")!);
      expect(head().querySelector(".colpick > button")?.textContent).toBe("⟦Columns⟧");
      expect(head().querySelector(".colpick-list > button")?.textContent).toBe("⟦Reset columns⟧");
      container.querySelectorAll("time, .statusbar .cd .v").forEach((el) => el.remove());
      expect(leftovers(container)).toEqual([]);
      await user.click(screenButton(container, "⟦Fantasy analysis⟧"));
      expect(head().querySelector(".linkbtn")?.textContent).toBe("⟦Reset column order⟧");
    } finally {
      localStorage.clear();
    }
  });

  it("has no count line texts any more", () => {
    for (const key of ["players.count", "players.countOf", "players.headLine", "players.statsLine", "players.analysisLine", "players.analysisLinePredictions"])
      expect(Object.keys(EN)).not.toContain(key);
    expect(EN["players.columns"]).toBe("Columns");
    expect(EN["players.resetColumns"]).toBe("Reset columns");
    expect(EN["players.resetOrder"]).toBe("Reset column order");
  });

  it("leaves nothing unlisted in the all-players table's empty answers", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const { container } = render(createElement(page.default));
    await user.type(container.querySelector<HTMLInputElement>(".pfind input")!, "zzzz");
    expect(container.querySelector("#p-players .empty")?.textContent).toBe("⟦No players match these filters.⟧");
    await user.clear(container.querySelector<HTMLInputElement>(".pfind input")!);
    await user.click(container.querySelector<HTMLButtonElement>(".follow-btn")!);
    expect(container.querySelector("#p-players .empty")?.textContent).toMatch(/^⟦You do not follow anyone yet/);
    container.querySelectorAll("time, .statusbar .cd .v").forEach((el) => el.remove());
    expect(leftovers(container)).toEqual([]);
  });
});
