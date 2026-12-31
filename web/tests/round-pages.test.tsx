import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import RoundRoute, { generateMetadata as roundMetadata, generateStaticParams } from "@/app/(site)/round/[n]/page";
import RoundPreviewRoute from "@/app/(site)/round-preview/page";
import { NOT_PLAYED, NO_WINNER, noPrices } from "@/lib/past-round-page";
import { dropUnscheduledRound, NO_ROUND_PARAM, pastRounds, roundNav } from "@/lib/round-pages";
import { formatGameTime } from "@/lib/round-preview-page";
import { SAMPLE, sampleData, text, type SampleData } from "./standings-helpers";

afterEach(() => {
  delete process.env.SITE_DATA_DIR;
});

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A copy of the sample data folder with `edit` applied to the files it names, read by the routes. */
function dataDirWith(edit: (data: SampleData) => void): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "efh-round-"));
  dirs.push(dir);
  cpSync(SAMPLE, dir, { recursive: true });
  const data = sampleData();
  edit(data);
  writeFileSync(path.join(dir, "round-preview.json"), JSON.stringify(data.roundPreview));
  writeFileSync(path.join(dir, "round-pages.json"), JSON.stringify(data.roundPages));
  writeFileSync(path.join(dir, "round-awards.json"), JSON.stringify(data.roundAwards));
  writeFileSync(path.join(dir, "games.json"), JSON.stringify({ games: data.games }));
  process.env.SITE_DATA_DIR = dir;
  return dir;
}

const noPreview = (d: SampleData) => Object.assign(d.roundPreview, { round: null, games: [], difficulty: [], key_games: [], absences: [] });
const params = (n: number | string) => ({ params: Promise.resolve({ n: String(n) }) });
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const page = async (n: number) => parse(renderToStaticMarkup(await RoundRoute(params(n))));
const section = (doc: Document, id: string) => doc.querySelector(`[data-fold-id="${id}"]`)!;
const navLinks = (doc: Document) =>
  [...doc.querySelectorAll<HTMLAnchorElement>("nav.roundnav a")].map((a) => [a.textContent, a.getAttribute("href")]);

describe("which /round/<n>/ pages are built", () => {
  it("builds every finished round, the next round and every later one", async () => {
    // In the sample rounds 1 to 14 are finished, 15 has games to play and 16 is the next round.
    expect(pastRounds(sampleData())).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(await generateStaticParams()).toEqual([...Array.from({ length: 14 }, (_, i) => ({ n: String(i + 1) })), ...Array.from({ length: 23 }, (_, i) => ({ n: String(i + 16) }))]);
  });

  it("shows not-found for a round neither finished nor next", async () => {
    await expect(RoundRoute(params(15))).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    await expect(RoundRoute(params(39))).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it("keeps the finished rounds' pages when no next round is scheduled, and the build deletes nothing", async () => {
    const dir = dataDirWith(noPreview);
    expect(await generateStaticParams()).toEqual(Array.from({ length: 14 }, (_, i) => ({ n: String(i + 1) })));
    const out = mkdtempSync(path.join(os.tmpdir(), "efh-out-"));
    dirs.push(out);
    mkdirSync(path.join(out, "round", "14"), { recursive: true });
    expect(dropUnscheduledRound(dir, out)).toBe(false);
    expect(readdirSync(path.join(out, "round"))).toEqual(["14"]);
  });

  it("makes only the placeholder, which the build deletes, with no finished round and no next round", async () => {
    const dir = dataDirWith((d) => {
      noPreview(d);
      d.roundPages = { value_min_minutes: 15, rounds: [] };
      d.roundAwards = { value_min_minutes: 15, rounds: [] };
    });
    expect(await generateStaticParams()).toEqual([{ n: NO_ROUND_PARAM }]);
    const out = mkdtempSync(path.join(os.tmpdir(), "efh-out-"));
    dirs.push(out);
    mkdirSync(path.join(out, "round", NO_ROUND_PARAM), { recursive: true });
    writeFileSync(path.join(out, "index.html"), "dashboard");
    expect(dropUnscheduledRound(dir, out)).toBe(true);
    expect(readdirSync(out)).toEqual(["index.html"]);
  });
});

describe("a past round page", () => {
  it("has its own title, description and canonical address", async () => {
    const meta = await roundMetadata(params(14));
    expect(meta.title).toBe("Round 14 results: EuroLeague fantasy | Euro Fantasy Hoops");
    expect(meta.alternates?.canonical).toBe("https://eurofantasyhoops.com/round/14/");
    expect(String(meta.description).length).toBeLessThan(160);
    expect(String(meta.description)).toContain("14");
    const other = await roundMetadata(params(13));
    expect(other.title).not.toBe(meta.title);
    expect(other.description).not.toBe(meta.description);
  });

  it("has one heading, and every game of the round with its final score linking to its match page", async () => {
    const doc = await page(14);
    expect([...doc.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["Round 14 results"]);
    const data = sampleData();
    const games = data.games.filter((g) => g.round === 14);
    const rows = [...section(doc, "rd-results").querySelectorAll<HTMLAnchorElement>("a.gm")];
    expect(rows.map((a) => a.getAttribute("href"))).toEqual(games.map((g) => `/match/${g.id}/`));
    const first = games[0];
    const clubs = new Map(data.clubs.map((c) => [c.code, c.short_name]));
    expect(text(rows[0])).toContain(clubs.get(first.home)!);
    expect(text(rows[0])).toContain(clubs.get(first.away)!);
    expect(text(rows[0])).toContain(`${first.home_score}–${first.away_score}`);
  });

  it("shows a game not played as Not played, with no score", async () => {
    let id = "";
    dataDirWith((d) => {
      const game = d.games.find((g) => g.round === 14)!;
      id = game.id;
      Object.assign(game, { played: false, home_score: null, away_score: null });
    });
    // A later round has started, so round 14 still counts as finished.
    const row = (await page(14)).querySelector<HTMLAnchorElement>(`a.gm[href="/match/${id}/"]`)!;
    expect(text(row)).toContain(NOT_PLAYED);
    expect(text(row)).not.toMatch(/\d+–\d+/);
  });

  it("lists the five top fantasy scorers with photo, club, fantasy points and PIR", async () => {
    const data = sampleData();
    const players = new Map(data.players.map((p) => [p.code, p]));
    const clubs = new Map(data.clubs.map((c) => [c.code, c]));
    const expected = data.roundPages.rounds.find((r) => r.round === 14)!.top_scorers;
    const rows = [...section(await page(14), "rd-top").querySelectorAll<HTMLAnchorElement>("a.lr")];
    expect(rows).toHaveLength(5);
    rows.forEach((row, i) => {
      const p = players.get(expected[i].player_code)!;
      expect(row.getAttribute("href")).toBe(`/player/${p.slug}/`);
      expect(row.querySelector(".av")).not.toBeNull();
      expect(text(row)).toContain(p.name);
      expect(text(row)).toContain(clubs.get(expected[i].club)!.short_name);
      expect(text(row)).toContain(`${expected[i].fantasy_points.toFixed(1)} fantasy pts`);
      expect(text(row)).toContain(`${expected[i].pir} PIR`);
    });
    // The fourth and fifth are level on fantasy points, so both show 4.
    expect(rows.map((r) => r.querySelector(".rk")!.textContent)).toEqual(["1", "2", "3", "4", "4"]);
  });

  it("shows the round's six awards with their winners, and No winner for an award nobody won", async () => {
    const data = sampleData();
    const mvp = data.roundAwards.rounds.find((r) => r.round === 14)!.awards[0];
    const winner = data.players.find((p) => p.code === mvp.winners[0])!;
    let rows = [...section(await page(14), "rd-awards").querySelectorAll(".award")];
    expect(rows.map((r) => r.querySelector(".aw-name")!.childNodes[0].textContent)).toEqual([
      "MVP of the round",
      "On fire",
      "Guardian",
      "Conductor",
      "Rebounder",
      "Best value",
    ]);
    expect(text(rows[0])).toContain(winner.name);
    expect(rows[0].querySelector(`a[href="/player/${winner.slug}/"]`)).not.toBeNull();
    expect(text(rows[0])).toContain(`${mvp.value}`);

    dataDirWith((d) => {
      const award = d.roundAwards.rounds.find((r) => r.round === 14)!.awards[2];
      Object.assign(award, { winners: [], value: null });
    });
    rows = [...section(await page(14), "rd-awards").querySelectorAll(".award")];
    expect(text(rows[2])).toContain(NO_WINNER);
  });

  it("lists fantasy points per credit under its own title, or says no prices were recorded", async () => {
    const data = sampleData();
    const expected = data.roundPages.rounds.find((r) => r.round === 14)!.best_value!;
    const value = section(await page(14), "rd-value");
    expect(text(value.querySelector(".ct")!)).toBe("Fantasy points per credit");
    const rows = [...value.querySelectorAll<HTMLAnchorElement>("a.lr")];
    expect(rows).toHaveLength(expected.length);
    expect(text(rows[0])).toContain(expected[0].ratio.toFixed(2));
    expect(text(rows[0])).toContain(`${expected[0].credits} cr`);

    // The sample's price history starts at round 5.
    const early = section(await page(2), "rd-value");
    expect(early.querySelectorAll("a.lr")).toHaveLength(0);
    expect(text(early)).toContain(noPrices(2));
    expect(noPrices(2)).toBe("No prices recorded for round 2.");
  });
});

describe("round navigation", () => {
  it("links each past round to the one before and after it", async () => {
    expect(navLinks(await page(1))).toEqual([["Round 2 →", "/round/2/"]]);
    expect(navLinks(await page(7))).toEqual([
      ["← Round 6", "/round/6/"],
      ["Round 8 →", "/round/8/"],
    ]);
    // Round 15 is neither finished nor next, so round 14 has no forward link.
    expect(navLinks(await page(14))).toEqual([["← Round 13", "/round/13/"]]);
  });

  it("links the last finished round forward to the next round's preview, and the preview back to it", async () => {
    dataDirWith((d) => {
      d.roundPages.rounds = d.roundPages.rounds.filter((r) => r.round <= 13);
      d.roundAwards.rounds = d.roundAwards.rounds.filter((r) => r.round <= 13);
      d.roundPreview.round = 14;
    });
    expect(navLinks(await page(13))).toEqual([
      ["← Round 12", "/round/12/"],
      ["Round 14 →", "/round/14/"],
    ]);
    expect(navLinks(parse(renderToStaticMarkup(await RoundRoute(params(14)))))).toEqual([
      ["← Round 13", "/round/13/"],
      ["Round 15 →", "/round/15/"],
    ]);
  });

  it("while round 15 is in progress, makes its preview round 15's page and links it with round 14 both ways", async () => {
    dataDirWith((d) => {
      d.roundPreview.round = 15;
    });
    expect(navLinks(await page(14))).toContainEqual(["Round 15 →", "/round/15/"]);
    expect(navLinks(parse(renderToStaticMarkup(<RoundPreviewRoute />)))).toEqual([
      ["← Round 14", "/round/14/"],
      ["Round 16 →", "/round/16/"],
    ]);
  });

  it("links the preview back to the last finished round and forward to the round after it", async () => {
    const links = [
      ["← Round 14", "/round/14/"],
      ["Round 17 →", "/round/17/"],
    ];
    expect(navLinks(parse(renderToStaticMarkup(<RoundPreviewRoute />)))).toEqual(links);
    expect(navLinks(await page(16))).toEqual(links);
    expect(roundNav(sampleData((d) => (d.games = d.games.filter((g) => g.round <= 16))), 16).next).toBeNull();
  });

  it("links each later round to the rounds on either side, the first back to the preview", async () => {
    expect(navLinks(await page(17))).toEqual([
      ["← Round 16", "/round/16/"],
      ["Round 18 →", "/round/18/"],
    ]);
    expect(navLinks(await page(38))).toEqual([["← Round 37", "/round/37/"]]);
  });
});

describe("a later round's page", () => {
  it("shows the round's games by tip-off with their arenas, each linking to its match page, and no absences", async () => {
    const data = sampleData();
    const games = data.games.filter((g) => g.round === 20);
    const doc = await page(20);
    expect([...doc.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["Round preview: Round 20"]);
    const rows = [...section(doc, "pv-games").querySelectorAll<HTMLAnchorElement>("a.gm")];
    expect(rows).toHaveLength(games.length);
    const shown = rows.map((a) => games.find((g) => `/match/${g.id}/` === a.getAttribute("href"))!);
    expect(new Set(shown).size).toBe(games.length);
    const times = shown.map((g) => Date.parse(g.date!));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(text(rows[0])).toContain(data.matches.matches[shown[0].id].arena!);
    expect(doc.querySelector('[data-fold-id="pv-absences"]')).toBeNull();
  });

  it("has its own title, description and canonical address", async () => {
    const [a, b] = [await roundMetadata(params(20)), await roundMetadata(params(21))];
    expect(a.title).toContain("Round 20 preview");
    expect(a.alternates?.canonical).toBe("https://eurofantasyhoops.com/round/20/");
    expect(String(a.description)).toMatch(/^EuroLeague round 20, .*2027: games, tip-off times and arenas\.$|^EuroLeague round 20, .*2026.*: games, tip-off times and arenas\.$/);
    expect(a.description).not.toBe(b.description);
  });

  it("shows only the day of a game whose hour is not confirmed", () => {
    const at = "2027-01-28T19:00:00Z";
    expect(formatGameTime(at, "UTC")).toMatch(/19:00$/);
    expect(formatGameTime(at, "UTC", false)).toMatch(/2027$/);
  });
});
