import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerDomestic from "@/components/PlayerDomestic";
import { playerDomesticProps } from "@/lib/domestic";
import type { DomesticGame, DomesticPlayer, SiteData } from "@/lib/site-data";
import { GAP, averages, code, game, inTokyo, line } from "./domestic-helpers";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/walter-tavares/",
}));

inTokyo();

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const words = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** Real Madrid with `games` read and its gap; Walter Tavares with `stats` (none when null). */
function madrid(games: (data: SiteData) => DomesticGame[], gap: typeof GAP | null = GAP, stats: DomesticPlayer | null = averages(9, 11.4, 17.1)) {
  return (data: SiteData) => {
    data.domestic.clubs.MAD = { league: "acb", gap, games: games(data) };
    const tavares = code(data, "Walter Tavares");
    delete data.domestic.players[tavares];
    if (stats) data.domestic.players[tavares] = stats;
  };
}

function props(edit: (data: SiteData) => void, name = "Walter Tavares") {
  const data = sampleData(edit);
  return playerDomesticProps(data, data.players.find((p) => p.name === name)!);
}

/** The card as built, before any script runs (times in CET). */
const built = (edit: (data: SiteData) => void, name?: string) =>
  parse(renderToStaticMarkup(<FoldPage kind="player"><PlayerDomestic {...props(edit, name)} /></FoldPage>)).querySelector("section")!;

/** The card after the page has loaded (times in the visitor's zone), at desktop width unless said. */
function loaded(edit: (data: SiteData) => void, name?: string, width = 1280) {
  fakeMedia({ width, reduce: true });
  return render(<FoldPage kind="player"><PlayerDomestic {...props(edit, name)} /></FoldPage>).container.querySelector("section")!;
}

/** Seven games of rounds 1 to 7 on 1 to 7 November; Tavares has no line in round 4. */
const season = (data: SiteData) => {
  const tavares = code(data, "Walter Tavares");
  return [1, 2, 3, 4, 5, 6, 7].map((r) =>
    game(r, `2026-11-0${r}T18:00:00Z`, r === 4 ? [] : [line(tavares, 10 + r, 2 * r, 20 + r, r, r % 3)]),
  );
};

/** Three games in the gap: he played the first, sat out the second, and his line in the third was dropped as ambiguous. */
const gapGames = (data: SiteData) => {
  const tavares = code(data, "Walter Tavares");
  const other = code(data, "Facundo Campazzo");
  return [
    ...season(data),
    game(8, "2026-12-06T23:30:00Z", [line(tavares, 21.0, 14)], { in_gap: true }),
    game(9, "2026-12-08T18:00:00Z", [line(other, 30, 20)], { in_gap: true }),
    game(10, "2026-12-09T18:00:00Z", [line(other, 30, 20)], { in_gap: true, unsure: [tavares] }),
    game(11, "2026-12-13T18:00:00Z", [line(tavares, 25, 10)]),
  ];
};

describe("the player page's Domestic league card", () => {
  it("has the heading, the league count and his season line", () => {
    const card = built(madrid(season));
    expect(words(card.querySelector("h2"))).toBe("Domestic league");
    const meta = [...card.querySelectorAll(".inline-meta")].map(words);
    expect(meta.slice(0, 2)).toEqual(["1 league", "Liga ACB · 9 games this season · average 11.4 PIR, 17.1 MIN"]);
    expect(words(card.querySelectorAll(".inline-meta")[1].querySelector("b"))).toBe("Liga ACB");
  });

  it("lists his five most recent domestic games played, newest first, PIR in bold", () => {
    const card = built(madrid(season));
    const table = card.querySelector("table")!;
    expect([...table.querySelectorAll("thead th")].map(words)).toEqual(["Last 5", "Min", "PIR", "PTS", "REB", "AST"]);
    const rows = [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map(words));
    expect(rows).toEqual([
      ["R7 · Rival 7 7 Nov", "17", "14", "27", "7", "1"],
      ["R6 · Rival 6 6 Nov", "16", "12", "26", "6", "0"],
      ["R5 · Rival 5 5 Nov", "15", "10", "25", "5", "2"],
      ["R3 · Rival 3 3 Nov", "13", "6", "23", "3", "0"],
      ["R2 · Rival 2 2 Nov", "12", "4", "22", "2", "2"],
    ]);
    expect(words(table.querySelector("tbody tr td:nth-child(3) b"))).toBe("14");
  });

  it("compares his domestic and EuroLeague minutes, and leaves the line out with no EuroLeague game", () => {
    expect([...built(madrid(season)).querySelectorAll(".foot")].map(words)).toContain(
      "He plays 17.1 minutes a game in Liga ACB and 20.5 in the EuroLeague.",
    );
    const none = built(madrid(season, GAP, averages(9, 11.4, 17.1, 8.5, null)));
    expect(words(none)).not.toContain("He plays");
  });

  it("lists each game in the gap: played with minutes and PIR, or did not play; a dropped line leaves the game out", () => {
    const part = built(madrid(gapGames)).querySelector(".dom-gap")!;
    expect(words(part.querySelector(".inline-meta"))).toBe("Between rounds · before R16 · 3 Dec 22:45 to 10 Dec 20:45");
    expect([...part.querySelectorAll("li")].map(words)).toEqual([
      "R8 · Rival 8 · 7 Dec · 21 min, 14 PIR",
      "R9 · Rival 9 · 8 Dec · did not play",
    ]);
  });

  it("shows the gap and game dates in the visitor's own zone once the page has loaded", () => {
    const part = loaded(madrid(gapGames)).querySelector(".dom-gap")!;
    expect(words(part.querySelector(".inline-meta"))).toBe("Between rounds · before R16 · 4 Dec 06:45 to 11 Dec 04:45");
    expect([...part.querySelectorAll("li")].map(words)).toEqual([
      "R8 · Rival 8 · 7 Dec · 21 min, 14 PIR",
      "R9 · Rival 9 · 9 Dec · did not play",
    ]);
  });

  it("says the club played no game in the gap when none is in it, and leaves the part out with no gap", () => {
    const part = built(madrid(season)).querySelector(".dom-gap")!;
    expect(words(part.querySelector(".inline-meta"))).toBe("Between rounds · before R16 · 3 Dec 22:45 to 10 Dec 20:45");
    expect(words(part.querySelector(".foot"))).toBe("Real Madrid played no domestic game in this gap.");
    expect(part.querySelector("li")).toBeNull();
    const none = built(madrid(gapGames, null));
    expect(none.querySelector(".dom-gap")).toBeNull();
    expect(words(none)).not.toContain("Between rounds");
  });
});

describe("the player card's gap for special cases", () => {
  it("does not claim the club played none when every gap game was dropped for him", () => {
    const edit = madrid((data) => {
      const other = code(data, "Facundo Campazzo");
      return [game(8, "2026-12-06T23:30:00Z", [line(other, 30, 20)], { in_gap: true, unsure: [code(data, "Walter Tavares")] })];
    });
    const part = built(edit).querySelector(".dom-gap")!;
    expect(part.querySelector("li")).toBeNull();
    expect(words(part)).not.toContain("played no domestic game");
  });

  it("lists only played gap games for a player who is not on the club's roster", () => {
    const edit = (data: SiteData) => {
      madrid(gapGames)(data);
      const roster = data.clubPages.clubs.MAD.roster;
      data.clubPages.clubs.MAD.roster = roster.filter((r) => r.player_code !== code(data, "Walter Tavares"));
    };
    expect([...built(edit).querySelectorAll(".dom-gap li")].map(words)).toEqual(["R8 · Rival 8 · 7 Dec · 21 min, 14 PIR"]);
  });
});

describe("the player card's empty states", () => {
  it("says the league is not read for a club outside the covered leagues", () => {
    const card = built(() => {}, "Jonas Valanciunas");
    expect(words(card.querySelector("h2"))).toBe("Domestic league");
    expect(words(card.querySelector(".empty-line"))).toBe("No domestic data. We do not read this club's league yet.");
    expect(card.querySelector("table")).toBeNull();
    expect(words(card)).not.toContain("Between rounds");
  });

  it("says no game is read yet for a covered club with none", () => {
    const card = built(madrid(() => [], GAP, null));
    expect(words(card.querySelector(".empty-line"))).toBe("No domestic game read yet this season.");
    expect(card.querySelector("table")).toBeNull();
    expect(words(card)).not.toContain("Between rounds");
  });

  it("names the league, says he has not played, and still lists the gap for a player with no game played", () => {
    const card = built(
      madrid((data) => gapGames(data).map((g) => ({ ...g, lines: g.lines.filter((l) => l.player_code !== code(data, "Walter Tavares")) })), GAP, null),
    );
    expect(words(card.querySelector(".inline-meta b"))).toBe("Liga ACB");
    expect(words(card.querySelector(".empty-line"))).toBe("He has not played a domestic game this season.");
    expect(card.querySelector("table")).toBeNull();
    expect([...card.querySelectorAll(".dom-gap li")].map(words)).toEqual([
      "R8 · Rival 8 · 7 Dec · did not play",
      "R9 · Rival 9 · 8 Dec · did not play",
    ]);
  });
});

describe("the player card on a phone", () => {
  it("starts closed with his league, PIR and games in the summary line", () => {
    const card = loaded(madrid(season), undefined, 390);
    expect(card.getAttribute("data-fold")).toBe("closed");
    expect(card.getAttribute("data-fold-id")).toBe("pl-domestic");
    expect(card.querySelector(".fold-tg")!.getAttribute("aria-expanded")).toBe("false");
    expect(words(card.querySelector(".fold-sum"))).toBe("Liga ACB · 11.4 PIR in 9 games");
  });

  it.each([
    ["one game", madrid(season, GAP, averages(1, 6, 12)), "Walter Tavares", "Liga ACB · 6.0 PIR in 1 game"],
    ["not covered", () => {}, "Jonas Valanciunas", "No domestic data"],
    ["no game played", madrid(season, GAP, null), "Walter Tavares", "No domestic game played"],
    ["no game read", madrid(() => [], GAP, null), "Walter Tavares", "No domestic game played"],
  ])("summarises %s", (_, edit, name, summary) => {
    expect(words(loaded(edit, name, 390).querySelector(".fold-sum"))).toBe(summary);
  });
});

describe("the built player page", () => {
  it("has the Domestic league card beside the opponents card, marked as a section that starts closed", async () => {
    const doc = parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug: "walter-tavares" }) })));
    const card = doc.querySelector('[data-fold-id="pl-domestic"]')!;
    expect(card.getAttribute("data-fold")).toBe("closed");
    expect(words(card)).toContain("Domestic league");
    expect(words(card)).toContain("Liga ACB");
    expect(card.closest(".grid")!.querySelector('[data-fold-id="pl-opponents"]')).not.toBeNull();
  });
});
