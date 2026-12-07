import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MatchClubRow, PlayerFixture, SiteData } from "@/lib/site-data";
import { hintText } from "./hint-helpers";
import { builtMatch, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";
import { sampleData } from "./standings-helpers";
import { noteParts, writtenParts } from "./note-parts";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

/** His fixture for game `code` in the committed sample's player-difficulty.json. */
const sampleFixture = (player: string, code: number) =>
  sampleData().playerDifficulty.players.find((p) => p.code === player)!.fixtures.find((f) => f.game_code === code)!;

beforeEach(() => localStorage.clear());

// The scheduled page is Olympiacos (OLY, home) v ASVEL (ASV, away), game 150.
const VEZENKOV = "003469";
const MONTERO = "010042";
const FOURNIER = "013380";
const JOSEPH = "014316";
const KARAGIANNIDIS = "015126";
const DORSEY = "009849";

const HEADERS = ["Player", "Pos", "Price", "Fantasy pts last 5", "Fantasy pts season", "Player difficulty", "Defence vs position"];

const row = (player: string, price: number | null, last5: number | null, season: number | null, status: MatchClubRow["status"] = null): MatchClubRow => ({
  player,
  price,
  last5,
  season,
  status,
});

function fixture(game_code: number, level: number | null, pct: number | null): PlayerFixture {
  return { game_code, round: 15, opponent: "ASV", home: true, level, pct, points: null, reason: level === null ? "no_opponent_data" : null };
}

/** Sets a player's fixtures in player-difficulty.json, adding him when he is not listed. */
function difficulty(data: SiteData, code: string, fixtures: PlayerFixture[]) {
  const found = data.playerDifficulty.players.find((p) => p.code === code);
  if (found) found.fixtures = fixtures;
  else data.playerDifficulty.players.push({ code, average: 10, fixtures });
}

/** Gives each player an injuries.json entry with his status for round 15, the round of game 150. */
function listed(data: SiteData, statuses: [string, MatchClubRow["status"]][], rounds = [15]) {
  for (const [code, status] of statuses) {
    if (status === null) continue;
    data.injuries.entries = data.injuries.entries.filter((e) => e.player_code !== code);
    data.injuries.entries.push({ player_code: code, club: "OLY", status, note: "A note.", note_parts: writtenParts("A note.", status, rounds), reason: "none", injury_type: null, rounds, source: { name: "Test", url: null, kind: "report" } });
  }
}

/** Olympiacos' rows and the numbers they join, all known. */
function known(data: SiteData) {
  listed(data, [[MONTERO, "out"], [JOSEPH, "gtd"], [DORSEY, "not_in_squad"], [KARAGIANNIDIS, "doubtful"]]);
  data.matchClubs.clubs.OLY.players = [
    row(MONTERO, 13.9, 22.5, 22.23, "out"),
    row(FOURNIER, null, 18.04, 12.7),
    row(JOSEPH, 7.2, 15.4, 7.22, "gtd"),
    row(DORSEY, 11.4, 12.86, 12.86, "not_in_squad"),
    row(KARAGIANNIDIS, 5.1, null, null, "doubtful"),
  ];
  difficulty(data, MONTERO, [fixture(150, 1, 14), fixture(151, 2, 3)]);
  difficulty(data, FOURNIER, [fixture(150, 3, 0)]);
  difficulty(data, JOSEPH, [fixture(150, 4, -4)]);
  difficulty(data, DORSEY, [fixture(150, null, null)]);
  difficulty(data, KARAGIANNIDIS, [fixture(160, 2, 5)]);
  data.players.find((p) => p.code === KARAGIANNIDIS)!.position = null;
  const defence = (code: string) => data.defenceVsPosition.clubs.find((c) => c.club === code)!;
  defence("ASV").guards = { value: 12.84, rank: 11 };
  defence("ASV").forwards = { value: null, rank: null };
  // One club with no guard value: guards are ranked among 19 clubs.
  defence("BAR").guards = { value: null, rank: null };
}

const table = (doc: ParentNode, club: string) => doc.querySelector(`[data-fold-id="mt-fan-${club}"] table`)!;
const headers = (t: Element) => [...t.querySelectorAll("thead th")].map((th) => text(th));
const cells = (t: Element) => [...t.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => text(td)));
const names = (t: Element) => [...t.querySelectorAll("tbody tr")].map((tr) => text(tr.querySelector("td a")));

describe("the Fantasy tab", () => {
  it("has one card per club, home first, each headed by crest and short name, its headings explained on hover (long-press) and no footnote", () => {
    const panel = builtMatch().getElementById("tab-fantasy")!;
    const cards = [...panel.querySelectorAll("[data-fold-id]")];
    expect(cards.map((c) => c.getAttribute("data-fold-id"))).toEqual(["mt-fan-oly", "mt-fan-asv"]);
    expect(cards.map((c) => text(c.querySelector(".ct")))).toEqual(["Olympiacos", "ASVEL"]);
    expect(cards.every((c) => c.querySelector(".ct .crest") !== null)).toBe(true);
    expect(cards.map((c) => headers(c.querySelector("table")!))).toEqual([HEADERS, HEADERS]);
    expect(panel.querySelector(":scope > .foot")).toBeNull();
    expect([...cards[0].querySelectorAll("thead th")].map(hintText)).toEqual([
      null,
      null,
      null,
      "Fantasy points per game over his last 5 games",
      "Fantasy points per game this season",
      "How hard this game is for him, from how many fantasy points the opponent gives up compared with an average opponent (1 is easiest); the % is the expected gap to his average",
      "Fantasy points the opponent allows to that position (#1 is the weakest defence)",
    ]);
  });

  it("lists the export's rows in its order with pills, position, price, form, difficulty and defence vs position", () => {
    const doc = builtMatch(matchProps(SCHEDULED, known));
    const t = table(doc, "oly");
    expect(cells(t)).toEqual([
      ["Jean Montero Out", "G", "13.9", "22.5", "22.2", "1 +14%", "12.8 #11 of 19"],
      ["Evan Fournier", "G", "–", "18.0", "12.7", "3 0%", "12.8 #11 of 19"],
      ["Cory Joseph Game-time decision", "G", "7.2", "15.4", "7.2", "4 −4%", "12.8 #11 of 19"],
      ["Tyler Dorsey", "G", "11.4", "12.9", "12.9", "–", "12.8 #11 of 19"],
      ["Antonis Karagiannidis Doubtful", "–", "5.1", "–", "–", "–", "–"],
    ]);
    const first = t.querySelector("tbody tr")!;
    expect(first.querySelector("a")!.getAttribute("href")).toMatch(/^\/player\/[a-z-]+\/$/);
    expect(first.querySelector(".pill")!.className).toBe("pill soft st-out");
    expect(first.querySelectorAll("td")[3].querySelector("b")?.textContent).toBe("22.5");
    expect(first.querySelectorAll("td")[6].querySelector("b")?.textContent).toBe("12.8");
    const pcts = [...t.querySelectorAll("tbody tr")].slice(0, 3).map((tr) => tr.querySelector(".pct")!.className);
    expect(pcts).toEqual(["pct up-t", "pct muted", "pct dn-t"]);
    expect(first.querySelector(".fdr")!.className).toBe("fdr round f1");
  });

  it("tags a name only with Out, Doubtful, Game-time decision or Uncertain, never Not in squad or Expected", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        listed(d, [[MONTERO, "unknown"], [FOURNIER, "not_in_squad"], [JOSEPH, "expected"], [DORSEY, "out"], [KARAGIANNIDIS, "doubtful"]]);
        Object.assign(d.injuries.entries.find((e) => e.player_code === MONTERO)!, {
          reason: "injury",
          note: "Hamstring injury. On the injury report for round 15.",
          note_parts: noteParts("unknown", [15], { reason: { kind: "injury", part: "hamstring" }, commented: true }),
        });
        d.matchClubs.clubs.OLY.players = [
          row(MONTERO, 13.9, 22.5, 22.23, "unknown"),
          row(FOURNIER, null, 18.04, 12.7, "not_in_squad"),
          row(JOSEPH, 7.2, 15.4, 7.22, "expected"),
          row(DORSEY, 11.4, 12.86, 12.86, "out"),
          row(KARAGIANNIDIS, 5.1, null, null, "doubtful"),
        ];
      }),
    );
    const pills = [...table(doc, "oly").querySelectorAll("tbody tr")].map((tr) => tr.querySelector(".pill")?.textContent ?? null);
    expect(pills).toEqual(["Uncertain", null, null, "Out", "Doubtful"]);
    const hints = [...table(doc, "oly").querySelectorAll("tbody tr .pill")].map((p) => p.getAttribute("title"));
    expect(hints).toEqual(["Hamstring injury", null, null]);
  });

  it("tags a name only on a game of a round his status covers, never on later games", () => {
    // Game 150 is round 15, game 160 round 16 and game 165 round 17, all with Olympiacos.
    const edit = (d: SiteData) => {
      listed(d, [[MONTERO, "out"], [JOSEPH, "gtd"]]);
      listed(d, [[DORSEY, "out"]], [15, 16]);
      d.matchClubs.clubs.OLY.players = [
        row(MONTERO, 13.9, 22.5, 22.23, "out"),
        row(JOSEPH, 7.2, 15.4, 7.22, "gtd"),
        row(DORSEY, 11.4, 12.86, 12.86, "out"),
      ];
    };
    const pills = (id: string) =>
      [...table(builtMatch(matchProps(id, edit)), "oly").querySelectorAll("tbody tr")].map((tr) => tr.querySelector(".pill")?.textContent ?? null);
    expect(pills(SCHEDULED)).toEqual(["Out", "Game-time decision", "Out"]);
    expect(pills("E2026-160")).toEqual([null, null, "Out"]);
    expect(pills("E2026-165")).toEqual([null, null, null]);
  });

  it("writes negative fantasy points with the true minus sign", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (d) => {
        d.matchClubs.clubs.OLY.players = [row(MONTERO, 13.9, -2.7, -0.04)];
      }),
    );
    expect(cells(table(doc, "oly"))[0].slice(3, 5)).toEqual(["−2.7", "0.0"]);
  });

  it("shows the level and signed percentage the sample's player-difficulty.json gives for this game", () => {
    const doc = builtMatch();
    const listed = doc.querySelector(`[data-fold-id="mt-fan-oly"] tbody tr a[href="/player/sasha-vezenkov/"]`)!.closest("tr")!;
    expect(text(listed.querySelectorAll("td")[5])).toBe("1 +12%");
    expect(listed.querySelector(".fdr.round.f1")).not.toBeNull();
    const fixture = sampleFixture(VEZENKOV, 150);
    expect([fixture.level, fixture.pct]).toEqual([1, 12]);
  });

  it("sorts by a clicked column highest first, then lowest first, with dashes last both ways", () => {
    const { container } = renderMatch(matchProps(SCHEDULED, known));
    const t = table(container, "oly");
    const header = (label: string) => [...t.querySelectorAll("thead th")].find((th) => text(th) === label)!;

    expect(header("Fantasy pts last 5").getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(header("Price"));
    expect(names(t)).toEqual(["Jean Montero", "Tyler Dorsey", "Cory Joseph", "Antonis Karagiannidis", "Evan Fournier"]);
    expect(header("Price").getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(header("Price"));
    expect(names(t)).toEqual(["Antonis Karagiannidis", "Cory Joseph", "Tyler Dorsey", "Jean Montero", "Evan Fournier"]);

    fireEvent.click(header("Player difficulty"));
    expect(names(t)).toEqual(["Cory Joseph", "Evan Fournier", "Jean Montero", "Tyler Dorsey", "Antonis Karagiannidis"]);
    fireEvent.click(header("Fantasy pts last 5"));
    expect(names(t)).toEqual(["Jean Montero", "Evan Fournier", "Cory Joseph", "Tyler Dorsey", "Antonis Karagiannidis"]);
    fireEvent.click(header("Player"));
    expect(names(t)).toEqual(["Antonis Karagiannidis", "Cory Joseph", "Evan Fournier", "Jean Montero", "Tyler Dorsey"]);
  });

  it("sorts Player difficulty by level, then percentage", () => {
    const { container } = renderMatch(
      matchProps(SCHEDULED, (data) => {
        known(data);
        difficulty(data, MONTERO, [fixture(150, 4, -9)]);
      }),
    );
    const t = table(container, "oly");
    fireEvent.click([...t.querySelectorAll("thead th")].find((th) => text(th) === "Player difficulty")!);
    expect(names(t).slice(0, 3)).toEqual(["Cory Joseph", "Jean Montero", "Evan Fournier"]);
  });

  it("puts the columns after Player in the phone order on a phone", () => {
    const { container } = renderMatch(matchProps(SCHEDULED, known), 400);
    const t = table(container, "oly");
    expect(headers(t)).toEqual(["Player", "Price", "Fantasy pts last 5", "Fantasy pts season", "Player difficulty", "Defence vs position", "Pos"]);
    expect(cells(t)[0]).toEqual(["Jean Montero Out", "13.9", "22.5", "22.2", "1 +14%", "12.8 #11 of 19", "G"]);
  });
});
