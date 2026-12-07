import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { builtClub, clubProps, renderClub, text } from "./club-helpers";
import { hintText } from "./hint-helpers";

// The visitor's own time zone for this file: far from Central Europe, so the two cannot agree.
const before = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});
afterAll(() => {
  process.env.TZ = before;
});
beforeEach(() => localStorage.clear());

const rows = (section: HTMLElement) => [...section.querySelectorAll<HTMLAnchorElement>(".list a.lr")];

describe("the Overview cards", () => {
  it("come in the mock-up's grid order, Injury report and Roster full width after them", () => {
    const doc = builtClub();
    const grid = doc.querySelector("#tab-overview .ovgrid")!;
    expect([...grid.children].map((c) => [c.getAttribute("data-fold-id"), c.className])).toEqual([
      ["cl-upcoming", "card tall up"],
      ["cl-form", "card"],
      ["cl-leaders", "card"],
      ["cl-ratings", "card wide"],
      ["cl-pir", "card full"],
    ]);
    expect(grid.nextElementSibling!.getAttribute("data-fold-id")).toBe("cl-injuries");
    expect(grid.nextElementSibling!.nextElementSibling!.getAttribute("data-fold-id")).toBe("cl-roster");
  });
});

describe("Upcoming games", () => {
  it("lists the next games with crest, opponent, round and arena and tip-off, each linked to its match, with no difficulty chip while predictions are hidden", () => {
    const { section } = renderClub();
    const list = rows(section("cl-upcoming"));
    expect(list).toHaveLength(6);
    expect(list.map((a) => a.getAttribute("href"))).toEqual([
      "/match/E2026-152/", "/match/E2026-168/", "/match/E2026-177/", "/match/E2026-186/", "/match/E2026-192/", "/match/E2026-209/",
    ]);
    const first = list[0];
    expect(text(first.querySelector(".nm"))).toBe("@ Zalgiris");
    expect(text(first.querySelector(".mt"))).toBe("R16 · Zalgirio Arena");
    expect(first.querySelector(".crest.md")).not.toBeNull();
    expect(first.querySelector(".fdr")).toBeNull();
    expect(text(list[1].querySelector(".nm"))).toBe("Barcelona");
    expect(list[1].querySelector(".fdr")).toBeNull();
  });

  it("shows tip-offs in Central European time in the built page and says so", () => {
    const doc = builtClub();
    const card = doc.querySelector('[data-fold-id="cl-upcoming"]')!;
    expect(card.querySelector(".cs")!.textContent).toBe("times are CET");
    expect(card.querySelector("a.lr .val")!.textContent).toBe("10 Dec 19:00");
  });

  it("says CEST when the first listed game falls in summer time", () => {
    const props = clubProps("BAS", (d) => (d.games.find((g) => g.id === "E2026-152")!.date = "2027-04-15T16:30:00Z"));
    expect(builtClub(props).querySelector('[data-fold-id="cl-upcoming"] .cs')!.textContent).toBe("times are CEST");
  });

  it("shows tip-offs in the visitor's own time zone after load and says so", () => {
    const { section } = renderClub();
    expect(section("cl-upcoming").querySelector(".cs")!.textContent).toBe("times in your time zone");
    expect(rows(section("cl-upcoming"))[0].querySelector(".val")!.textContent).toBe("11 Dec 03:00");
  });

  it("shows the date only when the hour is not confirmed, and TBC with no date", () => {
    const props = clubProps("BAS", (d) => {
      d.clubPages.clubs.BAS.upcoming[0].hour_confirmed = false;
      d.games.find((g) => g.id === "E2026-168")!.date = null;
    });
    const list = rows(renderClub(props).section("cl-upcoming"));
    expect(list[0].querySelector(".val")!.textContent).toBe("11 Dec");
    expect(list[1].querySelector(".val")!.textContent).toBe("TBC");
  });

  it("leaves the arena out when there is none, and the chip out when there is no level", () => {
    const props = clubProps("BAS", (d) => {
      d.clubPages.clubs.BAS.upcoming[0].arena = null;
      d.clubPages.clubs.BAS.upcoming[0].level = null;
    });
    const first = rows(renderClub(props).section("cl-upcoming"))[0];
    expect(text(first.querySelector(".mt"))).toBe("R16");
    expect(first.querySelector(".fdr")).toBeNull();
  });

  it("has no difficulty legend under the list while predictions are hidden", () => {
    expect(renderClub().section("cl-upcoming").querySelector(".legend")).toBeNull();
  });

  it("says when no games are left", () => {
    const props = clubProps("BAS", (d) => (d.clubPages.clubs.BAS.upcoming = []));
    const card = renderClub(props).section("cl-upcoming");
    expect(rows(card)).toHaveLength(0);
    expect(card).toHaveTextContent("No games left this season.");
  });
});

describe("Form last 10", () => {
  it("shows one bar per game, oldest first, with scores, round, crest, link and hover text", () => {
    const bars = [...renderClub().section("cl-form").querySelectorAll<HTMLAnchorElement>(".fbars a.fb")];
    expect(bars).toHaveLength(10);
    const first = bars[0];
    expect(first.getAttribute("href")).toBe("/match/E2026-59/");
    expect(first.getAttribute("title")).toBe("at Virtus 78–86");
    expect(first.querySelector("span")!.innerHTML).toBe("78<br>86");
    expect(first.querySelector(".rd")!.textContent).toBe("@R6");
    expect(first).not.toHaveClass("w");
    expect(first.querySelector(".crest.sm")).not.toBeNull();
    const last = bars[9];
    expect(last.getAttribute("title")).toBe("vs Maccabi 89–64");
    expect(last.querySelector(".rd")!.textContent).toBe("R15");
    expect(last).toHaveClass("fb w");
  });

  it("has the legend and says when no game has been played", () => {
    const card = renderClub().section("cl-form");
    expect([...card.querySelector(".legend")!.children].map((c) => c.textContent)).toEqual(["Win", "Loss", "@ = away"]);
    const none = renderClub(clubProps("BAS", (d) => (d.clubPages.clubs.BAS.last_ten = []))).section("cl-form");
    expect(none.querySelector(".fbars")).toBeNull();
    expect(none).toHaveTextContent("No games played yet.");
  });
});

describe("Club leaders", () => {
  it("shows PIR, Points, Rebounds and Assists with the player and his average, linked, with no photos", () => {
    const card = renderClub().section("cl-leaders");
    const list = [...card.querySelectorAll<HTMLAnchorElement>(".leaders a.lr")];
    expect(list.map((a) => [text(a.querySelector(".nm")), a.querySelector(".pirchip")!.textContent, a.getAttribute("href")])).toEqual([
      ["PIR · Kenneth Faried", "13.8", "/player/kenneth-faried/"],
      ["Points · Chris Duarte", "10.8", "/player/chris-duarte/"],
      ["Rebounds · Kenneth Faried", "6.9", "/player/kenneth-faried/"],
      ["Assists · Damion Baugh", "3.7", "/player/damion-baugh/"],
    ]);
    expect(card.querySelector("img, .av")).toBeNull();
  });

  it("states the games a player needs to lead, which the export gives", () => {
    expect(text(renderClub().section("cl-leaders").querySelector(".cs"))).toBe("min 5 games");
    const early = clubProps("BAS", (d) => (d.clubPages.clubs.BAS.leaders.min_games = 1));
    expect(text(renderClub(early).section("cl-leaders").querySelector(".cs"))).toBe("min 1 game");
  });

  it("shows a dash for a statistic with no leader", () => {
    const props = clubProps("BAS", (d) => (d.clubPages.clubs.BAS.leaders.points = null));
    const card = renderClub(props).section("cl-leaders");
    const second = card.querySelectorAll(".leaders .lr")[1];
    expect(second.tagName).not.toBe("A");
    expect(text(second)).toBe("Points · –");
  });

  it("names every player exactly level on the best average, each linked, in the export's order", () => {
    const props = clubProps("BAS", (d) => {
      const duarte = d.players.find((p) => p.name === "Chris Duarte")!.code;
      const faried = d.players.find((p) => p.name === "Kenneth Faried")!.code;
      d.clubPages.clubs.BAS.leaders.points = { player_codes: [duarte, faried], value: 10.8 };
    });
    const card = renderClub(props).section("cl-leaders");
    const second = card.querySelectorAll(".leaders .lr")[1];
    expect(text(second.querySelector(".nm"))).toBe("Points · Chris Duarte / Kenneth Faried");
    expect([...second.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/player/chris-duarte/", "/player/kenneth-faried/"]);
    expect(second.querySelector(".pirchip")!.textContent).toBe("10.8");
  });

  it("lets a long leader line wrap instead of cutting the name with an ellipsis", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toContain("#cl-leaders .lr .nm{white-space:normal;overflow-wrap:break-word}");
  });
});

describe("Team ratings", () => {
  it("shows the four tiles with value to one decimal and rank, net signed, and the footnote", () => {
    const card = renderClub().section("cl-ratings");
    expect([...card.querySelectorAll(".tiles.c4 .tile")].map((t) => [t.querySelector("b")!.textContent, t.querySelector("span")!.textContent])).toEqual([
      ["81.1", "Offence · 19th"],
      ["89.4", "Defence · 14th"],
      ["−8.3", "Net · 20th"],
      ["76.7", "Pace · 12th"],
    ]);
    expect(card.querySelector(".foot")!.textContent).toBe(
      "Offence and defence are points per game with overtime included. Pace is the number of possessions per game, calculated from the official team totals of the box scores.",
    );
  });

  it("explains the possessions formula on the Pace tile's hover (long-press)", () => {
    const card = renderClub().section("cl-ratings");
    expect([...card.querySelectorAll(".tiles.c4 .tile[title]")]).toEqual([]);
    const titled = [...card.querySelectorAll(".tiles.c4 .tile")].filter((t) => hintText(t) !== null);
    expect(titled.map((t) => [t.querySelector("span")!.textContent, hintText(t)])).toEqual([
      ["Pace · 12th", "Pace: possessions per game; possessions are calculated from the official box-score totals: two- and three-point attempts + 0.44 × free-throw attempts − offensive rebounds + turnovers."],
    ]);
  });

  it("signs a positive net with a plus and writes ranks 1st, 2nd, 3rd", () => {
    const props = clubProps("BAS", (d) => {
      const bas = d.teamRatings.clubs.find((c) => c.club === "BAS")!;
      bas.net = { value: 6.24, rank: 1 };
      bas.offence.rank = 2;
      bas.defence.rank = 3;
      bas.pace.rank = 22;
    });
    const tiles = [...renderClub(props).section("cl-ratings").querySelectorAll(".tile")];
    expect(tiles.map((t) => t.querySelector("span")!.textContent)).toEqual(["Offence · 2nd", "Defence · 3rd", "Net · 1st", "Pace · 22nd"]);
    expect(tiles[2].querySelector("b")!.textContent).toBe("+6.2");
  });

  it("shows dashes and no ranks for a club with no games", () => {
    const props = clubProps("BAS", (d) => {
      const bas = d.teamRatings.clubs.find((c) => c.club === "BAS")!;
      for (const key of ["offence", "defence", "net", "pace"] as const) bas[key] = { value: null, rank: null };
    });
    const tiles = [...renderClub(props).section("cl-ratings").querySelectorAll(".tile")];
    expect(tiles.map((t) => [t.querySelector("b")!.textContent, t.querySelector("span")!.textContent])).toEqual([
      ["–", "Offence"],
      ["–", "Defence"],
      ["–", "Net"],
      ["–", "Pace"],
    ]);
  });
});

describe("on a phone", () => {
  it("the page opts in to Expand all / Collapse all, beside the back link", () => {
    const doc = builtClub();
    expect(doc.querySelector("main")!.hasAttribute("data-fold-all")).toBe(true);
    const { container } = renderClub(clubProps(), 400);
    const button = container.querySelector(".foldall.beside button")!;
    expect(button.textContent).toBe("Expand all");
    expect(container.querySelector("main")!.firstElementChild).toHaveClass("backlink");
  });

  it("marks the cards as collapsible sections with the mock-up's start states in the built page", () => {
    const doc = builtClub();
    const marked = [...doc.querySelectorAll("#tab-overview [data-fold]")].map((s) => [s.getAttribute("data-fold-id"), s.getAttribute("data-fold")]);
    expect(marked).toEqual([
      ["cl-upcoming", "open"],
      ["cl-form", "closed"],
      ["cl-leaders", "closed"],
      ["cl-ratings", "closed"],
      ["cl-pir", "closed"],
      ["cl-injuries", "closed"],
      ["cl-roster", "closed"],
    ]);
  });

  it("starts each card open or closed and shows its summary line while closed", () => {
    const { section } = renderClub(clubProps(), 400);
    const shut = (id: string) => section(id).classList.contains("is-shut");
    expect(["cl-upcoming", "cl-form", "cl-leaders", "cl-ratings", "cl-roster"].map(shut)).toEqual([false, true, true, true, true]);
    const sum = (id: string) => section(id).querySelector(".fold-sum")!.textContent;
    expect(sum("cl-form")).toBe("2 wins, 8 losses in the last 10");
    expect(sum("cl-leaders")).toBe("PIR · Faried 13.8 · points · Duarte 10.8");
    expect(sum("cl-ratings")).toBe("Net −8.3 · 20th of 20");
    expect(sum("cl-roster")).toBe("17 players · Faried leads with 13.8 PIR (min 5 games)");
    fireEvent.click(section("cl-upcoming").querySelector("button.fold-tg")!);
    expect(shut("cl-upcoming")).toBe(true);
    expect(sum("cl-upcoming")).toBe("Next: at Zalgiris, 11 Dec 03:00");
  });

  it("builds the summary lines in the built page too, times in Central European time", () => {
    const doc = builtClub();
    expect(doc.querySelector('[data-fold-id="cl-upcoming"] .fold-sum-pre')!.textContent).toBe("Next: at Zalgiris, 10 Dec 19:00");
    const home = clubProps("BAS", (d) => d.clubPages.clubs.BAS.upcoming.shift());
    expect(builtClub(home).querySelector('[data-fold-id="cl-upcoming"] .fold-sum-pre')!.textContent).toBe("Next: Barcelona at home, 16 Dec 20:30");
  });

  it("uses the empty-state summaries", () => {
    const props = clubProps("BAS", (d) => {
      const page = d.clubPages.clubs.BAS;
      page.upcoming = [];
      page.last_ten = [];
      page.leaders = { min_games: 5, pir: null, points: null, rebounds: null, assists: null };
      const bas = d.teamRatings.clubs.find((c) => c.club === "BAS")!;
      for (const key of ["offence", "defence", "net", "pace"] as const) bas[key] = { value: null, rank: null };
    });
    const doc = builtClub(props);
    const sum = (id: string) => doc.querySelector(`[data-fold-id="${id}"] .fold-sum-pre`)?.textContent ?? "";
    expect(sum("cl-upcoming")).toBe("No games left this season");
    expect(sum("cl-form")).toBe("No games played yet");
    expect(sum("cl-leaders")).toBe("");
    expect(sum("cl-ratings")).toBe("No games played yet");
    expect(sum("cl-roster")).toBe("17 players");
  });

  it("writes one win and one loss in the singular and leaves a missing leader out of the summary", () => {
    const props = clubProps("BAS", (d) => {
      const page = d.clubPages.clubs.BAS;
      page.last_ten = ["E2026-138", "E2026-124"];
      page.leaders.pir = null;
    });
    const doc = builtClub(props);
    const sum = (id: string) => doc.querySelector(`[data-fold-id="${id}"] .fold-sum-pre`)!.textContent;
    expect(sum("cl-form")).toBe("1 win, 1 loss in the last 2");
    expect(sum("cl-leaders")).toBe("points · Duarte 10.8");
  });
});
