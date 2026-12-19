import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AllPlayers from "@/components/AllPlayers";
import type { SiteData } from "@/lib/site-data";
import { props, renderTable } from "./all-players-helpers";
import { hintText } from "./hint-helpers";
import { text } from "./standings-helpers";

const HEADERS = ["Club", "PIR allowed", "Rank", "vs Guards", "Rank", "vs Forwards", "Rank", "vs Centers", "Rank", "PIR scored", "Rank"];
const FOOTNOTE = "PIR allowed per game · all games this season";
/** The number columns in table order. */
const KEYS = ["allowed", "guards", "forwards", "centers", "scored"] as const;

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
  const columnsButton = () => section().querySelector(".players-head .colpick");
  const footnote = () => section().querySelector("#p-dvp .foot");
  return { ...view, toggle, clubs, clubHeaders, clubRows, clubNames, cells, press, eyebrow, heading, columnsButton, footnote };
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
    expect(v.columnsButton()).not.toBeNull();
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
    expect(v.columnsButton()).toBeNull();
    // The name, position, role and price filters do not apply to a clubs table.
    expect(shown(v.bar())).toBe(false);

    await userEvent.click(v.toggle());

    expect(v.eyebrow()).toBe("Player statistics");
    expect(v.heading()).toBe("All players");
    expect(text(v.toggle())).toBe("Defence vs position");
    expect(v.toggle().getAttribute("aria-pressed")).toBe("false");
    expect(shown(v.table())).toBe(true);
    expect(v.columnsButton()).not.toBeNull();
    expect(shown(v.bar())).toBe(true);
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
    await userEvent.type(v.search(), "zzzz");

    await userEvent.click(v.toggle());

    expect(v.clubRows()).toHaveLength(20);
  });
});

describe("the clubs table", () => {
  it("has the eleven columns, each but Club explained on its hover (long-press), and the footnote", () => {
    const v = renderDefence();

    expect(v.clubHeaders().map(text)).toEqual(HEADERS);
    const rank = "Rank 1 is the highest; in PIR allowed and the vs columns, the weakest defence";
    expect(v.clubHeaders().map(hintText)).toEqual([
      null,
      "PIR all its opponents make per game",
      rank,
      "PIR opposing guards make per game",
      rank,
      "PIR opposing forwards make per game",
      rank,
      "PIR opposing centers make per game",
      rank,
      "PIR the club's own players make per game",
      rank,
    ]);
    expect(text(v.footnote()!)).toBe(FOOTNOTE);
  });

  it("shows each club's crest and short name linked to its page, values with one decimal and ranks as chips", () => {
    const v = renderDefence((d) => {
      const mad = d.defenceVsPosition.clubs.find((c) => c.club === "MAD")!;
      mad.pir.guards.value = 40.04;
      mad.pir.allowed.value = 99.96;
    });
    const mad = v.clubRows().find((r) => text(r.cells[0]) === "Real Madrid")!;

    expect(mad.cells[0].querySelector("a.who .crest")).not.toBeNull();
    expect(mad.cells[0].querySelector("a")!.getAttribute("href")).toBe("/club/mad/");
    expect(text(mad.cells[1])).toBe("100.0");
    expect(text(mad.cells[3])).toBe("40.0");
    for (const i of [2, 4, 6, 8, 10]) expect(mad.cells[i].querySelector(".fdr")).not.toBeNull();
    for (const i of [1, 3, 5, 7, 9]) expect(v.cells(i).every((s) => /^\d+\.\d$/.test(s))).toBe(true);
  });

  it("colours a defence rank chip by league fifths of the ranked clubs, and leaves PIR scored's neutral", () => {
    const v = renderDefence();
    const chips = (col: number) => v.clubRows().map((r) => r.cells[col].querySelector(".fdr")!);

    // Clubs exactly level share a rank, so each chip is checked against its own rank: fifths of 20.
    for (const col of [2, 4, 6, 8]) {
      for (const c of chips(col)) expect(c.className).toBe(`fdr f${Math.ceil((Number(text(c)) * 5) / 20)}`);
      expect(new Set(chips(col).map((c) => c.className)).size).toBe(5);
    }
    expect(chips(10).map((c) => c.className)).toEqual(Array(20).fill("fdr nd"));
  });

  it("works the colour bands out from the clubs ranked, not a fixed twenty", () => {
    const v = renderDefence((d) => {
      d.defenceVsPosition.clubs = d.defenceVsPosition.clubs.filter((c) => c.pir.allowed.rank! <= 18);
      d.defenceVsPosition.clubs.forEach((c) => {
        c.pir.guards.rank = c.pir.allowed.rank;
      });
    });
    const chip = (rank: number) =>
      v.clubRows().map((r) => r.cells[4].querySelector(".fdr")!).find((c) => text(c) === String(rank))!;

    // ceil(rank × 5 ÷ 18): 1–3 → 1, 4–7 → 2, 8–10 → 3, 11–14 → 4, 15–18 → 5.
    expect([1, 3, 4, 7, 8, 10, 11, 14, 15, 18].map((r) => chip(r).className.split(" ")[1])).toEqual([
      "f1", "f1", "f2", "f2", "f3", "f3", "f4", "f4", "f5", "f5",
    ]);
  });

  it("emphasises only the rank 1 value of each column", () => {
    const v = renderDefence();
    const clubs = sample();

    KEYS.forEach((key, k) => {
      const i = 1 + 2 * k;
      const marked = v.clubRows().filter((r) => r.cells[i].classList.contains("hi"));
      expect(marked).toHaveLength(1);
      const top = [...clubs.values()].find((c) => c.pir[key].rank === 1)!;
      expect(text(marked[0].cells[0])).toBe(top.name);
    });
  });
});

describe("the built dashboard section", () => {
  it("holds the Defence vs position button and the hidden clubs table with its eleven headers", () => {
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
