import { fireEvent } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { InjuryStatus, SiteData } from "@/lib/site-data";
import { builtMatch, FINAL, HALF, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

// The visitor's own time zone for this file: far from Central Europe, so the two cannot agree.
const before = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});
afterAll(() => {
  process.env.TZ = before;
});
// The visitor's clock is before the sample game's tip-off (19:15 UTC on 4 December 2026), so the
// loaded page shows the before view rather than the in-progress note.
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const KARAGIANNIDIS = "015126";
const edit = (id: string, change: (d: SiteData) => void) => matchProps(id, change);
const match = (d: SiteData, id = SCHEDULED) => d.matches.matches[id];

/** The overview's cards: id, or the title for one with no fold id. */
const cards = (doc: Document | HTMLElement) =>
  [...doc.querySelectorAll("#tab-overview > section")].map((s) => s.getAttribute("data-fold-id") ?? text(s.querySelector("h2")));

/** Each half of a two-sided card: its club heading and its text. */
const halves = (card: Element) => [...card.querySelectorAll(".two > div")] as HTMLElement[];

describe("the Overview of a game not yet played", () => {
  it("shows Before the game, Difficulty and win chance and Absences, in that order", () => {
    expect(cards(builtMatch())).toEqual(["mt-before", "mt-difficulty", "mt-absences"]);
  });

  it("says the game has not been played yet", () => {
    const card = builtMatch().querySelector('[data-fold-id="mt-before"]')!;
    expect(text(card.querySelector("h2"))).toBe("Before the game");
    expect(text(card.querySelector("p"))).toBe(
      "This game has not been played yet. The score and box scores appear here after it ends and the data arrives.",
    );
  });
});

describe("the Difficulty and win chance card", () => {
  const card = (doc = builtMatch()) => doc.querySelector('[data-fold-id="mt-difficulty"]')!;
  const values = (half: Element) => ({
    club: text(half.querySelector("h3")),
    chip: half.querySelector(".fdr") ? [half.querySelector(".fdr")!.textContent, half.querySelector(".fdr")!.className] : null,
    numbers: [...half.querySelectorAll(".wc b")].map((b) => text(b)),
  });

  it("has the difficulty scale as its sub-heading", () => {
    expect(text(card().querySelector("h2"))).toBe("Difficulty and win chance");
    expect(text(card().querySelector(".ch .cs"))).toBe("difficulty: 1 easiest · 5 hardest");
  });

  it("shows each club's difficulty chip, win chance and expected margin, home left and away right", () => {
    const [home, away] = halves(card());
    expect(values(home)).toEqual({ club: "Olympiacos", chip: ["1", "fdr f1"], numbers: ["96%", "OLY +19.4"] });
    expect(values(away)).toEqual({ club: "ASVEL", chip: ["5", "fdr f5"], numbers: ["4%", "ASV −19.4"] });
    expect([...home.querySelectorAll(".wc span span")].map((s) => s.textContent)).toEqual(["win chance", "expected margin"]);
    expect(home.querySelector("h3 .crest")).not.toBeNull();
  });

  it("writes a margin of zero as 0.0 with no sign", () => {
    const [home, away] = halves(card(builtMatch(matchProps("E2026-154"))));
    expect(values(home).numbers[1]).toBe("PBB 0.0");
    expect(values(away).numbers[1]).toBe("RMB 0.0");
  });

  it("leaves the chip out and shows a dash for a missing win chance or margin", () => {
    const doc = builtMatch(
      edit(SCHEDULED, (d) => {
        for (const side of [match(d).home, match(d).away]) Object.assign(side, { level: null, win_chance: null, expected_margin: null });
      }),
    );
    for (const half of halves(card(doc))) {
      expect(values(half).chip).toBeNull();
      expect(values(half).numbers).toEqual(["–", "–"]);
    }
  });
});

describe("the Absences card", () => {
  const card = (doc: Document | HTMLElement = builtMatch()) => doc.querySelector('[data-fold-id="mt-absences"]')!;
  const rows = (half: Element) =>
    [...half.querySelectorAll(".ab")].map((r) => [...r.children].map((c) => (c.tagName === "A" ? `${c.textContent}>${c.getAttribute("href")}` : c.className.includes("pill") ? `[${c.textContent}|${c.className}]` : c.textContent)));

  it("links to the full injury report", () => {
    const link = card().querySelector(".ch a.backlink")!;
    expect(link.textContent).toBe("Full injury report →");
    expect(link.getAttribute("href")).toBe("/injuries/");
  });

  it("lists each club's entries in the exported order: name, position letter, status pill and applies-to text", () => {
    const [home, away] = halves(card());
    expect(text(home.querySelector("h3"))).toBe("Olympiacos");
    expect(text(away.querySelector("h3"))).toBe("ASVEL");
    expect(rows(home)).toEqual([
      ["Antonis Karagiannidis>/player/antonis-karagiannidis/", "C", "[Out|pill soft st-out]", "Applies to R15"],
      ["Jean Montero>/player/jean-montero/", "G", "[Out|pill soft st-out]", "Applies to R15"],
      ["Tyler Dorsey>/player/tyler-dorsey/", "G", "[Out|pill soft st-out]", "Applies to R15"],
      ["Georgios Bourneles>/player/georgios-bourneles/", "G", "[Doubtful|pill soft st-doubt]", "Applies to R15"],
      ["John Konchar>/player/john-konchar/", "F", "[Not in squad|pill soft st-nis]", "Applies to R15"],
      ["Codi Miller-McIntyre>/player/codi-miller-mcintyre/", "G", "[Expected|pill soft st-exp]", "Expected in round 15"],
    ]);
    expect(rows(away)).toHaveLength(7);
    expect(rows(away)[4]).toEqual(["Juhann Begarin>/player/juhann-begarin/", "F", "[Uncertain|pill soft st-unk]", "Applies to R15"]);
  });

  it("shows a status it does not know as Uncertain and leaves out the letter of a player with no position", () => {
    const doc = builtMatch(
      edit(SCHEDULED, (d) => {
        d.injuries.entries.find((e) => e.player_code === KARAGIANNIDIS)!.status = "hurt" as InjuryStatus;
        d.players.find((p) => p.code === KARAGIANNIDIS)!.position = null;
      }),
    );
    expect(rows(halves(card(doc))[0])[0]).toEqual(["Antonis Karagiannidis>/player/antonis-karagiannidis/", "[Uncertain|pill soft st-unk]", "Applies to R15"]);
  });

  it("says when the game is not yet the club's next one, and when a club has nobody listed", () => {
    const [home, away] = halves(card(builtMatch(matchProps(HALF))));
    expect(rows(home)).toHaveLength(4);
    expect(text(away.querySelector(".ab-none"))).toBe("Absences are listed when this is the club's next game.");
    const empty = builtMatch(edit(SCHEDULED, (d) => (match(d).home.absences = [])));
    expect(text(halves(card(empty))[0].querySelector(".ab-none"))).toBe("No absences listed.");
  });

  it("explains every status under the list", () => {
    expect(text(card().querySelector(".status-key"))).toBe(
      "Expected: Expected to play, but not confirmed. Game-time decision: The call is made just before the game. Not in squad: Was not in the squad for the last round played. The reason is unknown. This is not injury information. Doubtful: Unlikely to play, but there is a chance. Out: Will not play. Uncertain: The status is unclear or not known yet.",
    );
  });

  it("dates the list in Central European time in the built page", () => {
    expect(text(card().querySelector(".foot"))).toBe(
      "Collected from club announcements and press reports. Updated 4 Dec 2026, 16:24 CET.",
    );
    const summer = builtMatch(edit(SCHEDULED, (d) => (d.matches.updated_at = "2027-04-15T16:30:00Z")));
    expect(text(card(summer).querySelector(".foot"))).toBe(
      "Collected from club announcements and press reports. Updated 15 Apr 2027, 18:30 CEST.",
    );
  });

  it("dates the list in the visitor's own zone with no label after the page loads", () => {
    const { container } = renderMatch();
    expect(text(card(container).querySelector(".foot"))).toBe(
      "Collected from club announcements and press reports. Updated 5 Dec 2026, 00:24.",
    );
  });

  it("shows a plain date as the date only, before and after load, and leaves the time out with none", () => {
    const plain = edit(SCHEDULED, (d) => (d.matches.updated_at = "2026-12-03"));
    const line = "Collected from club announcements and press reports. Updated 3 Dec 2026.";
    expect(text(card(builtMatch(plain)).querySelector(".foot"))).toBe(line);
    expect(text(card(renderMatch(plain).container).querySelector(".foot"))).toBe(line);
    const none = builtMatch(edit(SCHEDULED, (d) => (d.matches.updated_at = null)));
    expect(text(card(none).querySelector(".foot"))).toBe("Collected from club announcements and press reports.");
  });
});

describe("the Overview of a final game", () => {
  it("shows the Final score card and both box scores in place of the cards before the game", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(cards(doc)).toEqual(["mt-final", "mt-box-vir", "mt-box-par"]);
    expect(doc.body.textContent).not.toContain("Before the game");
    expect(doc.body.textContent).not.toContain("Difficulty and win chance");
  });
});

describe("the Overview cards on a phone", () => {
  const ids = ["mt-before", "mt-difficulty", "mt-absences"];

  it("are collapsible sections that start open, open and closed in the built page", () => {
    const doc = builtMatch();
    expect(ids.map((id) => doc.querySelector(`[data-fold-id="${id}"]`)!.getAttribute("data-fold"))).toEqual(["open", "open", "closed"]);
  });

  it("start as the mock-up does and show the summary built from the data while closed", () => {
    const { section } = renderMatch(matchProps(), 400);
    const shut = (id: string) => section(id)!.classList.contains("is-shut");
    const sum = (id: string) => section(id)!.querySelector(".fold-sum")!.textContent;
    expect(ids.map(shut)).toEqual([false, false, true]);
    expect(sum("mt-absences")).toBe("Olympiacos 6 listed · ASVEL 7 listed");
    fireEvent.click(section("mt-before")!.querySelector("button.fold-tg")!);
    fireEvent.click(section("mt-difficulty")!.querySelector("button.fold-tg")!);
    expect(sum("mt-before")).toBe("Not played yet");
    expect(sum("mt-difficulty")).toBe("Olympiacos 96% · ASVEL 4%");
  });

  it("summarise a missing win chance and a half not shown yet", () => {
    const { section } = renderMatch(matchProps(HALF), 400);
    expect(section("mt-absences")!.querySelector(".fold-sum")!.textContent).toBe("Hapoel TLV 4 listed · ASVEL not yet");
    const none = renderMatch(
      edit(SCHEDULED, (d) => {
        match(d).home.win_chance = null;
        match(d).away.win_chance = null;
      }),
      400,
    );
    fireEvent.click(none.section("mt-difficulty")!.querySelector("button.fold-tg")!);
    expect(none.section("mt-difficulty")!.querySelector(".fold-sum")!.textContent).toBe("Not available yet");
  });

  it("remember the visitor's choice", () => {
    const first = renderMatch(matchProps(), 400);
    fireEvent.click(first.section("mt-absences")!.querySelector("button.fold-tg")!);
    first.unmount();
    const again = renderMatch(matchProps(), 400);
    expect(again.section("mt-absences")!.classList.contains("is-shut")).toBe(false);
    expect(localStorage.getItem("efh-fold:match:mt-absences")).toBe("1");
  });
});
