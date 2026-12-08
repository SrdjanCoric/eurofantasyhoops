import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import InjuriesRoute from "@/app/(site)/injuries/page";
import { fakeMedia } from "./fold-helpers";
import { ABALDE, KONE, nums, only, props, renderPage, type Spec } from "./injuries-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const JACKSON = "000229"; // Edwin Jackson, ASV (ASVEL)
const MIROTIC = "000796"; // Nikola Mirotic, PAM (Valencia)
const VALANCIUNAS = "000898"; // Jonas Valanciunas, ZAL (Zalgiris)
const SHENGELIA = "001133"; // Tornike Shengelia, DUB (Dubai)
const MICIC = "002580"; // Vasilije Micic, HTA (Hapoel TLV)
const PARRA = "007464"; // Joel Parra, BAR (Barcelona)

type Page = ReturnType<typeof renderPage>;

const codes = (page: Page, which: "main" | "extra") =>
  page
    .playerRows(which === "main" ? page.mainTable() : page.extraTable())
    .map((r) => r.dataset.code)
    .sort();
const shown = (page: Page) => ({ main: codes(page, "main"), extra: codes(page, "extra") });
const set = (...c: string[]) => [...c].sort();
const button = (page: Page, name: string) => page.getByRole("button", { name });
const press = (page: Page, name: string) => userEvent.click(button(page, name));
const pressed = (group: HTMLElement) => [...group.querySelectorAll("button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
const views = (page: Page) => page.getByRole("group", { name: "Quick view" });

/** One row per status, the last in the collapsed list. */
const BY_STATUS: Spec[] = [
  { code: JACKSON, status: "out" },
  { code: KONE, status: "doubtful" },
  { code: ABALDE, status: "not_in_squad" },
  { code: MIROTIC, status: "expected" },
  { code: VALANCIUNAS, status: "gtd" },
  { code: SHENGELIA, status: "unknown" },
  { code: MICIC, status: "not_in_squad", list: "collapsed" },
];

describe("quick views", () => {
  it("are four buttons with All active on load, showing every row of both lists", () => {
    const page = renderPage(props(only(...BY_STATUS)));
    expect([...views(page).querySelectorAll("button")].map((b) => b.textContent)).toEqual(["All", "Next round", "Questionable", "Long-term"]);
    expect(pressed(views(page))).toEqual(["All"]);
    expect(shown(page)).toEqual({ main: set(JACKSON, KONE, ABALDE, MIROTIC, VALANCIUNAS, SHENGELIA), extra: [MICIC] });
  });

  it("each show the statuses their table names, with exactly one active", async () => {
    const page = renderPage(props(only(...BY_STATUS)));
    await press(page, "Next round");
    expect(pressed(views(page))).toEqual(["Next round"]);
    expect(shown(page)).toEqual({ main: set(JACKSON, KONE, ABALDE), extra: [MICIC] });

    await press(page, "Questionable");
    expect(pressed(views(page))).toEqual(["Questionable"]);
    expect(shown(page)).toEqual({ main: set(MIROTIC, VALANCIUNAS), extra: [] });

    await press(page, "Long-term");
    expect(pressed(views(page))).toEqual(["Long-term"]);
    expect(shown(page)).toEqual({ main: [JACKSON], extra: [] });

    await press(page, "All");
    expect(pressed(views(page))).toEqual(["All"]);
    expect(shown(page).main).toHaveLength(6);
  });
});

/** Rows with a spread of clubs, positions, prices and statuses. */
const SPREAD: Spec[] = [
  { code: JACKSON, position: "G", credits: 6.5, status: "out" },
  { code: KONE, position: "F", credits: 7, status: "doubtful" },
  { code: ABALDE, position: "C", credits: 9.9, status: "expected" },
  { code: MIROTIC, position: "F", credits: 10, status: "gtd" },
  { code: VALANCIUNAS, position: null, credits: null, status: "unknown" },
  { code: SHENGELIA, position: "G", credits: 12.2, status: "not_in_squad" },
  { code: MICIC, position: "G", credits: 8, status: "not_in_squad", list: "collapsed" },
];
const ALL_MAIN = set(JACKSON, KONE, ABALDE, MIROTIC, VALANCIUNAS, SHENGELIA);

describe("the filter row", () => {
  it("lists every club with a row in either list, A to Z by short name, with its rows in both lists; the numbers stay as loaded", async () => {
    const page = renderPage(props(only({ code: KONE }, { code: PARRA, list: "collapsed" }, { code: ABALDE })));
    const picker = page.getByRole("combobox", { name: "Club" }) as HTMLSelectElement;
    const options = () => [...picker.options].map((o) => [o.value, o.textContent]);
    expect(options()).toEqual([
      ["", "All clubs (2)"],
      ["BAR", "Barcelona (2)"],
      ["MAD", "Real Madrid (1)"],
    ]);
    await press(page, "C");
    expect(options()).toEqual([
      ["", "All clubs (2)"],
      ["BAR", "Barcelona (2)"],
      ["MAD", "Real Madrid (1)"],
    ]);
  });

  it("counts the sample's 20 clubs in All clubs", () => {
    const page = renderPage();
    const picker = page.getByRole("combobox", { name: "Club" }) as HTMLSelectElement;
    expect(picker.options[0].textContent).toBe("All clubs (20)");
    expect(picker.options).toHaveLength(21);
  });

  it("filters by club across both lists", async () => {
    const page = renderPage(props(only({ code: KONE }, { code: PARRA, list: "collapsed" }, { code: ABALDE })));
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Club" }), "BAR");
    expect(shown(page)).toEqual({ main: [KONE], extra: [PARRA] });
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Club" }), "");
    expect(shown(page)).toEqual({ main: set(KONE, ABALDE), extra: [PARRA] });
  });

  it("picks one position at a time, clears it on a second press, and fails a row with no position", async () => {
    const page = renderPage(props(only(...SPREAD)));
    const group = page.getByRole("group", { name: "Position (pick one)" });
    await press(page, "G");
    expect(shown(page)).toEqual({ main: set(JACKSON, SHENGELIA), extra: [MICIC] });
    await press(page, "F");
    expect(pressed(group)).toEqual(["F"]);
    expect(shown(page)).toEqual({ main: set(KONE, MIROTIC), extra: [] });
    await press(page, "F");
    expect(pressed(group)).toEqual([]);
    expect(shown(page).main).toEqual(ALL_MAIN);
  });

  it("picks any number of statuses", async () => {
    const page = renderPage(props(only(...SPREAD)));
    const group = page.getByRole("group", { name: "Status (pick any)" });
    expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "Expected",
      "Game-time decision",
      "Not in squad",
      "Doubtful",
      "Out",
      "Uncertain",
    ]);
    await press(page, "Expected");
    await press(page, "Out");
    expect(pressed(group)).toEqual(["Expected", "Out"]);
    expect(shown(page)).toEqual({ main: set(ABALDE, JACKSON), extra: [] });
    await press(page, "Not in squad");
    expect(shown(page)).toEqual({ main: set(ABALDE, JACKSON, SHENGELIA), extra: [MICIC] });
    await press(page, "Expected");
    expect(shown(page)).toEqual({ main: set(JACKSON, SHENGELIA), extra: [MICIC] });
    await press(page, "Game-time decision");
    await press(page, "Doubtful");
    await press(page, "Uncertain");
    expect(shown(page).main).toEqual(set(JACKSON, KONE, MIROTIC, VALANCIUNAS, SHENGELIA));
    await press(page, "Expected");
    expect(shown(page).main).toEqual(ALL_MAIN);
  });

  it("picks one price band: below 7, 7 up to below 10, 10 and above; a row with no price fails all three", async () => {
    const page = renderPage(props(only(...SPREAD)));
    const group = page.getByRole("group", { name: "Price in credits (pick one)" });
    expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["≤ 7 cr", "7–10 cr", "10+ cr"]);
    await press(page, "≤ 7 cr");
    expect(shown(page)).toEqual({ main: [JACKSON], extra: [] });
    await press(page, "7–10 cr");
    expect(pressed(group)).toEqual(["7–10 cr"]);
    expect(shown(page)).toEqual({ main: set(KONE, ABALDE), extra: [MICIC] });
    await press(page, "10+ cr");
    expect(shown(page)).toEqual({ main: set(MIROTIC, SHENGELIA), extra: [] });
    await press(page, "10+ cr");
    expect(pressed(group)).toEqual([]);
    expect(shown(page).main).toEqual(ALL_MAIN);
  });

  it("filters on the price shown, to one decimal", async () => {
    const page = renderPage(props(only({ code: KONE, credits: 6.96 }, { code: ABALDE, credits: 6.94 })));
    await press(page, "≤ 7 cr");
    expect(shown(page).main).toEqual([ABALDE]);
  });

  it("has a Likely to miss next round chip that keeps Out, Doubtful and Not in squad, on or off", async () => {
    const page = renderPage(props(only(...SPREAD)));
    const chip = button(page, "Likely to miss next round");
    await userEvent.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(shown(page)).toEqual({ main: set(JACKSON, KONE, SHENGELIA), extra: [MICIC] });
    await userEvent.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "false");
    expect(shown(page).main).toEqual(ALL_MAIN);
  });

  it("searches the full name as the user types, ignoring case and spaces at either end", async () => {
    const page = renderPage(props(only(...SPREAD)));
    const box = page.getByRole("searchbox", { name: "Search by name" });
    await userEvent.type(box, "  MIC ");
    expect(shown(page)).toEqual({ main: [], extra: [MICIC] });
    await userEvent.clear(box);
    await userEvent.type(box, "nikola m");
    expect(shown(page)).toEqual({ main: [MIROTIC], extra: [] });
    await userEvent.clear(box);
    expect(shown(page).main).toEqual(ALL_MAIN);
  });

  it("does not ignore accents in the search", async () => {
    const page = renderPage(props(only(...SPREAD)));
    await userEvent.type(page.getByRole("searchbox", { name: "Search by name" }), "mirotić");
    expect(shown(page).main).toEqual([]);
  });

  it("shows a row only when it passes the quick view and every filter", async () => {
    const page = renderPage(props(only(...SPREAD)));
    await press(page, "G");
    await press(page, "10+ cr");
    expect(shown(page)).toEqual({ main: [SHENGELIA], extra: [] });
    await press(page, "Next round");
    expect(shown(page)).toEqual({ main: [SHENGELIA], extra: [] });
    await press(page, "Long-term");
    expect(shown(page)).toEqual({ main: [], extra: [] });
    await press(page, "All");
    await userEvent.type(page.getByRole("searchbox", { name: "Search by name" }), "tornike");
    await press(page, "Likely to miss next round");
    expect(shown(page)).toEqual({ main: [SHENGELIA], extra: [] });
    await press(page, "Out");
    expect(shown(page)).toEqual({ main: [], extra: [] });
  });
});

describe("what changes as filters change", () => {
  const count = (page: Page) => page.q("#inj-count")!.textContent;
  const headings = (page: Page, which: "main" | "extra") =>
    page.groupRows(which === "main" ? page.mainTable() : page.extraTable()).map((g) => [g.dataset.club, g.querySelector(".n")!.textContent]);

  it("counts the players shown in both lists next to the quick views", async () => {
    const page = renderPage();
    expect(page.q(".rowbar:not(.inj-tabs)")).toHaveTextContent(/121 players shown$/);
    expect(count(page)).toBe("121");
    await press(page, "Next round");
    expect(count(page)).toBe("70");
    await press(page, "Questionable");
    expect(count(page)).toBe("10");
  });

  it("counts the passing rows under each club heading and hides a heading with none", async () => {
    const page = renderPage(props(only({ code: KONE, status: "out" }, { code: PARRA, status: "expected" }, { code: ABALDE, status: "expected" })));
    expect(headings(page, "main")).toEqual([
      ["BAR", "2"],
      ["RMB", "1"],
    ]);
    await press(page, "Long-term");
    expect(headings(page, "main")).toEqual([["BAR", "1"]]);
  });

  it("counts the collapsed list's passing rows, and hides its card with none", async () => {
    const page = renderPage(props(only({ code: KONE }, { code: PARRA, list: "collapsed", position: "F" }, { code: ABALDE, list: "collapsed", position: "G" })));
    const summary = () => page.q("details.extra summary .cnt");
    expect(summary()).toHaveTextContent(/^2$/);
    expect(headings(page, "extra")).toEqual([
      ["BAR", "1"],
      ["RMB", "1"],
    ]);
    await press(page, "F");
    expect(summary()).toHaveTextContent(/^1$/);
    expect(headings(page, "extra")).toEqual([["BAR", "1"]]);
    await press(page, "C");
    expect(page.q("details.extra")).toBeNull();
  });

  it("replaces the main table by a line when no main row passes, and opens the collapsed list when it has rows that pass", async () => {
    const page = renderPage(props(only({ code: KONE, position: "G" }, { code: PARRA, list: "collapsed", position: "F" })));
    const details = () => page.q("details.extra") as HTMLDetailsElement;
    expect(details().open).toBe(false);
    await press(page, "F");
    expect(page.mainTable()).toBeNull();
    expect(page.q(".card.flush")).toHaveTextContent("No player with an injury note matches these filters.");
    expect(details().open).toBe(true);
    await press(page, "F");
    expect(page.mainTable()).not.toBeNull();
    expect(page.q(".card.flush")).not.toHaveTextContent("No player with an injury note matches these filters.");
  });

  it("leaves the collapsed list shut when nothing in it passes either", async () => {
    const page = renderPage(props(only({ code: KONE, position: "G" }, { code: PARRA, list: "collapsed", position: "F" })));
    await press(page, "C");
    expect(page.mainTable()).toBeNull();
    expect(page.q("details.extra")).toBeNull();
    await press(page, "C");
    expect((page.q("details.extra") as HTMLDetailsElement).open).toBe(false);
  });

  it("keeps the header band's three counts as loaded", async () => {
    const page = renderPage();
    const before = nums(page.container);
    await press(page, "Questionable");
    await press(page, "G");
    expect(nums(page.container)).toEqual(before);
  });
});

describe("Reset filters", () => {
  const reset = (page: Page) => page.q("#inj-reset")!;

  it("shows only while a quick view other than All, a filter or search text is in use", async () => {
    const page = renderPage(props(only(...SPREAD)));
    expect(reset(page)).not.toBeVisible();
    for (const name of ["Next round", "G", "Out", "10+ cr", "Likely to miss next round"]) {
      await press(page, name);
      expect(reset(page), name).toBeVisible();
      await press(page, name === "Next round" ? "All" : name);
      expect(reset(page), name).not.toBeVisible();
    }
    const picker = page.getByRole("combobox", { name: "Club" });
    await userEvent.selectOptions(picker, "BAR");
    expect(reset(page)).toBeVisible();
    await userEvent.selectOptions(picker, "");
    const box = page.getByRole("searchbox", { name: "Search by name" });
    await userEvent.type(box, "a");
    expect(reset(page)).toBeVisible();
    await userEvent.clear(box);
    expect(reset(page)).not.toBeVisible();
  });

  it("puts back All, clears every filter and the search box, and leaves the sort", async () => {
    const page = renderPage(props(only(...SPREAD)));
    await userEvent.click(within(page.mainTable()!).getByRole("columnheader", { name: "Price" }));
    await press(page, "Questionable");
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Club" }), "PAM");
    await press(page, "F");
    await press(page, "Game-time decision");
    await press(page, "10+ cr");
    await press(page, "Likely to miss next round");
    await userEvent.type(page.getByRole("searchbox", { name: "Search by name" }), "x");
    await userEvent.click(reset(page));

    expect(pressed(views(page))).toEqual(["All"]);
    expect(page.getByRole("combobox", { name: "Club" })).toHaveValue("");
    expect(page.getByRole("searchbox", { name: "Search by name" })).toHaveValue("");
    expect([...page.q("#inj-filters")!.querySelectorAll(".chips button")].filter((b) => b.getAttribute("aria-pressed") === "true")).toEqual([]);
    expect(shown(page)).toEqual({ main: ALL_MAIN, extra: [MICIC] });
    expect(reset(page)).not.toBeVisible();
    expect(within(page.mainTable()!).getByRole("columnheader", { name: "Price" })).toHaveAttribute("aria-sort", "descending");
  });
});

describe("on a phone", () => {
  it("keeps the search and the Filters button in view and the other controls behind Filters, opened and shut by it", async () => {
    const page = renderPage(props(only(...SPREAD)), 390);
    const filters = page.q("#inj-filters")!;
    const toggle = button(page, "Filters");
    expect(filters).toHaveClass("filters", "fold");
    expect(filters).not.toHaveClass("open");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(page.getByRole("searchbox", { name: "Search by name" }).closest("label")).toHaveClass("keep");
    await userEvent.click(toggle);
    expect(filters).toHaveClass("open");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(toggle);
    expect(filters).not.toHaveClass("open");
  });

  it("counts club, position, each status, price and Likely to miss next round on the Filters button, hiding the badge at zero", async () => {
    const page = renderPage(props(only(...SPREAD)), 390);
    const badge = () => page.q("#inj-filters .fold-btn .fcount")!;
    expect(badge()).not.toBeVisible();
    await press(page, "Next round");
    await userEvent.type(page.getByRole("searchbox", { name: "Search by name" }), "a");
    expect(badge()).not.toBeVisible();
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Club" }), "BAR");
    await press(page, "G");
    await press(page, "Out");
    await press(page, "Doubtful");
    await press(page, "10+ cr");
    await press(page, "Likely to miss next round");
    expect(badge()).toBeVisible();
    expect(badge()).toHaveTextContent(/^6$/);
  });

  it("shows the cards and their Sort menu up to 1000px, where the table's headings are hidden", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(`${process.cwd()}/app/site.css`, "utf8");
    const page = renderPage(props(only(...SPREAD)), 900);
    expect(page.getByRole("combobox", { name: "Sort by" })).toHaveClass("only-narrow");
    expect(css).toContain("@media (min-width:1001px){.only-narrow{display:none!important}}");
    expect(css).toMatch(/@media \(max-width:1000px\)\{\n {2}\.tw>table\.dt\.inj,\.dt\.inj tbody,\.dt\.inj tr\{display:block\}\n {2}\.dt\.inj thead\{display:none\}/);
  });

  it("offers a Sort menu with the six choices, and Group by club again sets it back", async () => {
    const page = renderPage(props(only(...SPREAD)), 390);
    const menu = page.getByRole("combobox", { name: "Sort by" }) as HTMLSelectElement;
    expect([...menu.options].map((o) => o.textContent)).toEqual([
      "Sort: by club",
      "Sort: status, most serious first",
      "Sort: price, high to low",
      "Sort: price, low to high",
      "Sort: PIR, high to low",
      "Sort: next game, soonest first",
    ]);
    await userEvent.selectOptions(menu, "Sort: price, high to low");
    expect(page.playerRows(page.mainTable()).map((r) => r.dataset.code)).toEqual([SHENGELIA, MIROTIC, ABALDE, KONE, JACKSON, VALANCIUNAS]);
    await userEvent.click(button(page, "Group by club again"));
    expect(menu.selectedOptions[0].textContent).toBe("Sort: by club");
    expect(page.groupRows(page.mainTable())).not.toHaveLength(0);
  });

  it("applies the 20-player limit to the rows that pass, in the current order", async () => {
    const page = renderPage(props(), 390);
    await press(page, "Long-term");
    expect(page.playerRows(page.mainTable())).toHaveLength(20);
    expect(button(page, "Show all 38 players")).toBeInTheDocument();
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Sort by" }), "Sort: price, high to low");
    const prices = page.playerRows(page.mainTable()).map((r) => r.cells[3].textContent);
    expect(prices).toHaveLength(20);
    await press(page, "Show all 38 players");
    const all = page.playerRows(page.mainTable()).map((r) => r.cells[3].textContent);
    expect(all).toHaveLength(38);
    expect(all.slice(0, 20)).toEqual(prices);
    expect(page.q("#inj-more")).toBeNull();
  });
});

describe("the built /injuries/ page", () => {
  it("holds the four quick views, the club picker with one option per listed club, and the six status chips", () => {
    fakeMedia({ width: 1280 });
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<InjuriesRoute />), "text/html");
    expect([...doc.querySelectorAll("#inj-view button")].map((b) => b.textContent)).toEqual(["All", "Next round", "Questionable", "Long-term"]);
    const clubs = [...doc.querySelectorAll("#inj-club option")].map((o) => o.textContent);
    expect(clubs[0]).toMatch(/^All clubs \(\d+\)$/);
    expect(clubs.length - 1).toBe(Number(clubs[0]!.match(/\d+/)![0]));
    expect(new Set(clubs.slice(1)).size).toBe(clubs.length - 1);
    expect(doc.querySelectorAll('[aria-label="Status (pick any)"] button')).toHaveLength(6);
  });
});
