import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { MatchClubRow, SiteData } from "@/lib/site-data";
import { builtMatch, FINAL, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";

beforeEach(() => localStorage.clear());

// The scheduled page is Olympiacos (OLY, home) v ASVEL (ASV, away).

/** Both clubs at known numbers: OLY 8–6 scoring 96.14 (#1), ASV 8–6 scoring 89.2 (#6); defence vs position as club totals, #1 the weakest. */
function known(data: SiteData) {
  const page = (code: string) => data.clubPages.clubs[code];
  page("OLY").record = { games: 14, wins: 8, losses: 6, win_share: 8 / 14 };
  page("ASV").record = { games: 14, wins: 8, losses: 6, win_share: 8 / 14 };
  const rating = (code: string) => data.teamRatings.clubs.find((c) => c.club === code)!;
  rating("OLY").offence = { value: 96.14, rank: 1 };
  rating("ASV").offence = { value: 89.2, rank: 6 };
  rating("OLY").defence = { value: 89.94, rank: 15 };
  rating("ASV").defence = { value: 88.3, rank: 11 };
  const club = (code: string) => data.matchClubs.clubs[code];
  club("OLY").home = { wins: 5, losses: 1, rank: 2 };
  club("ASV").away = { wins: 5, losses: 1, rank: 3 };
  club("OLY").form = ["L", "W", "L", "L", "W"];
  club("ASV").form = ["W", "W", "L", "L", "L"];
  const defence = (code: string) => data.defenceVsPosition.clubs.find((c) => c.club === code)!;
  defence("OLY").guards = { value: 14.06, rank: 5 };
  defence("OLY").forwards = { value: 11.4, rank: 13 };
  defence("OLY").centers = { value: null, rank: null };
  defence("ASV").guards = { value: 12.8, rank: 12 };
  defence("ASV").forwards = { value: 11.4, rank: 13 };
  defence("ASV").centers = { value: 14.2, rank: 14 };
}

type Side = { value: string; rank: string | null; best: boolean };
type Row = { label: string; home: Side; away: Side };

function side(el: Element): Side {
  const value = el.querySelector(":scope > span")!;
  return { value: text(value), rank: el.querySelector("small")?.textContent ?? null, best: value.classList.contains("best") };
}

/** The rows of a comparison card: the centre label and each side's value, rank and highlight. */
function rows(doc: ParentNode, id: string): Row[] {
  return [...doc.querySelectorAll(`[data-fold-id="${id}"] .cmp`)].map((row) => ({
    label: text(row.querySelector(".c")),
    home: side(row.querySelector(".l")!),
    away: side(row.querySelector(".r")!),
  }));
}

const summary = (doc: ParentNode, id: string) => doc.querySelector(`[data-fold-id="${id}"] .fold-sum-pre`)?.textContent ?? null;

describe("the Comparison tab", () => {
  it("opens with the home club's crest and abbreviation on the left and the away club's on the right", () => {
    const head = builtMatch().querySelector("#tab-compare .cmphead")!;
    const [home, away] = [...head.children];
    expect(text(home)).toBe("OLY");
    expect(text(away)).toBe("ASV");
    expect(home.firstElementChild!.classList.contains("crest")).toBe(true);
    expect(away.lastElementChild!.classList.contains("crest")).toBe(true);
  });

  it("shows Basics with ranks on the outer side, the better value highlighted and form as plain letters", () => {
    const doc = builtMatch(matchProps(SCHEDULED, known));
    const card = doc.querySelector('[data-fold-id="mt-basics"]')!;
    expect(text(card.querySelector(".ct"))).toBe("Basics");
    expect(text(card.querySelector(".cs"))).toBe("# = rank in the league · better value highlighted");
    expect(rows(doc, "mt-basics")).toEqual([
      { label: "Wins–losses", home: { value: "8–6", rank: null, best: false }, away: { value: "8–6", rank: null, best: false } },
      { label: "Points per game", home: { value: "96.1", rank: "#1", best: true }, away: { value: "89.2", rank: "#6", best: false } },
      { label: "Points allowed", home: { value: "89.9", rank: "#15", best: false }, away: { value: "88.3", rank: "#11", best: true } },
      { label: "Home record / away record", home: { value: "5–1", rank: "#2", best: false }, away: { value: "5–1", rank: "#3", best: false } },
      { label: "Form (last 5)", home: { value: "LWLLW", rank: null, best: false }, away: { value: "WWLLL", rank: null, best: false } },
    ]);
    const row = card.querySelectorAll(".cmp")[1];
    // The home rank comes before its value and the away rank after its, so both values sit by the label.
    expect([...row.querySelector(".l")!.children].map((c) => c.tagName)).toEqual(["SMALL", "SPAN"]);
    expect([...row.querySelector(".r")!.children].map((c) => c.tagName)).toEqual(["SPAN", "SMALL"]);
    expect(card.querySelectorAll(".cmp .ftxt")).toHaveLength(2);
    expect(card.querySelector(".form, .fsq, .sq")).toBeNull();
  });

  it("highlights neither value when the two are equal", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (data) => {
        known(data);
        data.teamRatings.clubs.find((c) => c.club === "ASV")!.offence = { value: 96.14, rank: 1 };
      }),
    );
    expect(rows(doc, "mt-basics")[1]).toEqual({
      label: "Points per game",
      home: { value: "96.1", rank: "#1", best: false },
      away: { value: "96.1", rank: "#1", best: false },
    });
  });

  it("shows a dash and no rank for a club with no games, and on the home/away row with no such game", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (data) => {
        known(data);
        data.clubPages.clubs.ASV.record = { games: 0, wins: 0, losses: 0, win_share: null };
        const asv = data.teamRatings.clubs.find((c) => c.club === "ASV")!;
        asv.offence = { value: null, rank: null };
        asv.defence = { value: null, rank: null };
        data.matchClubs.clubs.ASV.away = null;
        data.matchClubs.clubs.ASV.form = null;
        data.matchClubs.clubs.OLY.home = null;
      }),
    );
    const dash = { value: "–", rank: null, best: false };
    expect(rows(doc, "mt-basics").map((r) => [r.home, r.away])).toEqual([
      [{ value: "8–6", rank: null, best: false }, dash],
      [{ value: "96.1", rank: "#1", best: false }, dash],
      [{ value: "89.9", rank: "#15", best: false }, dash],
      [dash, dash],
      [{ value: "LWLLW", rank: null, best: false }, dash],
    ]);
  });

  it("shows Defence vs position per position with weakest-defence ranks, the lower value highlighted", () => {
    const doc = builtMatch(matchProps(SCHEDULED, known));
    const card = doc.querySelector('[data-fold-id="mt-dvp"]')!;
    expect(text(card.querySelector(".ct"))).toBe("Defence vs position fantasy points allowed");
    expect(text(card.querySelector("p"))).toBe(
      "Club totals per game: everything opposing guards, forwards and centers score. Rank 1 allows the most, the weakest defence, as in the defence-vs-position table.",
    );
    expect(rows(doc, "mt-dvp")).toEqual([
      {
        label: "Fantasy points allowed to guards",
        home: { value: "14.1", rank: "#5", best: false },
        away: { value: "12.8", rank: "#12", best: true },
      },
      {
        label: "Fantasy points allowed to forwards",
        home: { value: "11.4", rank: "#13", best: false },
        away: { value: "11.4", rank: "#13", best: false },
      },
      {
        label: "Fantasy points allowed to centers",
        home: { value: "–", rank: null, best: false },
        away: { value: "14.2", rank: "#14", best: false },
      },
    ]);
  });

  it("is on the page of a finished game too, from the same numbers", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(rows(doc, "mt-basics")).toHaveLength(5);
    expect(rows(doc, "mt-dvp")).toHaveLength(3);
  });
});

/** A Fantasy row of the export. */
const row = (player: string, last5: number | null, status: MatchClubRow["status"] = null): MatchClubRow => ({
  player,
  price: 10,
  last5,
  season: last5,
  status,
});
const MONTERO = "010042";
const FOURNIER = "013380";
const JOSEPH = "014316";
const MILLS = "015163";

describe("the phone sections of the Comparison and Fantasy tabs", () => {
  it("start open or closed as in the mock-up", () => {
    const doc = builtMatch();
    const starts = (id: string) => doc.querySelector(`[data-fold-id="${id}"]`)?.getAttribute("data-fold");
    expect(["mt-basics", "mt-dvp", "mt-fan-oly", "mt-fan-asv"].map(starts)).toEqual(["open", "closed", "open", "closed"]);
  });

  it("sum up Basics by records and the higher scorer", () => {
    expect(summary(builtMatch(matchProps(SCHEDULED, known)), "mt-basics")).toBe("Both 8–6 · Olympiacos score 96.1");
    const unequal = matchProps(SCHEDULED, (data) => {
      known(data);
      data.clubPages.clubs.OLY.record = { games: 14, wins: 9, losses: 5, win_share: 9 / 14 };
      data.teamRatings.clubs.find((c) => c.club === "ASV")!.offence = { value: 97.04, rank: 1 };
    });
    expect(summary(builtMatch(unequal), "mt-basics")).toBe("Olympiacos 9–5 · ASVEL 8–6 · ASVEL score 97.0");
    const none = matchProps(SCHEDULED, (data) => {
      for (const code of ["OLY", "ASV"]) data.clubPages.clubs[code].record = { games: 0, wins: 0, losses: 0, win_share: null };
      for (const c of data.teamRatings.clubs) c.offence = { value: null, rank: null };
    });
    expect(summary(builtMatch(none), "mt-basics")).toBe("No games played yet");
  });

  it("sum up Defence vs position with a fixed line", () => {
    expect(summary(builtMatch(), "mt-dvp")).toBe("Fantasy points allowed by position");
  });

  it("sum up a Fantasy card by its first player not out, and name the first row when he is out", () => {
    const props = matchProps(SCHEDULED, (data) => {
      data.matchClubs.clubs.OLY.players = [row(MONTERO, 22.5, "out"), row(FOURNIER, 18.04), row(JOSEPH, 15.4, "doubtful")];
      data.matchClubs.clubs.ASV.players = [row(MILLS, 13.0, "doubtful")];
    });
    const doc = builtMatch(props);
    expect(summary(doc, "mt-fan-oly")).toBe("Fournier 18.0 fantasy pts over the last 5 · Montero out");
    expect(summary(doc, "mt-fan-asv")).toBe("Mills 13.0 fantasy pts over the last 5");
  });

  it("sum up a Fantasy card with no rows, every row out, or nobody who has played", () => {
    const doc = builtMatch(
      matchProps(SCHEDULED, (data) => {
        data.matchClubs.clubs.OLY.players = [];
        data.matchClubs.clubs.ASV.players = [row(MILLS, 13, "out"), row(MONTERO, 12, "out")];
        // A status tags a name only when his entry covers this game's round (15).
        data.injuries.entries.push({ player_code: MILLS, club: "ASV", status: "out", note: "Out.", reason: "none", rounds: [15], source: { name: "Test", url: null, kind: "report" } });
      }),
    );
    expect(summary(doc, "mt-fan-oly")).toBe("No players listed");
    expect(summary(doc, "mt-fan-asv")).toBe("All 2 players out");
    const unplayed = builtMatch(
      matchProps(SCHEDULED, (data) => {
        data.matchClubs.clubs.OLY.players = [row(MONTERO, 3, "out"), row(FOURNIER, null), row(JOSEPH, null)];
      }),
    );
    expect(summary(unplayed, "mt-fan-oly")).toBe("No games played yet");
  });

  it("fold on a phone to the title and the summary line, and remember the choice", () => {
    const { section, unmount } = renderMatch(matchProps(SCHEDULED, known), 400);
    const dvp = section("mt-dvp")!;
    expect(dvp.classList.contains("is-shut")).toBe(true);
    expect(text(dvp.querySelector(".fold-sum"))).toBe("Fantasy points allowed by position");
    fireEvent.click(dvp.querySelector(".fold-tg")!);
    unmount();
    const again = renderMatch(matchProps(SCHEDULED, known), 400);
    expect(again.section("mt-dvp")!.classList.contains("is-shut")).toBe(false);
  });
});
