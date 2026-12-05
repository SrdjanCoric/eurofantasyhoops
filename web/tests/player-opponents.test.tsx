import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerOpponents from "@/components/PlayerOpponents";
import { opponentsCardProps, type OpponentRowEntry, type OpponentsBlock } from "@/lib/player-career";
import { fakeMedia } from "./fold-helpers";
import { CLUBS, card, image } from "./player-career-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const row = (club: string, games: number, points: number, numbers: Partial<OpponentRowEntry> = {}): OpponentRowEntry => ({
  club,
  club_name: CLUBS.some((c) => c.code === club) ? null : `${club} name`,
  next: false,
  games,
  minutes: 20.04,
  points,
  rebounds: 4.25,
  assists: 0.5,
  max_pir: 22,
  pir: 15.75,
  ...numbers,
});

const BLOCK: OpponentsBlock = {
  season_labels: ["2026-27", "2025-26", "2024-25", "2023-24"],
  rows: [
    row("MAD", 2, 20, { next: true, max_pir: 25, pir: 22.5, minutes: 24.06 }),
    row("ZAL", 10, 12.3),
    row("OLY", 8, 8.25, { max_pir: 18 }),
    row("MCO", 3, 10.33, { club_name: "AS Monaco", pir: 13.7 }),
  ],
};
const NO_NEXT: OpponentsBlock = { ...BLOCK, rows: BLOCK.rows.map((r) => ({ ...r, next: false })) };
const EMPTY: OpponentsBlock = { season_labels: [], rows: [] };

const DESKTOP = ["Opponent", "GP", "Min", "PTS", "REB", "AST", "Max", "PIR"];
const PHONE = ["Opponent", "GP", "PIR", "PTS", "Min", "REB", "AST", "Max"];

const headers = (section: Element) => [...section.querySelectorAll("thead th")].map((th) => th.textContent);
const body = (section: Element) => [...section.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
const header = (section: Element, label: string) => [...section.querySelectorAll("thead th")].find((th) => th.textContent === label)!;
/** Each row's club name, without the placeholder initials and the tag. */
const names = (section: Element) =>
  [...section.querySelectorAll("tbody tr td:first-child .who")].map((who) => {
    const name = who.lastChild!;
    return name.nodeType === Node.ELEMENT_NODE ? name.firstChild!.textContent : name.textContent;
  });
const props = (block: OpponentsBlock = BLOCK) => opponentsCardProps(block, "2023-24", CLUBS, image);

describe("the Against each opponent card", () => {
  it("is headed as the mock-up with the line of opponents and seasons, newest first", () => {
    const section = card(<PlayerOpponents {...props()} />);
    expect(section.querySelector("h2")!.textContent).toBe("Against each opponent");
    expect(section.querySelector("p.inline-meta")!.textContent).toBe("4 opponents · seasons 2026-27, 2025-26, 2024-25, 2023-24");
  });

  it("lists the rows in the order of the data, the next opponent first, highlighted and tagged", () => {
    const section = card(<PlayerOpponents {...props()} />);
    expect(headers(section)).toEqual(DESKTOP);
    // A club with no crest file shows the initials placeholder before its name.
    expect(body(section)).toEqual([
      ["RMReal MadridNext opponent", "2", "24.1", "20.0", "4.3", "0.5", "25", "22.5"],
      ["ZAZalgiris", "10", "20.0", "12.3", "4.3", "0.5", "22", "15.8"],
      ["Olympiacos", "8", "20.0", "8.3", "4.3", "0.5", "18", "15.8"],
      ["MCAS Monaco", "3", "20.0", "10.3", "4.3", "0.5", "22", "13.7"],
    ]);
    const rows = section.querySelectorAll("tbody tr");
    expect([...rows].map((r) => r.className)).toEqual(["next", "", "", ""]);
    expect(rows[0].querySelector(".nexttag")!.textContent).toBe("Next opponent");
    expect(section.querySelectorAll(".nexttag")).toHaveLength(1);
    expect(rows[1].querySelector("td:nth-child(4) b")!.textContent).toBe("12.3");
    expect(rows[1].querySelector("td:last-child")!.className).toBe("acc");
    expect(section.querySelector(".tw.scroll")!.getAttribute("style")).toContain("max-height: 470px");
    expect(section.querySelector("table")!.className).toContain("headfix");
  });

  it("shows a current club by its short name and crest, and a club outside this season by its name and the code's initials", () => {
    const section = card(<PlayerOpponents {...props()} />);
    const first = (i: number) => section.querySelectorAll("tbody tr")[i].querySelector("td")!;
    expect(first(2).querySelector("img.crest")!.getAttribute("src")).toBe("/images/clubs/oly.png");
    expect(first(3).querySelector(".crest.ph")!.textContent).toBe("MC");
    expect(first(3).textContent).toContain("AS Monaco");
  });

  it("highlights no row when he has not played the next opponent", () => {
    const section = card(<PlayerOpponents {...props(NO_NEXT)} />);
    expect(section.querySelector("tr.next, .nexttag")).toBeNull();
  });

  it("has the mock-up's summary line, with no next opponent, and with nothing to show", () => {
    expect(props().summary).toBe("4 opponents · next: Real Madrid, 20.0 PTS a game");
    expect(props(NO_NEXT).summary).toBe("4 opponents");
    expect(props({ season_labels: ["2026-27"], rows: [BLOCK.rows[1]] }).line).toBe("1 opponent · season 2026-27");
    expect(props(EMPTY).summary).toBe("No EuroLeague games since 2023-24");
  });

  it("shows only the empty text when he has no game", () => {
    const section = card(<PlayerOpponents {...props(EMPTY)} />);
    expect(section.querySelector(".empty-line")!.textContent).toBe("No EuroLeague games since 2023-24.");
    expect(section.querySelector("table, p.inline-meta")).toBeNull();
  });
});

describe("sorting the opponents table", () => {
  it("sorts every row, the highlighted one included, highest first and then reversed, and marks the column", async () => {
    const section = card(<PlayerOpponents {...props()} />);
    const user = userEvent.setup();
    await user.click(header(section, "GP"));
    expect(body(section).map((r) => r[1])).toEqual(["10", "8", "3", "2"]);
    expect(section.querySelector("tbody tr:last-child")!.className).toBe("next");
    expect(header(section, "GP").getAttribute("aria-sort")).toBe("descending");
    await user.click(header(section, "GP"));
    expect(body(section).map((r) => r[1])).toEqual(["2", "3", "8", "10"]);
    expect(header(section, "GP").getAttribute("aria-sort")).toBe("ascending");
    expect(section.querySelectorAll("th[aria-sort]")).toHaveLength(1);
  });

  it("sorts Opponent A to Z on the first click, by the name shown", async () => {
    const section = card(<PlayerOpponents {...props()} />);
    const user = userEvent.setup();
    await user.click(header(section, "Opponent"));
    expect(names(section)).toEqual(["AS Monaco", "Olympiacos", "Real Madrid", "Zalgiris"]);
    expect(header(section, "Opponent").getAttribute("aria-sort")).toBe("ascending");
    await user.click(header(section, "Opponent"));
    expect(names(section)).toEqual(["Zalgiris", "Real Madrid", "Olympiacos", "AS Monaco"]);
  });
});

describe("the opponents table on a phone", () => {
  it("puts the columns in the phone order, with every row's cells in the same order", () => {
    fakeMedia({ width: 390 });
    const section = card(<PlayerOpponents {...props()} />);
    expect(headers(section)).toEqual(PHONE);
    expect(body(section)[1]).toEqual(["ZAZalgiris", "10", "15.8", "12.3", "20.0", "4.3", "0.5", "22"]);
  });
});
