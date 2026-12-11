import { fireEvent, within } from "@testing-library/react";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import RoundRoute, { dynamicParams, generateStaticParams, generateMetadata as roundMetadata } from "@/app/(site)/round/[n]/page";
import RoundPreviewRoute, { generateMetadata as previewMetadata } from "@/app/(site)/round-preview/page";
import FoldPage from "@/components/FoldPage";
import RoundPreviewPage from "@/components/RoundPreviewPage";
import { foldKey } from "@/lib/fold";
import { dropUnscheduledRound, NO_ROUND_PARAM } from "@/lib/round-pages";
import type { SiteData } from "@/lib/site-data";
import { noRound, PICKS_LOCK, previewInProgress, props, renderPage } from "./round-preview-helpers";
import { SAMPLE, sampleData, text } from "./standings-helpers";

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

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  delete process.env.SITE_DATA_DIR;
});

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const lines = (row: Element) => [...row.querySelectorAll(".mid > *")].map((el) => el.textContent);
const sides = (row: Element) => [...row.querySelectorAll(".side .nm")].map((el) => el.textContent);

/** A copy of the sample data folder with `edit` applied to its round-preview.json, read by the routes. */
function dataDirWith(edit: (doc: SiteData["roundPreview"]) => void): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "efh-round-"));
  cpSync(SAMPLE, dir, { recursive: true });
  const doc = sampleData().roundPreview;
  edit(doc);
  writeFileSync(path.join(dir, "round-preview.json"), JSON.stringify(doc));
  process.env.SITE_DATA_DIR = dir;
  return dir;
}

describe("the two routes", () => {
  it("builds /round/<n>/ for the preview round and the finished rounds (see round-pages.test)", async () => {
    expect(dynamicParams).toBe(false);
    expect(await generateStaticParams()).toContainEqual({ n: "16" });
  });

  it("builds no /round/<n>/ page with no round scheduled and none finished: the placeholder page is not found and the build deletes it", async () => {
    const dir = dataDirWith((d) => Object.assign(d, { round: null, games: [], difficulty: [], key_games: [], absences: [] }));
    writeFileSync(path.join(dir, "round-pages.json"), JSON.stringify({ value_min_minutes: 15, rounds: [] }));
    const out = mkdtempSync(path.join(os.tmpdir(), "efh-out-"));
    try {
      expect(await generateStaticParams()).toEqual([{ n: NO_ROUND_PARAM }]);
      await expect(RoundRoute({ params: Promise.resolve({ n: NO_ROUND_PARAM }) })).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
      mkdirSync(path.join(out, "round", NO_ROUND_PARAM), { recursive: true });
      writeFileSync(path.join(out, "round", NO_ROUND_PARAM, "index.html"), "placeholder");
      writeFileSync(path.join(out, "index.html"), "dashboard");
      expect(dropUnscheduledRound(dir, out)).toBe(true);
      expect(readdirSync(out)).toEqual(["index.html"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("keeps the round page when a round is scheduled, and shows not-found for any other round", async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), "efh-out-"));
    try {
      mkdirSync(path.join(out, "round", "16"), { recursive: true });
      expect(dropUnscheduledRound(SAMPLE, out)).toBe(false);
      expect(readdirSync(path.join(out, "round"))).toEqual(["16"]);
      await expect(RoundRoute({ params: Promise.resolve({ n: "15" }) })).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("shows the same title card and games on /round/16/ and /round-preview/", async () => {
    const round = parse(renderToStaticMarkup(await RoundRoute({ params: Promise.resolve({ n: "16" }) })));
    const preview = parse(renderToStaticMarkup(<RoundPreviewRoute />));
    for (const doc of [round, preview]) {
      const main = doc.querySelector("main")!;
      expect(main.getAttribute("class")).toBe("stack");
      expect(main.hasAttribute("data-fold-all")).toBe(true);
      const back = main.querySelector(".backlink")!;
      expect([back.textContent, back.getAttribute("href")]).toEqual(["← Back to dashboard", "/"]);
      expect(main.querySelector(".eyebrow")!.textContent).toBe("EuroLeague · Preview");
      expect(main.querySelector("h1")!.textContent).toBe("Round preview: Round 16");
      expect(doc.querySelectorAll('[data-fold-id="pv-games"] a.gm')).toHaveLength(10);
      expect(doc.querySelectorAll("#difficulty-table tbody tr")).toHaveLength(20);
    }
    // With accounts off no card carries a sign-in link back to its own page, so the two are the same.
    expect(round.body.innerHTML).toBe(preview.body.innerHTML);
  });

  it("names /round/<n>/ as the canonical address of /round-preview/", async () => {
    expect((await previewMetadata()).alternates?.canonical).toBe("https://eurofantasyhoops.com/round/16/");
    expect((await roundMetadata({ params: Promise.resolve({ n: "16" }) })).alternates?.canonical).toBe("https://eurofantasyhoops.com/round/16/");
  });

  it("with no round scheduled, /round-preview/ shows only the title card with its line and is its own address", async () => {
    const dir = dataDirWith((d) => Object.assign(d, { round: null, games: [], difficulty: [], key_games: [], absences: [] }));
    try {
      const doc = parse(renderToStaticMarkup(<RoundPreviewRoute />));
      const main = doc.querySelector("main")!;
      expect(main.hasAttribute("data-fold-all")).toBe(false);
      expect([...main.children].map((el) => el.className)).toEqual(["backlink", "card pv-title"]);
      expect(main.querySelector("h1")!.textContent).toBe("Round preview");
      // The link back to the last finished round (round 14 in the sample) stays.
      expect([...main.querySelector(".card")!.children].map((el) => el.textContent)).toEqual([
        "EuroLeague · Preview",
        "Round preview",
        "No round is scheduled.",
        "← Round 14",
      ]);
      expect(doc.querySelector("[data-fold-id]")).toBeNull();
      expect((await previewMetadata()).alternates?.canonical).toBe("https://eurofantasyhoops.com/round-preview/");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the page with no preview round", () => {
  it("shows 'No round is scheduled.' and nothing else", () => {
    const { container } = renderPage(props(noRound));
    expect([...container.children].map((el) => el.tagName)).toEqual(["MAIN"]);
    const main = container.querySelector("main")!;
    expect(main.querySelectorAll(".card")).toHaveLength(1);
    expect(within(main).getByRole("heading", { level: 1 })).toHaveTextContent(/^Round preview$/);
    expect(main.querySelector(".card")).toHaveTextContent(/^EuroLeague · PreviewRound previewNo round is scheduled\.$/);
    expect(container.querySelector("a.gm, table")).toBeNull();
  });
});

describe("the page while its round is in progress", () => {
  it("says how many of the round's games are left under the title, and lists only those", () => {
    const { container, gameRows } = renderPage(props(previewInProgress));
    const title = container.querySelector(".pv-title")!;
    expect(within(title as HTMLElement).getByRole("heading", { level: 1 })).toHaveTextContent(/^Round preview: Round 15$/);
    expect(title.querySelector("p")).toHaveTextContent(/^Round in progress, 3 of 10 games left$/);
    expect(gameRows().map((r) => r.getAttribute("href"))).toEqual(["/match/E2026-146/", "/match/E2026-147/", "/match/E2026-150/"]);
  });

  it("says nothing of a round in progress between rounds", () => {
    const { container } = renderPage(props());
    expect(container.querySelector(".pv-title p")).toBeNull();
    expect(container).not.toHaveTextContent("Round in progress");
  });
});

describe("Games of the round", () => {
  it("shows one row per game in the file's order, each linking to its match page with crests and short names", () => {
    const { gameRows, games } = renderPage();
    expect(games()!.querySelector("h2")).toHaveTextContent(/^Games of the round$/);
    const rows = gameRows();
    expect(rows.map((r) => r.getAttribute("href"))).toEqual([155, 152, 151, 153, 157, 154, 156, 160, 158, 159].map((c) => `/match/E2026-${c}/`));
    expect(rows.map(sides)).toEqual([
      ["Fenerbahce", "Efes"],
      ["Zalgiris", "Baskonia"],
      ["Hapoel TLV", "ASVEL"],
      ["Milan", "Bayern"],
      ["Valencia", "Crvena Zvezda"],
      ["Paris", "Real Madrid"],
      ["Dubai", "Besiktas"],
      ["Panathinaikos", "Olympiacos"],
      ["Virtus", "Maccabi"],
      ["Partizan", "Barcelona"],
    ]);
    // Home crest on the left of its name, away crest on the right of its name.
    const first = rows[0];
    expect([...first.querySelectorAll(".side")[0].children].map((el) => el.className)).toEqual(["crest ph md", "nm"]);
    expect([...first.querySelectorAll(".side")[1].children].map((el) => el.className)).toEqual(["nm", "crest ph md"]);
    expect(first.querySelector(".crest")).toHaveTextContent("FB");
  });

  it("shows a crest picture when the club has one", () => {
    const { gameRows } = renderPage(props((d) => (d.clubs.find((c) => c.code === "ULK")!.crest_file = "images/clubs/ulk.png")));
    expect(gameRows()[0].querySelector("img.crest.md")).toHaveAttribute("src", "/images/clubs/ulk.png");
  });

  it("shows the tip-off and the venue as '<arena>, <city>', the arena alone without a city", () => {
    const { gameRows } = renderPage();
    const rows = gameRows();
    expect(lines(rows[0])).toEqual(["Fri 11 Dec 2026, 02:45", "Ulker Sports and Event Hall, Istanbul"]);
    expect(lines(rows[2])).toEqual(["Fri 11 Dec 2026, 03:45", "Arena 8888 Sofia"]);
  });

  it("shows the city alone with no arena, no venue line with neither, and 'Date to be confirmed' with no tip-off", () => {
    const { gameRows } = renderPage(
      props((d) => {
        Object.assign(d.roundPreview.games[0], { arena: null });
        Object.assign(d.roundPreview.games[1], { arena: null, city: null });
        Object.assign(d.roundPreview.games[2], { date: null });
      }),
    );
    const rows = gameRows();
    expect(lines(rows[0])).toEqual(["Fri 11 Dec 2026, 02:45", "Istanbul"]);
    expect(lines(rows[1])).toEqual(["Fri 11 Dec 2026, 03:00"]);
    expect(rows[1].querySelector(".mid small")).toBeNull();
    expect(lines(rows[2])).toEqual(["Date to be confirmed", "Arena 8888 Sofia"]);
  });
});

describe("tip-off times", () => {
  const built = (edit?: (d: SiteData) => void) =>
    parse(
      renderToStaticMarkup(
        <FoldPage kind="round" foldAll>
          <RoundPreviewPage {...props(edit)} picksLock={PICKS_LOCK} />
        </FoldPage>,
      ),
    );

  it("are in Central European time in the built page, with the sub-heading saying so", () => {
    const doc = built();
    const rows = [...doc.querySelectorAll("a.gm")];
    expect(rows[0].querySelector(".mid > span")!.textContent).toBe("Thu 10 Dec 2026, 18:45");
    expect(rows[9].querySelector(".mid > span")!.textContent).toBe("Fri 11 Dec 2026, 20:45");
    expect(doc.querySelector('[data-fold-id="pv-games"] .cs')!.textContent).toBe("10 games · times in Central European time");
    expect(doc.body.textContent).not.toMatch(/\bCET\b/);
  });

  it("are in summer time (CEST) for a game played in summer", () => {
    const doc = built((d) => (d.roundPreview.games[0].date = "2027-04-15T17:00:00Z"));
    expect(doc.querySelector("a.gm .mid > span")!.textContent).toBe("Thu 15 Apr 2027, 19:00");
  });

  it("are in the visitor's own time zone once the page has loaded, with the sub-heading saying so", () => {
    const { gameRows, games } = renderPage();
    expect(gameRows()[9].querySelector(".mid > span")).toHaveTextContent(/^Sat 12 Dec 2026, 04:45$/);
    expect(games()!.querySelector(".cs")).toHaveTextContent(/^10 games · times in your time zone$/);
  });
});

describe("the two cards on a phone", () => {
  it("start with Games of the round open and Opponent difficulty by team closed, as collapsible sections", () => {
    const doc = parse(renderToStaticMarkup(<RoundPreviewRoute />));
    expect(["pv-games", "pv-difficulty"].map((id) => doc.querySelector(`[data-fold-id="${id}"]`)?.getAttribute("data-fold"))).toEqual([
      "open",
      "closed",
    ]);
    const { games, difficulty } = renderPage(props(), 390);
    expect(within(games()!).getByRole("button", { name: /Games of the round/ })).toHaveAttribute("aria-expanded", "true");
    expect(within(difficulty()!).getByRole("button", { name: /Opponent difficulty by team/ })).toHaveAttribute("aria-expanded", "false");
    expect(difficulty()).toHaveClass("is-shut");
  });

  it("carry their summary lines from the data", () => {
    const { games, difficulty } = renderPage(props(), 390);
    expect(games()!.querySelector(".fold-sum")).toHaveTextContent(/^10 games · Fri 02:45 to Sat 04:45$/);
    expect(difficulty()!.querySelector(".fold-sum")).toHaveTextContent(/^Easiest: Zalgiris, Hapoel TLV, Milan, Virtus$/);
  });

  it("have their summary lines in the built page, in Central European time", () => {
    const doc = parse(renderToStaticMarkup(<RoundPreviewRoute />));
    expect(doc.querySelector('[data-fold-id="pv-games"] .fold-sum')!.textContent).toBe("10 games · Thu 18:45 to Fri 20:45");
    expect(doc.querySelector('[data-fold-id="pv-difficulty"] .fold-sum')!.textContent).toBe("Easiest: Zalgiris, Hapoel TLV, Milan, Virtus");
  });

  it("summarise one tip-off time as '<count> games · <tip-off>' and no known time as '<count> games'", () => {
    const same = renderPage(
      props((d) => {
        d.roundPreview.games = d.roundPreview.games.slice(0, 2).map((g) => ({ ...g, date: "2026-12-10T17:45:00Z" }));
        d.roundPreview.key_games = [];
      }),
      390,
    );
    expect(same.games()!.querySelector(".fold-sum")).toHaveTextContent(/^2 games · Fri 02:45$/);
    same.unmount();
    const unknown = renderPage(
      props((d) => {
        d.roundPreview.games = d.roundPreview.games.map((g) => ({ ...g, date: null }));
      }),
      390,
    );
    expect(unknown.games()!.querySelector(".fold-sum")).toHaveTextContent(/^10 games$/);
  });

  it("name at most four clubs at difficulty 1, and the first four of the starting order when none is at 1", () => {
    const fewer = renderPage(
      props((d) => {
        for (const r of d.roundPreview.difficulty.slice(2)) if (r.level === 1) r.level = 2;
      }),
      390,
    );
    expect(fewer.difficulty()!.querySelector(".fold-sum")).toHaveTextContent(/^Easiest: Zalgiris, Hapoel TLV$/);
    fewer.unmount();
    const more = renderPage(props((d) => (d.roundPreview.difficulty[4].level = 1)), 390);
    expect(more.difficulty()!.querySelector(".fold-sum")).toHaveTextContent(/^Easiest: Zalgiris, Hapoel TLV, Milan, Virtus$/);
    more.unmount();
    const none = renderPage(props((d) => d.roundPreview.difficulty.forEach((r) => (r.level = r.level === 1 ? 2 : r.level))), 390);
    expect(none.difficulty()!.querySelector(".fold-sum")).toHaveTextContent(/^Easiest: Zalgiris, Hapoel TLV, Milan, Virtus$/);
  });

  it("remember the visitor's choice", () => {
    const first = renderPage(props(), 390);
    fireEvent.click(within(first.difficulty()!).getByRole("button", { name: /Opponent difficulty by team/ }));
    fireEvent.click(within(first.games()!).getByRole("button", { name: /Games of the round/ }));
    expect(localStorage.getItem(foldKey("round", "pv-difficulty"))).toBe("1");
    expect(localStorage.getItem(foldKey("round", "pv-games"))).toBe("0");
    first.unmount();
    const again = renderPage(props(), 390);
    expect(within(again.difficulty()!).getByRole("button", { name: /Opponent difficulty/ })).toHaveAttribute("aria-expanded", "true");
    expect(within(again.games()!).getByRole("button", { name: /Games of the round/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("are opened and closed together by the page's 'Expand all / Collapse all' button", () => {
    const { container, games, difficulty } = renderPage(props(), 390);
    const all = () => within(container).getByRole("button", { name: /^(Expand all|Collapse all)$/ });
    expect(all()).toHaveTextContent("Expand all");
    fireEvent.click(all());
    expect(difficulty()).not.toHaveClass("is-shut");
    expect(all()).toHaveTextContent("Collapse all");
    fireEvent.click(all());
    expect(games()).toHaveClass("is-shut");
    expect(difficulty()).toHaveClass("is-shut");
  });
});
