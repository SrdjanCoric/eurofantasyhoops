import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import InjuriesRoute from "@/app/(site)/injuries/page";
import { timeAgo } from "@/lib/injury-page";
import type { InjuryStatus } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { hintText } from "./hint-helpers";
import { ABALDE, KONE, nums, only, props, renderPage } from "./injuries-helpers";
import { noteParts } from "./note-parts";
import { roundInProgress } from "./status-fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

describe("the header band", () => {
  it("shows the eyebrow, heading, the short intro and three counts from every row of both lists", () => {
    const { container, q } = renderPage();
    const band = q(".card.band")!;
    expect(band.querySelector(".eyebrow")).toHaveTextContent(/^EuroLeague · Availability$/);
    expect(within(band).getByRole("heading", { level: 1 })).toHaveTextContent(/^Injury report$/);
    expect(band.querySelector(".fold-body > p")).toHaveTextContent(/^Players who may miss their next game\.$/);
    expect(band).not.toHaveTextContent("drops off the list");
    expect(band).not.toHaveTextContent("From club announcements and press reports");
    // Sample: 121 listed; out 38 + doubtful 2 + not in squad 30; expected 7 + game-time decision 3.
    expect(nums(container)).toEqual([
      ["Listed", "121"],
      ["Likely to miss next round", "70"],
      ["Questionable", "10"],
    ]);
  });

  it("counts Out, Doubtful and Not in squad as out next round, Expected and Game-time decision as questionable, Uncertain only as listed", () => {
    const statuses: InjuryStatus[] = ["out", "doubtful", "not_in_squad", "expected", "gtd", "unknown", "unknown"];
    const codes = [KONE, ABALDE, "012113", "002661", "003469", "008829", "012948"];
    const { container } = renderPage(
      props(only(...codes.map((code, i) => ({ code, status: statuses[i], list: i % 2 ? ("collapsed" as const) : ("main" as const) })))),
    );
    expect(nums(container)).toEqual([
      ["Listed", "7"],
      ["Likely to miss next round", "3"],
      ["Questionable", "2"],
    ]);
  });

  it("says which statuses each count and quick view takes in", () => {
    const { q } = renderPage();
    expect(q(".card.band .inj-groups")).toHaveTextContent(/^Likely to miss next round counts Out, Doubtful and Not in squad\.$/);
  });

  it("while a round is in progress, says 'their next game' wherever it says 'next round' between rounds", async () => {
    const page = renderPage(props(roundInProgress), 390);
    expect(nums(page.container)).toEqual([
      ["Listed", "121"],
      ["Likely to miss their next game", "70"],
      ["Questionable", "10"],
    ]);
    expect(page.q(".card.band .inj-groups")).toHaveTextContent(/^Likely to miss their next game counts Out, Doubtful and Not in squad\.$/);
    expect(page.q(".card.band .injsum")).toHaveTextContent(/^121 listed · 70 likely to miss their next game · 10 questionable$/);
    expect(page.container.querySelector('[role="group"][aria-label="Likely to miss their next game"]')).not.toBeNull();
    expect(page.container).not.toHaveTextContent("Likely to miss next round");
  });

  it("between rounds says 'next round' in the phone summary line", () => {
    const { q } = renderPage(props(), 390);
    expect(q(".card.band .injsum")).toHaveTextContent(/^121 listed · 70 likely to miss next round · 10 questionable$/);
  });

  it("shows 0 for all three counts with no rows", () => {
    const { container } = renderPage(props(only()));
    expect(nums(container)).toEqual([
      ["Listed", "0"],
      ["Likely to miss next round", "0"],
      ["Questionable", "0"],
    ]);
  });

  it("says how long ago the list was updated, worked out in the browser", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T15:29:50Z"));
    const { q } = renderPage();
    expect(q(".band p.src")).toHaveTextContent(/^Updated 5 minutes ago\.$/);
  });

  it("leaves the updated sentence out when the list has no last-updated time", () => {
    const { q } = renderPage(props((d) => (d.injuries.updated_at = null)));
    expect(q(".band p.src")).toBeNull();
  });
});

describe("timeAgo", () => {
  it.each([
    ["2026-12-04T15:24:39Z", "2026-12-04T15:24:50Z", "1 minute ago"],
    ["2026-12-04T15:24:39Z", "2026-12-04T15:29:50Z", "5 minutes ago"],
    ["2026-12-04T15:24:39Z", "2026-12-04T17:30:00Z", "2 hours ago"],
    ["2026-12-04T15:24:39Z", "2026-12-07T15:30:00Z", "3 days ago"],
  ])("from %s at %s is %s", (then, now, shown) => {
    expect(timeAgo(then, new Date(now).getTime())).toBe(shown);
  });
});

describe("the main table", () => {
  it("has the ten columns in order", () => {
    const { mainTable } = renderPage();
    expect([...mainTable()!.tHead!.rows[0].cells].map((c) => c.textContent)).toEqual([
      "Player", "Club", "Pos", "Price", "Status", "Injury", "Return", "Misses", "Next game", "PIR",
    ]);
  });

  it("holds the main-list rows grouped by club, clubs A to Z by short name, each heading linking to the club with its count", () => {
    const { mainTable, groupRows, playerRows } = renderPage();
    const groups = groupRows(mainTable());
    expect(groups.map((g) => g.querySelector("a")!.firstChild!.nextSibling!.textContent)).toEqual([
      "ASVEL", "Barcelona", "Baskonia", "Bayern", "Besiktas", "Crvena Zvezda", "Dubai", "Efes", "Fenerbahce", "Hapoel TLV",
      "Maccabi", "Milan", "Olympiacos", "Panathinaikos", "Paris", "Partizan", "Real Madrid", "Valencia", "Virtus", "Zalgiris",
    ]);
    const asvel = groups[0];
    expect(asvel.cells[0]).toHaveAttribute("colspan", "10");
    expect(asvel.querySelector("a")).toHaveAttribute("href", "/club/asv/");
    expect(asvel.querySelector(".crest")).not.toBeNull();
    expect(asvel.querySelector(".n")).toHaveTextContent(/^4$/);
    expect(playerRows(mainTable())).toHaveLength(91);
  });

  it("orders players inside a club by surname, then name, ignoring capitals and accents", () => {
    const { mainTable, playerRows } = renderPage();
    const asvel = playerRows(mainTable()).filter((r) => r.dataset.club === "ASV");
    expect(asvel.map((r) => r.querySelector("td a")!.textContent)).toEqual(["Juhann Begarin", "Patty Mills", "Yves Pons", "Lorenz Sanz"]);

    const { mainTable: t2, playerRows: rows2 } = renderPage(
      props((d) => {
        only({ code: KONE }, { code: "012113", club: "BAR" }, { code: ABALDE, club: "BAR" })(d);
        const people = new Map(d.players.map((p) => [p.code, p]));
        people.get(KONE)!.surname = "Élan";
        people.get("012113")!.surname = "elan";
        people.get(ABALDE)!.surname = "Davis";
      }),
    );
    // "Élan" and "elan" tie, so the display name decides: Abdu Kone before Achille Lonati.
    expect(rows2(t2()).map((r) => r.querySelector("td a")!.textContent)).toEqual(["Alberto Abalde", "Abdu Kone", "Achille Lonati"]);
  });

  it("shows a row's photo, name link, club short name, club crest and abbreviation, position, price, pill, note with source, return, misses, next game and PIR", () => {
    const { mainTable, playerRows } = renderPage(
      props((d) => {
        only({ code: KONE, status: "doubtful", note: "Knee injury. Doubtful for round 16." })(d);
        d.players.find((p) => p.code === KONE)!.photo_file = "images/players/012879.png";
        d.clubs.find((c) => c.code === "BAR")!.crest_file = "images/clubs/BAR.png";
      }),
    );
    const [row] = playerRows(mainTable());
    const [player, club, pos, price, status, injury, back, misses, next, pir] = [...row.cells];
    expect(player.querySelector("img.av")).toHaveAttribute("src", "/images/players/012879.png");
    expect(within(player).getByRole("link", { name: "Abdu Kone" })).toHaveAttribute("href", "/player/abdu-kone/");
    expect(player.querySelector("small")).toHaveTextContent(/^Barcelona$/);
    expect(club.querySelector("a")).toHaveAttribute("href", "/club/bar/");
    expect(club.querySelector("img.crest.sm")).toHaveAttribute("src", "/images/clubs/BAR.png");
    expect(club).toHaveTextContent(/^BAR$/);
    expect(pos).toHaveTextContent(/^Pos G$/);
    expect(price).toHaveTextContent(/^Price 9\.8$/);
    expect(status.querySelector(".pill")).toHaveClass("pill", "st-doubt");
    expect(status).toHaveTextContent(/^Doubtful$/);
    expect(injury).toHaveClass("nt");
    expect(injury).toHaveTextContent(/^Knee injury\. Doubtful for round 16\. source$/);
    const link = within(injury).getByRole("link", { name: "source" });
    expect(link).toHaveAttribute("href", "https://basketnews.com/report.html");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
    expect(link).toHaveAttribute("title", "Source: basketnews.com (opens in a new tab)");
    expect(back).toHaveTextContent(/^Return R18$/);
    expect(misses).toHaveTextContent(/^Misses 2$/);
    // The labels show only in the phone card layout, where the table headings are hidden.
    for (const cell of [pos, price, back, misses, pir]) expect(cell.querySelector(".card-label.only-narrow")).not.toBeNull();
    expect(within(next).getByRole("link", { name: "PAR (A)" })).toHaveAttribute("href", "/match/E2026-159/");
    // No difficulty chip while predictions are hidden.
    expect(next.querySelector(".fdr")).toBeNull();
    expect(pir).toHaveTextContent(/^PIR 11\.0$/);
  });

  it("labels and styles each of the six statuses like the dashboard card", () => {
    const keys: InjuryStatus[] = ["out", "doubtful", "gtd", "expected", "not_in_squad", "unknown"];
    const codes = [KONE, ABALDE, "012113", "002661", "003469", "008829"];
    const { mainTable, playerRows } = renderPage(props(only(...codes.map((code, i) => ({ code, status: keys[i], club: "BAR" })))));
    const pills = new Map(playerRows(mainTable()).map((r) => [r.dataset.status, r.querySelector(".pill")!]));
    expect(keys.map((k) => [pills.get(k)!.textContent, pills.get(k)!.className])).toEqual([
      ["Out", "pill st-out"],
      ["Doubtful", "pill st-doubt"],
      ["Game-time decision", "pill st-gtd"],
      ["Expected", "pill st-exp"],
      ["Not in squad", "pill st-nis"],
      ["Uncertain", "pill st-unk"],
    ]);
  });

  it("names the source's host without www, and links a site page source too", () => {
    const { mainTable, playerRows } = renderPage(
      props(
        only(
          { code: KONE, source: { name: "Club", url: "https://www.fcbarcelona.com/en/news", kind: "report" } },
          { code: ABALDE, source: { name: "EuroLeague box score", url: "/match/E2026-149/", kind: "squad_rule" } },
        ),
      ),
    );
    const links = playerRows(mainTable()).map((r) => r.querySelector("td.nt a")!);
    expect(links.map((a) => a.getAttribute("title"))).toEqual([
      "Source: fcbarcelona.com (opens in a new tab)",
      "Source: eurofantasyhoops.com (opens in a new tab)",
    ]);
  });
});

describe("missing values", () => {
  it("show as the column table says", () => {
    const { mainTable, playerRows, cells } = renderPage(
      props(
        only(
          { code: KONE, position: null, credits: null, pir: null, return: null, misses: "unknown", next_game: null, note_parts: noteParts("out", [15]), source: { name: "x", url: null, kind: "report" } },
          { code: ABALDE, status: "doubtful", return: "season_over", misses: null, next_game: { game_code: 154, opponent: "PRS", home: true, level: null } },
        ),
      ),
    );
    const [kone, abalde] = playerRows(mainTable());
    expect(cells(kone).slice(2)).toEqual(["—", "—", "Out", "Out of round 15.", "—", "?", "—", "—"]);
    expect(kone.querySelector("td.nt a")).toBeNull();
    expect(cells(abalde)[6]).toBe("Season over");
    expect(cells(abalde)[7]).toBe("—");
    expect(abalde.cells[8].querySelector("a")).toHaveTextContent(/^PBB \(H\)$/);
    expect(abalde.cells[8].querySelector(".fdr")).toBeNull();
  });
});

describe("Return and Misses", () => {
  it("show a range, an earliest return, a latest return and a return after the last game as the source gives them", () => {
    const { mainTable, playerRows, cells } = renderPage(
      props(
        only(
          { code: KONE, return: 19, return_to: 21, misses: 3, misses_to: 5 },
          { code: ABALDE, return: 21, return_to: "open", misses: 5, misses_to: "open" },
          { code: "012113", club: "BAR", return: null, return_to: 28, misses: "unknown", misses_to: 12 },
          { code: "002661", club: "BAR", return: "after_last_game", return_to: null, misses: 23, misses_to: null },
          { code: "003469", club: "BAR", return: 29, return_to: "after_last_game", misses: 13, misses_to: 23 },
        ),
      ),
    );
    const shown = new Map(playerRows(mainTable()).map((r) => [r.dataset.code ?? cells(r)[0], cells(r).slice(6, 8)]));
    expect([...shown.values()].sort()).toEqual(
      [
        ["R19–R21", "3–5"],
        ["R21+", "5+"],
        ["By R28", "Up to 12"],
        ["After last game", "23"],
        ["R29–after last game", "13–23"],
      ].sort(),
    );
  });

  it("sorts Misses by the fewest rounds, or by the most when only that is known", () => {
    const rows = props(
      only(
        { code: KONE, misses: 3, misses_to: 5 },
        { code: ABALDE, misses: "unknown", misses_to: 12 },
        { code: "012113", club: "BAR", misses: 5, misses_to: "open" },
        { code: "002661", club: "BAR", misses: "unknown", misses_to: null },
      ),
    ).main.flatMap((g) => g.rows);
    expect(rows.map((r) => [r.code, r.missesValue]).sort()).toEqual(
      [
        [KONE, 3],
        [ABALDE, 12],
        ["012113", 5],
        ["002661", null],
      ].sort(),
    );
  });
});

describe("the collapsed list", () => {
  it("holds the collapsed rows with the same columns and grouping, closed on load, with a count", () => {
    const { q, extraTable, playerRows, groupRows } = renderPage();
    const details = q("details.extra") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")).toHaveTextContent(/^Not in the last squad, no injury reported 30$/);
    expect(details.querySelector("summary .cnt")).toHaveTextContent(/^30$/);
    expect([...extraTable()!.tHead!.rows[0].cells].map((c) => c.textContent)).toHaveLength(10);
    expect(playerRows(extraTable())).toHaveLength(30);
    expect(groupRows(extraTable()).map((g) => g.querySelector("a")!.firstChild!.nextSibling!.textContent).slice(0, 3)).toEqual(["ASVEL", "Barcelona", "Baskonia"]);
  });

  it("puts each player in one list only", () => {
    const { mainTable, extraTable, playerRows } = renderPage();
    const codes = [...playerRows(mainTable()), ...playerRows(extraTable())].map((r) => r.dataset.code);
    expect(new Set(codes).size).toBe(121);
  });

  it("is not shown with no collapsed rows; with no main rows the table is replaced by a line", () => {
    const { q, mainTable } = renderPage(props(only({ code: KONE, list: "collapsed" })));
    expect(mainTable()).toBeNull();
    expect(q(".card.flush")).toHaveTextContent("No players are listed right now.");
    expect(q("details.extra")).not.toBeNull();

    const second = renderPage(props(only({ code: ABALDE })));
    expect(second.q("details.extra")).toBeNull();
  });

  it("has no key paragraph under the table: Price, Return, Misses and Next game explain themselves on hover (long-press)", () => {
    const { q, mainTable } = renderPage();
    expect(q(".card.flush > p.foot.inj-foot")).toBeNull();
    const titles = Object.fromEntries([...mainTable()!.querySelectorAll("thead th")].map((th) => [th.textContent, hintText(th)]));
    expect(titles).toEqual({
      Player: null,
      Club: null,
      Pos: null,
      Price: "In credits",
      Status: null,
      Injury: null,
      Return: "Only from what the linked source says",
      Misses: 'Rounds he is expected to sit out, from the linked source: 3–5 is a range the source gives, "5+" means at least 5, "?" means no return date or round given',
      "Next game": "The opponent, home (H) or away (A)",
      PIR: null,
    });
  });
});

describe("the two cards below", () => {
  it("explain the six statuses in the mock-up's order and wording", () => {
    const { q } = renderPage();
    const card = q('[data-fold-id="inj-statuses"]')!;
    expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent(/^What each status means$/);
    expect(card.querySelector(".fold-body > p:first-child")).toHaveTextContent(
      /^A player drops off the list when his return date passes\.$/,
    );
    expect([...card.querySelectorAll(".defs > div")].map((d) => [d.querySelector(".pill")!.className, d.textContent])).toEqual([
      ["pill st-exp", "ExpectedExpected to play, but not confirmed."],
      ["pill st-gtd", "Game-time decisionThe call is made just before the game."],
      ["pill st-nis", "Not in squadWas not in the squad for the last round played. The reason is unknown. This is not injury information."],
      ["pill st-doubt", "DoubtfulUnlikely to play, but there is a chance."],
      ["pill st-out", "OutWill not play."],
      ["pill st-unk", "UncertainThe status is unclear or not known yet."],
    ]);
  });

  it("has no card saying where the rows come from: each row's link says it", () => {
    const { q, container } = renderPage();
    expect(q('[data-fold-id="inj-about"]')).toBeNull();
    expect(container).not.toHaveTextContent(/links to its source/);
  });
});

describe("on a phone", () => {
  it("shows the first 20 players of the main list until Show all is pressed; the collapsed list is not capped", async () => {
    const { mainTable, extraTable, playerRows, groupRows, q, getByRole } = renderPage(props(), 390);
    expect(playerRows(mainTable())).toHaveLength(20);
    expect(groupRows(mainTable()).every((g) => playerRows(mainTable()).some((r) => r.dataset.club === g.dataset.club))).toBe(true);
    expect(playerRows(extraTable())).toHaveLength(30);
    await userEvent.click(getByRole("button", { name: "Show all 91 players" }));
    expect(playerRows(mainTable())).toHaveLength(91);
    expect(q("#inj-more")).toBeNull();
  });

  it("has no Show all button when the main list has 20 players or fewer, and none above 720px", () => {
    const few = renderPage(props(only({ code: KONE }, { code: ABALDE })), 390);
    expect(few.q("#inj-more")).toBeNull();
    few.unmount();
    const wide = renderPage(props(), 1280);
    expect(wide.playerRows(wide.mainTable())).toHaveLength(91);
    expect(wide.q("#inj-more")).toBeNull();
  });

  it("folds the intro under the counts row and the two cards, all closed, with their summary lines", () => {
    const { q } = renderPage(props(), 390);
    const intro = q('[data-fold-id="inj-intro"]')!;
    const toggle = within(intro).getByRole("button");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle.querySelector(".fold-tt")).toHaveTextContent(/^121 listed · 70 likely to miss next round · 10 questionable$/);
    expect(toggle.querySelector(".fold-sum")).toHaveTextContent(/^$/);
    expect(intro.querySelector(".fold-body")).not.toBeVisible();

    const summaries = ["inj-statuses"].map((id) => {
      const card = q(`[data-fold-id="${id}"]`)!;
      expect(within(card).getByRole("button")).toHaveAttribute("aria-expanded", "false");
      return card.querySelector(".fold-sum")!.textContent;
    });
    expect(summaries).toEqual(["Expected · game-time decision · not in squad · doubtful · out · uncertain"]);
  });

  it("keeps the visitor's choice for each section", async () => {
    const first = renderPage(props(), 390);
    await userEvent.click(within(first.q('[data-fold-id="inj-statuses"]')!).getByRole("button"));
    expect(localStorage.getItem("efh-fold:injuries:inj-statuses")).toBe("1");
    first.unmount();
    const again = renderPage(props(), 390);
    expect(within(again.q('[data-fold-id="inj-statuses"]')!).getByRole("button")).toHaveAttribute("aria-expanded", "true");
  });

  it("folds nothing above 720px", () => {
    const { container } = renderPage(props(), 1280);
    expect(container.querySelectorAll(".fold-tg")).toHaveLength(0);
    expect(nums(container)).toHaveLength(3);
  });
});

describe("the /injuries/ page", () => {
  it("starts with the back link and marks the two sections as closed in the built HTML, with no fold-all button", () => {
    fakeMedia({ width: 1280 });
    const html = renderToStaticMarkup(<InjuriesRoute />);
    const doc = new DOMParser().parseFromString(html, "text/html");
    const main = doc.querySelector("main")!;
    expect([main.firstElementChild!.textContent, main.firstElementChild!.getAttribute("href")]).toEqual(["← Back to dashboard", "/"]);
    expect(main.hasAttribute("data-fold-all")).toBe(false);
    expect(["inj-intro", "inj-statuses"].map((id) => doc.querySelector(`[data-fold-id="${id}"]`)?.getAttribute("data-fold"))).toEqual(["closed", "closed"]);
    expect(doc.querySelector('[data-fold-id="inj-about"]')).toBeNull();
    expect(doc.querySelector('[data-fold-id="inj-statuses"] > .fold-sum')?.textContent).toBe(
      "Expected · game-time decision · not in squad · doubtful · out · uncertain",
    );
    expect(doc.querySelectorAll("tr[data-row]")).toHaveLength(121);
    expect(doc.querySelector("h1")!.textContent).toBe("Injury report");
  });

  it("fails the build when a page row names a player players.json does not hold", () => {
    expect(() => props((d) => (d.injuryPage.rows[0].player_code = "999999"))).toThrow(/999999/);
  });
});

