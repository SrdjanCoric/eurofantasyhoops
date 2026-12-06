import { readFileSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FoldPage from "@/components/FoldPage";
import ClubDomestic from "@/components/ClubDomestic";
import { clubDomesticProps } from "@/lib/domestic";
import type { DomesticGame, SiteData } from "@/lib/site-data";
import { builtClub, clubProps } from "./club-helpers";
import { GAP, averages, code, game, inTokyo, line } from "./domestic-helpers";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

inTokyo();

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const words = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** Six of Real Madrid's players on its roster; four with domestic averages, one of them renamed "Ábel Llull". */
function madrid(games: (data: SiteData) => DomesticGame[], gap: typeof GAP | null = GAP) {
  return (data: SiteData) => {
    const c = (name: string) => code(data, name);
    const roster = ["Walter Tavares", "Facundo Campazzo", "Alberto Abalde", "Sergio Llull", "Gabriel Deck", "Eli Ndiaye"];
    const page = data.clubPages.clubs.MAD;
    page.roster = roster.map((name) => ({ ...page.roster[0], player_code: c(name) }));
    data.domestic.clubs.MAD = { league: "acb", gap, games: games(data) };
    data.domestic.players = {
      [c("Walter Tavares")]: averages(9, 11.4, 17.1, 6.3),
      [c("Facundo Campazzo")]: averages(5, 12.8, 18.7, 8.4),
      [c("Alberto Abalde")]: averages(8, 11.4, 18.1, 8.5),
      [c("Sergio Llull")]: averages(7, 11.4, 18.1, 9.9),
      // A Barcelona player: not on Madrid's roster, so not in its table.
      [c("Kevin Punter")]: averages(9, 20.0, 25.0),
    };
    data.players.find((p) => p.name === "Sergio Llull")!.name = "Ábel Llull";
  };
}

/** Two games in the gap, a third before it opens. */
const gapGames = (data: SiteData) => {
  const c = (name: string) => code(data, name);
  return [
    game(6, "2026-11-29T18:00:00Z", [line(c("Walter Tavares"), 30, 30)]),
    game(7, "2026-12-04T18:00:00Z", [line(c("Facundo Campazzo"), 25, 10)], { in_gap: true, home: false, club_score: 80, opponent_score: 90 }),
    game(8, "2026-12-06T23:30:00Z", [line(c("Walter Tavares"), 21, 14), line(c("Facundo Campazzo"), 30, 20), line(c("Alberto Abalde"), 21, 9)], {
      in_gap: true,
      unsure: [c("Sergio Llull")],
    }),
  ];
};

function props(edit: (data: SiteData) => void, club = "MAD") {
  const data = sampleData(edit);
  return clubDomesticProps(data, club);
}

const built = (edit: (data: SiteData) => void, club?: string) =>
  parse(renderToStaticMarkup(<FoldPage kind="club"><ClubDomestic {...props(edit, club)} /></FoldPage>)).querySelector("section")!;

function loaded(edit: (data: SiteData) => void, club?: string, width = 1280) {
  fakeMedia({ width, reduce: true });
  return render(<FoldPage kind="club"><ClubDomestic {...props(edit, club)} /></FoldPage>).container.querySelector("section")!;
}

const part = (card: Element, title: string) => [...card.querySelectorAll(".domgrid > div")].find((d) => words(d.querySelector("h3")) === title) ?? null;

describe("the club page's Domestic league card", () => {
  it("has the heading with the league name on its right", () => {
    const card = built(madrid(gapGames));
    expect(words(card.querySelector("h2"))).toBe("Domestic league Liga ACB");
    expect(words(card.querySelector("h2 .r"))).toBe("Liga ACB");
    expect(card.querySelector("a.backlink")).toBeNull();
  });

  it("lists roster players with a domestic game by PIR, then minutes, then name ignoring accents, each linked", () => {
    const players = part(built(madrid(gapGames)), "Players")!;
    expect([...players.querySelectorAll("thead th")].map(words)).toEqual(["Player", "GP", "Min", "PIR", "Pts"]);
    const rows = [...players.querySelectorAll("tbody tr")];
    expect(rows.map((tr) => [...tr.children].map(words))).toEqual([
      ["Facundo Campazzo", "5", "18.7", "12.8", "8.4"],
      ["Ábel Llull", "7", "18.1", "11.4", "9.9"],
      ["Alberto Abalde", "8", "18.1", "11.4", "8.5"],
      ["Walter Tavares", "9", "17.1", "11.4", "6.3"],
    ]);
    expect(rows[0].querySelector("a")!.getAttribute("href")).toBe("/player/facundo-campazzo/");
    expect(words(rows[0].querySelector("td:nth-child(4) b"))).toBe("12.8");
  });

  it("writes each name word by word and lets it wrap, so a long name does not push the Pts column off the card", () => {
    const players = part(built(madrid(gapGames)), "Players")!;
    const link = players.querySelector("tbody tr a")!;
    expect([...link.querySelectorAll(".nw")].map((w) => w.textContent)).toEqual(["Facundo", "Campazzo"]);
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toMatch(/\n#domestic-players td:first-child\{white-space:normal;/);
  });

  it("lists each game in the gap oldest first with who played, most minutes first, and who did not", () => {
    const between = part(built(madrid(gapGames)), "Between rounds")!;
    expect(words(between.querySelector(".cs"))).toBe("Before R16 · 3 Dec 22:45 to 10 Dec 20:45");
    const games = [...between.querySelectorAll(".dom-game")];
    expect(games.map((g) => words(g.querySelector(".dom-line")))).toEqual([
      "R7 · at Rival 7 · 4 Dec · L 80–90",
      "R8 · v Rival 8 · 7 Dec · W 90–80",
    ]);
    expect([...games[1].querySelectorAll(".dom-played li")].map(words)).toEqual([
      "Facundo Campazzo 30 min, 20 PIR",
      "Alberto Abalde 21 min, 9 PIR",
      "Walter Tavares 21 min, 14 PIR",
    ]);
    // Llull's line was dropped as ambiguous: he is in neither list.
    expect(words(games[1].querySelector(".dom-dnp"))).toBe("Did not play: Eli Ndiaye, Gabriel Deck");
    expect(words(games[0].querySelector(".dom-dnp"))).toBe("Did not play: Ábel Llull, Alberto Abalde, Eli Ndiaye, Gabriel Deck, Walter Tavares");
    expect(games[1].querySelector(".dom-played a")!.getAttribute("href")).toBe("/player/facundo-campazzo/");
  });

  it("leaves out the Did not play line when everyone played", () => {
    const everyone = (data: SiteData) => [
      game(8, "2026-12-06T23:30:00Z", data.clubPages.clubs.MAD.roster.map((r) => line(r.player_code, 10, 5)), { in_gap: true }),
    ];
    const between = part(built(madrid(everyone)), "Between rounds")!;
    expect(between.querySelector(".dom-dnp")).toBeNull();
    expect(between.querySelectorAll(".dom-played li")).toHaveLength(6);
  });

  it("shows the gap and game dates in the visitor's own zone once the page has loaded", () => {
    const between = part(loaded(madrid(gapGames)), "Between rounds")!;
    expect(words(between.querySelector(".cs"))).toBe("Before R16 · 4 Dec 06:45 to 11 Dec 04:45");
    expect(words(between.querySelectorAll(".dom-line")[0])).toBe("R7 · at Rival 7 · 5 Dec · L 80–90");
  });

  it("says the club played no game in the gap when none is in it", () => {
    const between = part(built(madrid((data) => gapGames(data).slice(0, 1))), "Between rounds")!;
    expect(words(between.querySelector(".cs"))).toBe("Before R16 · 3 Dec 22:45 to 10 Dec 20:45");
    expect(words(between.querySelector("p.muted"))).toBe("The club played no domestic game in this gap.");
    expect(between.querySelector(".dom-game")).toBeNull();
  });

  it("shows the Players part alone when the club has no gap", () => {
    const card = built(madrid(gapGames, null));
    expect(part(card, "Players")).not.toBeNull();
    expect(part(card, "Between rounds")).toBeNull();
    expect(words(card)).not.toContain("Between rounds");
  });
});

describe("the club card's empty states", () => {
  it("says the league is not read, with no league name in the heading", () => {
    const card = built(() => {}, "ZAL");
    expect(words(card.querySelector("h2"))).toBe("Domestic league");
    expect(words(card.querySelector(".empty-line"))).toBe("No domestic data. We do not read this club's league yet.");
    expect(card.querySelector("table")).toBeNull();
  });

  it("says no game is read yet for a covered club with none", () => {
    const card = built(madrid(() => []));
    expect(words(card.querySelector("h2 .r"))).toBe("Liga ACB");
    expect(words(card.querySelector(".empty-line"))).toBe("No domestic game read yet this season.");
    expect(card.querySelector("table")).toBeNull();
    expect(words(card)).not.toContain("Between rounds");
  });
});

describe("the club card on a phone", () => {
  it("starts closed with the players and the games in the gap in the summary line", () => {
    const card = loaded(madrid(gapGames), undefined, 390);
    expect(card.getAttribute("data-fold")).toBe("closed");
    expect(card.getAttribute("data-fold-id")).toBe("cl-domestic");
    expect(card.querySelector(".fold-tg")!.getAttribute("aria-expanded")).toBe("false");
    expect(words(card.querySelector(".fold-sum"))).toBe("4 players · 2 games before R16");
  });

  it.each([
    ["one game in the gap", madrid((data) => gapGames(data).slice(0, 2)), "MAD", "4 players · 1 game before R16"],
    ["no game in the gap", madrid((data) => gapGames(data).slice(0, 1)), "MAD", "4 players · no game since R15"],
    ["no gap", madrid(gapGames, null), "MAD", "4 players"],
    ["no game read", madrid(() => []), "MAD", "No domestic game read yet"],
    ["not covered", () => {}, "ZAL", "No domestic data"],
  ])("summarises %s", (_, edit, club, summary) => {
    expect(words(loaded(edit, club, 390).querySelector(".fold-sum"))).toBe(summary);
  });
});

describe("the built club page", () => {
  it("has the card below the tabs, outside every tab, marked as a section that starts closed", () => {
    const doc = builtClub(clubProps("MAD"));
    const card = doc.querySelector('[data-fold-id="cl-domestic"]')!;
    expect(card.getAttribute("data-fold")).toBe("closed");
    expect(words(card)).toContain("Domestic league");
    expect(words(card)).toContain("Liga ACB");
    expect(card.closest('[id^="tab-"]')).toBeNull();
    const tabs = doc.querySelector("#tab-overview")!;
    expect(tabs.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says No domestic data on a club whose league is not read", () => {
    expect(words(builtClub(clubProps("ZAL")).querySelector('[data-fold-id="cl-domestic"]'))).toContain("No domestic data");
  });
});
