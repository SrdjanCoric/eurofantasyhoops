import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AllPlayers from "@/components/AllPlayers";
import { nameKey } from "@/lib/all-players";
import type { SiteData } from "@/lib/site-data";
import { props, renderTable } from "./all-players-helpers";
import { text } from "./standings-helpers";

const HEADERS = ["Club", "vs Guards", "Rank", "vs Forwards", "Rank", "vs Centers", "Rank", "All positions"];
const FOOTNOTE =
  "Fantasy points each club's opponents score per game, by position. Rank 1 gives up the most, so it is the softest defence for that position.";
const POSITIONS = ["guards", "forwards", "centers"] as const;

/** True when neither the element nor anything around it carries `hidden`. */
const shown = (el: Element | null) => el !== null && el.closest("[hidden]") === null;

function renderDefence(edit?: (data: SiteData) => void, width = 1280) {
  const view = renderTable(props(edit), width);
  const section = view.section;
  const toggle = () => section().querySelector(".players-head button") as HTMLButtonElement;
  const clubs = () => section().querySelector("#dvp-table") as HTMLTableElement;
  const clubHeaders = () => [...clubs().tHead!.rows[0].cells];
  const clubRows = () => [...clubs().tBodies[0].rows];
  const clubNames = () => clubRows().map((r) => text(r.cells[0]));
  const cells = (i: number) => clubRows().map((r) => text(r.cells[i]));
  const press = (i: number) => userEvent.click(clubHeaders()[i]);
  const eyebrow = () => text(section().querySelector(".players-head .eyebrow")!);
  const heading = () => text(section().querySelector(".players-head h2")!);
  const countLine = () => section().querySelector(".players-head .cs");
  const footnote = () => section().querySelector("#p-dvp .foot");
  return { ...view, toggle, clubs, clubHeaders, clubRows, clubNames, cells, press, eyebrow, heading, countLine, footnote };
}

/** The sample's clubs as the table lists them: name, unrounded values and ranks, by club code. */
function sample() {
  const data = props().defence;
  return new Map(data.rows.map((r) => [r.club, r]));
}

describe("the Defence vs position button", () => {
  it("starts in the Players state", () => {
    const v = renderDefence();

    expect(v.eyebrow()).toBe("Player statistics");
    expect(v.heading()).toBe("All players");
    expect(text(v.toggle())).toBe("Defence vs position");
    expect(v.toggle().getAttribute("aria-pressed")).toBe("false");
    expect(shown(v.table())).toBe(true);
    expect(shown(v.countLine())).toBe(true);
    expect(shown(v.clubs())).toBe(false);
    expect(shown(v.footnote())).toBe(false);
  });

  it("switches to the Defence state and back", async () => {
    const v = renderDefence();

    await userEvent.click(v.toggle());

    expect(v.eyebrow()).toBe("Matchups");
    expect(v.heading()).toBe("Defence vs position");
    expect(text(v.toggle())).toBe("← All players");
    expect(v.toggle().getAttribute("aria-pressed")).toBe("true");
    expect(shown(v.clubs())).toBe(true);
    expect(shown(v.footnote())).toBe(true);
    expect(shown(v.table())).toBe(false);
    expect(shown(v.countLine())).toBe(false);
    expect(shown(v.bar())).toBe(true);

    await userEvent.click(v.toggle());

    expect(v.eyebrow()).toBe("Player statistics");
    expect(v.heading()).toBe("All players");
    expect(text(v.toggle())).toBe("Defence vs position");
    expect(v.toggle().getAttribute("aria-pressed")).toBe("false");
    expect(shown(v.table())).toBe(true);
    expect(shown(v.countLine())).toBe(true);
    expect(shown(v.clubs())).toBe(false);
  });

  it("hides the phone's Show all button in the Defence state", async () => {
    const v = renderDefence(undefined, 390);
    expect(shown(v.more())).toBe(true);

    await userEvent.click(v.toggle());

    expect(shown(v.more())).toBe(false);
  });

  it("leaves the clubs table unfiltered by the filter bar", async () => {
    const v = renderDefence();
    await userEvent.click(v.toggle());

    await userEvent.type(v.search(), "zzzz");

    expect(v.clubRows()).toHaveLength(20);
  });
});

describe("the clubs table", () => {
  it("has the eight columns and the footnote", () => {
    const v = renderDefence();

    expect(v.clubHeaders().map(text)).toEqual(HEADERS);
    expect(text(v.footnote()!)).toBe(FOOTNOTE);
  });

  it("shows each club's crest and short name, values with one decimal and ranks as chips", () => {
    const v = renderDefence((d) => {
      const first = d.defenceVsPosition.clubs.find((c) => c.club === "MAD")!;
      first.guards.value = 40.04;
      first.all = 99.96;
    });
    const mad = v.clubRows().find((r) => text(r.cells[0]) === "Real Madrid")!;

    expect(mad.cells[0].querySelector(".who .crest")).not.toBeNull();
    expect(text(mad.cells[1])).toBe("40.0");
    expect(text(mad.cells[7])).toBe("100.0");
    for (const i of [2, 4, 6]) expect(mad.cells[i].querySelector(".fdr")).not.toBeNull();
    for (const i of [1, 3, 5, 7]) expect(v.cells(i).every((s) => /^\d+\.\d$/.test(s))).toBe(true);
  });

  it("colours a rank chip by league fifths of the ranked clubs", () => {
    const v = renderDefence();
    const chip = (rank: number) =>
      v.clubRows().map((r) => r.cells[2].querySelector(".fdr")!).find((c) => text(c) === String(rank))!;

    const bands = Array.from({ length: 20 }, (_, i) => chip(i + 1).className);
    expect(bands).toEqual([1, 2, 3, 4, 5].flatMap((f) => Array(4).fill(`fdr f${f}`)));
  });

  it("works the colour bands out from the clubs ranked, not a fixed twenty", () => {
    const v = renderDefence((d) => {
      d.defenceVsPosition.clubs = d.defenceVsPosition.clubs.filter((c) => c.guards.rank! <= 18);
    });
    const chip = (rank: number) =>
      v.clubRows().map((r) => r.cells[2].querySelector(".fdr")!).find((c) => text(c) === String(rank))!;

    // ceil(rank × 5 ÷ 18): 1–3 → 1, 4–7 → 2, 8–10 → 3, 11–14 → 4, 15–18 → 5.
    expect([1, 3, 4, 7, 8, 10, 11, 14, 15, 18].map((r) => chip(r).className.split(" ")[1])).toEqual([
      "f1", "f1", "f2", "f2", "f3", "f3", "f4", "f4", "f5", "f5",
    ]);
  });

  it("emphasises only the rank 1 value of each position", () => {
    const v = renderDefence();
    const clubs = sample();

    POSITIONS.forEach((position, p) => {
      const i = 1 + 2 * p;
      const marked = v.clubRows().filter((r) => r.cells[i].classList.contains("hi"));
      expect(marked).toHaveLength(1);
      const top = [...clubs.values()].find((c) => c[position].rank === 1)!;
      expect(text(marked[0].cells[0])).toBe(top.name);
    });
    expect(v.clubRows().filter((r) => r.cells[7].classList.contains("hi"))).toHaveLength(0);
  });

  it("shows dashes for a club that has played no game and lists it last", () => {
    const v = renderDefence((d) => {
      const empty = d.defenceVsPosition.clubs.find((c) => c.club === "OLY")!;
      empty.games = 0;
      for (const p of POSITIONS) empty[p] = { value: null, rank: null };
      empty.all = null;
    });
    const last = v.clubRows().at(-1)!;

    expect(text(last.cells[0])).toBe("Olympiacos");
    expect([...last.cells].slice(1).map(text)).toEqual(Array(7).fill("–"));
    expect(last.querySelector(".fdr")).toBeNull();
  });
});

describe("the clubs table's order", () => {
  const by = (field: (r: ReturnType<typeof sample> extends Map<string, infer R> ? R : never) => number, sign: 1 | -1) =>
    [...sample().values()].sort((a, b) => sign * (field(a) - field(b))).map((r) => r.name);

  it("first lists All positions high to low", () => {
    const v = renderDefence();

    expect(v.clubNames()).toEqual(by((r) => r.all!, -1));
    expect(v.clubHeaders()[7].getAttribute("aria-sort")).toBe("descending");
  });

  it("sorts a value column high to low first, then low to high", async () => {
    const v = renderDefence();

    await v.press(3);
    expect(v.clubNames()).toEqual(by((r) => r.forwards.value!, -1));
    expect(v.clubHeaders()[3].getAttribute("aria-sort")).toBe("descending");

    await v.press(3);
    expect(v.clubNames()).toEqual(by((r) => r.forwards.value!, 1));
    expect(v.clubHeaders()[3].getAttribute("aria-sort")).toBe("ascending");

    await v.press(7);
    expect(v.clubNames()).toEqual(by((r) => r.all!, -1));
  });

  it("sorts a Rank column 1 first, then 1 last", async () => {
    const v = renderDefence();

    await v.press(6);
    expect(v.clubNames()).toEqual(by((r) => r.centers.rank!, 1));
    expect(v.cells(6).slice(0, 3)).toEqual(["1", "2", "3"]);

    await v.press(6);
    expect(v.clubNames()).toEqual(by((r) => r.centers.rank!, -1));
  });

  it("sorts the Club column A to Z by short name without case or accents, then Z to A", async () => {
    const v = renderDefence((d) => {
      d.clubs.find((c) => c.code === "ZAL")!.short_name = "żalgiris";
      d.clubs.find((c) => c.code === "BAR")!.short_name = "aBarça";
    });
    const names = [...props((d) => {
      d.clubs.find((c) => c.code === "ZAL")!.short_name = "żalgiris";
      d.clubs.find((c) => c.code === "BAR")!.short_name = "aBarça";
    }).defence.rows.map((r) => r.name)];
    const aToZ = [...names].sort((a, b) => (nameKey(a) < nameKey(b) ? -1 : 1));

    await v.press(0);
    expect(v.clubNames()).toEqual(aToZ);
    expect(v.clubNames()[0]).toBe("aBarça");
    expect(v.clubNames().at(-1)).toBe("żalgiris");

    await v.press(0);
    expect(v.clubNames()).toEqual([...aToZ].reverse());
  });

  it("keeps a club with dashes last in either direction", async () => {
    const v = renderDefence((d) => {
      const empty = d.defenceVsPosition.clubs.find((c) => c.club === "BAR")!;
      empty.games = 0;
      for (const p of POSITIONS) empty[p] = { value: null, rank: null };
      empty.all = null;
    });
    const barName = sample().get("BAR")!.name;

    for (const i of [1, 1, 2, 2, 7, 7]) {
      await v.press(i);
      expect(v.clubNames().at(-1)).toBe(barName);
    }
  });
});

describe("the built dashboard section", () => {
  it("holds the Defence vs position button and the hidden clubs table with its eight headers", () => {
    const html = renderToStaticMarkup(<AllPlayers />);
    const doc = new DOMParser().parseFromString(`<main>${html}</main>`, "text/html");

    const button = doc.querySelector(".players-head button")!;
    expect(button.textContent).toBe("Defence vs position");
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect([...doc.querySelectorAll("#dvp-table thead th")].map((th) => th.textContent)).toEqual(HEADERS);
    expect(doc.querySelectorAll("#dvp-table tbody tr")).toHaveLength(20);
    // A .dt table straight inside .tw scrolls sideways on a phone with its first column pinned.
    expect(doc.querySelector(".tw > table.dt#dvp-table")).not.toBeNull();
    expect(doc.querySelector("#p-dvp")!.hasAttribute("hidden")).toBe(true);
    expect(doc.querySelector("#p-players")!.hasAttribute("hidden")).toBe(false);
  });
});
