import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { HeadToHeadMeeting, HeadToHeadPair, HeadToHeadPlayer, SiteData } from "@/lib/site-data";
import { hintText } from "./hint-helpers";
import { builtMatch, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";

// The visitor's own time zone for this file: far from Central Europe, so the two cannot agree.
const before = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});
afterAll(() => {
  process.env.TZ = before;
});
beforeEach(() => localStorage.clear());

// The scheduled page is Olympiacos (OLY, home) v ASVEL (ASV, away); their pair's key is "ASV-OLY".
const PAPANIKOLAOU = "001255";
const DUNSTON = "003048";
const VEZENKOV = "003469";
const JACKSON = "000229";

const row = (player: string, games: number, pir: number, fantasy_points: number): HeadToHeadPlayer => ({ player, games, pir, fantasy_points });

const label = (season: string) => {
  const start = Number(season.slice(1));
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
};

function meeting(id: string, home: string, away: string, home_score: number, away_score: number, date: string | null, stage: string): HeadToHeadMeeting {
  const [season, code] = id.split("-");
  const phase = stage.startsWith("R") ? "RS" : stage === "Playoffs" ? "PO" : "FF";
  return {
    id,
    season,
    season_label: label(season),
    game_code: Number(code),
    date,
    round: stage.startsWith("R") ? Number(stage.slice(1)) : 35,
    phase,
    stage,
    home,
    away,
    home_score,
    away_score,
  };
}

/** Twelve meetings, newest first: one this season, then earlier seasons. */
const MEETINGS: HeadToHeadMeeting[] = [
  meeting("E2026-90", "ASV", "OLY", 70, 85, "2026-11-01T19:00:00Z", "R10"),
  // 21:00 on 16 January in Central Europe, 05:00 on 17 January in Tokyo.
  meeting("E2025-220", "OLY", "ASV", 80, 61, "2026-01-16T20:00:00Z", "R22"),
  meeting("E2024-300", "OLY", "ASV", 77, 79, "2025-04-22T18:00:00Z", "Playoffs"),
  meeting("E2023-330", "ASV", "OLY", 66, 78, null, "Final Four"),
  ...Array.from({ length: 8 }, (_, i) => meeting(`E2023-${100 - i}`, "OLY", "ASV", 90, 80, `2024-01-${String(20 - i).padStart(2, "0")}T19:00:00Z`, `R${20 - i}`)),
];

function pair(change?: (p: HeadToHeadPair) => void): HeadToHeadPair {
  const p: HeadToHeadPair = {
    games: 40,
    clubs: [
      { club: "ASV", wins: 18, average_points: 77.1, average_margin: -3.3, players: [] },
      {
        club: "OLY",
        wins: 22,
        average_points: 80.4,
        average_margin: 3.3,
        players: [row(PAPANIKOLAOU, 6, 16.7, 18.1), row(DUNSTON, 6, 15.2, 16.5), row(VEZENKOV, 4, 18.5, 19.8)],
      },
    ],
    meetings: MEETINGS,
  };
  change?.(p);
  return p;
}

const withPair = (change?: (p: HeadToHeadPair) => void) =>
  matchProps(SCHEDULED, (d: SiteData) => {
    d.headToHead.pairs["ASV-OLY"] = pair(change);
  });

const NONE = (p: HeadToHeadPair) => {
  p.games = 0;
  p.meetings = [];
  for (const side of p.clubs) Object.assign(side, { wins: 0, average_points: null, average_margin: null, players: [] });
};

const panel = (doc: Document | HTMLElement) => doc.querySelector("#tab-h2h")!;
const card = (doc: Document | HTMLElement, id: string) => doc.querySelector(`[data-fold-id="${id}"]`) as HTMLElement | null;

describe("the Head to head tab", () => {
  it("holds the record, the last meetings and the two player cards stacked, home club first, GP and Fantasy pts explained on hover (long-press)", () => {
    const tab = panel(builtMatch(withPair()));
    expect([...tab.children].map((c) => c.getAttribute("data-fold-id") ?? c.className)).toEqual([
      "mt-h2h",
      "mt-meetings",
      "mt-vs-oly",
      "mt-vs-asv",
    ]);
    const headings = [...card(tab as HTMLElement, "mt-vs-oly")!.querySelectorAll("thead th")];
    expect(headings.map((th) => [text(th), hintText(th)])).toEqual([
      ["Player", null],
      ["GP", "Games played against this opponent"],
      ["PIR", null],
      ["Fantasy pts", "Fantasy points per game"],
    ]);
  });
});

describe("the Head-to-head record card", () => {
  it("names the loaded seasons and shows the page's home club left, its wins first, and the games", () => {
    const doc = builtMatch(withPair());
    const rec = card(doc, "mt-h2h")!;
    expect(text(rec.querySelector("h2"))).toBe("Head-to-head record");
    expect(text(rec.querySelector(".ch .cs"))).toBe("seasons 2023-24 to 2026-27");
    const [left, big, right] = [...rec.querySelector(".h2h")!.children];
    expect([text(left), big.firstChild!.textContent, text(right)]).toEqual(["Olympiacos", "22–18", "ASVEL"]);
    expect(left.querySelector(".crest")).not.toBeNull();
    expect(right.querySelector(".crest")).not.toBeNull();
    expect(text(big.querySelector("small"))).toBe("40 games");
  });

  it("on a phone puts each crest over its club name, so a long name does not run into the score", () => {
    const rec = card(builtMatch(withPair()), "mt-h2h")!;
    const [left, , right] = [...rec.querySelector(".h2h")!.children];
    expect(text(left.querySelector(".nm"))).toBe("Olympiacos");
    expect(text(right.querySelector(".nm"))).toBe("ASVEL");
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    const phone = [...css.matchAll(/@media \(max-width:560px\)\{([\s\S]*?)\n\}/g)].map((m) => m[1]).find((b) => b.includes(".match .h2h"))!;
    expect(phone).toMatch(/\.match \.h2h \.side\{flex-direction:column;/);
    expect(phone).toMatch(/\.match \.h2h \.side\.r\{flex-direction:column-reverse\}/);
    expect(phone).toMatch(/\.match \.h2h \.side \.nm\{max-width:100%;overflow-wrap:anywhere\}/);
  });

  it("shows the home club's average margin with a sign and both average points to one decimal, home first", () => {
    const tiles = (props = withPair()) =>
      [...card(builtMatch(props), "mt-h2h")!.querySelectorAll(".tiles .tile")].map((t) => [text(t.querySelector("b")), text(t.querySelector("span"))]);
    expect(tiles()).toEqual([
      ["+3.3", "Average margin (OLY)"],
      ["80.4–77.1", "Average points"],
    ]);
    const behind = withPair((p) => {
      Object.assign(p.clubs[0], { average_points: 81.26, average_margin: 2.26 });
      Object.assign(p.clubs[1], { average_points: 79.0, average_margin: -2.26 });
    });
    expect(tiles(behind)).toEqual([
      ["−2.3", "Average margin (OLY)"],
      ["79.0–81.3", "Average points"],
    ]);
    const level = withPair((p) => {
      p.clubs[0].average_margin = 0.02;
      p.clubs[1].average_margin = -0.02;
    });
    expect(tiles(level)[0][0]).toBe("0.0");
  });

  it("with no meetings shows only a sentence, and no Last meetings card", () => {
    const doc = builtMatch(withPair(NONE));
    const rec = card(doc, "mt-h2h")!;
    expect(text(rec.querySelector(".fold-body"))).toBe(
      "These clubs have not met in the loaded seasons.",
    );
    expect(rec.querySelector(".h2h")).toBeNull();
    expect(rec.querySelector(".tiles")).toBeNull();
    expect(card(doc, "mt-meetings")).toBeNull();
  });

  it("says one game, not one games", () => {
    const doc = builtMatch(
      withPair((p) => {
        p.games = 1;
        p.meetings = MEETINGS.slice(0, 1);
        p.clubs[0].wins = 0;
        p.clubs[1].wins = 1;
      }),
    );
    const big = card(doc, "mt-h2h")!.querySelector(".h2h .big")!;
    expect([big.firstChild!.textContent, text(big.querySelector("small"))]).toEqual(["1–0", "1 game"]);
  });
});

describe("the Last meetings card", () => {
  const rows = (doc: Document | HTMLElement) => [...card(doc, "mt-meetings")!.querySelectorAll(".gm")] as HTMLElement[];
  const cells = (r: Element) => {
    const [home, mid, away] = [...r.children];
    return [text(home), [...mid.children].filter((c) => c.tagName === "SPAN").map((s) => `${s.textContent}${s.classList.contains("win") ? "*" : ""}`).join(" : "), text(mid.querySelector("small")), text(away)];
  };

  it("has the sub-heading and at most the ten newest meetings, newest first", () => {
    const doc = builtMatch(withPair());
    expect(text(card(doc, "mt-meetings")!.querySelector(".ch .cs"))).toBe("home team on the left · winner's score highlighted");
    expect(rows(doc)).toHaveLength(10);
    expect(rows(doc).map((r) => text(r.querySelector("small")).replace(/^\d+ \w+ \d{4} · /, ""))).toEqual([
      "2026-27 · R10",
      "2025-26 · R22",
      "2024-25 · Playoffs",
      "2023-24 · Final Four",
      "2023-24 · R20",
      "2023-24 · R19",
      "2023-24 · R18",
      "2023-24 · R17",
      "2023-24 · R16",
      "2023-24 · R15",
    ]);
  });

  it("puts that meeting's home club left with its abbreviation and highlights the winner's score", () => {
    const [first, second, third] = rows(builtMatch(withPair()));
    expect(cells(first)).toEqual(["ASV", "70 : 85*", "1 Nov 2026 · 2026-27 · R10", "OLY"]);
    expect(cells(second)).toEqual(["OLY", "80* : 61", "16 Jan 2026 · 2025-26 · R22", "ASV"]);
    expect(cells(third)).toEqual(["OLY", "77 : 79*", "22 Apr 2025 · 2024-25 · Playoffs", "ASV"]);
    expect(first.querySelectorAll(".crest")).toHaveLength(2);
  });

  it("leaves the date out when the schedule has none", () => {
    expect(cells(rows(builtMatch(withPair()))[3])[2]).toBe("2023-24 · Final Four");
  });

  it("links a meeting of this season to its match page and leaves earlier meetings as plain rows", () => {
    const [first, ...rest] = rows(builtMatch(withPair()));
    expect([first.tagName, first.getAttribute("href")]).toEqual(["A", "/match/E2026-90/"]);
    for (const r of rest) {
      expect(r.tagName).toBe("DIV");
      expect(r.hasAttribute("href")).toBe(false);
    }
  });

  it("dates a meeting in Central European time in the built page and in the visitor's zone once loaded", () => {
    expect(cells(rows(builtMatch(withPair()))[1])[2]).toBe("16 Jan 2026 · 2025-26 · R22");
    const { container } = renderMatch(withPair());
    expect(cells(rows(container)[1])[2]).toBe("17 Jan 2026 · 2025-26 · R22");
  });
});

describe("the Players against this opponent cards", () => {
  const table = (doc: Document | HTMLElement, id: string) => card(doc, id)!.querySelector("table")!;
  const names = (t: Element) => [...t.querySelectorAll("tbody tr")].map((r) => text(r.querySelector("td")));

  it("are headed with the players' club and list Player, GP, PIR and Fantasy pts with PIR bold and no photos", () => {
    const doc = builtMatch(withPair());
    const oly = card(doc, "mt-vs-oly")!;
    expect(text(oly.querySelector("h2"))).toBe("Players against this opponent Olympiacos");
    expect(text(card(doc, "mt-vs-asv")!.querySelector("h2"))).toBe("Players against this opponent ASVEL");
    const t = table(doc, "mt-vs-oly");
    expect([...t.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Player", "GP", "PIR", "Fantasy pts"]);
    const first = t.querySelector("tbody tr")!;
    expect([...first.children].map((td) => text(td))).toEqual(["Kostas Papanikolaou", "6", "16.7", "18.1"]);
    expect(first.querySelector("a")!.getAttribute("href")).toBe("/player/kostas-papanikolaou/");
    expect(first.children[2].querySelector("b")!.textContent).toBe("16.7");
    expect(first.children[3].querySelector("b")).toBeNull();
    expect(t.querySelector("img, .av, .ph")).toBeNull();
    expect(names(t)).toEqual(["Kostas Papanikolaou", "Bryant Dunston", "Sasha Vezenkov"]);
  });

  it("say under the table that earlier seasons' fantasy points are worked out from the box score", () => {
    // Tamir Blatt's 15.9 against ASVEL on match/E2026-151 includes past-season games, for which the
    // game publishes no score.
    const oly = card(builtMatch(withPair()), "mt-vs-oly")!;
    expect(text(oly.querySelector("p.note"))).toBe("Earlier seasons' fantasy points are worked out from the box score.");
    expect(card(builtMatch(withPair()), "mt-vs-asv")!.querySelector("p.note")).toBeNull();
  });

  it("sort on a header click, highest first, and reverse on a second click", () => {
    const { container } = renderMatch(withPair());
    const t = table(container, "mt-vs-oly");
    const header = (label: string) => [...t.querySelectorAll("th")].find((th) => th.textContent === label)!;

    fireEvent.click(header("PIR"));
    expect(names(t)).toEqual(["Sasha Vezenkov", "Kostas Papanikolaou", "Bryant Dunston"]);
    expect(header("PIR").getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(header("PIR"));
    expect(names(t)).toEqual(["Bryant Dunston", "Kostas Papanikolaou", "Sasha Vezenkov"]);
    expect(header("PIR").getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(header("Fantasy pts"));
    expect(names(t)).toEqual(["Sasha Vezenkov", "Kostas Papanikolaou", "Bryant Dunston"]);
    fireEvent.click(header("GP"));
    expect(names(t)).toEqual(["Kostas Papanikolaou", "Bryant Dunston", "Sasha Vezenkov"]);
    fireEvent.click(header("Player"));
    expect(names(t)).toEqual(["Bryant Dunston", "Kostas Papanikolaou", "Sasha Vezenkov"]);
  });

  it("show a line instead of the table when no player on the roster has faced the opponent", () => {
    const asv = card(builtMatch(withPair()), "mt-vs-asv")!;
    expect(asv.querySelector("table")).toBeNull();
    expect(text(asv.querySelector("p"))).toBe("No player on this roster has faced this opponent in the loaded seasons.");
  });
});

describe("the four cards on a phone", () => {
  const IDS = ["mt-h2h", "mt-meetings", "mt-vs-oly", "mt-vs-asv"];
  const sum = (el: HTMLElement | null) => el!.querySelector(".fold-sum")!.textContent;

  it("are collapsible sections: the record starts open and the other three closed in the built page", () => {
    const doc = builtMatch(withPair());
    expect(IDS.map((id) => card(doc, id)!.getAttribute("data-fold"))).toEqual(["open", "closed", "closed", "closed"]);
  });

  it("start as the mock-up does and summarise the live data while closed", () => {
    const { section } = renderMatch(withPair(), 400);
    expect(IDS.map((id) => section(id)!.classList.contains("is-shut"))).toEqual([false, true, true, true]);
    // 19:00 UTC on 1 November is already 2 November in the visitor's zone (Tokyo).
    expect(sum(section("mt-meetings"))).toBe("Last: Olympiacos 85–70, 2 Nov 2026");
    expect(sum(section("mt-vs-oly"))).toBe("Vezenkov 19.8 fantasy pts · Papanikolaou 18.1");
    expect(sum(section("mt-vs-asv"))).toBe("No player has faced this opponent");
    fireEvent.click(section("mt-h2h")!.querySelector("button.fold-tg")!);
    expect(sum(section("mt-h2h"))).toBe("Olympiacos 22–18 in 40 games");
  });

  it("name the leader, or the home club when level, and say when the clubs never met", () => {
    const record = (props: ReturnType<typeof withPair>) => {
      const { section, unmount } = renderMatch(props, 400);
      fireEvent.click(section("mt-h2h")!.querySelector("button.fold-tg")!);
      const shown = sum(section("mt-h2h"));
      unmount();
      localStorage.clear();
      return shown;
    };
    const wins = (asv: number, oly: number) => (p: HeadToHeadPair) => {
      p.clubs[0].wins = asv;
      p.clubs[1].wins = oly;
    };
    expect(record(withPair(wins(22, 18)))).toBe("ASVEL 22–18 in 40 games");
    expect(record(withPair(wins(20, 20)))).toBe("Olympiacos 20–20 in 40 games");
    expect(record(withPair(NONE))).toBe("No meetings in the loaded seasons");
  });

  it("summarise a club with one player row by his games", () => {
    const { section } = renderMatch(
      withPair((p) => {
        p.clubs[0].players = [row(JACKSON, 3, 4.6, 5.04)];
      }),
      400,
    );
    expect(sum(section("mt-vs-asv"))).toBe("Jackson 5.0 fantasy pts in 3 games");
  });
});
