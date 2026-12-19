import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { props, renderTable, small } from "./all-players-helpers";
import { sampleData } from "./standings-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
});

const optionTexts = (select: HTMLSelectElement) => [...select.options].map((o) => o.textContent);

type View = ReturnType<typeof renderTable>;
type User = ReturnType<typeof userEvent.setup>;
/** The Max. price button, named "Maximum price" with nothing chosen and "Maximum price: 8 or less" after. */
const priceButton = (v: View) => v.button(/^Maximum price/)!;
/** The card the button opens, while it is open. */
const priceCard = (v: View) => within(v.section()).queryByRole("group", { name: "Maximum price" });
const priceBox = (v: View) => within(v.section()).getByRole("textbox", { name: "Maximum price, for example 6.8" });
const priceMessage = (v: View) => v.section().querySelector("#pp-hint")!;
/** Opens the card and presses `label` in it: "Any price" or a preset such as "≤ 8". */
async function choosePrice(v: View, user: User, label: string) {
  await user.click(priceButton(v));
  await user.click(within(priceCard(v)!).getByRole("button", { name: label }));
}
/** Opens the card, types `text` in the box and presses Enter. */
async function typePrice(v: View, user: User, text: string) {
  await user.click(priceButton(v));
  await user.clear(priceBox(v));
  await user.type(priceBox(v), `${text}{Enter}`);
}

describe("the filter bar's controls", () => {
  it("has the search box and the pickers with the mock-up's choices, each on its first choice", () => {
    const { search, picker } = renderTable();
    expect(search()).toHaveAttribute("placeholder", "Search by name…");
    expect(search()).toHaveValue("");
    expect(optionTexts(picker("Position")!)).toEqual(["Position", "Guard", "Forward", "Center"]);
    expect(optionTexts(picker("Minimum games")!)).toEqual(["Min. games", "5+", "10+"]);
    for (const name of ["Position", "Club", "Minimum games"]) expect(picker(name)!.selectedIndex).toBe(0);
  });

  it("has a Max. price button that opens Any price, the presets from 6 to 20 and a box to type a price", async () => {
    const v = renderTable();
    expect(priceButton(v)).toHaveTextContent(/^Max\. price$/);
    expect(priceButton(v)).toHaveClass("sel");
    expect(priceButton(v)).toHaveAttribute("aria-expanded", "false");
    expect(priceCard(v)).toBeNull();
    await userEvent.setup().click(priceButton(v));
    expect(priceButton(v)).toHaveAttribute("aria-expanded", "true");
    const card = within(priceCard(v)!);
    expect(card.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Any price", "≤ 6", "≤ 8", "≤ 10", "≤ 12", "≤ 14", "≤ 16", "≤ 18", "≤ 20", "Apply",
    ]);
    expect(card.getByRole("button", { name: "Any price" })).toHaveAttribute("aria-pressed", "true");
    expect(card.getByRole("button", { name: "Apply" })).toBeDisabled();
    expect(priceBox(v)).toHaveAttribute("inputmode", "decimal");
    expect(priceBox(v)).toHaveAttribute("type", "text");
    expect(priceBox(v)).toHaveAttribute("placeholder", "6.8");
    expect(card.getByText("Or type a price")).toBeInTheDocument();
  });

  it("puts the controls on two rows: the switch, Fantasy analysis and Followed at the right end, then the filters", () => {
    const { bar } = renderTable(small(2));
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    const rows = [...bar().children];
    expect(rows.map((r) => r.className)).toEqual(["frow", "frow"]);
    const controls = (row: Element) =>
      [...row.querySelectorAll("input, select, button:not(.only-phone)")]
        .filter((el) => !el.closest(".pp"))
        .map((el) => el.getAttribute("aria-label") ?? el.textContent);
    expect(controls(rows[0])).toEqual(["Season", "Last 5", "Last 3", "Fantasy analysis", "☆ Followed (0)"]);
    expect(controls(rows[1])).toEqual(["Search players by name", "Position", "Club", "Minimum games", "Maximum price", "Sort by", "Clear filters"]);
    expect(rows[0].lastElementChild).toHaveClass("follow-btn");
    expect(css).toContain(".follow-btn{margin-left:auto}");
    // The search box takes the width the others leave, Sort by gives way where a language's longest
    // sort name would not fit, and from 1024px neither row wraps.
    expect(css).toContain("#p-filters>.frow>.pfind{flex:1 1 0;min-width:120px}");
    expect(css).toContain("#p-filters>.frow>.sel.keep{flex:0 1 auto;min-width:0;text-overflow:ellipsis}");
    expect(css).toContain("@media (min-width:1024px){#p-filters>.frow{flex-wrap:nowrap}}");
  });

  it("lists every club in the table by its fantasy abbreviation, A to Z, after Club", () => {
    const data = sampleData();
    const inTable = new Set(data.allPlayers.players.map((r) => r.club));
    const abbrs = data.clubs.filter((c) => inTable.has(c.code)).map((c) => c.fantasy_code).sort();
    const { picker } = renderTable();
    expect(abbrs).toHaveLength(20);
    expect(optionTexts(picker("Club")!)).toEqual(["Club", ...abbrs]);
  });
});

describe("filtering the rows", () => {
  it("search keeps the rows whose lower-case name holds the trimmed, lower-case text, as you type", async () => {
    const names = ["Vasa Pusica", "Vasilije Micic", "Kevin Punter", "Facundo Campazzo"];
    const p = small(4, (r, i, d) => (d.players.find((x) => x.code === r.code)!.name = names[i]));
    const { search, names: shown } = renderTable(p);
    const user = userEvent.setup();
    await user.type(search(), "  VAS");
    expect(shown()).toEqual(["Vasa Pusica", "Vasilije Micic"]);
    await user.type(search(), "i");
    expect(shown()).toEqual(["Vasilije Micic"]);
    await user.clear(search());
    expect(shown()).toEqual(names);
  });

  it("search does not ignore accents", async () => {
    const p = small(2, (r, i, d) => (d.players.find((x) => x.code === r.code)!.name = ["Dževad Alihodžić", "Dzevad Other"][i]));
    const { search, names } = renderTable(p);
    await userEvent.setup().type(search(), "dzev");
    expect(names()).toEqual(["Dzevad Other"]);
  });

  it("Position keeps the players at the chosen position", async () => {
    const p = small(4, (r, i) => (r.position = (["G", "F", "C", "G"] as const)[i]));
    const { picker, names } = renderTable(p);
    const user = userEvent.setup();
    await user.selectOptions(picker("Position")!, "Guard");
    expect(names()).toEqual(["P1", "P4"]);
    await user.selectOptions(picker("Position")!, "Center");
    expect(names()).toEqual(["P3"]);
    await user.selectOptions(picker("Position")!, "Position");
    expect(names()).toEqual(["P1", "P2", "P3", "P4"]);
  });

  it("Club keeps the players of the chosen club, by the abbreviation shown", async () => {
    const p = small(4, (r, i, d) => {
      r.club = ["MAD", "PAN", "MAD", "BAR"][i];
      d.clubs.find((c) => c.code === "MAD")!.fantasy_code = "RMB";
    });
    const { picker, names } = renderTable(p);
    await userEvent.setup().selectOptions(picker("Club")!, "RMB");
    expect(names()).toEqual(["P1", "P3"]);
  });

  it("Minimum games keeps the players with at least that many games", async () => {
    const p = small(4, (r, i) => (r.games = [4, 5, 9, 10][i]));
    const { picker, names } = renderTable(p);
    const user = userEvent.setup();
    await user.selectOptions(picker("Minimum games")!, "5+");
    expect(names()).toEqual(["P2", "P3", "P4"]);
    await user.selectOptions(picker("Minimum games")!, "10+");
    expect(names()).toEqual(["P4"]);
  });

  it("Maximum price keeps the players at or under that many credits, unrounded", async () => {
    const p = small(4, (r, i) => (r.credits = [7.9, 8, 8.04, 12][i]));
    const v = renderTable(p);
    const user = userEvent.setup();
    await choosePrice(v, user, "≤ 8");
    expect(v.names()).toEqual(["P1", "P2"]);
    expect(priceButton(v)).toHaveTextContent(/^≤ 8$/);
    expect(priceButton(v)).toHaveAccessibleName("Maximum price: 8 or less");
    expect(priceCard(v)).toBeNull();
    await choosePrice(v, user, "≤ 12");
    expect(v.names()).toEqual(["P1", "P2", "P3", "P4"]);
    await choosePrice(v, user, "Any price");
    expect(priceButton(v)).toHaveTextContent(/^Max\. price$/);
  });

  it("chosen filters combine: a row shows only when it passes every one", async () => {
    const p = small(6, (r, i, d) => {
      d.clubs.find((c) => c.code === "MAD")!.fantasy_code = "RMB";
      r.position = (["G", "G", "G", "F", "G", "G"] as const)[i];
      r.games = [10, 3, 10, 10, 10, 10][i];
      r.credits = [9, 9, 15, 9, 9, 9][i];
      r.club = ["MAD", "MAD", "MAD", "MAD", "PAN", "MAD"][i];
    });
    const view = renderTable(p);
    const { picker, search, names } = view;
    const user = userEvent.setup();
    await user.selectOptions(picker("Position")!, "Guard");
    await user.selectOptions(picker("Minimum games")!, "5+");
    await choosePrice(view, user, "≤ 10");
    await user.selectOptions(picker("Club")!, "RMB");
    expect(names()).toEqual(["P1", "P6"]);
    await user.type(search(), "p6");
    expect(names()).toEqual(["P6"]);
  });
});

describe("typing a maximum price", () => {
  const priced = () => small(5, (r, i) => (r.credits = [4, 6.7, 6.8, 6.9, 20.1][i]));

  it("Enter takes 6.8 or 6,8 as 6.8 or less, closes the card and gives the focus back to the button", async () => {
    const v = renderTable(priced());
    const user = userEvent.setup();
    await typePrice(v, user, "6.8");
    expect(v.names()).toEqual(["P1", "P2", "P3"]);
    expect(priceButton(v)).toHaveTextContent(/^≤ 6\.8$/);
    expect(priceButton(v)).toHaveAccessibleName("Maximum price: 6.8 or less");
    expect(priceCard(v)).toBeNull();
    expect(priceButton(v)).toHaveFocus();
    await typePrice(v, user, "6,7");
    expect(v.names()).toEqual(["P1", "P2"]);
    expect(priceButton(v)).toHaveTextContent(/^≤ 6\.7$/);
  });

  it("Apply takes it too, a whole number reads as one, and a preset's value lights that preset", async () => {
    const v = renderTable(priced());
    const user = userEvent.setup();
    await user.click(priceButton(v));
    await user.type(priceBox(v), "7");
    await user.click(within(priceCard(v)!).getByRole("button", { name: "Apply" }));
    expect(v.names()).toEqual(["P1", "P2", "P3", "P4"]);
    expect(priceButton(v)).toHaveTextContent(/^≤ 7$/);
    await typePrice(v, user, "10.0");
    expect(priceButton(v)).toHaveTextContent(/^≤ 10$/);
    await user.click(priceButton(v));
    expect(within(priceCard(v)!).getByRole("button", { name: "≤ 10" })).toHaveAttribute("aria-pressed", "true");
    expect(priceBox(v)).toHaveValue("");
  });

  it("keeps a typed price in the box when the card opens again, with no preset lit", async () => {
    const v = renderTable(priced());
    const user = userEvent.setup();
    await typePrice(v, user, "6,8");
    await user.click(priceButton(v));
    expect(priceBox(v)).toHaveValue("6.8");
    expect(within(priceCard(v)!).queryAllByRole("button", { pressed: true })).toEqual([]);
  });

  it.each([
    ["6.85", "Type a price like 6.8."],
    ["6.", "Type a price like 6.8."],
    [".8", "Type a price like 6.8."],
    ["3.9", "No player costs less than 4.0."],
    ["20.2", "The highest price is 20.1."],
  ])("refuses %s: nothing changes, the box is marked and the card says why", async (typed, said) => {
    const v = renderTable(priced());
    const user = userEvent.setup();
    await choosePrice(v, user, "≤ 8");
    await typePrice(v, user, typed);
    expect(v.names()).toEqual(["P1", "P2", "P3", "P4"]);
    expect(priceButton(v)).toHaveTextContent(/^≤ 8$/);
    expect(priceCard(v)).not.toBeNull();
    expect(priceBox(v)).toHaveAttribute("aria-invalid", "true");
    expect(priceMessage(v)).toHaveTextContent(said);
    expect(priceMessage(v)).toHaveClass("pp-hint", "bad");
    // Typing again clears the message until the next Enter.
    await user.type(priceBox(v), "{Backspace}");
    expect(priceBox(v)).not.toHaveAttribute("aria-invalid");
    expect(priceMessage(v)).toHaveTextContent("From 4.0 to 20.1. One decimal.");
  });

  it("lets only digits and a comma or dot into the box, at most four characters", async () => {
    const v = renderTable(priced());
    const user = userEvent.setup();
    await user.click(priceButton(v));
    await user.type(priceBox(v), "a6-x,8 7");
    expect(priceBox(v)).toHaveValue("6,87");
    expect(priceBox(v)).toHaveAttribute("maxlength", "4");
  });

  it("shows the table's range under the box, and puts the cursor there on a desktop only", async () => {
    const desk = renderTable(priced());
    const user = userEvent.setup();
    await user.click(priceButton(desk));
    expect(priceMessage(desk)).toHaveTextContent("From 4.0 to 20.1. One decimal.");
    expect(priceBox(desk)).toHaveFocus();
    desk.unmount();
    const phone = renderTable(priced(), 390);
    await user.click(phone.button(/^Filters/)!);
    await user.click(priceButton(phone));
    expect(priceCard(phone)).not.toBeNull();
    expect(priceBox(phone)).not.toHaveFocus();
  });

  it("closes unchanged on Escape, a click outside or a second press", async () => {
    const v = renderTable(priced());
    const user = userEvent.setup();
    await user.click(priceButton(v));
    await user.type(priceBox(v), "5");
    await user.keyboard("{Escape}");
    expect(priceCard(v)).toBeNull();
    expect(priceButton(v)).toHaveFocus();
    expect(priceButton(v)).toHaveTextContent(/^Max\. price$/);
    await user.click(priceButton(v));
    await user.click(v.search());
    expect(priceCard(v)).toBeNull();
    await user.click(priceButton(v));
    await user.click(priceButton(v));
    expect(priceCard(v)).toBeNull();
    expect(v.names()).toEqual(["P1", "P2", "P3", "P4", "P5"]);
  });

  it.each([
    ["es", "≤ 6,8"],
    ["sr", "≤ 6,8"],
    ["el", "≤ 6,8"],
    ["en", "≤ 6.8"],
  ])("writes a typed price on the %s site's button as %s", async (lang, shown) => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SITE_LANG", lang);
    try {
      const { maxPriceText, readPrice } = await import("@/lib/all-players-filters");
      expect(maxPriceText("6.8")).toBe(shown);
      expect(maxPriceText("10")).toBe("≤ 10");
      expect(readPrice("6,8", { low: 4, high: 20.1 })).toEqual({ value: "6.8" });
      expect(readPrice("6.8", { low: 4, high: 20.1 })).toEqual({ value: "6.8" });
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

describe("missing values", () => {
  it("a player with no position shows while Position is on all and is hidden when one is chosen", async () => {
    const p = small(3, (r, i) => (r.position = (["G", null, "F"] as const)[i]));
    const { picker, names } = renderTable(p);
    expect(names()).toEqual(["P1", "P2", "P3"]);
    const user = userEvent.setup();
    await user.selectOptions(picker("Position")!, "Guard");
    expect(names()).toEqual(["P1"]);
    await user.selectOptions(picker("Position")!, "Forward");
    expect(names()).toEqual(["P3"]);
  });

  it("a player with no credits shows while Maximum price is on all and is hidden when one is chosen", async () => {
    const p = small(3, (r, i) => (r.credits = [10, null, 30][i]));
    const v = renderTable(p);
    expect(v.names()).toEqual(["P1", "P2", "P3"]);
    await choosePrice(v, userEvent.setup(), "≤ 20");
    expect(v.names()).toEqual(["P1"]);
  });
});

describe("the Sort by picker", () => {
  const SORTS = [
    "Sort: fantasy points", "Sort: rebounds", "Sort: assists", "Sort: minutes", "Sort: fouls drawn", "Sort: heating up (Δ L3)",
    "Sort: top-fifth score (FPI)", "Sort: usage (USG%)", "Sort: easier next opponent", "Sort: PIR", "Sort: points",
    "Sort: TS%", "Sort: points per credit", "Sort: price",
  ];
  const shownChoice = (select: HTMLSelectElement) => select.options[select.selectedIndex].textContent;

  it("lists the fourteen sorts after a hidden plain Sort by, and shows Sort: fantasy points on first load", () => {
    const { picker } = renderTable();
    const sort = picker("Sort by")!;
    expect(optionTexts(sort)).toEqual(["Sort by", ...SORTS]);
    expect(sort.options[0].hidden).toBe(true);
    expect(shownChoice(sort)).toBe("Sort: fantasy points");
  });

  it("sorts the table high to low by the chosen column, as a header click does, dashes last", async () => {
    const p = small(4, (r, i) => {
      r.credits = [8, null, 12, 10][i];
      r.pir = [5, 20, 10, 15][i];
    });
    const { picker, names, header } = renderTable(p);
    const user = userEvent.setup();
    await user.selectOptions(picker("Sort by")!, "Sort: PIR");
    expect(names()).toEqual(["P2", "P4", "P3", "P1"]);
    expect(header("PIR")).toHaveAttribute("aria-sort", "descending");
    expect(header("Fantasy pts")).not.toHaveAttribute("aria-sort");
    await user.selectOptions(picker("Sort by")!, "Sort: price");
    expect(names()).toEqual(["P3", "P4", "P1", "P2"]);
    expect(header("Credits")).toHaveAttribute("aria-sort", "descending");
  });

  it("shows the column of a sort the view does not hold, with its arrow and tinted cells, and hides it again after", async () => {
    const p = small(3, (r, i) => {
      r.ceiling = [5, 20, 10][i];
    });
    const { picker, names, header, headers, rows } = renderTable(p);
    const column = (label: string) => headers().indexOf(header(label));
    const tinted = (label: string) => rows().map((r) => r.cells[column(label)].classList.contains("hi"));
    expect(header("FPI")).not.toBeVisible();
    const user = userEvent.setup();
    await user.selectOptions(picker("Sort by")!, "Sort: top-fifth score (FPI)");
    expect(names()).toEqual(["P2", "P3", "P1"]);
    expect(header("FPI")).toBeVisible();
    expect(header("FPI")).toHaveAttribute("aria-sort", "descending");
    expect(rows().map((r) => r.cells[column("FPI")].textContent)).toEqual(["20.0", "10.0", "5.0"]);
    expect(tinted("FPI")).toEqual([true, true, true]);
    expect(header("Fantasy pts")).not.toHaveAttribute("aria-sort");
    expect(tinted("Fantasy pts")).toEqual([false, false, false]);
    await user.selectOptions(picker("Sort by")!, "Sort: PIR");
    expect(header("FPI")).not.toBeVisible();
    expect(tinted("PIR")).toEqual([true, true, true]);
  });

  it("scrolls the table sideways to the picked sort's column, right past the edge and back left past the pinned Player column", async () => {
    // jsdom lays nothing out: every shown cell is 100px wide, side by side, in a 400px box that sits
    // 16px from the page edge, as on a phone. The pinned Player column stays at the box's left edge.
    const MARGIN = 16;
    const visibleIndex = (el: HTMLElement) => [...el.parentElement!.children].slice(0, (el as HTMLTableCellElement).cellIndex).filter((c) => !(c as HTMLElement).hidden).length;
    const scroller = (el: HTMLElement) => el.closest(".players-scroll") as HTMLElement;
    const rect = (left: number, width: number) => ({ left, right: left + width, width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) });
    const geometry = {
      // What a browser reports: offsetLeft counts from the page, margin included.
      offsetLeft: { get(this: HTMLElement) { return this.tagName === "TH" ? MARGIN + visibleIndex(this) * 100 : 0; } },
      offsetWidth: { get(this: HTMLElement) { return this.tagName === "TH" ? 100 : 0; } },
      clientWidth: { get(this: HTMLElement) { return this.classList.contains("players-scroll") ? 400 : 0; } },
      getBoundingClientRect: {
        value(this: HTMLElement) {
          if (this.classList.contains("players-scroll")) return rect(MARGIN, 400);
          if (this.tagName !== "TH") return rect(0, 0);
          const i = visibleIndex(this);
          return rect(i === 0 ? MARGIN : MARGIN + i * 100 - scroller(this).scrollLeft, 100);
        },
      },
    };
    const saved = Object.fromEntries(Object.keys(geometry).map((k) => [k, Object.getOwnPropertyDescriptor(HTMLElement.prototype, k) ?? Object.getOwnPropertyDescriptor(Element.prototype, k)]));
    Object.defineProperties(HTMLElement.prototype, Object.fromEntries(Object.entries(geometry).map(([k, v]) => [k, { ...v, configurable: true }])));
    try {
      const { picker, header, headers, section } = renderTable(small(3));
      const box = section().querySelector(".players-scroll") as HTMLElement;
      const at = (label: string) => headers().filter((h) => !h.hidden).indexOf(header(label)) * 100;
      const user = userEvent.setup();
      await user.selectOptions(picker("Sort by")!, "Sort: TS%");
      expect(box.scrollLeft).toBe(at("TS%") + 100 - 400);
      expect(header("TS%").getBoundingClientRect().right).toBe(MARGIN + 400);
      await user.selectOptions(picker("Sort by")!, "Sort: price");
      expect(box.scrollLeft).toBe(at("Credits") - 100);
      // The heading starts exactly where the pinned column ends, not 16px under it.
      expect(header("Credits").getBoundingClientRect().left).toBe(MARGIN + 100);
      expect(header("TS%").getBoundingClientRect().left).toBeGreaterThanOrEqual(MARGIN + 100);
      // Already in view between the pinned column and the right edge: no scroll.
      box.scrollLeft = 150;
      await user.selectOptions(picker("Sort by")!, "Sort: fantasy points");
      expect(at("Fantasy pts")).toBe(400);
      expect(box.scrollLeft).toBe(150);
    } finally {
      for (const [k, d] of Object.entries(saved)) {
        if (d) Object.defineProperty(HTMLElement.prototype, k, d);
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
      }
    }
  });

  it("on a phone, scrolls the picked sort's column to start at the pinned column's edge, a snap stop, not to its right edge", async () => {
    const MARGIN = 16;
    const visibleIndex = (el: HTMLElement) => [...el.parentElement!.children].slice(0, (el as HTMLTableCellElement).cellIndex).filter((c) => !(c as HTMLElement).hidden).length;
    const scroller = (el: HTMLElement) => el.closest(".players-scroll") as HTMLElement;
    const rect = (left: number, width: number) => ({ left, right: left + width, width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) });
    const geometry = {
      clientWidth: { get(this: HTMLElement) { return this.classList.contains("players-scroll") ? 400 : 0; } },
      getBoundingClientRect: {
        value(this: HTMLElement) {
          if (this.classList.contains("players-scroll")) return rect(MARGIN, 400);
          if (this.tagName !== "TH") return rect(0, 0);
          const i = visibleIndex(this);
          return rect(i === 0 ? MARGIN : MARGIN + i * 100 - scroller(this).scrollLeft, 100);
        },
      },
    };
    const saved = Object.fromEntries(Object.keys(geometry).map((k) => [k, Object.getOwnPropertyDescriptor(HTMLElement.prototype, k) ?? Object.getOwnPropertyDescriptor(Element.prototype, k)]));
    Object.defineProperties(HTMLElement.prototype, Object.fromEntries(Object.entries(geometry).map(([k, v]) => [k, { ...v, configurable: true }])));
    try {
      const { picker, header, section } = renderTable(small(3), 390);
      const box = section().querySelector(".players-scroll") as HTMLElement;
      const user = userEvent.setup();
      await user.selectOptions(picker("Sort by")!, "Sort: TS%");
      expect(header("TS%").getBoundingClientRect().left).toBe(MARGIN + 100);
      expect(box.scrollLeft).toBeGreaterThan(0);
    } finally {
      for (const [k, d] of Object.entries(saved)) {
        if (d) Object.defineProperty(HTMLElement.prototype, k, d);
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
      }
    }
  });

  it("marks the table when a sort adds a column from the other view, so the stylesheet can make room", async () => {
    const { picker, table, button } = renderTable(small(3));
    const user = userEvent.setup();
    await user.click(button(/^Fantasy analysis/)!);
    expect(table()).toHaveAttribute("data-view", "analysis");
    expect(table()).not.toHaveAttribute("data-extra");
    await user.selectOptions(picker("Sort by")!, "Sort: points");
    expect(table()).toHaveAttribute("data-extra");
    await user.selectOptions(picker("Sort by")!, "Sort: top-fifth score (FPI)");
    expect(table()).not.toHaveAttribute("data-extra");
  });

  it("follows header clicks: the column's option when high to low and listed, otherwise Sort by", async () => {
    const { picker, header } = renderTable();
    const sort = picker("Sort by")!;
    const user = userEvent.setup();
    await user.click(header("Reb"));
    expect(shownChoice(sort)).toBe("Sort: rebounds");
    await user.click(header("Reb"));
    expect(shownChoice(sort)).toBe("Sort by");
    await user.click(header("Stl"));
    expect(shownChoice(sort)).toBe("Sort by");
    await user.click(header("TS%"));
    expect(shownChoice(sort)).toBe("Sort: TS%");
    await user.click(header("Player"));
    expect(shownChoice(sort)).toBe("Sort by");
  });

  it("after choosing a sort, a click on the same header turns it low to high", async () => {
    const { picker, header } = renderTable();
    const user = userEvent.setup();
    await user.selectOptions(picker("Sort by")!, "Sort: minutes");
    await user.click(header("Min"));
    expect(header("Min")).toHaveAttribute("aria-sort", "ascending");
    expect(shownChoice(picker("Sort by")!)).toBe("Sort by");
  });

  it.each([
    ["?sort=pir", "Sort: PIR"],
    ["?sort=min", "Sort: minutes"],
    ["?sort=oreb", "Sort by"],
    ["?sort=xyz", "Sort: fantasy points"],
  ])("arriving with %s shows %s", (search, shown) => {
    window.history.replaceState(null, "", `/${search}`);
    const { picker } = renderTable();
    expect(shownChoice(picker("Sort by")!)).toBe(shown);
  });
});

describe("Clear filters", () => {
  const clear = (b: ReturnType<typeof renderTable>["button"]) => b(/^Clear filters$/);

  it("is hidden while no filter is in use", () => {
    const { button } = renderTable();
    expect(clear(button)).toBeNull();
  });

  it.each([
    ["the search box has text", async (v: ReturnType<typeof renderTable>, u: ReturnType<typeof userEvent.setup>) => u.type(v.search(), "a")],
    ["a Position is chosen", async (v: ReturnType<typeof renderTable>, u: ReturnType<typeof userEvent.setup>) => u.selectOptions(v.picker("Position")!, "Guard")],
    ["a Club is chosen", async (v: ReturnType<typeof renderTable>, u: ReturnType<typeof userEvent.setup>) => u.selectOptions(v.picker("Club")!, v.picker("Club")!.options[1].value)],
    ["Minimum games is chosen", async (v: ReturnType<typeof renderTable>, u: ReturnType<typeof userEvent.setup>) => u.selectOptions(v.picker("Minimum games")!, "5+")],
    ["Maximum price is chosen", async (v: ReturnType<typeof renderTable>, u: ReturnType<typeof userEvent.setup>) => choosePrice(v, u, "≤ 8")],
    ["a Maximum price is typed", async (v: ReturnType<typeof renderTable>, u: ReturnType<typeof userEvent.setup>) => typePrice(v, u, "6.8")],
    ["the followed filter is on", async (v: ReturnType<typeof renderTable>, u: ReturnType<typeof userEvent.setup>) => u.click(v.button(/Followed \(/)!)],
  ])("shows as soon as %s", async (_, act) => {
    const view = renderTable();
    await act(view, userEvent.setup());
    expect(clear(view.button)).not.toBeNull();
  });

  it("empties the search, resets the pickers and the followed filter, keeps the sort and the followed players", async () => {
    window.localStorage.setItem("efh-follow", JSON.stringify(["C1"]));
    const p = small(4, (r, i, d) => {
      const pl = d.players.find((x) => x.code === r.code)!;
      r.code = pl.code = `C${i + 1}`;
      r.position = "G";
      r.games = 12;
      r.credits = 9;
      r.pir = [1, 2, 3, 4][i];
    });
    const view = renderTable(p);
    const { search, picker, button, header, names } = view;
    const user = userEvent.setup();
    await user.click(header("PIR"));
    await user.type(search(), "p");
    for (const [name, choice] of [["Position", "Guard"], ["Minimum games", "10+"]])
      await user.selectOptions(picker(name)!, choice);
    await typePrice(view, user, "9,5");
    await user.selectOptions(picker("Club")!, picker("Club")!.options[1].value);
    await user.click(button(/Followed \(/)!);
    await user.click(clear(button)!);
    expect(search()).toHaveValue("");
    for (const name of ["Position", "Club", "Minimum games"]) expect(picker(name)!.selectedIndex).toBe(0);
    expect(priceButton(view)).toHaveTextContent(/^Max\. price$/);
    await user.click(priceButton(view));
    expect(priceBox(view)).toHaveValue("");
    await user.click(priceButton(view));
    expect(button(/Followed \(/)).toHaveAttribute("aria-pressed", "false");
    expect(button(/Followed \(/)).toHaveTextContent("★ Followed (1)");
    expect(header("PIR")).toHaveAttribute("aria-sort", "descending");
    expect(names()).toEqual(["P4", "P3", "P2", "P1"]);
    expect(clear(button)).toBeNull();
  });
});

describe("the empty table", () => {
  it("with no matching row empties the body and says no players match", async () => {
    const { search, rows, empty, table } = renderTable(small(3));
    expect(empty()).toBeNull();
    await userEvent.setup().type(search(), "nobody");
    expect(rows()).toHaveLength(0);
    expect(table().tHead!.rows).toHaveLength(1);
    expect(empty()).toHaveTextContent(/^No players match these filters\.$/);
  });

  it("with the followed filter on and nobody followed says how to follow", async () => {
    const { button, rows, empty } = renderTable(small(3));
    await userEvent.setup().click(button(/Followed \(/)!);
    expect(rows()).toHaveLength(0);
    expect(empty()).toHaveTextContent(/^You do not follow anyone yet\. Click a star next to a player to follow him\.$/);
  });

  it("with followed players that other filters hide says no players match", async () => {
    window.localStorage.setItem("efh-follow", JSON.stringify(["C1"]));
    const p = small(3, (r, i, d) => {
      const pl = d.players.find((x) => x.code === r.code)!;
      r.code = pl.code = `C${i + 1}`;
      r.position = "F";
    });
    const { button, picker, empty } = renderTable(p);
    const user = userEvent.setup();
    await user.click(button(/Followed \(/)!);
    await user.selectOptions(picker("Position")!, "Guard");
    expect(empty()).toHaveTextContent(/^No players match these filters\.$/);
  });
});

describe("the filter bar on a phone", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");
  const phoneCss = () => css.match(/@media \(max-width:720px\)\{[^@]*\.filters\.fold[^@]*/)?.[0] ?? "";

  it("keeps the search box and Sort by in view and folds the other pickers and Followed behind Filters", () => {
    const { bar, search, picker, button } = renderTable(small(3), 390);
    expect(bar()).toHaveClass("filters", "fold");
    expect(bar()).not.toHaveClass("open");
    expect(search().closest(".keep")).not.toBeNull();
    expect(picker("Sort by")).toHaveClass("keep");
    for (const name of ["Position", "Club", "Minimum games"]) expect(picker(name)).not.toHaveClass("keep");
    expect(priceButton(renderTable(small(3), 390)).closest(".pricepick")).not.toHaveClass("keep");
    expect(button(/Followed \(/)).not.toHaveClass("keep");
    const filters = button(/^Filters/)!;
    expect(filters).toHaveClass("fold-btn", "only-phone");
    expect(filters).toHaveAttribute("aria-expanded", "false");
    expect(filters).toHaveAttribute("aria-controls", "p-filters");
    expect(phoneCss()).toContain(".filters.fold:not(.open)>:not(.keep):not(.fold-btn){display:none}");
    expect(phoneCss()).toContain(".filters.fold{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}");
    expect(css).toContain("@media (min-width:721px){.only-phone{display:none!important}}");
  });

  it("uses short wording in the half-width search and Sort by boxes", () => {
    const { search, picker } = renderTable(props(), 390);
    expect(search()).toHaveAttribute("placeholder", "Search");
    // Short, but still reading as a sort, so it is not taken for a view button.
    const labels = [...(picker("Sort by") as HTMLSelectElement).options].slice(1).map((o) => o.textContent ?? "");
    expect(labels).toContain("Sort: fantasy pts");
    expect(labels).toContain("Sort: FPI");
    expect(labels.every((l) => l.startsWith("Sort: ") && l.length <= "Sort: fantasy pts".length)).toBe(true);
  });

  it("tapping Filters opens the folded controls and tapping again closes them", async () => {
    const { bar, button } = renderTable(props(), 390);
    const user = userEvent.setup();
    await user.click(button(/^Filters/)!);
    expect(bar()).toHaveClass("open");
    expect(button(/^Filters/)).toHaveAttribute("aria-expanded", "true");
    await user.click(button(/^Filters/)!);
    expect(bar()).not.toHaveClass("open");
    expect(button(/^Filters/)).toHaveAttribute("aria-expanded", "false");
  });

  it("counts the folded filters in use on the Filters button and hides the count at zero", async () => {
    const view = renderTable(small(3), 390);
    const { button, picker, search } = view;
    const badge = () => button(/^Filters/)!.querySelector(".fcount") as HTMLElement;
    expect(badge()).not.toBeVisible();
    const user = userEvent.setup();
    await user.type(search(), "p");
    await user.selectOptions(picker("Sort by")!, "Sort: PIR");
    expect(badge()).not.toBeVisible();
    await user.selectOptions(picker("Position")!, "Guard");
    expect(badge()).toBeVisible();
    expect(badge()).toHaveTextContent(/^1$/);
    await user.selectOptions(picker("Club")!, picker("Club")!.options[1].value);
    await user.selectOptions(picker("Minimum games")!, "5+");
    await choosePrice(view, user, "≤ 8");
    await user.click(button(/Followed \(/)!);
    expect(badge()).toHaveTextContent(/^5$/);
    await user.click(button(/^Clear filters$/)!);
    expect(badge()).not.toBeVisible();
  });

  it("applies the 30-row limit to the rows that pass, and names how many pass on Show all", async () => {
    const data = sampleData();
    const guards = data.allPlayers.players.filter((r) => r.position === "G").length;
    expect(guards).toBeGreaterThan(30);
    const { picker, rows, more, search } = renderTable(props(), 390);
    const user = userEvent.setup();
    await user.selectOptions(picker("Position")!, "Guard");
    expect(rows()).toHaveLength(30);
    expect(more()).toHaveTextContent(new RegExp(`^Show all ${guards} players$`));
    await user.type(search(), "zz-nobody");
    expect(more()).toBeNull();
    await user.clear(search());
    await user.click(more()!);
    expect(rows()).toHaveLength(guards);
  });

  it("hides Show all when 30 or fewer rows pass", async () => {
    const p = small(40, (r, i) => (r.position = i < 30 ? "G" : "F"));
    const { picker, rows, more } = renderTable(p, 390);
    expect(more()).toHaveTextContent(/^Show all 40 players$/);
    await userEvent.setup().selectOptions(picker("Position")!, "Guard");
    expect(rows()).toHaveLength(30);
    expect(more()).toBeNull();
  });
});

describe("what is not remembered", () => {
  it("puts no filter in the page address and opens with every filter cleared", async () => {
    const first = renderTable(small(3));
    const user = userEvent.setup();
    await user.type(first.search(), "p1");
    await user.selectOptions(first.picker("Minimum games")!, "5+");
    expect(window.location.search).toBe("");
    expect(window.localStorage.length).toBe(0);
    first.unmount();
    const again = renderTable(small(3));
    expect(again.search()).toHaveValue("");
    expect(again.picker("Minimum games")!.selectedIndex).toBe(0);
  });
});
