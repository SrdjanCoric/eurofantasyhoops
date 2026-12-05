import { render } from "@testing-library/react";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import FoldPage from "@/components/FoldPage";
import DomesticDashboard from "@/components/DomesticDashboard";
import { dashboardDomesticProps } from "@/lib/domestic";
import { checkSiteData, type SiteData } from "@/lib/site-data";
import { code, game, inTokyo, line } from "./domestic-helpers";
import { fakeMedia } from "./fold-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

inTokyo();

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const words = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const image = (file: string | null) => (file === null ? null : `/${file}`);
/** The text a reader hears: placeholder crest initials are aria-hidden and left out. */
const heard = (el: Element | null) => {
  const copy = el!.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  return words(copy);
};

/** No game of any club in its gap. */
const quiet = (data: SiteData) => {
  for (const club of Object.values(data.domestic.clubs)) club.games = club.games.map((g) => ({ ...g, in_gap: false }));
};

/**
 * Valencia played in its gap on 5 Dec, Barcelona and Real Madrid at the same moment on 6 Dec (so
 * Barcelona comes first by name), and Real Madrid again on 8 Dec; Baskonia played before its gap.
 * Only Valencia's and Madrid's rosters are cut down, to keep the lists short.
 */
const busy = (data: SiteData) => {
  quiet(data);
  const c = (name: string) => code(data, name);
  data.clubPages.clubs.PAM.roster = data.clubPages.clubs.PAM.roster.slice(0, 2);
  data.clubPages.clubs.MAD.roster = ["Walter Tavares", "Facundo Campazzo", "Sergio Llull"].map((name) => ({
    ...data.clubPages.clubs.MAD.roster[0],
    player_code: c(name),
  }));
  const pam = data.clubPages.clubs.PAM.roster.map((r) => r.player_code);
  data.domestic.clubs.PAM.games.push(game(10, "2026-12-05T18:00:00Z", [line(pam[0], 22, 15)], { in_gap: true, opponent: "Río Breogán" }));
  data.domestic.clubs.BAR.games.push(game(10, "2026-12-06T23:30:00Z", [line(c("Kevin Punter"), 28, 18)], { in_gap: true, home: false }));
  data.domestic.clubs.MAD.games.push(
    game(10, "2026-12-06T23:30:00Z", [line(c("Walter Tavares"), 21, 14), line(c("Facundo Campazzo"), 30, 20)], { in_gap: true }),
    game(11, "2026-12-08T18:00:00Z", [line(c("Sergio Llull"), 18, 7)], { in_gap: true, club_score: 70, opponent_score: 71 }),
  );
  data.domestic.clubs.BAS.games.push(game(10, "2026-12-03T18:00:00Z", [], { in_gap: false }));
};

function props(edit: (data: SiteData) => void) {
  return dashboardDomesticProps(sampleData(edit), image);
}

const built = (edit: (data: SiteData) => void) =>
  parse(renderToStaticMarkup(<FoldPage kind="dashboard"><DomesticDashboard {...props(edit)} /></FoldPage>)).querySelector("section")!;

function loaded(edit: (data: SiteData) => void, width = 1280) {
  fakeMedia({ width, reduce: true });
  return render(<FoldPage kind="dashboard"><DomesticDashboard {...props(edit)} /></FoldPage>).container.querySelector("section")!;
}

describe("the dashboard's Domestic leagues between rounds card", () => {
  it("has the heading with the next round on its right", () => {
    const card = built(busy);
    expect(words(card.querySelector("h2"))).toBe("Domestic leagues between rounds before R16");
    expect(words(card.querySelector("h2 .r"))).toBe("before R16");
  });

  it("has one block per covered club with a game in its gap, by game date and then club name", () => {
    const blocks = [...built(busy).querySelectorAll(".dom-club")];
    expect(blocks.map((b) => heard(b.querySelector(".dom-club-head")))).toEqual([
      "Valencia Liga ACB",
      "Barcelona Liga ACB",
      "Real Madrid Liga ACB",
    ]);
    expect(blocks[0].querySelector(".dom-club-head .crest")).not.toBeNull();
  });

  it("shows each game with who played and who did not, the names linked", () => {
    const [, , madrid] = [...built(busy).querySelectorAll(".dom-club")];
    const games = [...madrid.querySelectorAll(".dom-game")];
    expect(games.map((g) => words(g.querySelector(".dom-line")))).toEqual([
      "R10 · v Rival 10 · 7 Dec · W 90–80",
      "R11 · v Rival 11 · 8 Dec · L 70–71",
    ]);
    expect([...games[0].querySelectorAll(".dom-played li")].map(words)).toEqual([
      "Facundo Campazzo 30 min, 20 PIR",
      "Walter Tavares 21 min, 14 PIR",
    ]);
    expect(words(games[0].querySelector(".dom-dnp"))).toBe("Did not play: Sergio Llull");
    expect(words(games[1].querySelector(".dom-dnp"))).toBe("Did not play: Facundo Campazzo, Walter Tavares");
    expect(games[0].querySelector(".dom-played a")!.getAttribute("href")).toBe("/player/facundo-campazzo/");
    expect(games[1].querySelector(".dom-dnp a")!.getAttribute("href")).toBe("/player/facundo-campazzo/");
  });

  it("lists a roster player with no domestic game at all under Did not play", () => {
    const edit = (data: SiteData) => {
      busy(data);
      delete data.domestic.players[code(data, "Sergio Llull")];
    };
    const [, , madrid] = [...built(edit).querySelectorAll(".dom-club")];
    expect(words(madrid.querySelector(".dom-dnp"))).toBe("Did not play: Sergio Llull");
  });

  it("shows game dates in the visitor's own zone once the page has loaded", () => {
    const [, , madrid] = [...loaded(busy).querySelectorAll(".dom-club")];
    expect([...madrid.querySelectorAll(".dom-line")].map(words)).toEqual([
      "R10 · v Rival 10 · 7 Dec · W 90–80",
      "R11 · v Rival 11 · 9 Dec · L 70–71",
    ]);
  });

  it("ends with the coverage line", () => {
    expect(words([...built(busy).querySelectorAll("p.muted")].at(-1)!)).toBe("Domestic data covers Liga ACB only for now.");
  });
});

describe("the dashboard card with nothing to list", () => {
  it("says no club played since the last round", () => {
    const card = built(quiet);
    expect(card.querySelector(".dom-club")).toBeNull();
    expect([...card.querySelectorAll("p")].map(words)).toEqual([
      "No club played a domestic game since round 15.",
      "Domestic data covers Liga ACB only for now.",
    ]);
  });

  it("says no club played before round 1 when round 1 is next", () => {
    const card = built((data) => {
      quiet(data);
      data.status.next_round = 1;
    });
    expect(words(card.querySelector("p"))).toBe("No club played a domestic game before round 1.");
    expect(words(card.querySelector("h2 .r"))).toBe("before R1");
  });

  it("says no round is scheduled, with nothing on the right of the heading, when there is no next round", () => {
    const card = built((data) => {
      busy(data);
      data.status.next_round = null;
    });
    expect(words(card.querySelector("h2"))).toBe("Domestic leagues between rounds");
    expect(card.querySelector("h2 .r")).toBeNull();
    expect(card.querySelector(".dom-club")).toBeNull();
    expect([...card.querySelectorAll("p")].map(words)).toEqual(["No round is scheduled.", "Domestic data covers Liga ACB only for now."]);
  });
});

describe("the dashboard card on a phone", () => {
  it("starts closed with the clubs that played in the summary line", () => {
    const card = loaded(busy, 390);
    expect(card.getAttribute("data-fold")).toBe("closed");
    expect(card.getAttribute("data-fold-id")).toBe("dash-domestic");
    expect(card.querySelector(".fold-tg")!.getAttribute("aria-expanded")).toBe("false");
    expect(words(card.querySelector(".fold-sum"))).toBe("3 clubs played before R16");
  });

  const only = (data: SiteData) => {
    quiet(data);
    data.domestic.clubs.PAM.games.push(game(10, "2026-12-05T18:00:00Z", [], { in_gap: true }));
  };
  it.each([
    ["one club", only, "1 club played before R16"],
    ["no club", quiet, "No domestic games since round 15"],
    [
      "round 1 next",
      (data: SiteData) => {
        quiet(data);
        data.status.next_round = 1;
      },
      "No domestic games before round 1",
    ],
    [
      "no next round",
      (data: SiteData) => {
        busy(data);
        data.status.next_round = null;
      },
      "No round is scheduled",
    ],
  ])("summarises %s", (_, edit, summary) => {
    expect(words(loaded(edit, 390).querySelector(".fold-sum"))).toBe(summary);
  });
});

describe("the built dashboard", () => {
  it("has the card between the filter card and the All players heading, marked as a section that starts closed", () => {
    const doc = parse(renderToStaticMarkup(<Home />));
    const card = doc.querySelector('[data-fold-id="dash-domestic"]')!;
    expect(card.getAttribute("data-fold")).toBe("closed");
    expect(words(card.querySelector("h2"))).toContain("Domestic leagues between rounds");
    const filters = doc.querySelector(".players-filters")!;
    const heading = doc.querySelector(".players-head")!;
    expect(filters.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("the domestic data check", () => {
  /** A copy of the sample data with domestic.json changed by `edit`, or removed when `edit` is null. */
  function copy(edit: ((doc: Record<string, unknown>) => void) | null) {
    const dir = mkdtempSync(path.join(tmpdir(), "domestic-"));
    cpSync(SAMPLE, dir, { recursive: true });
    const file = path.join(dir, "domestic.json");
    if (edit === null) rmSync(file);
    else {
      const doc = JSON.parse(readFileSync(file, "utf8"));
      edit(doc);
      writeFileSync(file, JSON.stringify(doc));
    }
    return dir;
  }

  it("passes the committed sample", () => {
    expect(checkSiteData(SAMPLE)).toEqual([]);
  });

  it("stops the build when domestic.json misses a required field or is missing", () => {
    expect(checkSiteData(copy((doc) => delete doc.players))).toEqual(["domestic.json: at / must have required property 'players'"]);
    expect(checkSiteData(copy(null))).toEqual(["domestic.json: the file is missing"]);
  });
});
