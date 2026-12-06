import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ABALDE, KONE, only, props, renderPage, type Spec } from "./injuries-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const JACKSON = "000229"; // Edwin Jackson, ASV (ASVEL)
const MIROTIC = "000796"; // Nikola Mirotic, PAM (Valencia, VBC)
const SHENGELIA = "001133"; // Tornike Shengelia, DUB (Dubai)
const MICIC = "002580"; // Vasilije Micic, HTA (Hapoel TLV)
const PARRA = "007464"; // Joel Parra, BAR (Barcelona)

/**
 * A next game at difficulty `n` in a sample game whose tip-off comes in the same order as `n`: Next game
 * sorts by tip-off while predictions are hidden, and the order is the same either way.
 */
const GAME_BY_LEVEL: Record<number, number> = { 1: 155, 2: 156, 3: 158, 4: 159, 5: 168 };
const level = (n: number) => ({ game_code: GAME_BY_LEVEL[n], opponent: "PAR", home: false, level: n });

/** Grouped order: ASVEL (Jackson), Barcelona (Kone, Parra), Real Madrid (Abalde), Valencia (Mirotic); collapsed Dubai, Hapoel. */
const ROWS: Spec[] = [
  { code: JACKSON, position: "G", credits: 6.5, status: "out", note: "Knee.", return: 18, misses: 2, next_game: level(4), pir: 3.2 },
  { code: KONE, position: "F", credits: null, status: "expected", note: "Back.", return: "season_over", misses: "unknown", next_game: null, pir: null },
  { code: PARRA, position: "C", credits: 9.9, status: "gtd", note: "Calf.", return: null, misses: null, next_game: level(1), pir: -1.5 },
  { code: ABALDE, position: null, credits: 12, status: "doubtful", note: "Hip.", return: 3, misses: 1, next_game: level(2), pir: 15 },
  { code: MIROTIC, position: "F", credits: 9.9, status: "unknown", note: "", return: 20, misses: 4, next_game: level(5), pir: 7 },
  { code: SHENGELIA, list: "collapsed", status: "not_in_squad", credits: 11, pir: 9, next_game: level(3) },
  { code: MICIC, list: "collapsed", status: "not_in_squad", credits: 8, pir: 4, next_game: level(3) },
];
const GROUPED = [JACKSON, KONE, PARRA, ABALDE, MIROTIC];

type Page = ReturnType<typeof renderPage>;

const order = (page: Page, which: "main" | "extra" = "main") =>
  page.playerRows(which === "main" ? page.mainTable() : page.extraTable()).map((r) => r.dataset.code);
const heading = (table: HTMLTableElement | null, name: string) => within(table!).getByRole("columnheader", { name });
const click = (page: Page, name: string, which: "main" | "extra" = "main") =>
  userEvent.click(heading(which === "main" ? page.mainTable() : page.extraTable(), name));
const note = (page: Page) => page.q("#inj-sortnote");

function render() {
  const page = renderPage(props(only(...ROWS)));
  (page.q("details.extra") as HTMLDetailsElement).open = true;
  return page;
}

describe("clicking a column heading", () => {
  it("sorts high to low in one flat list, then low to high, then back to the club groups, with missing values last both ways", async () => {
    const page = render();
    expect(page.groupRows(page.mainTable())).not.toHaveLength(0);

    await click(page, "Price");
    expect(order(page)).toEqual([ABALDE, PARRA, MIROTIC, JACKSON, KONE]);
    expect(order(page, "extra")).toEqual([SHENGELIA, MICIC]);
    expect(page.groupRows(page.mainTable())).toHaveLength(0);
    expect(page.groupRows(page.extraTable())).toHaveLength(0);
    expect(heading(page.mainTable(), "Price")).toHaveAttribute("aria-sort", "descending");
    expect(heading(page.extraTable(), "Price")).toHaveAttribute("aria-sort", "descending");
    expect(note(page)).toHaveTextContent(
      /^Sorted by price \(high to low\), so clubs are not grouped\. The Club column says who plays where\.Group by club again$/,
    );

    await click(page, "Price");
    expect(order(page)).toEqual([JACKSON, PARRA, MIROTIC, ABALDE, KONE]);
    expect(order(page, "extra")).toEqual([MICIC, SHENGELIA]);
    expect(heading(page.mainTable(), "Price")).toHaveAttribute("aria-sort", "ascending");
    expect(note(page)).toHaveTextContent(/^Sorted by price \(low to high\),/);

    await click(page, "Price");
    expect(order(page)).toEqual(GROUPED);
    expect(order(page, "extra")).toEqual([SHENGELIA, MICIC]);
    expect(page.groupRows(page.mainTable()).map((g) => g.dataset.club)).toEqual(["ASV", "BAR", "RMB", "VBC"]);
    expect(heading(page.mainTable(), "Price")).not.toHaveAttribute("aria-sort");
    expect(note(page)).toBeNull();
  });

  it("in the collapsed list sorts both tables", async () => {
    const page = render();
    await click(page, "PIR", "extra");
    expect(order(page, "extra")).toEqual([SHENGELIA, MICIC]);
    expect(order(page)).toEqual([ABALDE, MIROTIC, JACKSON, PARRA, KONE]);
    expect(heading(page.mainTable(), "PIR")).toHaveAttribute("aria-sort", "descending");
  });

  it("starts again at high to low on a different heading", async () => {
    const page = render();
    await click(page, "Price");
    await click(page, "Price");
    await click(page, "PIR");
    expect(heading(page.mainTable(), "PIR")).toHaveAttribute("aria-sort", "descending");
    expect(heading(page.mainTable(), "Price")).not.toHaveAttribute("aria-sort");
    expect(order(page)).toEqual([ABALDE, MIROTIC, JACKSON, PARRA, KONE]);
  });

  it("is undone by Group by club again, like a third click", async () => {
    const page = render();
    await click(page, "Price");
    await userEvent.click(page.getByRole("button", { name: "Group by club again" }));
    expect(order(page)).toEqual(GROUPED);
    expect(page.groupRows(page.mainTable())).toHaveLength(4);
    expect(note(page)).toBeNull();
    await click(page, "Price");
    expect(heading(page.mainTable(), "Price")).toHaveAttribute("aria-sort", "descending");
  });

  it("sorts only the rows that pass the filters", async () => {
    const page = render();
    await userEvent.click(page.getByRole("button", { name: "F" }));
    await click(page, "Price");
    expect(order(page)).toEqual([MIROTIC, KONE]);
  });

  it("leaves the other headings unsorted, showing the two-way arrow", async () => {
    const page = render();
    await click(page, "Price");
    const sorted = [...page.mainTable()!.tHead!.rows[0].cells].filter((th) => th.hasAttribute("aria-sort")).map((th) => th.textContent);
    expect(sorted).toEqual(["Price"]);
    expect(page.mainTable()).not.toHaveAttribute("data-nosort");
  });
});

describe("a column of words", () => {
  it("sorts A to Z on the first click and Z to A on the second, and says so", async () => {
    const page = render();
    await click(page, "Player");
    expect(heading(page.mainTable(), "Player")).toHaveAttribute("aria-sort", "ascending");
    expect(order(page)).toEqual([KONE, ABALDE, JACKSON, PARRA, MIROTIC]);
    expect(note(page)).toHaveTextContent(/^Sorted by player \(A to Z\),/);
    await click(page, "Player");
    expect(heading(page.mainTable(), "Player")).toHaveAttribute("aria-sort", "descending");
    expect(order(page)).toEqual([MIROTIC, PARRA, JACKSON, ABALDE, KONE]);
    expect(note(page)).toHaveTextContent(/^Sorted by player \(Z to A\),/);
    await click(page, "Player");
    expect(heading(page.mainTable(), "Player")).not.toHaveAttribute("aria-sort");
  });

  it("while a number column still starts high to low", async () => {
    const page = render();
    await click(page, "Club");
    expect(heading(page.mainTable(), "Club")).toHaveAttribute("aria-sort", "ascending");
    await click(page, "PIR");
    expect(heading(page.mainTable(), "PIR")).toHaveAttribute("aria-sort", "descending");
  });
});

describe("each column", () => {
  it.each<[string, number, string[]]>([
    ["Player", 1, [KONE, ABALDE, JACKSON, PARRA, MIROTIC]],
    ["Club", 2, [MIROTIC, ABALDE, KONE, PARRA, JACKSON]],
    ["Pos", 1, [PARRA, KONE, MIROTIC, JACKSON, ABALDE]],
    ["Price", 2, [JACKSON, PARRA, MIROTIC, ABALDE, KONE]],
    ["Status", 2, [JACKSON, ABALDE, PARRA, MIROTIC, KONE]],
    ["Injury", 1, [KONE, PARRA, ABALDE, JACKSON, MIROTIC]],
    ["Return", 2, [JACKSON, MIROTIC, ABALDE, KONE, PARRA]],
    ["Misses", 2, [ABALDE, JACKSON, MIROTIC, KONE, PARRA]],
    ["Next game", 2, [PARRA, ABALDE, JACKSON, MIROTIC, KONE]],
    ["PIR", 2, [PARRA, JACKSON, MIROTIC, ABALDE, KONE]],
  ])("%s sorts by the value its table names (%i clicks)", async (column, clicks, expected) => {
    const page = render();
    for (let i = 0; i < clicks; i++) await click(page, column);
    expect(order(page)).toEqual(expected);
  });

  it("Status puts Not in squad between Doubtful and Game-time decision, most serious first", async () => {
    const statuses: Spec[] = [
      { code: JACKSON, status: "expected" },
      { code: KONE, status: "unknown" },
      { code: PARRA, status: "gtd" },
      { code: ABALDE, status: "not_in_squad" },
      { code: MIROTIC, status: "doubtful" },
      { code: MICIC, status: "out" },
    ];
    const page = renderPage(props(only(...statuses)));
    await click(page, "Status");
    await click(page, "Status");
    expect(order(page)).toEqual([MICIC, MIROTIC, ABALDE, PARRA, KONE, JACKSON]);
  });
});
