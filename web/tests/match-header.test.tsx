import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import MatchRoute, { dynamicParams, generateMetadata, generateStaticParams } from "@/app/(site)/match/[id]/page";
import { builtMatch, FINAL, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";

describe("which games the form strips cover", () => {
  it("titles the header squares as the five games before this one, and captions them once the game is played", () => {
    const played = builtMatch(matchProps(FINAL));
    const squares = played.querySelectorAll(".mhead .tm .form");
    expect([...squares].map((s) => s.getAttribute("title"))).toEqual(["Last 5 before this game", "Last 5 before this game"]);
    expect([...played.querySelectorAll(".mhead .tm .fcap")].map((c) => text(c))).toEqual(["Last 5 before this game", "Last 5 before this game"]);
    const upcoming = builtMatch(matchProps(SCHEDULED));
    expect(upcoming.querySelector(".mhead .tm .fcap")).toBeNull();
  });

  it("counts only the games there were before an early-round game, with the singular for one and no title for none", () => {
    const props = matchProps(FINAL);
    const early = { ...props, header: { ...props.header, home: { ...props.header.home, form: props.header.home.form.slice(0, 2) }, away: { ...props.header.away, form: props.header.away.form.slice(0, 1) } } };
    const page = builtMatch(early);
    expect([...page.querySelectorAll(".mhead .tm .form")].map((s) => s.getAttribute("title"))).toEqual(["Last 2 before this game", "Last game before this one"]);
    expect([...page.querySelectorAll(".mhead .tm .fcap")].map((c) => text(c))).toEqual(["Last 2 before this game", "Last game before this one"]);
    const none = { ...props, header: { ...props.header, home: { ...props.header.home, form: [] } } };
    const first = builtMatch(none);
    expect(first.querySelector(".mhead .tm .form")?.hasAttribute("title")).toBe(false);
    expect(first.querySelectorAll(".mhead .tm .fcap")).toHaveLength(1);
  });

  it("calls the Comparison tab's row the form now once the game is played", () => {
    expect(builtMatch(matchProps(FINAL)).body.textContent).toContain("Form now (last 5)");
    const upcoming = builtMatch(matchProps(SCHEDULED)).body.textContent;
    expect(upcoming).toContain("Form (last 5)");
    expect(upcoming).not.toContain("Form now");
  });
});

// The visitor's own time zone for this file: far from Central Europe, so the two cannot agree.
const before = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});
afterAll(() => {
  process.env.TZ = before;
});
beforeEach(() => localStorage.clear());

const route = (id: string) => ({ params: Promise.resolve({ id }) });
const info = (doc: Document | HTMLElement) => [...doc.querySelectorAll(".mhead .info > span")].map((s) => text(s));
const sides = (el: Document | HTMLElement) => [...el.querySelectorAll(".mhead .teams a.tm")] as HTMLElement[];

describe("the match pages", () => {
  it("are one per game of games.json, at /match/<season>-<game code>/", async () => {
    const games = JSON.parse(readFileSync(path.resolve("sample-data/games.json"), "utf8")).games as { id: string }[];
    expect(await generateStaticParams()).toEqual(games.map((g) => ({ id: g.id })));
    expect(games).toHaveLength(380);
    expect(dynamicParams).toBe(false);
  });

  it("are titled with both clubs and the round", async () => {
    expect((await generateMetadata(route(SCHEDULED))).title).toBe("Olympiacos v ASVEL: Round 15 | Euro Fantasy Hoops");
  });

  it("build the page of a known game and refuse any other", async () => {
    expect(renderToStaticMarkup(await MatchRoute(route(SCHEDULED)))).toContain("Olympiacos v ASVEL");
    await expect(MatchRoute(route("E2025-150"))).rejects.toThrow();
    await expect(MatchRoute(route("e2026-150"))).rejects.toThrow();
  });

  it("start with a back link to the dashboard", () => {
    const link = builtMatch().querySelector("main > a.backlink")!;
    expect(link.textContent).toBe("← Back to dashboard");
    expect(link.getAttribute("href")).toBe("/");
  });
});

describe("the header card", () => {
  it("names the round and season, with both clubs for screen readers in the main heading", () => {
    const h1 = builtMatch().querySelector(".mhead h1.top")!;
    expect(h1.textContent).toBe("Round 15 · 2026-27 Olympiacos v ASVEL");
    expect(h1.querySelector(".sr-only")!.textContent).toBe("Olympiacos v ASVEL");
  });

  it("names the phase instead of the round outside the regular season", () => {
    const doc = builtMatch(matchProps(SCHEDULED, (d) => (d.games.find((g) => g.id === SCHEDULED)!.phase = "FF")));
    expect(doc.querySelector(".mhead h1.top")!.firstChild!.textContent).toBe("Final Four · 2026-27 ");
  });

  it("puts the home club left and the away club right, each with crest, short name, form and a link to its page", () => {
    const [home, away] = sides(builtMatch());
    expect(home.getAttribute("href")).toBe("/club/oly/");
    expect(away.getAttribute("href")).toBe("/club/asv/");
    expect(away.className).toBe("tm r");
    expect(home.querySelector("h2")!.textContent).toBe("Olympiacos");
    expect(away.querySelector("h2")!.textContent).toBe("ASVEL");
    expect(home.querySelector(".crest.lg")).not.toBeNull();
    expect([...home.querySelectorAll(".form i")].map((i) => [i.textContent, i.className])).toEqual([
      ["L", "l"],
      ["W", "w"],
      ["W", "w"],
      ["W", "w"],
      ["W", "w"],
    ]);
    expect([...away.querySelectorAll(".form i")].map((i) => i.textContent).join("")).toBe("LLLLL");
  });

  it("shows fewer form squares when the club has fewer games, and none with none", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        d.matches.matches[SCHEDULED].home.form = ["W", "L"];
        d.matches.matches[SCHEDULED].away.form = [];
      }),
    );
    const [home, away] = sides(doc);
    expect(home.querySelectorAll(".form i")).toHaveLength(2);
    expect(away.querySelector(".form i")).toBeNull();
  });

  it("shows VS between the clubs before the game", () => {
    const head = builtMatch().querySelector(".mhead .teams")!;
    expect(head.querySelector(".vs")!.textContent).toBe("VS");
    expect(head.querySelector(".score")).toBeNull();
  });

  it("shows the final score with the winner's number highlighted once the game is final", () => {
    const head = builtMatch(matchProps(FINAL)).querySelector(".mhead .teams")!;
    expect(head.querySelector(".vs")).toBeNull();
    const score = head.querySelector(".score")!;
    expect(score.textContent).toBe("83 : 89");
    expect([...score.querySelectorAll("span")].map((s) => [s.textContent, s.className])).toEqual([
      ["83", ""],
      ["89", "win"],
    ]);
  });

  it("shows tip-off, arena and referees under the clubs, the tip-off in Central European time in the built page", () => {
    expect(info(builtMatch(matchProps(FINAL)))).toEqual([
      "Thu 3 Dec 2026, 21:00 CET",
      "Paladozza",
      "Referees: Emilio Perez, Saulius Racys, Piotr Pastusiak",
    ]);
  });

  it("writes CEST for a summer tip-off in the built page", () => {
    const doc = builtMatch(matchProps(FINAL, (d) => (d.games.find((g) => g.id === FINAL)!.date = "2027-04-15T16:30:00Z")));
    expect(info(doc)[0]).toBe("Thu 15 Apr 2027, 18:30 CEST");
  });

  it("shows the tip-off in the visitor's own zone with no label after the page loads", () => {
    const { head } = renderMatch(matchProps(FINAL));
    expect(info(head())[0]).toBe("Fri 4 Dec 2026, 05:00");
  });

  it("shows the date only when the hour is not confirmed, and Date to be confirmed with no date", () => {
    const unconfirmed = matchProps(FINAL, (d) => (d.matches.matches[FINAL].hour_confirmed = false));
    expect(info(builtMatch(unconfirmed))[0]).toBe("Thu 3 Dec 2026");
    expect(info(renderMatch(unconfirmed).head())[0]).toBe("Fri 4 Dec 2026");
    const undated = matchProps(FINAL, (d) => (d.games.find((g) => g.id === FINAL)!.date = null));
    expect(info(builtMatch(undated))[0]).toBe("Date to be confirmed");
  });

  it("leaves out the arena and the referees when the data has none", () => {
    const doc = builtMatch(
      matchProps(FINAL, (d) => {
        d.matches.matches[FINAL].arena = null;
        d.matches.matches[FINAL].referees = null;
      }),
    );
    expect(info(doc)).toEqual(["Thu 3 Dec 2026, 21:00 CET"]);
  });

  it("is not a collapsible section and the page has no Expand all button", () => {
    const doc = builtMatch();
    expect(doc.querySelector(".mhead")!.hasAttribute("data-fold")).toBe(false);
    expect(doc.querySelector("main")!.hasAttribute("data-fold-all")).toBe(false);
    const { container } = renderMatch(matchProps(), 400);
    expect(container.querySelector(".foldall")).toBeNull();
  });
});

describe("the tab bar", () => {
  it("has Overview selected, then Head to head, Comparison and Fantasy, and no Our preview tab", () => {
    const doc = builtMatch();
    const bar = doc.querySelector(".seg.wide")!;
    expect(bar.getAttribute("role")).toBe("group");
    expect([...bar.querySelectorAll("button")].map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["Overview", "true"],
      ["Head to head", "false"],
      ["Comparison", "false"],
      ["Fantasy", "false"],
    ]);
    expect(doc.querySelector("#tab-overview")).not.toBeNull();
    expect(doc.body.textContent).not.toContain("Our preview");
  });
});
