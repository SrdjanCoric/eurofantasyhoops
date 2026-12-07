import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AllPlayers from "@/components/AllPlayers";
import { PICKABLE_COLUMNS, type AllPlayersProps } from "@/lib/all-players";
import { t } from "@/lib/text";
import type { SiteData } from "@/lib/site-data";
import { props, renderTable, small } from "./all-players-helpers";
import { hintText } from "./hint-helpers";
import { text } from "./standings-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

// The columns of both views; the normal view shows only these until the visitor picks more.
const BOTH = ["Player", "Pos", "Club", "Credits", "Fantasy pts", "Last 3", "Last 5", "Fantasy pts/cr", "Own %", "Next game"];
const STATS_HEADERS = BOTH;
const ANALYSIS_HEADERS = [
  ...BOTH, "Next 5", "Opp D", "GP", "Min L3", "Δ L3", "FPI", "USG%", "Diff", "Hit 1×", "Hit 1.5×",
  "Min PIR", "Max PIR", "Spread", "Above avg",
];
const CONSISTENCY_HEADERS = ["Min PIR", "Max PIR", "Spread", "Above avg"];
const NEW_HEADERS = ["Next 5", "Opp D", "Min L3", "Δ L3", "FPI", "USG%", "Diff", "Hit 1×", "Hit 1.5×", ...CONSISTENCY_HEADERS];
const TITLES: Record<string, string> = {
  "Next 5": "Next five opponents. Green is easier, red is harder",
  "Opp D": "Fantasy points a regular (10+ minutes) at his position scores against the next opponent. Lower is harder",
  "Min L3": "Minutes per game, last 3 games",
  "Δ L3": "Last 3 minus season fantasy points. Plus means he is heating up",
  FPI: "Top-fifth score: he has beaten this in about one game out of five",
  "USG%": "Share of his club's attacks he finishes while on court",
  Diff: "Fantasy points minus price",
  "Hit 1×": "Share of games where his fantasy points reached his price",
  "Hit 1.5×": "Share of games where his fantasy points reached 1.5 times his price",
  "Min PIR": "His lowest PIR in a game this season",
  "Max PIR": "His highest PIR in a game this season",
  Spread: "How far his PIR swings from game to game (±); needs 5 games",
  "Above avg": "Share of his games with a PIR above his season average; needs 5 games",
};
const STATS_LINE = "per-game averages · fantasy points as the fantasy game scores them";
const ANALYSIS_LINE = "schedule, form and value measures built from fantasy points, and PIR consistency";

/** True when neither the element nor anything around it carries `hidden`. */
const shown = (el: Element | null) => el !== null && el.closest("[hidden]") === null;

function renderAnalysis(p: AllPlayersProps = props(), width = 1280) {
  const view = renderTable(p, width);
  const toggle = () => view.button(/^Fantasy analysis$/) as HTMLButtonElement;
  const shownHeaders = () => view.headers().filter(shown).map(text);
  const index = (label: string) => view.headers().findIndex((h) => text(h) === label);
  const column = (label: string) => view.rows().map((r) => text(r.cells[index(label)]));
  const cell = (row: number, label: string) => view.rows()[row].cells[index(label)];
  const note = () => view.section().querySelector(".anote");
  const countLine = () => text(view.section().querySelector(".players-head .cs")!);
  const dvp = () => view.section().querySelector(".players-head button") as HTMLButtonElement;
  return { ...view, toggle, shownHeaders, index, column, cell, note, countLine, dvp };
}

type Fixture = SiteData["playerDifficulty"]["players"][number]["fixtures"][number];

/** A fixture of player-difficulty.json; level 1 to 5 or null. */
function fixture(round: number, opponent: string, home: boolean, level: number | null): Fixture {
  return {
    game_code: 900 + round,
    round,
    opponent,
    home,
    level,
    pct: level === null ? null : 0,
    points: level === null ? null : 0,
    reason: level === null ? "no_opponent_data" : null,
  };
}

/** Sets player `code`'s fixtures in player-difficulty.json, adding his entry when it is missing. */
function setFixtures(d: SiteData, code: string, fixtures: Fixture[]) {
  const entry = d.playerDifficulty.players.find((p) => p.code === code);
  if (entry) entry.fixtures = fixtures;
  else d.playerDifficulty.players.push({ code, average: null, fixtures });
}

const abbr = (d: SiteData, club: string) => d.clubs.find((c) => c.code === club)!.fantasy_code;

describe("the Fantasy analysis button", () => {
  it("sits in the filter bar beside the search box and Sort by, kept in view on a folded phone bar", () => {
    const v = renderAnalysis(props(), 390);
    expect(v.bar().contains(v.toggle())).toBe(true);
    expect(v.toggle()).toHaveClass("tgl", "keep");
    expect(v.toggle()).toHaveAttribute("aria-pressed", "false");
    const keep = [...v.bar().querySelectorAll(".keep")];
    expect(keep).toContain(v.search().closest("label"));
    expect(keep).toContain(v.picker("Sort by"));
  });

  it("opens in the normal view: statistic columns, no note, the per-game count line", () => {
    const v = renderAnalysis();
    expect(v.shownHeaders()).toEqual(STATS_HEADERS);
    expect(shown(v.note())).toBe(false);
    expect(v.countLine()).toContain(` · ${STATS_LINE} · `);
  });

  it("swaps the statistic columns for the analysis columns, and back on a second press", async () => {
    const v = renderAnalysis();
    const user = userEvent.setup();

    await user.click(v.toggle());

    expect(v.toggle()).toHaveAttribute("aria-pressed", "true");
    expect(v.shownHeaders()).toEqual(ANALYSIS_HEADERS);
    expect(shown(v.note())).toBe(true);
    expect(v.countLine()).toBe(`${v.rows().length} players · ${ANALYSIS_LINE} · click a column to sort`);
    for (const r of v.rows()) expect([...r.cells].filter(shown)).toHaveLength(ANALYSIS_HEADERS.length);

    await user.click(v.toggle());

    expect(v.toggle()).toHaveAttribute("aria-pressed", "false");
    expect(v.shownHeaders()).toEqual(STATS_HEADERS);
    expect(shown(v.note())).toBe(false);
    expect(v.countLine()).toContain(STATS_LINE);
  });

  it("gives each new header the mock-up's hover text", () => {
    const v = renderAnalysis();
    for (const label of NEW_HEADERS) {
      expect(hintText(v.headers()[v.index(label)])).toBe(TITLES[label]);
      expect(v.headers()[v.index(label)]).not.toHaveAttribute("title");
    }
  });

  it("explains Next 5 in a note above the table, ending with five sample chips 1 to 5", async () => {
    const v = renderAnalysis();
    await userEvent.setup().click(v.toggle());
    const note = v.note()!;
    expect(note.compareDocumentPosition(v.table()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const said = text(note);
    for (const part of [
      "Next 5",
      "how hard each of the next five games is for this player",
      "how many fantasy points the opponent gives up compared with an average opponent",
      "this season's results",
      "1 means the opponent should lift him about 8% or more above his average",
      "3 about his average",
      "5 about 9% or more below",
      "grey chip means the opponent has played too few games to tell",
      "CAPITALS are home games",
      "lower case away games",
      "Hover a chip for the round",
    ]) {
      expect(said).toContain(part);
    }
    const chips = [...note.querySelectorAll(".n5 i")];
    expect(chips.map((c) => c.textContent)).toEqual(["1", "2", "3", "4", "5"]);
    expect(chips.map((c) => c.className)).toEqual(["f1", "f2", "f3", "f4", "f5"]);
    expect(note.lastElementChild).toBe(note.querySelector(".n5"));
  });

  it("hides with the filter bar in the Defence vs position view, and the analysis view is still on on the way back", async () => {
    const v = renderAnalysis();
    const user = userEvent.setup();
    await user.click(v.toggle());
    await user.click(v.dvp());
    expect(shown(v.table())).toBe(false);
    expect(shown(v.toggle())).toBe(false);

    await user.click(v.dvp());

    expect(shown(v.table())).toBe(true);
    expect(shown(v.toggle())).toBe(true);
    expect(v.toggle()).toHaveAttribute("aria-pressed", "true");
    expect(v.shownHeaders()).toEqual(ANALYSIS_HEADERS);
  });

  it("keeps filters, the count, follow stars and the phone 30-row limit in the analysis view", async () => {
    const v = renderAnalysis(props(), 390);
    const user = userEvent.setup();
    await user.click(v.toggle());
    expect(v.rows()).toHaveLength(30);
    expect(v.more()).not.toBeNull();
    await user.type(v.search(), "a");
    const passing = v.rows().length;
    expect(v.countLine()).toMatch(new RegExp(`^\\d+ of ${props().rows.length} players · ${ANALYSIS_LINE}`));
    expect(passing).toBeLessThanOrEqual(30);
    expect(v.rows()[0].querySelector(".star")).not.toBeNull();
  });

  it("words the count line without predictions as form and value measures and PIR consistency", () => {
    expect(t("players.analysisLine")).toBe("form and value measures built from fantasy points, and PIR consistency");
  });

  it("is in the built page with both column sets; the analysis set, the note and the pressed state are off", () => {
    const html = renderToStaticMarkup(<AllPlayers />);
    const doc = new DOMParser().parseFromString(`<main>${html}</main>`, "text/html");
    const button = [...doc.querySelectorAll("#p-filters button")].find((b) => b.textContent === "Fantasy analysis")!;
    expect(button.getAttribute("aria-pressed")).toBe("false");
    const headers = [...doc.querySelectorAll("#players-table thead th")];
    const labels = headers.map((h) => h.textContent);
    for (const label of new Set([...STATS_HEADERS, ...ANALYSIS_HEADERS])) expect(labels).toContain(label);
    for (const h of headers) {
      const label = h.textContent!;
      expect(h.hasAttribute("hidden")).toBe(!STATS_HEADERS.includes(label));
    }
    expect(doc.querySelector(".anote")!.closest("[hidden]")).not.toBeNull();
    expect(html).toContain(STATS_LINE);
  });
});

describe("the Next 5 chips", () => {
  it("shows one chip per fixture in order: the opponent in CAPITALS at home, lower case away, coloured by level", async () => {
    let d!: SiteData;
    const p = small(1, (r, _i, data) => {
      d = data;
      setFixtures(data, r.code, [fixture(15, "BAR", true, 2), fixture(16, "PAN", false, 5), fixture(17, "OLY", true, 1)]);
    });
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());

    const chips = [...v.cell(0, "Next 5").querySelectorAll(".n5 i")];
    expect(chips.map((c) => c.textContent)).toEqual([abbr(d, "BAR"), abbr(d, "PAN").toLowerCase(), abbr(d, "OLY")]);
    expect(chips.map((c) => c.className)).toEqual(["f2", "f5", "f1"]);
    expect(chips.map((c) => c.getAttribute("title"))).toEqual([
      `Round 15 · home v ${abbr(d, "BAR")} · difficulty 2 of 5`,
      `Round 16 · away v ${abbr(d, "PAN")} · difficulty 5 of 5`,
      `Round 17 · home v ${abbr(d, "OLY")} · difficulty 1 of 5`,
    ]);
  });

  it("shows a fixture with no level as a plain chip whose hover text ends difficulty not known", async () => {
    let d!: SiteData;
    const p = small(1, (r, _i, data) => {
      d = data;
      setFixtures(data, r.code, [fixture(15, "BAR", false, null), fixture(16, "PAN", true, 3)]);
    });
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());

    const [plain, levelled] = [...v.cell(0, "Next 5").querySelectorAll(".n5 i")];
    expect(plain.textContent).toBe(abbr(d, "BAR").toLowerCase());
    expect(plain.className).not.toMatch(/\bf[1-5]\b/);
    expect(plain.getAttribute("title")).toBe(`Round 15 · away v ${abbr(d, "BAR")} · difficulty not known`);
    expect(levelled.className).toBe("f3");
  });

  it("shows a dash when he has no entry or no fixtures left", async () => {
    const p = small(2, (r, i, d) => {
      if (i === 0) d.playerDifficulty.players = d.playerDifficulty.players.filter((e) => e.code !== r.code);
      else setFixtures(d, r.code, []);
    });
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());
    expect(v.column("Next 5")).toEqual(["–", "–"]);
  });
});

describe("the analysis numbers", () => {
  it("shows Opp D: conceded at his position in his club's first upcoming fixture, one decimal", async () => {
    const p = small(1, (r, _i, d) => {
      r.position = "F";
      const first = d.difficulty.clubs[r.club][0];
      first.positions.F.conceded = 12.345;
      first.positions.G.conceded = 99;
    });
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());
    expect(v.column("Opp D")).toEqual(["12.3"]);
  });

  it("shows a dash for Opp D with no fixture, no position, or no conceded value", async () => {
    const p = small(3, (r, i, d) => {
      r.club = d.clubs[i].code;
      if (i === 0) d.difficulty.clubs[r.club] = [];
      if (i === 1) r.position = null;
      if (i === 2) {
        r.position = "G";
        d.difficulty.clubs[r.club][0].positions.G.conceded = null;
      }
    });
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());
    expect(v.column("Opp D")).toEqual(["–", "–", "–"]);
  });

  it("rounds Min L3, FPI and USG% to one decimal, signs Δ L3 and Diff in colour, and shows hit rates as whole percents", async () => {
    const p = small(3, (r, i) => {
      Object.assign(r, [
        { minutes_last3: 22.56, last3_change: 0.875, ceiling: 28.08, usage_pct: 30.47, price_difference: 8.23, hit_rate_1x: 75, hit_rate_1_5x: 49.6 },
        { minutes_last3: 9, last3_change: -2.04, ceiling: -1.25, usage_pct: 0, price_difference: -0.06, hit_rate_1x: 0, hit_rate_1_5x: 0 },
        { minutes_last3: 9, last3_change: 0.04, ceiling: 1, usage_pct: 1, price_difference: -0.04, hit_rate_1x: 100, hit_rate_1_5x: 100 },
      ][i]);
    });
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());
    expect(v.column("Min L3")).toEqual(["22.6", "9.0", "9.0"]);
    expect(v.column("FPI")).toEqual(["28.1", "−1.3", "1.0"]);
    expect(v.column("USG%")).toEqual(["30.5", "0.0", "1.0"]);
    expect(v.column("Δ L3")).toEqual(["+0.9", "−2.0", "+0.0"]);
    expect(v.column("Diff")).toEqual(["+8.2", "−0.1", "+0.0"]);
    expect(v.column("Hit 1×")).toEqual(["75%", "0%", "100%"]);
    expect(v.column("Hit 1.5×")).toEqual(["50%", "0%", "100%"]);
    const tone = (row: number, label: string) => v.cell(row, label).querySelector("span")?.className ?? "";
    expect([0, 1, 2].map((i) => tone(i, "Δ L3"))).toEqual(["up-t", "dn-t", ""]);
    expect([0, 1, 2].map((i) => tone(i, "Diff"))).toEqual(["up-t", "dn-t", ""]);
  });

  it("shows Min PIR and Max PIR as whole numbers, Spread with ± and one decimal, Above avg as a whole percent", async () => {
    const p = small(3, (r, i) => {
      Object.assign(r, [
        { min_pir: 7, max_pir: 41, pir_spread: 8.649, above_average_pct: 40 },
        { min_pir: -6, max_pir: 40, pir_spread: 11.75, above_average_pct: 46.67 },
        { min_pir: 0, max_pir: 0, pir_spread: 0, above_average_pct: 0 },
      ][i]);
    });
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());
    expect(v.column("Min PIR")).toEqual(["7", "−6", "0"]);
    expect(v.column("Max PIR")).toEqual(["41", "40", "0"]);
    expect(v.column("Spread")).toEqual(["±8.6", "±11.8", "±0.0"]);
    expect(v.column("Above avg")).toEqual(["40%", "47%", "0%"]);
  });

  it("shows a dash for Spread and Above avg under 5 games, while Min PIR and Max PIR keep their values", async () => {
    const p = small(1, (r) => Object.assign(r, { min_pir: 3, max_pir: 12, pir_spread: null, above_average_pct: null }));
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());
    expect(CONSISTENCY_HEADERS.map((label) => v.column(label)[0])).toEqual(["3", "12", "–", "–"]);
  });

  it("shows a dash for every missing analysis number", async () => {
    const p = small(1, (r) =>
      Object.assign(r, { minutes_last3: null, last3_change: null, ceiling: null, usage_pct: null, price_difference: null, hit_rate_1x: null, hit_rate_1_5x: null }),
    );
    const v = renderAnalysis(p);
    await userEvent.setup().click(v.toggle());
    for (const label of ["Min L3", "Δ L3", "FPI", "USG%", "Diff", "Hit 1×", "Hit 1.5×"]) expect(v.column(label)).toEqual(["–"]);
  });
});

describe("sorting in the analysis view", () => {
  it("sorts each new number column high to low first, dashes last", async () => {
    const values = [5, null, 20, 10];
    const fields = ["minutes_last3", "last3_change", "ceiling", "usage_pct", "price_difference", "hit_rate_1x", "hit_rate_1_5x"] as const;
    const p = small(4, (r, i) => fields.forEach((f) => (r[f] = values[i])));
    const v = renderAnalysis(p);
    const user = userEvent.setup();
    await user.click(v.toggle());
    for (const label of ["Min L3", "Δ L3", "FPI", "USG%", "Diff", "Hit 1×", "Hit 1.5×"]) {
      await user.click(v.headers()[v.index(label)]);
      expect(v.names()).toEqual(["P3", "P4", "P1", "P2"]);
      expect(v.headers()[v.index(label)]).toHaveAttribute("aria-sort", "descending");
    }
  });

  it("sorts Min PIR, Max PIR and Above avg high to low first, and back on a second click", async () => {
    // Min PIR and Max PIR are never missing in the data, so P2 has the lowest of each instead.
    const p = small(4, (r, i) => Object.assign(r, { min_pir: [5, -9, 20, 10][i], max_pir: [5, -9, 20, 10][i], above_average_pct: [5, null, 20, 10][i] }));
    const v = renderAnalysis(p);
    const user = userEvent.setup();
    await user.click(v.toggle());
    for (const label of ["Min PIR", "Max PIR", "Above avg"]) {
      await user.click(v.headers()[v.index(label)]);
      expect(v.names()).toEqual(["P3", "P4", "P1", "P2"]);
      expect(v.headers()[v.index(label)]).toHaveAttribute("aria-sort", "descending");
      await user.click(v.headers()[v.index(label)]);
      expect(v.names()).toEqual(label === "Above avg" ? ["P1", "P4", "P3", "P2"] : ["P2", "P1", "P4", "P3"]);
      expect(v.headers()[v.index(label)]).toHaveAttribute("aria-sort", "ascending");
    }
  });

  it("sorts Spread low to high first (steadiest first), and back on a second click, dashes last", async () => {
    const p = small(4, (r, i) => (r.pir_spread = [5, null, 20, 10][i]));
    const v = renderAnalysis(p);
    const user = userEvent.setup();
    await user.click(v.toggle());
    await user.click(v.headers()[v.index("Spread")]);
    expect(v.names()).toEqual(["P1", "P4", "P3", "P2"]);
    expect(v.headers()[v.index("Spread")]).toHaveAttribute("aria-sort", "ascending");
    await user.click(v.headers()[v.index("Spread")]);
    expect(v.names()).toEqual(["P3", "P4", "P1", "P2"]);
    expect(v.headers()[v.index("Spread")]).toHaveAttribute("aria-sort", "descending");
  });

  it("offers the four consistency columns neither in the Sort by menu nor in the normal view's Columns picker", async () => {
    const v = renderAnalysis();
    await userEvent.setup().click(within(v.section()).getByRole("button", { name: "Columns" }));
    expect(within(v.section()).getAllByRole("checkbox").length).toBeGreaterThan(0);
    for (const label of CONSISTENCY_HEADERS) expect(within(v.section()).queryByRole("checkbox", { name: label })).toBeNull();
    const sortOptions = [...v.picker("Sort by")!.options].map((o) => o.textContent ?? "");
    for (const label of CONSISTENCY_HEADERS) expect(sortOptions.filter((o) => o.includes(label))).toEqual([]);
    expect(sortOptions.filter((o) => /PIR consistency|spread|above avg|min pir|max pir/i.test(o))).toEqual([]);
    for (const label of CONSISTENCY_HEADERS) expect(PICKABLE_COLUMNS.map((c) => c.label)).not.toContain(label);
  });

  it("sorts Opp D high to low first, dashes last", async () => {
    const p = small(3, (r, i, d) => {
      r.position = "G";
      r.club = d.clubs[i].code;
      d.difficulty.clubs[r.club][0].positions.G.conceded = [8, null, 11][i];
    });
    const v = renderAnalysis(p);
    const user = userEvent.setup();
    await user.click(v.toggle());
    await user.click(v.headers()[v.index("Opp D")]);
    expect(v.names()).toEqual(["P3", "P1", "P2"]);
  });

  it("sorts Next 5 by the average level of its levelled chips, easiest run first, no levelled chip last", async () => {
    const p = small(4, (r, i, d) =>
      setFixtures(d, r.code, [
        [fixture(15, "BAR", true, 4), fixture(16, "PAN", true, 4)], // 4
        [fixture(15, "BAR", true, null)], // no level
        [fixture(15, "BAR", true, 1), fixture(16, "PAN", true, null), fixture(17, "OLY", true, 3)], // 2
        [fixture(15, "BAR", true, 3)], // 3
      ][i]),
    );
    const v = renderAnalysis(p);
    const user = userEvent.setup();
    await user.click(v.toggle());
    await user.click(v.headers()[v.index("Next 5")]);
    expect(v.names()).toEqual(["P3", "P4", "P1", "P2"]);
    expect(v.headers()[v.index("Next 5")]).toHaveAttribute("aria-sort", "ascending");
    await user.click(v.headers()[v.index("Next 5")]);
    expect(v.names()).toEqual(["P1", "P4", "P3", "P2"]);
  });

  it("offers the four new Sort by options after Sort: last 5, as in the mock-up", () => {
    const v = renderAnalysis();
    const options = [...v.picker("Sort by")!.options].map((o) => o.textContent);
    const at = options.indexOf("Sort: last 5");
    expect(options.slice(at + 1, at + 5)).toEqual([
      "Sort: heating up (Δ L3)",
      "Sort: top-fifth score (FPI)",
      "Sort: usage (USG%)",
      "Sort: easier next opponent",
    ]);
  });

  it("sorts by a new option high to low, also from the normal view where its column is not shown", async () => {
    const p = small(3, (r, i, d) => {
      r.last3_change = [1, 3, 2][i];
      r.ceiling = [30, 10, 20][i];
      r.usage_pct = [20, 30, 10][i];
      r.position = "G";
      r.club = d.clubs[i].code;
      d.difficulty.clubs[r.club][0].positions.G.conceded = [9, 8, 10][i];
    });
    const v = renderAnalysis(p);
    const user = userEvent.setup();
    const sortBy = v.picker("Sort by")!;
    await user.selectOptions(sortBy, "Sort: heating up (Δ L3)");
    expect(v.names()).toEqual(["P2", "P3", "P1"]);
    expect(sortBy.selectedOptions[0].textContent).toBe("Sort: heating up (Δ L3)");
    await user.selectOptions(sortBy, "Sort: top-fifth score (FPI)");
    expect(v.names()).toEqual(["P1", "P3", "P2"]);
    await user.selectOptions(sortBy, "Sort: usage (USG%)");
    expect(v.names()).toEqual(["P2", "P1", "P3"]);
    await user.selectOptions(sortBy, "Sort: easier next opponent");
    expect(v.names()).toEqual(["P3", "P1", "P2"]);
  });

  it("keeps the sort when switching views, even when its column is not in the new view", async () => {
    const p = small(3, (r, i) => {
      r.pir = [1, 3, 2][i];
      r.ceiling = [30, 10, 20][i];
    });
    const v = renderAnalysis(p);
    const user = userEvent.setup();
    await user.selectOptions(v.picker("Sort by")!, "Sort: PIR");
    await user.click(v.toggle());
    expect(v.names()).toEqual(["P2", "P3", "P1"]);
    expect(v.picker("Sort by")!.selectedOptions[0].textContent).toBe("Sort: PIR");
    await user.click(v.headers()[v.index("FPI")]);
    await user.click(v.toggle());
    expect(v.names()).toEqual(["P1", "P3", "P2"]);
    expect(v.picker("Sort by")!.selectedOptions[0].textContent).toBe("Sort: top-fifth score (FPI)");
  });
});
