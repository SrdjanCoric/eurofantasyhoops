import { act, fireEvent, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import AllPlayers from "@/components/AllPlayers";
import AllPlayersTable from "@/components/AllPlayersTable";
import FoldPage from "@/components/FoldPage";
import {
  COLUMNS,
  LEADING_COLUMNS,
  OLD_COLUMNS_KEY,
  HIDDEN_KEY,
  PHONE_HIDDEN_KEY,
  PICKABLE_KEYS,
  allPlayersProps,
  columnHelp,
  defaultOrder,
  mergeHidden,
  mergeOrder,
  orderKey,
  type AllPlayersProps,
} from "@/lib/all-players";
import { HINT_DELAY_MS } from "@/lib/hint";
import type { AllPlayersRow, SiteData } from "@/lib/site-data";
import { small } from "./all-players-helpers";
import { fakeMedia } from "./fold-helpers";
import { sampleData, text } from "./standings-helpers";
import { hintText } from "./hint-helpers";
import { noteParts } from "./note-parts";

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
  window.history.replaceState(null, "", "/");
});

// Every column of the normal view on Season, in its default order: the fifteen leading columns,
// then the rest (vs season, the last one, shows only on Last 5 / Last 3).
const HEADERS = [
  "Player", "Pos", "Club", "Credits", "Fantasy pts", "Fantasy pts/cr", "Min", "Reb", "Ast", "FD", "Own %", "Next game", "GP", "PIR", "Points",
  "Fantasy pts/30", "OReb", "DReb", "Stl", "Blk", "TO", "PF", "PPS", "2PM", "2PA", "2P%", "3PM", "3PA", "3P%",
  "FTM", "FTA", "FT%", "TS%", "eFG%", "Starts",
];
const PHONE_LEAD = ["Player", "Cr", "Fantasy pts", "Fantasy pts/cr", "Min", "Reb", "Ast", "FD", "Pos", "Club"];

/** The table's props from the sample data; a photo_file or crest_file is served at "/<file>". */
function props(edit?: (data: SiteData) => void): AllPlayersProps {
  return allPlayersProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));
}

/** A row's cells in the normal view, in header order. */
const shownCells = (row: HTMLTableRowElement) => [...row.cells].filter((c) => !c.hidden);

/** A row of the sample, by league code, to edit. */
const rowOf = (d: SiteData, code: string) => d.allPlayers.players.find((r) => r.code === code)!;
const nameOf = (d: SiteData, code: string) => d.players.find((p) => p.code === code)!.name;

function renderTable(p: AllPlayersProps = props(), width = 1280) {
  const media = fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <AllPlayersTable {...p} />
    </FoldPage>,
  );
  const section = () => view.container.querySelector("#all-players") as HTMLElement;
  const table = () => section().querySelector("table") as HTMLTableElement;
  // Both views' columns are in the page; these read the ones the normal view shows.
  const headers = () => [...table().tHead!.rows[0].cells].filter((h) => !h.hidden);
  const header = (label: string) => headers().find((h) => text(h) === label)!;
  const rows = () => [...table().tBodies[0].rows];
  const names = () => rows().map((r) => r.querySelector("td:first-child a")!.textContent);
  const column = (label: string) => {
    const i = headers().findIndex((h) => text(h) === label);
    return rows().map((r) => text(shownCells(r)[i]));
  };
  const more = () => within(section()).queryByRole("button", { name: /^Show all/ });
  return { ...view, media, section, table, headers, header, rows, names, column, more };
}

const sample = sampleData();
const sampleRows = sample.allPlayers.players;
const sampleNames = sampleRows.map((r) => nameOf(sample, r.code));

describe("the All players section", () => {
  it("carries the all-players anchor and is headed All players under Player statistics", () => {
    const { section } = renderTable();
    expect(section().tagName).toBe("SECTION");
    const heading = within(section().querySelector(".players-head") as HTMLElement).getByRole("heading", { level: 2 });
    expect(text(heading)).toBe("All players");
    expect(section().querySelector(".eyebrow")).toHaveTextContent(/^Player statistics$/);
  });

  it("has no count line beside the heading, in either view, filtered or not", async () => {
    const { section } = renderTable();
    const user = userEvent.setup();
    const head = () => section().querySelector(".players-head") as HTMLElement;
    const noLine = () => {
      expect(head().querySelector(".cs")).toBeNull();
      expect(text(head())).not.toMatch(/\d+ players|per-game averages|click a column to sort|measures built from/);
    };
    noLine();
    await user.type(within(section()).getByRole("searchbox", { name: "Search players by name" }), "a");
    noLine();
    await user.click(within(section()).getByRole("button", { name: /^Fantasy analysis$/ }));
    noLine();
  });

  it("has the 39 column headers in order, each but Player and Club with its full name and glossary line as hover text", () => {
    const { headers, header } = renderTable();
    expect(headers().map(text)).toEqual(HEADERS);
    for (const h of headers()) {
      expect(h).not.toHaveAttribute("title");
      if (["Player", "Club"].includes(text(h))) expect(hintText(h)).toBeNull();
      else expect(hintText(h)).toBeTruthy();
    }
    expect(hintText(header("Fantasy pts"))).toBe("Fantasy points per game");
    expect(hintText(header("Credits"))).toBe("Price, in credits. What he costs in the fantasy game right now. It changes between rounds with his form.");
    expect(hintText(header("PF"))).toBe("Fouls committed per game. Fewer is better.");
    expect(hintText(header("eFG%"))).toBe("Effective field-goal percentage. Field-goal percentage where a three counts as one and a half twos.");
    expect(hintText(header("TS%"))).toBe("True shooting percentage. True shooting: one number for twos, threes and free throws together.");
  });

  it("has one row per player of all-players.json, in the file's order, with Fantasy pts marked as sorted", () => {
    const { rows, names, header, headers } = renderTable();
    expect(rows()).toHaveLength(sampleRows.length);
    expect(names()).toEqual(sampleNames);
    expect(header("Fantasy pts")).toHaveAttribute("aria-sort", "descending");
    expect(headers().filter((h) => h.hasAttribute("aria-sort"))).toHaveLength(1);
  });

  it("shows the photo, the name linking to the player page, and the club's crest and abbreviation", () => {
    const code = sampleRows[0].code;
    const { rows } = renderTable(
      props((d) => {
        d.players.find((p) => p.code === code)!.photo_file = "images/players/p.png";
        d.clubs.find((c) => c.code === rowOf(d, code).club)!.crest_file = "images/clubs/c.png";
      }),
    );
    const player = sample.players.find((p) => p.code === code)!;
    const club = sample.clubs.find((c) => c.code === sampleRows[0].club)!;
    const [who, , clubCell] = [...rows()[0].cells];
    expect(who.querySelector("img.av")).toHaveAttribute("src", "/images/players/p.png");
    expect(within(who).getByRole("link")).toHaveAttribute("href", `/player/${player.slug}/`);
    expect(within(who).getByRole("link")).toHaveTextContent(new RegExp(`^${player.name}$`));
    expect(clubCell.querySelector("img.crest")).toHaveAttribute("src", "/images/clubs/c.png");
    expect(text(clubCell)).toBe(club.fantasy_code);
    // No picture: the initials placeholders.
    const second = renderTable().rows()[1];
    expect(second.querySelector(".av.ph")).not.toBeNull();
    expect(second.cells[2].querySelector(".crest.ph")).not.toBeNull();
  });

  it("rounds every number for display only, Fantasy pts emphasised and PIR in bold", () => {
    const code = sampleRows[0].code;
    const exact: Partial<AllPlayersRow> = {
      position: "F", credits: 20.1, ownership_pct: 52.44, games: 14, fantasy_points: 25.735714, last3: 28.96666,
      last5: 28.7, points_per_credit: 1.2803837, last5_per_credit: 1.427860, fantasy_points_per_30: 27.682187, minutes: 27.890476, pir: 23.857142, points: 20.214285,
      rebounds: 6.142857, off_rebounds: 1.357142, def_rebounds: 4.785714, assists: 1.142857, steals: 0.714285,
      blocks: 0.142857, turnovers: 1.0, fouls: 0.857142, fouls_drawn: 3.285714, points_per_shot: 1.327586,
      two_made: 5.357142, two_attempted: 7.5, two_pct: 71.428571, three_made: 1.928571, three_attempted: 4.928571,
      three_pct: 39.130434, ft_made: 3.714285, ft_attempted: 4.357142, ft_pct: 85.245901, true_shooting_pct: 70.54,
      effective_fg_pct: 66.37, starts: 9,
    };
    const { rows } = renderTable(props((d) => Object.assign(rowOf(d, code), exact)));
    const cells = shownCells(rows()[0]).map(text);
    expect(cells.slice(1)).toEqual([
      "F", sample.clubs.find((c) => c.code === sampleRows[0].club)!.fantasy_code, "20.1", "25.7", "1.28", "27.9", "6.1", "1.1", "3.3", "52.4",
      expect.any(String), "14", "23.9", "20.2", "27.7", "1.4", "4.8", "0.7", "0.1", "1.0", "0.9", "1.33", "5.4",
      "7.5", "71.4", "1.9", "4.9", "39.1", "3.7", "4.4", "85.2", "70.5", "66.4", "9",
    ]);
    expect(shownCells(rows()[0])[4]).toHaveClass("hi");
    expect(shownCells(rows()[0])[13].querySelector("b")).toHaveTextContent(/^23\.9$/);
  });

  it("shows a dash for missing credits, ownership, ratio and position, and for a percentage with no attempt", () => {
    const [a, b] = [sampleRows[0].code, sampleRows[1].code];
    const { rows, column } = renderTable(
      props((d) => {
        Object.assign(rowOf(d, a), { fantasy_id: null, credits: null, ownership_pct: null, points_per_credit: null, position: null });
        Object.assign(rowOf(d, b), { credits: 0, points_per_credit: null, three_attempted: 0, three_pct: null, points_per_shot: null });
      }),
    );
    expect([column("Pos")[0], column("Credits")[0], column("Own %")[0], column("Fantasy pts/cr")[0]]).toEqual(["–", "–", "–", "–"]);
    expect([column("Credits")[1], column("Fantasy pts/cr")[1], column("3P%")[1], column("PPS")[1]]).toEqual(["0.0", "–", "–", "–"]);
    expect(rows()).toHaveLength(sampleRows.length);
  });
});

describe("a column's help text", () => {
  const help = (key: string) => columnHelp(COLUMNS.find((c) => c.key === key)!);

  it("is the full name, then the glossary line when it adds something", () => {
    expect(help("ts")).toBe("True shooting percentage. True shooting: one number for twos, threes and free throws together.");
    expect(help("cr")).toBe("Price, in credits. What he costs in the fantasy game right now. It changes between rounds with his form.");
  });

  it("is the full name alone when the glossary line only says it again", () => {
    // Nearly word for word.
    expect(help("x1")).toBe("Share of games where his fantasy points reached his price");
    // The same first five words.
    expect(help("fpt")).toBe("Fantasy points per game");
    // Mostly the same words, numbers written out or not.
    expect(help("f30")).toBe("Fantasy points per 30 minutes on court. Shown from 8 games played.");
    expect(help("own")).toBe("Share of fantasy squads holding him");
    expect(help("minp")).toBe("His lowest PIR in a game this season");
  });

  it("leaves out only the glossary sentences that say the full name again", () => {
    expect(help("pir")).toBe(
      "Performance index rating per game. Good things (points, rebounds, assists, steals, blocks, fouls drawn) minus bad things (missed shots, turnovers, shots blocked, fouls).",
    );
    expect(help("diff")).toBe("Fantasy points minus price. Above zero means he returns more than he costs.");
    expect(help("pos")).toBe("G guard, F forward, C center. It is the fantasy game's position where it has one.");
  });

  it("is none for a column with no full name", () => {
    expect(help("club")).toBeUndefined();
    expect(help("name")).toBeUndefined();
  });
});

describe("the status pill and the Next game column", () => {
  const [out, doubtful, none] = [sampleRows[0].code, sampleRows[1].code, sampleRows[2].code];
  const WINTER = "2026-12-03T17:30:00Z"; // Thu 18:30 CET, Fri 02:30 in Tokyo
  /** Out, Doubtful and no status from the injury list; the first player's club next plays at WINTER. */
  const tagged = (d: SiteData) => {
    d.injuries.entries = d.injuries.entries.filter((e) => ![out, doubtful, none].includes(e.player_code));
    const entry = (player_code: string, status: "out" | "doubtful") =>
      d.injuries.entries.push({ player_code, club: rowOf(d, player_code).club, status, note: "", note_parts: noteParts(status), reason: "none", injury_type: null, rounds: [15], source: { name: "Test", url: null, kind: "report" } });
    entry(out, "out");
    entry(doubtful, "doubtful");
    const club = rowOf(d, out).club;
    const own = d.games.filter((g) => !g.played && (g.home === club || g.away === club));
    own.forEach((g, i) => (g.date = i === 0 ? WINTER : null));
  };

  it("shows Out or Doubtful as a pill after the name, and nothing otherwise", () => {
    const { rows } = renderTable(props(tagged));
    const pill = (i: number) => rows()[i].cells[0].querySelector(".pill");
    expect(pill(0)).toHaveTextContent(/^Out$/);
    expect(pill(0)).toHaveClass("st-out");
    expect(pill(1)).toHaveTextContent(/^Doubtful$/);
    expect(pill(1)).toHaveClass("st-doubt");
    expect(pill(2)).toBeNull();
    const tags = [...rows()[0].cells[0].querySelector(".who")!.children].map((el) => el.className);
    expect(tags.slice(-1)).toEqual(["pill st-out"]);
  });

  it("shows the day in Central European time in the built page", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <AllPlayersTable {...props(tagged)} />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("tbody tr td.nextg")?.textContent).toMatch(/ · Thu$/);
  });

  it("shows the day in the visitor's own time zone once the page has loaded", () => {
    const { rows } = renderTable(props(tagged));
    expect(rows()[0].querySelector("td.nextg")?.textContent).toMatch(/ · Fri$/);
  });
});

describe("a player who has left his club", () => {
  // Markus Howard: the league ended his registration at Baskonia on 15 October (players.json
  // left_club_on). He is no club's player: no next game, no fixtures, and his old club says "left".
  const HOWARD = "011948";

  it("shows his old club marked left, with no next game and no Opp D", () => {
    const row = props().rows.find((r) => r.code === HOWARD)!;
    expect(row.left).toBe(true);
    expect(row.nextGame).toBeNull();
    expect(row.oppD).toBeNull();
    const { rows } = renderTable();
    const tr = rows().find((r) => r.querySelector(`a[href="/player/markus-howard/"]`))!;
    expect(tr.querySelector(".left-club")).toHaveTextContent(/^left$/);
  });

  it("keeps the next game of a player still at his club", () => {
    const row = props((d) => {
      d.players.find((p) => p.code === HOWARD)!.left_club_on = null;
    }).rows.find((r) => r.code === HOWARD)!;
    expect(row.left).toBe(false);
    expect(row.nextGame).not.toBeNull();
  });
});

describe("sorting the table", () => {
  /** Rows A, B, C, D with these values in one column; everything else as in the sample. */
  function four(edit: (rows: AllPlayersRow[], d: SiteData) => void) {
    return props((d) => {
      d.allPlayers.players = d.allPlayers.players.slice(0, 4);
      edit(d.allPlayers.players, d);
    });
  }

  it("sorts a number column high to low on the first click and reverses on the second", async () => {
    const p = four((rows) => rows.forEach((r, i) => (r.pir = [5, 20, 10, 15][i])));
    const { header, column } = renderTable(p);
    const user = userEvent.setup();
    await user.click(header("PIR"));
    expect(column("PIR")).toEqual(["20.0", "15.0", "10.0", "5.0"]);
    expect(header("PIR")).toHaveAttribute("aria-sort", "descending");
    expect(header("Fantasy pts")).not.toHaveAttribute("aria-sort");
    await user.click(header("PIR"));
    expect(column("PIR")).toEqual(["5.0", "10.0", "15.0", "20.0"]);
    expect(header("PIR")).toHaveAttribute("aria-sort", "ascending");
  });

  it("compares the unrounded values", async () => {
    const p = four((rows) => rows.forEach((r, i) => (r.minutes = [20.01, 20.04, 19.98, 20.02][i])));
    const { header, rows } = renderTable(p);
    const order = p.rows.map((r) => r.name);
    await userEvent.setup().click(header("Min"));
    expect(rows().map((r) => r.querySelector("a")!.textContent)).toEqual([order[1], order[3], order[0], order[2]]);
  });

  it("sorts Player A to Z first, ignoring capitals and accents, and Pos and Club A to Z first", async () => {
    const p = four((rows, d) => {
      const names = ["zoran Zed", "Émile Abel", "bob Brown", "Dario Doe"];
      rows.forEach((r, i) => (d.players.find((x) => x.code === r.code)!.name = names[i]));
      rows.forEach((r, i) => (r.position = (["G", "C", "F", "C"] as const)[i]));
    });
    const { header, names, column } = renderTable(p);
    const user = userEvent.setup();
    await user.click(header("Player"));
    expect(names()).toEqual(["bob Brown", "Dario Doe", "Émile Abel", "zoran Zed"]);
    expect(header("Player")).toHaveAttribute("aria-sort", "ascending");
    await user.click(header("Player"));
    expect(names()).toEqual(["zoran Zed", "Émile Abel", "Dario Doe", "bob Brown"]);
    await user.click(header("Pos"));
    expect(column("Pos")).toEqual(["C", "C", "F", "G"]);
  });

  it("sorts Club by the abbreviation it shows", async () => {
    const p = four((rows, d) => {
      const codes = ["ULK", "MAD", "PAN", "BAR"];
      rows.forEach((r, i) => (r.club = codes[i]));
      d.clubs.find((c) => c.code === "MAD")!.fantasy_code = "RMB";
      d.clubs.find((c) => c.code === "PAN")!.fantasy_code = "PAO";
      d.clubs.find((c) => c.code === "ULK")!.fantasy_code = "FBT";
      d.clubs.find((c) => c.code === "BAR")!.fantasy_code = "BAR";
    });
    const { header, column } = renderTable(p);
    await userEvent.setup().click(header("Club"));
    expect(column("Club")).toEqual(["BAR", "FBT", "PAO", "RMB"]);
  });

  it("puts dashes last in both directions", async () => {
    const p = four((rows) => rows.forEach((r, i) => (r.credits = [8, null, 12, null][i])));
    const { header, column } = renderTable(p);
    const user = userEvent.setup();
    await user.click(header("Credits"));
    expect(column("Credits")).toEqual(["12.0", "8.0", "–", "–"]);
    await user.click(header("Credits"));
    expect(column("Credits")).toEqual(["8.0", "12.0", "–", "–"]);
  });

  it("keeps the order the rows had before the click for ties", async () => {
    const p = four((rows) => {
      rows.forEach((r, i) => (r.games = [3, 5, 3, 5][i]));
      rows.forEach((r, i) => (r.pir = [1, 2, 3, 4][i]));
    });
    const { header, names } = renderTable(p);
    const order = p.rows.map((r) => r.name);
    const user = userEvent.setup();
    await user.click(header("PIR"));
    expect(names()).toEqual([order[3], order[2], order[1], order[0]]);
    await user.click(header("GP"));
    expect(names()).toEqual([order[3], order[1], order[2], order[0]]);
  });
});

describe("Fantasy pts/30 and Starts", () => {
  it("follow the fifteen leading columns: Fantasy pts/30 first, Starts last on Season", () => {
    const { headers } = renderTable();
    expect(LEADING_COLUMNS).toHaveLength(15);
    expect(headers().map(text)[15]).toBe("Fantasy pts/30");
    expect(headers().map(text).at(-1)).toBe("Starts");
  });

  it("carry hover texts that say what they measure", () => {
    const { header } = renderTable();
    expect(hintText(header("Fantasy pts/30"))).toBe("Fantasy points per 30 minutes on court. Shown from 8 games played.");
    expect(hintText(header("Starts"))).toBe("Games started");
  });

  it("show one decimal and a whole number, and a dash where the export has no value", () => {
    const [a, b] = [sampleRows[0].code, sampleRows[1].code];
    const { column } = renderTable(
      props((d) => {
        Object.assign(rowOf(d, a), { fantasy_points_per_30: 31.96, starts: 12 });
        Object.assign(rowOf(d, b), { fantasy_points_per_30: null, starts: 0 });
      }),
    );
    expect([column("Fantasy pts/30")[0], column("Starts")[0]]).toEqual(["32.0", "12"]);
    expect([column("Fantasy pts/30")[1], column("Starts")[1]]).toEqual(["–", "0"]);
  });

  it.each([
    ["Fantasy pts/30", "fantasy_points_per_30", [null, 20, 35.5, 10], ["35.5", "20.0", "10.0", "–"], ["10.0", "20.0", "35.5", "–"]],
    ["Starts", "starts", [2, 1, 3, 0], ["3", "2", "1", "0"], ["0", "1", "2", "3"]],
  ] as const)("sort %s highest first with dashes last both ways", async (label, field, values, high, low) => {
    const p = props((d) => {
      d.allPlayers.players = d.allPlayers.players.slice(0, 4);
      d.allPlayers.players.forEach((r, i) => ((r as Record<string, unknown>)[field] = values[i]));
    });
    const { header, column } = renderTable(p);
    const user = userEvent.setup();
    await user.click(header(label));
    expect(header(label)).toHaveAttribute("aria-sort", "descending");
    expect(column(label)).toEqual(high);
    await user.click(header(label));
    expect(column(label)).toEqual(low);
  });

  it("are explained in the glossary, one line each", () => {
    const { section } = renderTable();
    const entry = (name: string) =>
      [...section().querySelectorAll("details.gloss dl > div")].find((e) => text(e.querySelector("dt")!) === name)!;
    expect(text(entry("Fantasy pts/30").querySelector("dd")!)).toBe(
      "Fantasy points for every 30 minutes on court this season. Shown from 8 games played.",
    );
    expect(text(entry("Starts").querySelector("dd")!)).toBe(
      "How many games he started: this season, or of the last 5 or last 3 games played when the table shows those.",
    );
    expect(text(entry("vs season").querySelector("dd")!)).toMatch(/^On Last 5 and Last 3 only: /);
  });
});

describe("the Season / Last 5 / Last 3 switch", () => {
  /**
   * Four players with set numbers: P1 a season of 10 games with a hot last 5 and a cold last 3;
   * P2 the same season with a cold last 5; P3 four games (no last-5 block, his season is it);
   * P4 two games, no block at all.
   */
  const block = (fantasy_points: number, minutes: number, games: number, starts: number): AllPlayersRow["window5"] => ({
    ...Object.fromEntries(
      ["fantasy_points", "points_per_credit", "fantasy_points_per_30", "minutes", "pir", "points", "rebounds", "off_rebounds",
        "def_rebounds", "assists", "steals", "blocks", "turnovers", "fouls", "fouls_drawn", "points_per_shot", "two_made",
        "two_attempted", "two_pct", "three_made", "three_attempted", "three_pct", "ft_made", "ft_attempted", "ft_pct",
        "true_shooting_pct", "effective_fg_pct"].map((k) => [k, 1]),
    ),
    fantasy_points, points_per_credit: fantasy_points / 10, minutes, games, starts,
  }) as AllPlayersRow["window5"];
  const four = () =>
    small(4, (r, i) => {
      Object.assign(r, { fantasy_points: [20, 18, 12, 6][i], points_per_credit: [2, 1.8, 1.2, 0.6][i], minutes: [25, 24, 15, 8][i], games: [10, 10, 4, 2][i], starts: [8, 6, 2, 0][i], credits: 10, small_sample: i >= 2 });
      delete r.window5;
      delete r.window3;
      if (i === 0) Object.assign(r, { window5: block(26.04, 30, 5, 5), window3: block(14.3, 20, 3, 1) });
      if (i === 1) Object.assign(r, { window5: block(11.2, 18, 5, 2), window3: block(19.96, 26, 3, 3) });
      if (i === 2) r.window3 = block(15, 17, 3, 2);
    });
  const seg = (v: ReturnType<typeof renderTable>) => within(v.section().querySelector(".games-seg") as HTMLElement);
  const press = async (v: ReturnType<typeof renderTable>, name: string) => userEvent.setup().click(seg(v).getByRole("button", { name }));

  it("sits first in the filter bar, Season pressed, as a group of three buttons", () => {
    const v = renderTable(four());
    const group = v.section().querySelector("#p-filters .games-seg")!;
    expect(group).toHaveAttribute("role", "group");
    expect(group).toHaveAttribute("aria-label", "Games the stats cover");
    expect(v.section().querySelector("#p-filters button, #p-filters input, #p-filters select")!.closest(".games-seg")).toBe(group);
    expect(seg(v).getAllByRole("button").map((b) => [text(b), b.getAttribute("aria-pressed")])).toEqual([
      ["Season", "true"], ["Last 5", "false"], ["Last 3", "false"],
    ]);
    expect(v.section().querySelector(".l5note")).toBeNull();
    expect(v.headers().map((h) => h.dataset.col)).not.toContain("vs");
  });

  it("shows every stat column over his last 5 games, re-sorted, and keeps Credits, Own %, Next game and GP", async () => {
    const v = renderTable(four());
    const before = { cr: v.column("Credits"), gp: v.column("GP"), own: v.column("Own %") };
    await press(v, "Last 5");
    expect(seg(v).getByRole("button", { name: "Last 5" })).toHaveAttribute("aria-pressed", "true");
    // P1 26.0, P3 and P2: P3 has no last-5 block, so his season 12.0 is his last 5.
    expect(v.names()).toEqual(["P1", "P3", "P2", "P4"]);
    expect(v.column("Fantasy pts")).toEqual(["26.0", "12.0", "11.2", "6.0"]);
    expect(v.column("Fantasy pts/cr")).toEqual(["2.60", "1.20", "1.12", "0.60"]);
    expect(v.column("Min")).toEqual(["30.0", "15.0", "18.0", "8.0"]);
    expect(v.column("Starts")).toEqual(["5", "2", "2", "0"]);
    expect(v.column("GP")).toEqual(["10", "4", "10", "2"]);
    expect(v.header("Fantasy pts")).toHaveAttribute("aria-sort", "descending");
    for (const [label, was] of [["Credits", before.cr], ["Own %", before.own]] as const) expect([...v.column(label)].sort()).toEqual([...was].sort());
  });

  it("re-sorts by the sorted column's new numbers on Last 3", async () => {
    const v = renderTable(four());
    await userEvent.setup().click(v.header("Min"));
    expect(v.names()).toEqual(["P1", "P2", "P3", "P4"]);
    await press(v, "Last 3");
    expect(v.header("Min")).toHaveAttribute("aria-sort", "descending");
    expect(v.column("Min")).toEqual(["26.0", "20.0", "17.0", "8.0"]);
    expect(v.names()).toEqual(["P2", "P1", "P3", "P4"]);
  });

  it("adds vs season last: the shown fantasy points minus the shown season ones, signed and coloured", async () => {
    const v = renderTable(four());
    await press(v, "Last 5");
    expect(v.headers().at(-1)!.dataset.col).toBe("vs");
    expect(text(v.headers().at(-1)!)).toBe("vs season");
    expect(v.column("vs season")).toEqual(["+6.0", "0.0", "−6.8", "0.0"]);
    const cells = v.rows().map((r) => shownCells(r).at(-1)!.querySelector("span")!.className);
    expect(cells).toEqual(["up-t", "", "dn-t", ""]);
    await userEvent.setup().click(v.header("vs season"));
    expect(v.names()).toEqual(["P1", "P3", "P4", "P2"]);
  });

  it("falls back to the Fantasy pts sort when sorted by vs season and back on Season", async () => {
    const v = renderTable(four());
    await press(v, "Last 3");
    await userEvent.setup().click(v.header("vs season"));
    expect(v.header("vs season")).toHaveAttribute("aria-sort", "descending");
    await press(v, "Season");
    expect(v.headers().map((h) => h.dataset.col)).not.toContain("vs");
    expect(v.header("Fantasy pts")).toHaveAttribute("aria-sort", "descending");
    expect(v.names()).toEqual(["P1", "P2", "P3", "P4"]);
  });

  it("tags the Player heading L5 or L3, says what the numbers are in one line, and ends the hover texts with the games", async () => {
    const v = renderTable(four());
    await press(v, "Last 5");
    const tag = v.headers()[0].querySelector(".l5")!;
    expect(text(tag)).toBe("L5");
    expect(tag).toHaveAttribute("title", "Stats of his last 5 games played");
    expect(text(v.section().querySelector(".l5note")!)).toBe(
      "Every stat is each player's average over his last 5 games played. Credits, Own %, GP and Next game are as of today.",
    );
    expect(v.section().querySelector(".l5note b")).toHaveTextContent(/^last 5 games played$/);
    expect(hintText(v.header("Min"))).toBe("Minutes per game, last 5 games played");
    expect(hintText(v.header("Credits"))).toBe("Price, in credits. What he costs in the fantasy game right now. It changes between rounds with his form.");
    await press(v, "Last 3");
    expect(text(v.headers()[0].querySelector(".l5")!)).toBe("L3");
    expect(hintText(v.header("Fantasy pts"))).toBe("Fantasy points per game, last 3 games played");
    await press(v, "Season");
    expect(v.headers()[0].querySelector(".l5")).toBeNull();
    expect(hintText(v.header("Min"))).toBe("Minutes per game");
  });

  it("tags a player with fewer games than the window with his count, in place of Small sample", async () => {
    const v = renderTable(four());
    const tags = () => v.rows().map((r) => [r.querySelector("a")!.textContent, text(r.cells[0].querySelector(".tag-small") ?? document.createElement("i"))]);
    expect(tags()).toEqual([["P1", ""], ["P2", ""], ["P3", "Small sample"], ["P4", "Small sample"]]);
    await press(v, "Last 5");
    expect(tags()).toEqual([["P1", ""], ["P3", "4 games"], ["P2", ""], ["P4", "2 games"]]);
    await press(v, "Last 3");
    expect(Object.fromEntries(tags())).toEqual({ P1: "", P2: "", P3: "", P4: "2 games" });
  });

  it("counts season games for Min. games", async () => {
    const v = renderTable(four());
    await press(v, "Last 5");
    await userEvent.setup().selectOptions(within(v.section()).getByRole("combobox", { name: "Minimum games" }), "5");
    expect(v.names()).toEqual(["P1", "P2"]);
  });

  it("writes ?games= into the address without a reload, keeping ?sort= and the hash, and takes it out on Season", async () => {
    window.history.replaceState(null, "", "/?sort=min#all-players");
    const v = renderTable(four());
    await press(v, "Last 5");
    expect(window.location.search).toBe("?sort=min&games=last5");
    expect(window.location.hash).toBe("#all-players");
    await press(v, "Last 3");
    expect(window.location.search).toBe("?sort=min&games=last3");
    await press(v, "Season");
    expect(window.location.search).toBe("?sort=min");
  });

  it.each([
    ["?games=last5&sort=min", "Last 5", "Min", ["30.0", "18.0", "15.0", "8.0"]],
    ["?games=last3", "Last 3", "Fantasy pts", ["20.0", "15.0", "14.3", "6.0"]],
  ] as const)("opens %s on %s, sorted by %s", (search, pressed, sorted, values) => {
    window.history.replaceState(null, "", `/${search}`);
    const v = renderTable(four());
    expect(seg(v).getByRole("button", { name: pressed })).toHaveAttribute("aria-pressed", "true");
    expect(v.header(sorted)).toHaveAttribute("aria-sort", "descending");
    expect(v.column(sorted)).toEqual(values);
  });

  it.each(["", "?games=", "?games=last10", "?games=LAST5"])("opens %s on Season", (search) => {
    window.history.replaceState(null, "", `/${search}`);
    const v = renderTable(four());
    expect(seg(v).getByRole("button", { name: "Season" })).toHaveAttribute("aria-pressed", "true");
    expect(v.column("Fantasy pts")).toEqual(["20.0", "18.0", "12.0", "6.0"]);
  });

  it("is locked on Season by Fantasy analysis, says why, and gives the choice back when analysis is off", async () => {
    const v = renderTable(four());
    const user = userEvent.setup();
    await press(v, "Last 5");
    await user.click(within(v.section()).getByRole("button", { name: /^Fantasy analysis$/ }));
    const buttons = seg(v).getAllByRole("button");
    expect(buttons.map((b) => [b.getAttribute("aria-pressed"), (b as HTMLButtonElement).disabled])).toEqual([
      ["true", true], ["false", true], ["false", true],
    ]);
    expect(v.section().querySelector(".games-seg")).toHaveAttribute("title", "Fantasy analysis always uses season numbers.");
    expect(text(v.section().querySelector(".l5note")!)).toBe("Fantasy analysis always uses season numbers.");
    expect(v.headers()[0].querySelector(".l5")).toBeNull();
    expect(v.names()).toEqual(["P1", "P2", "P3", "P4"]);
    await user.click(within(v.section()).getByRole("button", { name: /^Fantasy analysis$/ }));
    expect(seg(v).getByRole("button", { name: "Last 5" })).toHaveAttribute("aria-pressed", "true");
    expect(seg(v).getByRole("button", { name: "Last 5" })).not.toBeDisabled();
    expect(v.names()).toEqual(["P1", "P3", "P2", "P4"]);
  });

  it("shows no lock line in Fantasy analysis when the choice was Season anyway", async () => {
    const v = renderTable(four());
    await userEvent.setup().click(within(v.section()).getByRole("button", { name: /^Fantasy analysis$/ }));
    expect(v.section().querySelector(".l5note")).toBeNull();
  });

  it("hides the analysis-only sorts from Sort by on Last 5 / Last 3 and drops such a sort for Fantasy pts", async () => {
    const v = renderTable(four());
    const user = userEvent.setup();
    const sortBy = () => within(v.section()).getByRole("combobox", { name: "Sort by" }) as HTMLSelectElement;
    await user.selectOptions(sortBy(), "dl3");
    expect(v.table().querySelector("th[aria-sort]")).toHaveAttribute("data-col", "dl3");
    await press(v, "Last 5");
    expect([...sortBy().options].map((o) => o.value)).toEqual(["", "fpt", "reb", "ast", "min", "fd", "pir", "pts", "ts", "val", "cr"]);
    expect(v.header("Fantasy pts")).toHaveAttribute("aria-sort", "descending");
    expect(sortBy().value).toBe("fpt");
  });

  it("offers vs season in the Columns picker only on Last 5 / Last 3", async () => {
    const v = renderTable(four());
    const user = userEvent.setup();
    const offered = () => [...v.section().querySelectorAll(".colpick-grid label")].map((l) => text(l));
    await user.click(within(v.section()).getByRole("button", { name: "Columns" }));
    expect(offered()).not.toContain("vs season");
    await press(v, "Last 3");
    expect(offered().at(-1)).toBe("vs season");
  });
});

describe("arriving with ?sort= in the address", () => {
  const cases: [string, string][] = [
    ["pir", "PIR"], ["pts", "Points"], ["reb", "Reb"], ["oreb", "OReb"], ["dreb", "DReb"], ["ast", "Ast"],
    ["stl", "Stl"], ["blk", "Blk"], ["min", "Min"], ["fpt", "Fantasy pts"], ["m3", "3PM"], ["fd", "FD"],
  ];

  it.each(cases)("sort=%s sorts by %s high to low and marks it", (key, label) => {
    window.history.replaceState(null, "", `/?sort=${key}`);
    const { header, headers, rows, table } = renderTable();
    expect(header(label)).toHaveAttribute("aria-sort", "descending");
    expect(headers().filter((h) => h.hasAttribute("aria-sort"))).toHaveLength(1);
    const field = ({ pir: "pir", pts: "points", reb: "rebounds", oreb: "off_rebounds", dreb: "def_rebounds", ast: "assists",
      stl: "steals", blk: "blocks", min: "minutes", fpt: "fantasy_points", m3: "three_made", fd: "fouls_drawn" } as const)[key as "pir"];
    const byName = new Map(sampleRows.map((r) => [nameOf(sample, r.code), r[field]]));
    const values = rows().map((r) => byName.get(r.querySelector("a")!.textContent!)!);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    expect(table()).toBeTruthy();
  });

  it.each(["", "?sort=", "?sort=xyz", "?sort=PIR", "?order=pir"])("%s keeps the first-load order", (search) => {
    window.history.replaceState(null, "", `/${search}`);
    const { header, names } = renderTable();
    expect(header("Fantasy pts")).toHaveAttribute("aria-sort", "descending");
    expect(names()).toEqual(sampleNames);
  });

  it("is read only after load: the built page holds the first-load order", () => {
    window.history.replaceState(null, "", "/?sort=pir");
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <AllPlayersTable {...props()} />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect([...doc.querySelectorAll("#players-table tbody tr a")].map((a) => a.textContent)).toEqual(sampleNames);
    expect(doc.querySelector('th[aria-sort="descending"]')?.textContent).toBe("Fantasy pts");
  });
});

describe("the table on a phone", () => {
  it("puts the leading columns in phone order, labels Credits Cr, and keeps the rest in table order", () => {
    const { headers } = renderTable(props(), 390);
    const labels = headers().map(text);
    // Pos and Club start hidden on a phone: they show under each name instead.
    expect(labels.slice(0, 8)).toEqual(PHONE_LEAD.filter((h) => h !== "Pos" && h !== "Club"));
    expect(labels.slice(8)).toEqual(["Fantasy pts/30", "Own %", "Next game", "GP", "PIR", "Points", ...HEADERS.slice(16)]);
  });

  it("shows position and club as a small line under each name instead of their own columns, so the sorted number is in view", () => {
    const p = props();
    const { rows, headers } = renderTable(p, 390);
    expect(headers().map((h) => h.dataset.col)).not.toContain("pos");
    expect(headers().map((h) => h.dataset.col)).not.toContain("club");
    const first = p.rows[0];
    const sub = rows()[0].cells[0].querySelector(".who .sub");
    expect(sub).toHaveTextContent(first.position ? `${first.position} · ${first.abbr}` : first.abbr);
    // in view: the sorted Fantasy pts column comes right after Credits
    expect(headers()[2]).toHaveAttribute("aria-sort", "descending");
  });

  it("ticks a ?sort= column the phone had hidden, even when the page is taken over from the built HTML", () => {
    localStorage.setItem(PHONE_HIDDEN_KEY, JSON.stringify(["pos", "club", "reb"]));
    window.history.replaceState(null, "", "/?sort=reb");
    const page = (
      <FoldPage kind="dashboard">
        <AllPlayersTable {...props()} />
      </FoldPage>
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(page);
    document.body.appendChild(container);
    fakeMedia({ width: 390, reduce: true });
    const view = render(page, { container, hydrate: true });
    const shown = [...view.container.querySelectorAll<HTMLElement>("#players-table thead th")].filter((h) => !h.hidden);
    expect(shown.find((h) => text(h) === "Reb")).toHaveAttribute("aria-sort", "descending");
    // back to the phone's default (Pos and Club off), so nothing is kept; the desktop's choice is untouched
    expect(localStorage.getItem(PHONE_HIDDEN_KEY)).toBeNull();
    expect(localStorage.getItem(HIDDEN_KEY)).toBeNull();
    view.unmount();
    container.remove();
  });

  it("carries a choice kept before phones had their own over to the phone, Pos and Club unticked as well", () => {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(["reb"]));
    const { headers } = renderTable(props(), 390);
    const cols = headers().map((h) => h.dataset.col);
    for (const key of ["reb", "pos", "club"]) expect(cols).not.toContain(key);
    expect(cols).toContain("ast");
  });

  it("can still show Pos and Club from the Columns picker, which then drops the line under the name", async () => {
    const { section, headers, rows } = renderTable(props(), 390);
    const picker = columnPicker(section);
    const user = userEvent.setup();
    await user.click(picker.button());
    expect(picker.box("Pos").checked).toBe(false);
    expect(picker.box("Club").checked).toBe(false);
    await user.click(picker.box("Pos"));
    await user.click(picker.box("Club"));
    expect(headers().map(text).slice(0, 10)).toEqual(PHONE_LEAD);
    expect(rows()[0].querySelector(".who .sub")).toBeNull();
    expect(JSON.parse(localStorage.getItem(PHONE_HIDDEN_KEY)!)).toEqual([]);
    // the desktop choice is its own
    expect(localStorage.getItem(HIDDEN_KEY)).toBeNull();
    await user.click(picker.reset());
    expect(headers().map((h) => h.dataset.col)).not.toContain("pos");
    expect(localStorage.getItem(PHONE_HIDDEN_KEY)).toBeNull();
  });

  it("keeps Pos and Club as columns, with no line under the name, above 720px", () => {
    const { rows, headers } = renderTable(props(), 1280);
    expect(headers().map(text).slice(0, 3)).toEqual(["Player", "Pos", "Club"]);
    expect(rows()[0].querySelector(".who .sub")).toBeNull();
  });

  it("sorts on a tap of a header's label, and opens its hint from the header's info button without sorting", () => {
    const { header } = renderTable(props(), 390);
    const credits = header("Cr");
    const label = credits.querySelector<HTMLElement>(".hint")!;
    const info = credits.querySelector<HTMLButtonElement>("button.hint-i")!;
    const tip = () => document.getElementById(label.getAttribute("aria-describedby")!)!;
    const tap = (el: Element) => {
      fireEvent.pointerDown(el, { pointerType: "touch" });
      fireEvent.click(el);
    };
    expect(info).toHaveAccessibleName("What Cr means");
    tap(label);
    expect(credits).toHaveAttribute("aria-sort", "descending");
    expect(tip()).not.toBeVisible();
    tap(info);
    expect(tip()).toHaveTextContent("Price, in credits");
    expect(tip().hidden).toBe(false);
    expect(credits).toHaveAttribute("aria-sort", "descending");
    expect(header("Player").querySelector("button.hint-i")).toBeNull();
  });

  it("puts each row's cells in the same order as the headers", () => {
    const { rows, headers } = renderTable(props(), 390);
    const first = sampleRows[0];
    expect(text(rows()[0].cells[1])).toBe(first.credits!.toFixed(1));
    expect(text(rows()[0].cells[8])).toBe(first.position ?? "–");
    expect(shownCells(rows()[0])).toHaveLength(headers().length);
  });

  it("shows the first 30 rows and a button naming how many there are; tapping it shows every row", async () => {
    const { rows, more } = renderTable(props(), 390);
    expect(rows()).toHaveLength(30);
    expect(more()).toHaveTextContent(new RegExp(`^Show all ${sampleRows.length} players$`));
    expect(more()).toHaveClass("morebtn");
    await userEvent.setup().click(more()!);
    expect(rows()).toHaveLength(sampleRows.length);
    expect(more()).toBeNull();
  });

  it("keeps the 30-row limit when sorting until Show all is tapped, and keeps showing all after", async () => {
    const { rows, header, more } = renderTable(props(), 390);
    const user = userEvent.setup();
    await user.click(header("PIR"));
    expect(rows()).toHaveLength(30);
    await user.click(more()!);
    await user.click(header("Reb"));
    expect(rows()).toHaveLength(sampleRows.length);
  });

  it("shows every row and no button on a desktop", () => {
    const { rows, more } = renderTable(props(), 1280);
    expect(rows()).toHaveLength(sampleRows.length);
    expect(more()).toBeNull();
  });
});

describe("the table's look", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");

  it("keeps the Player column pinned while the table scrolls sideways in its card", () => {
    const { table } = renderTable();
    expect(table()).toHaveClass("dt", "sticky");
    expect(table().parentElement).toHaveClass("tw");
    expect(css).toContain(".dt.sticky th:first-child,.dt.sticky td:first-child{position:sticky;left:0;z-index:1}");
  });

  it("scrolls in its own box, one screen tall less the sticky site header, its header row and Player column pinned", () => {
    const { table } = renderTable();
    const box = table().parentElement!;
    expect(box).toHaveClass("tw", "scroll", "players-scroll");
    // No fixed pixel cap: the box follows the screen's height. The site header sticks only on a phone (56px).
    expect(css).toContain(".players-scroll{max-height:calc(100svh - 16px);overscroll-behavior-y:auto}");
    expect(css).toMatch(/@media \(max-width:720px\)\{[^@]*\.players-scroll\{max-height:calc\(100svh - 56px - env\(safe-area-inset-top,0px\) - 16px\)\}/);
    expect(css).not.toMatch(/\.players-scroll\{max-height:min\(/);
    expect(css).toContain(".masthead>.topbar{display:flex;align-items:center;flex-wrap:nowrap;gap:8px;position:sticky;");
    expect(css).toContain("#players-table thead th{position:sticky;top:0;z-index:2}");
    expect(css).toContain("#players-table thead th:first-child{z-index:3}");
    // The pinned Player column's rule starts a line unindented, outside any screen-width rule: desktop and phone alike.
    expect(css).toContain("\n.dt.sticky th:first-child,.dt.sticky td:first-child{position:sticky;left:0;z-index:1}");
  });

  it("never fades its edges, so its own scrollbars stay in full view; other scrolling boxes still fade", () => {
    // The colour tokens too: a fade names var(--ink), and a value with an unknown variable computes to none.
    const sheet = document.createElement("style");
    sheet.textContent = readFileSync(path.resolve("app", "tokens.css"), "utf8") + css;
    document.head.append(sheet);
    try {
      const { table, container } = renderTable();
      const box = table().parentElement!;
      const other = document.createElement("div");
      other.className = "tw scroll";
      container.append(other);
      const mask = (el: Element) => getComputedStyle(el).getPropertyValue("mask-image") || getComputedStyle(el).getPropertyValue("-webkit-mask-image");
      for (const marks of [["more-b"], ["more-t"], ["more-r"], ["more-t", "more-b"], ["more-r", "more-b"], ["more-r", "more-t"], ["more-r", "more-t", "more-b"]]) {
        box.classList.remove("more-t", "more-b", "more-r");
        box.classList.add(...marks);
        other.className = ["tw", "scroll", ...marks].join(" ");
        expect(mask(box), marks.join(" ")).toMatch(/^(none)?$/);
        expect(mask(other), marks.join(" ")).toContain("linear-gradient");
      }
    } finally {
      sheet.remove();
    }
  });

  it("can be focused and scrolled from the keyboard, named for screen readers", () => {
    const { table } = renderTable();
    const box = table().parentElement!;
    expect(box).toHaveAttribute("tabindex", "0");
    expect(box).toHaveAttribute("role", "region");
    expect(box).toHaveAccessibleName("All players");
  });

  it("puts an arrow on the sorted header only, never a ↕ on the others", () => {
    const { table } = renderTable();
    expect(table()).not.toHaveAttribute("data-nosort");
    expect(css).not.toContain("\\2195");
    expect(css).toContain('.dt th[aria-sort]::after{content:" \\2193"');
    expect(css).toContain('.dt th[aria-sort="ascending"]::after{content:" \\2191"}');
  });

  it("draws no focus ring on a header label or header cell that was clicked, only for the keyboard", () => {
    const { table } = renderTable();
    const th = table().querySelector<HTMLElement>("th[tabindex]")!;
    fireEvent.pointerDown(th, { pointerType: "mouse" });
    expect(th).toHaveAttribute("data-pointer");
    fireEvent.blur(th);
    expect(th).not.toHaveAttribute("data-pointer");
    expect(css).toContain(".hint[data-pointer]:focus-visible,th[data-pointer]:focus-visible{outline:none}");
  });
});

describe("dragging the table with a mouse", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");

  /** Presses at (100, 100) on `on`, moves by (dx, dy) and releases there; `kind` is the pointer's type. */
  function drag(on: Element, dx: number, dy: number, kind = "mouse") {
    fireEvent.pointerDown(on, { pointerType: kind, button: 0, buttons: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(on, { pointerType: kind, buttons: 1, clientX: 100 + dx, clientY: 100 + dy });
    fireEvent.pointerUp(on, { pointerType: kind, clientX: 100 + dx, clientY: 100 + dy });
  }

  function setUp() {
    const v = renderTable();
    const box = v.table().parentElement as HTMLElement;
    box.scrollLeft = 200;
    box.scrollTop = 300;
    const sorted = () => v.headers().find((h) => h.hasAttribute("aria-sort"))!;
    return { ...v, box, sorted };
  }

  it("scrolls the box sideways and down with the pointer, wherever in the body the press starts", () => {
    const { box, rows } = setUp();
    drag(rows()[3].cells[5], -60, -40);
    expect(box.scrollLeft).toBe(260);
    expect(box.scrollTop).toBe(340);
    drag(rows()[0].cells[0], 30, 0);
    expect(box.scrollLeft).toBe(230);
  });

  it("shows the grabbing hand and selects no text while dragging, and stops when the button is released", () => {
    const { box, rows } = setUp();
    const cell = rows()[2].cells[4];
    fireEvent.pointerDown(cell, { pointerType: "mouse", button: 0, buttons: 1, clientX: 100, clientY: 100 });
    expect(fireEvent(cell, new Event("selectstart", { bubbles: true, cancelable: true }))).toBe(false);
    fireEvent.pointerMove(cell, { pointerType: "mouse", buttons: 1, clientX: 80, clientY: 100 });
    expect(box).toHaveClass("dragging");
    fireEvent.pointerUp(cell, { pointerType: "mouse", clientX: 80, clientY: 100 });
    expect(box).not.toHaveClass("dragging");
    fireEvent.pointerMove(cell, { pointerType: "mouse", buttons: 1, clientX: 0, clientY: 100 });
    expect(box.scrollLeft).toBe(220);
    expect(css).toContain(".players-scroll.dragging,.players-scroll.dragging *{cursor:grabbing;user-select:none}");
  });

  it("never opens a link, sorts or follows when the button is released after a drag", () => {
    const { rows, header, sorted } = setUp();
    const link = rows()[0].querySelector("td:first-child a")!;
    drag(link, -20, 0);
    expect(fireEvent.click(link)).toBe(false);

    drag(header("PIR"), -20, 0);
    fireEvent.click(header("PIR"));
    expect(text(sorted())).toBe("Fantasy pts");

    const star = rows()[0].querySelector("button.star")!;
    drag(star, 0, 12);
    fireEvent.click(star);
    expect(star).toHaveAttribute("aria-pressed", "false");
  });

  it("treats a press that moves under 5px as a normal click", () => {
    const { box, rows, header, sorted } = setUp();
    drag(header("PIR"), 3, 3);
    expect(box.scrollLeft).toBe(200);
    expect(box).not.toHaveClass("dragging");
    fireEvent.click(header("PIR"));
    expect(text(sorted())).toBe("PIR");

    const link = rows()[0].querySelector("td:first-child a")!;
    drag(link, 4, 0);
    expect(fireEvent.click(link)).toBe(true);
  });

  it("lets the next click through after a drag, and ignores the right button", () => {
    const { box, header, rows, sorted } = setUp();
    drag(header("PIR"), -20, 0);
    fireEvent.click(header("PIR"));
    fireEvent.click(header("PIR"));
    expect(text(sorted())).toBe("PIR");
    const cell = rows()[1].cells[3];
    const left = box.scrollLeft;
    fireEvent.pointerDown(cell, { pointerType: "mouse", button: 2, buttons: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(cell, { pointerType: "mouse", buttons: 2, clientX: 40, clientY: 100 });
    expect(box.scrollLeft).toBe(left);
  });

  it("leaves touch and pen to the browser's own swipe", () => {
    const { box, rows, header, sorted } = setUp();
    drag(rows()[3].cells[5], -60, -40, "touch");
    drag(rows()[3].cells[5], -60, -40, "pen");
    expect(box.scrollLeft).toBe(200);
    expect(box.scrollTop).toBe(300);
    expect(box).not.toHaveClass("dragging");
    drag(header("PIR"), -60, 0, "touch");
    fireEvent.click(header("PIR"));
    expect(text(sorted())).toBe("PIR");
  });

  it("stops when the button is found up, the window loses focus or a context menu opens, though no release arrived", () => {
    const { box, rows } = setUp();
    const cell = rows()[2].cells[4];
    const start = () => {
      fireEvent.pointerDown(cell, { pointerType: "mouse", button: 0, buttons: 1, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(cell, { pointerType: "mouse", buttons: 1, clientX: 80, clientY: 100 });
      expect(box).toHaveClass("dragging");
    };
    const stopped = () => {
      expect(box).not.toHaveClass("dragging");
      const left = box.scrollLeft;
      fireEvent.pointerMove(cell, { pointerType: "mouse", buttons: 1, clientX: 0, clientY: 100 });
      expect(box.scrollLeft).toBe(left);
    };

    start();
    fireEvent.pointerMove(cell, { pointerType: "mouse", buttons: 0, clientX: 60, clientY: 100 });
    expect(box.scrollLeft).toBe(220);
    stopped();

    start();
    fireEvent.blur(window);
    stopped();

    start();
    fireEvent.contextMenu(cell);
    stopped();
  });

  it("starts each press afresh, even after a drag that never ended", () => {
    const { box, rows, header, sorted } = setUp();
    const cell = rows()[2].cells[4];
    fireEvent.pointerDown(cell, { pointerType: "mouse", button: 0, buttons: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(cell, { pointerType: "mouse", buttons: 1, clientX: 80, clientY: 100 });
    // A new press with no release before it: it is a click unless it moves.
    fireEvent.pointerDown(header("PIR"), { pointerType: "mouse", button: 0, buttons: 1, clientX: 100, clientY: 100 });
    expect(box).not.toHaveClass("dragging");
    fireEvent.pointerUp(header("PIR"), { pointerType: "mouse", clientX: 100, clientY: 100 });
    fireEvent.click(header("PIR"));
    expect(text(sorted())).toBe("PIR");
  });

  it("leaves a press on the box's own scrollbar alone", () => {
    const { box } = setUp();
    drag(box, -60, 0);
    expect(box.scrollLeft).toBe(200);
  });
});

/** The Columns button, its menu, a column's checkbox in it by label, every checkbox, and Reset columns. */
function columnPicker(section: () => HTMLElement) {
  const button = () => within(section()).getByRole("button", { name: "Columns" });
  const menu = () => section().querySelector<HTMLElement>(".colpick-list")!;
  const box = (label: string) => within(menu()).getByRole("checkbox", { name: label }) as HTMLInputElement;
  const boxes = () => within(menu()).getAllByRole("checkbox") as HTMLInputElement[];
  const label = (b: HTMLInputElement) => text(b.closest("label")!);
  const reset = () => within(menu()).getByRole("button", { name: "Reset columns" });
  return { button, menu, box, boxes, label, reset };
}

/** A saved normal-view order with `key` moved to place `at`, the rest in the default order. */
function saveOrderWith(key: string, at: number) {
  const rest = defaultOrder(false).filter((k) => k !== key);
  localStorage.setItem(orderKey(false), JSON.stringify([...rest.slice(0, at), key, ...rest.slice(at)]));
}

describe("the Columns picker", () => {
  it("opens on every normal-view column, in the default order", () => {
    const { headers, rows } = renderTable();
    expect(headers().map(text)).toEqual(HEADERS);
    expect(headers().slice(0, 15).map((h) => h.dataset.col)).toEqual(LEADING_COLUMNS);
    for (const r of rows()) expect(shownCells(r)).toHaveLength(HEADERS.length);
  });

  it("builds the page with every normal-view column", () => {
    const html = renderToStaticMarkup(<AllPlayersTable {...props()} />);
    const doc = new DOMParser().parseFromString(html, "text/html");
    const shown = [...doc.querySelectorAll("#players-table thead th")].filter((h) => !h.hasAttribute("hidden")).map(text);
    expect(shown).toEqual(HEADERS);
  });

  it("lists every normal-view column but Player in the current order, all ticked", async () => {
    saveOrderWith("pir", 2);
    const { section } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    expect(p.button()).toHaveAttribute("aria-expanded", "false");
    expect(p.menu()).toHaveAttribute("hidden");
    await user.click(p.button());
    expect(p.button()).toHaveAttribute("aria-expanded", "true");
    expect(p.menu()).not.toHaveAttribute("hidden");
    expect(p.boxes().map(p.label)).toEqual(moved("PIR", 2).slice(1));
    expect(p.boxes().every((b) => b.checked)).toBe(true);
    expect(within(p.menu()).queryByRole("checkbox", { name: "Player" })).toBeNull();
    expect(PICKABLE_KEYS).not.toContain("name");
  });

  it("hides an unticked column and shows it again at its place in the saved order when ticked", async () => {
    saveOrderWith("pir", 2);
    const { section, headers, rows, column } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    await user.click(p.button());
    await user.click(p.box("Credits"));
    await user.click(p.box("Own %"));
    await user.click(p.box("PIR"));
    const rest = moved("PIR", 2).filter((h) => h !== "Credits" && h !== "Own %");
    expect(headers().map(text)).toEqual(rest.filter((h) => h !== "PIR"));
    for (const r of rows()) expect(shownCells(r)).toHaveLength(rest.length - 1);
    expect(p.box("Credits").checked).toBe(false);
    await user.click(p.box("PIR"));
    expect(headers().map(text)).toEqual(rest);
    expect(text(headers()[2])).toBe("PIR");
    expect(column("PIR")).toHaveLength(sampleRows.length);
    for (const b of p.boxes()) if (b.checked) await user.click(b);
    expect(headers().map(text)).toEqual(["Player"]);
    for (const r of rows()) expect(shownCells(r)).toHaveLength(1);
    await user.click(p.box("Credits"));
    expect(headers().map(text)).toEqual(["Player", "Credits"]);
  });

  it("closes on a second press, on Escape and on a click outside it", async () => {
    const { section } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    await user.click(p.button());
    await user.click(p.button());
    expect(p.menu()).toHaveAttribute("hidden");
    await user.click(p.button());
    await user.keyboard("{Escape}");
    expect(p.menu()).toHaveAttribute("hidden");
    expect(p.button()).toHaveAttribute("aria-expanded", "false");
    await user.click(p.button());
    await user.click(p.box("PIR"));
    expect(p.menu()).not.toHaveAttribute("hidden");
    await user.click(section().querySelector(".players-title")!);
    expect(p.menu()).toHaveAttribute("hidden");
  });

  it("gives the keyboard focus back to the Columns button when Escape closes it from inside", async () => {
    const { section } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    await user.click(p.button());
    p.box("Reb").focus();
    await user.keyboard("{Escape}");
    expect(p.menu()).toHaveAttribute("hidden");
    expect(document.activeElement).toBe(p.button());
  });

  it("explains each column in the site's own bubble, with the same full name and glossary line as its header", async () => {
    const { section, header } = renderTable();
    const p = columnPicker(section);
    await userEvent.setup().click(p.button());
    expect(p.menu().querySelector("[title]")).toBeNull();
    const ts = p.box("TS%");
    expect(hintText(ts.closest("label")!)).toBe("True shooting percentage. True shooting: one number for twos, threes and free throws together.");
    expect(ts).toHaveAccessibleName("TS%");
    expect(ts).toHaveAccessibleDescription("True shooting percentage. True shooting: one number for twos, threes and free throws together.");
    expect(hintText(p.box("PIR").closest("label")!)).toBe(
      "Performance index rating per game. Good things (points, rebounds, assists, steals, blocks, fouls drawn) minus bad things (missed shots, turnovers, shots blocked, fouls).",
    );
    for (const b of p.boxes()) {
      const name = p.label(b);
      if (name === "Club") expect(hintText(b.closest("label")!)).toBeNull();
      else expect(hintText(b.closest("label")!)).toBe(hintText(header(name)));
    }
  });

  it("ticks and unticks a column from a click on its name, and opens its bubble after a rest of the mouse", async () => {
    const { section, headers } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    await user.click(p.button());
    const row = p.box("TS%").closest("label")!;
    await user.click(row.querySelector(".hint")!);
    expect(p.box("TS%").checked).toBe(false);
    expect(headers().map(text)).not.toContain("TS%");
    await user.click(row.querySelector(".hint")!);
    expect(p.box("TS%").checked).toBe(true);
    const tip = () => document.getElementById(p.box("TS%").getAttribute("aria-describedby")!)!;
    vi.useFakeTimers();
    try {
      fireEvent.pointerEnter(row, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(HINT_DELAY_MS));
    } finally {
      vi.useRealTimers();
    }
    expect(tip().hidden).toBe(false);
    expect(tip()).toHaveTextContent("True shooting percentage. True shooting: one number for twos, threes and free throws together.");
    // The bubble lives outside the menu, in the page's own layer, so the menu's edges never clip it.
    expect(tip()).toHaveClass("hint-tip");
    expect(p.menu().contains(tip())).toBe(false);
    fireEvent.pointerLeave(row, { pointerType: "mouse" });
    expect(tip().hidden).toBe(true);
  });

  it("opens a column's bubble when the keyboard reaches its checkbox, one stop per column", async () => {
    const { section } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    await user.click(p.button());
    const [pos, club, credits] = p.boxes();
    expect([pos, club, credits].map(p.label)).toEqual(["Pos", "Club", "Credits"]);
    const tipOf = (b: HTMLInputElement) => document.getElementById(b.getAttribute("aria-describedby")!)!;
    await user.tab();
    expect(document.activeElement).toBe(pos);
    expect(tipOf(pos).hidden).toBe(false);
    // Club has no full name, so no bubble.
    await user.tab();
    expect(document.activeElement).toBe(club);
    expect(club).not.toHaveAttribute("aria-describedby");
    expect(tipOf(pos).hidden).toBe(true);
    await user.tab();
    expect(document.activeElement).toBe(credits);
    expect(tipOf(credits).hidden).toBe(false);
    // A press of the mouse focuses a checkbox without opening its bubble. (Pressed by hand: a
    // simulated click also rests the mouse there, which opens the bubble once the delay is up.)
    fireEvent.pointerDown(pos, { pointerType: "mouse" });
    act(() => pos.focus());
    expect(document.activeElement).toBe(pos);
    expect(tipOf(credits).hidden).toBe(true);
    expect(tipOf(pos).hidden).toBe(true);
  });

  it("opens a column's bubble from its info button on a touch screen without unticking it", async () => {
    const { section, headers } = renderTable();
    const p = columnPicker(section);
    await userEvent.setup().click(p.button());
    const info = p.box("TS%").closest("label")!.querySelector<HTMLButtonElement>("button.hint-i")!;
    fireEvent.pointerDown(info, { pointerType: "touch" });
    fireEvent.click(info);
    expect(document.getElementById(p.box("TS%").getAttribute("aria-describedby")!)!.hidden).toBe(false);
    expect(p.box("TS%").checked).toBe(true);
    expect(headers().map(text)).toContain("TS%");
  });

  it("slides its menu again when the window is resized while it is open", async () => {
    vi.stubGlobal("innerWidth", 1200);
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const left = Number.parseFloat(this.style.left || "0") + 482;
      return this.classList.contains("colpick-list") ? ({ left, right: left + 440, width: 440 } as DOMRect) : ({ left: 0, right: 0, width: 0 } as DOMRect);
    });
    const { section } = renderTable();
    const p = columnPicker(section);
    await userEvent.setup().click(p.button());
    expect(p.menu().style.left).toBe("0px");
    vi.stubGlobal("innerWidth", 600);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(p.menu().style.left).toBe("-338px");
    vi.stubGlobal("innerWidth", 1200);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(p.menu().style.left).toBe("0px");
    rect.mockRestore();
  });

  it("slides its menu left when it would run past the right edge of the window", async () => {
    vi.stubGlobal("innerWidth", 600);
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const left = Number.parseFloat(this.style.left || "0") + 482;
      return this.classList.contains("colpick-list") ? ({ left, right: left + 440, width: 440 } as DOMRect) : ({ left: 0, right: 0, width: 0 } as DOMRect);
    });
    const { section } = renderTable();
    const p = columnPicker(section);
    await userEvent.setup().click(p.button());
    expect(p.menu().style.left).toBe("-338px");
    rect.mockRestore();
  });

  it("falls back to the first sort, fantasy points high to low, when the sorted column is hidden", async () => {
    const { section, header, headers, rows, column } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    const sorted = () => headers().filter((h) => h.hasAttribute("aria-sort"));
    const fantasyHighToLow = () => {
      const values = column("Fantasy pts").map(Number);
      expect(values).toEqual([...values].sort((a, b) => b - a));
    };
    await user.click(header("Reb"));
    await user.click(p.button());
    // Hiding another column keeps the sort.
    await user.click(p.box("Own %"));
    expect(header("Reb")).toHaveAttribute("aria-sort", "descending");
    await user.click(p.box("Reb"));
    expect(sorted()).toEqual([header("Fantasy pts")]);
    expect(header("Fantasy pts")).toHaveAttribute("aria-sort", "descending");
    fantasyHighToLow();
    // Fantasy pts itself, sorted low to high, hides too and the rows go back to high to low.
    await user.click(header("Fantasy pts"));
    expect(header("Fantasy pts")).toHaveAttribute("aria-sort", "ascending");
    // The click on the header, outside the menu, closed it.
    await user.click(p.button());
    await user.click(p.box("Fantasy pts"));
    expect(headers().map(text)).not.toContain("Fantasy pts");
    const fpt = rows().map((r) => sampleRows.find((s) => nameOf(sample, s.code) === r.querySelector("a")!.textContent)!.fantasy_points ?? 0);
    expect(fpt).toEqual([...fpt].sort((a, b) => b - a));
  });

  it("ticks an unticked column when the Sort by menu sorts by it, so the menu and the table agree", async () => {
    const { section, headers } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    await user.click(p.button());
    await user.click(p.box("PIR"));
    expect(headers().map(text)).not.toContain("PIR");
    await user.selectOptions(within(section()).getByRole("combobox", { name: "Sort by" }), "pir");
    expect(headers().find((h) => text(h) === "PIR")).toHaveAttribute("aria-sort", "descending");
    await user.click(p.button());
    expect(p.box("PIR").checked).toBe(true);
    expect(localStorage.getItem(HIDDEN_KEY)).toBeNull();
  });

  it("ticks an unticked column when ?sort= in the address sorts by it", async () => {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(["pir", "reb"]));
    window.history.replaceState(null, "", "/?sort=pir");
    const { section, headers } = renderTable();
    const p = columnPicker(section);
    expect(headers().find((h) => text(h) === "PIR")).toHaveAttribute("aria-sort", "descending");
    expect(headers().map(text)).not.toContain("Reb");
    await userEvent.setup().click(p.button());
    expect(p.box("PIR").checked).toBe(true);
    expect(p.box("Reb").checked).toBe(false);
    expect(JSON.parse(localStorage.getItem(HIDDEN_KEY)!)).toEqual(["reb"]);
  });

  it("keeps Fantasy pts hidden when the visitor unticks it, though the rows stay in its order", async () => {
    const { section, headers } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    await user.click(p.button());
    await user.click(p.box("Fantasy pts"));
    expect(headers().map(text)).not.toContain("Fantasy pts");
    // Unticking the sorted Reb falls back to the first sort without ticking Fantasy pts again.
    await user.click(p.box("Fantasy pts"));
    await user.click(headers().find((h) => text(h) === "Reb")!);
    await user.click(p.button());
    await user.click(p.box("Fantasy pts"));
    await user.click(p.box("Reb"));
    expect(headers().map(text)).not.toContain("Fantasy pts");
    expect(headers().map(text)).not.toContain("Reb");
    expect(p.box("Fantasy pts").checked).toBe(false);
    expect(JSON.parse(localStorage.getItem(HIDDEN_KEY)!)).toEqual(["fpt", "reb"]);
  });

  it("ticks an unticked column when a sort in the Fantasy analysis view lands on it", async () => {
    const { section, headers } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    const analysisButton = () => within(section()).getByRole("button", { name: /^Fantasy analysis$/ });
    await user.click(p.button());
    await user.click(p.box("Fantasy pts"));
    await user.click(analysisButton());
    await user.click(headers().find((h) => text(h) === "Fantasy pts")!);
    expect(headers().find((h) => text(h) === "Fantasy pts")).toHaveAttribute("aria-sort", "ascending");
    await user.click(analysisButton());
    expect(headers().find((h) => text(h) === "Fantasy pts")).toHaveAttribute("aria-sort", "ascending");
    await user.click(p.button());
    expect(p.box("Fantasy pts").checked).toBe(true);
    expect(localStorage.getItem(HIDDEN_KEY)).toBeNull();
  });

  it("keeps the unticked columns in the browser with the order, after a reload", async () => {
    const v = renderTable();
    const p = columnPicker(v.section);
    const user = userEvent.setup();
    await user.click(p.button());
    await user.click(p.box("Reb"));
    await user.click(p.box("Credits"));
    fireEvent.keyDown(v.header("PIR").querySelector(".hint")!, { key: "ArrowLeft", altKey: true });
    const shown = moved("PIR", 12).filter((h) => h !== "Reb" && h !== "Credits");
    expect(v.headers().map(text)).toEqual(shown);
    expect(JSON.parse(localStorage.getItem(HIDDEN_KEY)!)).toEqual(["cr", "reb"]);
    expect(localStorage.getItem(orderKey(false))).not.toBeNull();
    v.unmount();
    const again = renderTable();
    expect(again.headers().map(text)).toEqual(shown);
  });

  it("merges a saved choice with today's columns: columns new to the site shown, gone and repeated ones dropped", () => {
    expect(mergeHidden(["reb", "gone", "cr", "reb", 3])).toEqual(["cr", "reb"]);
    expect(mergeHidden(["name"])).toEqual([]);
    for (const junk of [null, "x", { cr: true }, 3]) expect(mergeHidden(junk)).toEqual([]);
  });

  it("ignores a stored choice it cannot read", () => {
    localStorage.setItem(HIDDEN_KEY, "{not json");
    expect(renderTable().headers().map(text)).toEqual(HEADERS);
  });

  it("brings every column back in the default order with Reset columns, forgetting the saved choice and order", async () => {
    saveOrderWith("pir", 2);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(["cr", "reb"]));
    const { section, headers } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    expect(headers().map(text)).not.toContain("Credits");
    await user.click(p.button());
    await user.click(p.reset());
    expect(headers().map(text)).toEqual(HEADERS);
    expect(p.boxes().every((b) => b.checked)).toBe(true);
    expect(localStorage.getItem(HIDDEN_KEY)).toBeNull();
    expect(localStorage.getItem(orderKey(false))).toBeNull();
  });

  it("forgets the saved choice once every column is ticked again", async () => {
    const { section } = renderTable();
    const p = columnPicker(section);
    const user = userEvent.setup();
    await user.click(p.button());
    await user.click(p.box("Reb"));
    expect(localStorage.getItem(HIDDEN_KEY)).not.toBeNull();
    await user.click(p.box("Reb"));
    expect(localStorage.getItem(HIDDEN_KEY)).toBeNull();
  });

  it("is in the normal view only, with no Reset column order beside it; the Fantasy analysis view keeps all its columns", async () => {
    saveOrderWith("pir", 2);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(["cr"]));
    const { section, headers } = renderTable();
    const user = userEvent.setup();
    const head = section().querySelector(".players-head") as HTMLElement;
    expect(within(head).queryByRole("button", { name: "Reset column order" })).toBeNull();
    expect(head.querySelector(".colpick")!.previousElementSibling).toHaveClass("dvp-btn");
    await user.click(within(section()).getByRole("button", { name: /^Fantasy analysis$/ }));
    expect(within(section()).queryByRole("button", { name: "Columns" })).toBeNull();
    expect(headers().map((h) => h.dataset.col)).toEqual(defaultOrder(true));
  });

  it("ignores and removes the old picker's saved choice", () => {
    localStorage.setItem(OLD_COLUMNS_KEY, JSON.stringify(["pir"]));
    const { headers } = renderTable();
    expect(headers().map(text)).toEqual(HEADERS);
    expect(localStorage.getItem(OLD_COLUMNS_KEY)).toBeNull();
  });
});

/**
 * Lays the header row out in a 600px box at the window's left: Player pinned at 0 to 100, then
 * each shown header 100px wide, moved left by the box's scroll.
 */
function layOutHeaders() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.classList.contains("players-scroll")) return DOMRect.fromRect({ x: 0, width: 600, height: 500 });
    if (this instanceof HTMLTableCellElement && this.closest("thead")) {
      const cells = [...this.parentElement!.children].filter((c) => !(c as HTMLElement).hidden);
      const i = cells.indexOf(this);
      const scroll = this.closest<HTMLElement>(".players-scroll")!.scrollLeft;
      return DOMRect.fromRect({ x: i === 0 ? 0 : i * 100 - scroll, width: 100, height: 40 });
    }
    return DOMRect.fromRect();
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("players-scroll") ? 600 : 0;
  });
}

/** Presses the mouse on `on` at x 300, moves through each x in turn and releases at the last. */
function dragHeader(on: Element, ...xs: number[]) {
  fireEvent.pointerDown(on, { pointerType: "mouse", button: 0, buttons: 1, clientX: 300, clientY: 20 });
  for (const x of xs) fireEvent.pointerMove(on, { pointerType: "mouse", buttons: 1, clientX: x, clientY: 22 });
  fireEvent.pointerUp(on, { pointerType: "mouse", clientX: xs.at(-1) ?? 300, clientY: 22 });
}

/** HEADERS with `label` taken out and put back at `at`. */
function moved(label: string, at: number) {
  const rest = HEADERS.filter((h) => h !== label);
  return [...rest.slice(0, at), label, ...rest.slice(at)];
}

function setUpOrder() {
  layOutHeaders();
  const v = renderTable();
  const box = v.table().parentElement as HTMLElement;
  const sorted = () => v.headers().find((h) => h.hasAttribute("aria-sort"))!;
  const dropMark = () => v.headers().filter((h) => h.dataset.drop).map((h) => `${h.dataset.drop} ${text(h)}`);
  const reset = () => within(v.section()).queryByRole("button", { name: "Reset column order" });
  const analysisButton = () => within(v.section()).getByRole("button", { name: /^Fantasy analysis$/ });
  return { ...v, box, sorted, dropMark, reset, analysisButton };
}

describe("reordering columns by dragging a header with the mouse", () => {
  afterEach(() => vi.restoreAllMocks());

  it("moves the column where it is dropped, its cells with it, showing where it will land while dragging", () => {
    const { header, headers, column, box, dropMark } = setUpOrder();
    const [pirCells, clubCells] = [column("PIR"), column("Club")];
    const pir = header("PIR");
    fireEvent.pointerDown(pir, { pointerType: "mouse", button: 0, buttons: 1, clientX: 300, clientY: 20 });
    fireEvent.pointerMove(pir, { pointerType: "mouse", buttons: 1, clientX: 240, clientY: 22 });
    expect(box).toHaveClass("col-dragging");
    expect(pir).toHaveAttribute("data-moving");
    // Club spans 200 to 300: left of its middle, PIR lands before it.
    expect(dropMark()).toEqual(["before Club"]);
    // Right of Pos's middle (150) is still before Club.
    fireEvent.pointerMove(pir, { pointerType: "mouse", buttons: 1, clientX: 160, clientY: 22 });
    expect(dropMark()).toEqual(["before Club"]);
    fireEvent.pointerUp(pir, { pointerType: "mouse", clientX: 160, clientY: 22 });
    expect(headers().map(text)).toEqual(moved("PIR", 2));
    expect(column("PIR")).toEqual(pirCells);
    expect(column("Club")).toEqual(clubCells);
    expect(dropMark()).toEqual([]);
    expect(box).not.toHaveClass("col-dragging");
    expect(pir).not.toHaveAttribute("data-moving");
    expect(box.scrollLeft).toBe(0);
  });

  it("never drops before the Player column", () => {
    const { header, headers, dropMark } = setUpOrder();
    const pir = header("PIR");
    fireEvent.pointerDown(pir, { pointerType: "mouse", button: 0, buttons: 1, clientX: 300, clientY: 20 });
    fireEvent.pointerMove(pir, { pointerType: "mouse", buttons: 1, clientX: 145, clientY: 22 });
    expect(dropMark()).toEqual(["before Pos"]);
    fireEvent.pointerUp(pir, { pointerType: "mouse", clientX: 145, clientY: 22 });
    expect(headers().map(text)).toEqual(moved("PIR", 1));
    expect(text(headers()[0])).toBe("Player");
  });

  it("drops after the last column when released past its middle", () => {
    const { header, headers, box, dropMark } = setUpOrder();
    // The 35th column starts at 3400; scrolled by 2900 it spans 500 to 600.
    box.scrollLeft = 2900;
    const credits = header("Credits");
    fireEvent.pointerDown(credits, { pointerType: "mouse", button: 0, buttons: 1, clientX: 300, clientY: 20 });
    fireEvent.pointerMove(credits, { pointerType: "mouse", buttons: 1, clientX: 552, clientY: 22 });
    expect(dropMark()).toEqual(["after Starts"]);
    fireEvent.pointerUp(credits, { pointerType: "mouse", clientX: 552, clientY: 22 });
    expect(headers().map(text)).toEqual(moved("Credits", HEADERS.length - 1));
  });

  it("sorts on a press that moves under 5px, and never sorts after a header drag", () => {
    const { header, sorted } = setUpOrder();
    dragHeader(header("PIR"), 303);
    fireEvent.click(header("PIR"));
    expect(text(sorted())).toBe("PIR");
    dragHeader(header("Reb"), 250);
    fireEvent.click(header("Reb"));
    expect(text(sorted())).toBe("PIR");
    // Only the click the release makes is dropped.
    fireEvent.click(header("Reb"));
    expect(text(sorted())).toBe("Reb");
  });

  it("never moves the Player column: a drag on its header does nothing, not even sort or scroll", () => {
    const { header, headers, box, sorted, dropMark } = setUpOrder();
    box.scrollLeft = 200;
    const player = header("Player");
    fireEvent.pointerDown(player, { pointerType: "mouse", button: 0, buttons: 1, clientX: 50, clientY: 20 });
    fireEvent.pointerMove(player, { pointerType: "mouse", buttons: 1, clientX: 350, clientY: 22 });
    expect(dropMark()).toEqual([]);
    expect(box).not.toHaveClass("col-dragging");
    fireEvent.pointerUp(player, { pointerType: "mouse", clientX: 350, clientY: 22 });
    fireEvent.click(player);
    expect(headers().map(text)).toEqual(HEADERS);
    expect(text(sorted())).toBe("Fantasy pts");
    expect(box.scrollLeft).toBe(200);
    expect(player).not.toHaveAttribute("data-move");
    expect(header("Pos")).toHaveAttribute("data-move");
  });

  it("scrolls the box while the dragged header is held near its right or left edge", async () => {
    const { header, box } = setUpOrder();
    box.scrollLeft = 1000;
    const pir = header("PIR");
    fireEvent.pointerDown(pir, { pointerType: "mouse", button: 0, buttons: 1, clientX: 300, clientY: 20 });
    fireEvent.pointerMove(pir, { pointerType: "mouse", buttons: 1, clientX: 350, clientY: 22 });
    expect(box.scrollLeft).toBe(1000);
    fireEvent.pointerMove(pir, { pointerType: "mouse", buttons: 1, clientX: 590, clientY: 22 });
    const right = box.scrollLeft;
    expect(right).toBeGreaterThan(1000);
    await act(() => new Promise((r) => setTimeout(r, 80)));
    expect(box.scrollLeft).toBeGreaterThan(right);
    // Just right of the pinned Player column is the left edge.
    fireEvent.pointerMove(pir, { pointerType: "mouse", buttons: 1, clientX: 115, clientY: 22 });
    const left = box.scrollLeft;
    await act(() => new Promise((r) => setTimeout(r, 80)));
    expect(box.scrollLeft).toBeLessThan(left);
    fireEvent.pointerUp(pir, { pointerType: "mouse", clientX: 115, clientY: 22 });
    const done = box.scrollLeft;
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(box.scrollLeft).toBe(done);
  });

  it("opens no header's hover text while a header is being dragged over it", async () => {
    const { header } = setUpOrder();
    const label = header("Reb").querySelector<HTMLElement>(".hint")!;
    const tip = () => document.getElementById(label.getAttribute("aria-describedby")!)!;
    const pir = header("PIR");
    fireEvent.pointerDown(pir, { pointerType: "mouse", button: 0, buttons: 1, clientX: 300, clientY: 20 });
    fireEvent.pointerMove(pir, { pointerType: "mouse", buttons: 1, clientX: 250, clientY: 22 });
    fireEvent.pointerEnter(label, { pointerType: "mouse" });
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(tip()).toHaveAttribute("hidden");
    fireEvent.pointerUp(pir, { pointerType: "mouse", clientX: 250, clientY: 22 });
    // Once the drag is over, resting on a header opens its hover text again.
    fireEvent.pointerLeave(label, { pointerType: "mouse" });
    fireEvent.pointerEnter(label, { pointerType: "mouse" });
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(tip()).not.toHaveAttribute("hidden");
  });

  it("opens no hover text when a drag starts while its timer runs", async () => {
    const { header } = setUpOrder();
    const label = header("PIR").querySelector<HTMLElement>(".hint")!;
    const tip = () => document.getElementById(label.getAttribute("aria-describedby")!)!;
    fireEvent.pointerEnter(label, { pointerType: "mouse" });
    fireEvent.pointerDown(label, { pointerType: "mouse", button: 0, buttons: 1, clientX: 300, clientY: 20 });
    fireEvent.pointerMove(label, { pointerType: "mouse", buttons: 1, clientX: 250, clientY: 22 });
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(tip()).toHaveAttribute("hidden");
    fireEvent.pointerUp(label, { pointerType: "mouse", clientX: 250, clientY: 22 });
  });

  it("cancels the drag, dropping nothing, when the window loses focus", () => {
    const { header, headers, dropMark } = setUpOrder();
    const pir = header("PIR");
    fireEvent.pointerDown(pir, { pointerType: "mouse", button: 0, buttons: 1, clientX: 300, clientY: 20 });
    fireEvent.pointerMove(pir, { pointerType: "mouse", buttons: 1, clientX: 160, clientY: 22 });
    fireEvent.blur(window);
    expect(dropMark()).toEqual([]);
    fireEvent.pointerUp(pir, { pointerType: "mouse", clientX: 160, clientY: 22 });
    expect(headers().map(text)).toEqual(HEADERS);
  });

  it("leaves a touch on a header to the browser: no reorder, and a tap still sorts", () => {
    const { header, headers, sorted, dropMark } = setUpOrder();
    const pir = header("PIR");
    fireEvent.pointerDown(pir, { pointerType: "touch", button: 0, clientX: 300, clientY: 20 });
    fireEvent.pointerMove(pir, { pointerType: "touch", clientX: 160, clientY: 22 });
    expect(dropMark()).toEqual([]);
    fireEvent.pointerUp(pir, { pointerType: "touch", clientX: 160, clientY: 22 });
    expect(headers().map(text)).toEqual(HEADERS);
    fireEvent.click(pir);
    expect(text(sorted())).toBe("PIR");
  });
});

describe("the remembered column order", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is saved in the browser and kept after a reload", () => {
    const v = setUpOrder();
    dragHeader(v.header("PIR"), 160);
    expect(JSON.parse(localStorage.getItem(orderKey(false))!)[2]).toBe("pir");
    v.unmount();
    const again = renderTable();
    expect(again.headers().map(text)).toEqual(moved("PIR", 2));
  });

  it("is kept separately for the normal view and the Fantasy analysis view", async () => {
    const v = setUpOrder();
    const user = userEvent.setup();
    dragHeader(v.header("PIR"), 160);
    await user.click(v.analysisButton());
    const analysisHeaders = defaultOrder(true);
    expect(v.headers().map((h) => h.dataset.col)).toEqual(analysisHeaders);
    dragHeader(v.header("Δ L3"), 160);
    expect(v.headers().map((h) => h.dataset.col)).toEqual(["name", "pos", "dl3", ...analysisHeaders.slice(2).filter((k) => k !== "dl3")]);
    expect(JSON.parse(localStorage.getItem(orderKey(true))!)[2]).toBe("dl3");
    await user.click(v.analysisButton());
    expect(v.headers().map(text)).toEqual(moved("PIR", 2));
  });

  it("puts columns new to the site at their default place and drops ones that no longer exist", () => {
    // Saved before Starts and vs season existed, with columns the site has since dropped.
    const saved = ["name", "pir", "gone", "f5", ...defaultOrder(false).slice(1).filter((k) => k !== "pir" && k !== "sts" && k !== "vs"), "minl3"];
    localStorage.setItem(orderKey(false), JSON.stringify(saved));
    const { headers } = renderTable();
    expect(headers().map(text)).toEqual(moved("PIR", 1));
  });

  it("merges a saved order with the defaults: Player first, unknown and repeated keys out, missing keys after their default neighbour", () => {
    const defaults = ["name", "a", "b", "c", "d"];
    expect(mergeOrder(["c", "zzz", "a"], defaults)).toEqual(["name", "c", "d", "a", "b"]);
    expect(mergeOrder(["b", "name", "b", "a"], defaults)).toEqual(["name", "b", "c", "d", "a"]);
    expect(mergeOrder(["d"], defaults)).toEqual(["name", "a", "b", "c", "d"]);
    expect(mergeOrder("{not a list", defaults)).toEqual(defaults);
    expect(mergeOrder(null, defaults)).toEqual(defaults);
    expect(mergeOrder([1, "c"], defaults)).toEqual(["name", "a", "b", "c", "d"]);
  });

  it("ignores a stored order it cannot read", () => {
    localStorage.setItem(orderKey(false), "{not json");
    const { headers } = renderTable();
    expect(headers().map(text)).toEqual(HEADERS);
  });

  it("offers Reset column order in the Fantasy analysis view only while its order differs from the default, where the Columns button sits", async () => {
    const v = setUpOrder();
    const user = userEvent.setup();
    await user.click(v.analysisButton());
    expect(v.reset()).toBeNull();
    dragHeader(v.header("Δ L3"), 160);
    expect(v.reset()).toHaveClass("linkbtn");
    expect(v.reset()!.previousElementSibling).toHaveClass("dvp-btn");
    // The normal view has the Columns button there instead, and its order resets from the picker.
    await user.click(v.analysisButton());
    expect(v.reset()).toBeNull();
    dragHeader(v.header("PIR"), 160);
    expect(v.reset()).toBeNull();
    await user.click(v.analysisButton());
    v.reset()!.focus();
    await user.keyboard("{Enter}");
    expect(v.headers().map((h) => h.dataset.col)).toEqual(defaultOrder(true));
    // The button is gone; the keyboard focus moves to the table's box instead of the page.
    expect(document.activeElement).toBe(v.box);
    expect(localStorage.getItem(orderKey(true))).toBeNull();
    expect(v.reset()).toBeNull();
    // The normal view's order is its own.
    await user.click(v.analysisButton());
    expect(v.headers().map(text)).toEqual(moved("PIR", 2));
  });

  it("forgets the saved order when a column is moved back to its default place", () => {
    const v = setUpOrder();
    dragHeader(v.header("PIR"), 160);
    // PIR now sits third; eleven places right puts it back after GP.
    fireEvent.keyDown(v.header("PIR").querySelector(".hint")!, { key: "ArrowRight", altKey: true });
    expect(v.headers().map(text)).toEqual(moved("PIR", 3));
    for (let i = 3; i < 13; i++) fireEvent.keyDown(v.header("PIR").querySelector(".hint")!, { key: "ArrowRight", altKey: true });
    expect(v.headers().map(text)).toEqual(HEADERS);
    expect(localStorage.getItem(orderKey(false))).toBeNull();
  });
});

describe("moving a column from the keyboard", () => {
  it("moves a focused header one place with Alt+← or Alt+→, keeping the focus on it", () => {
    const { header, headers } = renderTable();
    const label = header("PIR").querySelector<HTMLElement>(".hint")!;
    label.focus();
    fireEvent.keyDown(label, { key: "ArrowLeft", altKey: true });
    expect(headers().map(text)).toEqual(moved("PIR", 12));
    expect(document.activeElement).toBe(label);
    fireEvent.keyDown(label, { key: "ArrowRight", altKey: true });
    fireEvent.keyDown(label, { key: "ArrowRight", altKey: true });
    expect(headers().map(text)).toEqual(moved("PIR", 14));
    expect(document.activeElement).toBe(label);
    expect(JSON.parse(localStorage.getItem(orderKey(false))!)[14]).toBe("pir");
  });

  it("does nothing without Alt, past either end, or on the Player column", () => {
    const { header, headers } = renderTable();
    const pos = header("Pos").querySelector(".hint")!;
    fireEvent.keyDown(pos, { key: "ArrowRight" });
    fireEvent.keyDown(pos, { key: "ArrowLeft", altKey: true });
    fireEvent.keyDown(header("Starts").querySelector(".hint")!, { key: "ArrowRight", altKey: true });
    fireEvent.keyDown(header("Player"), { key: "ArrowRight", altKey: true });
    expect(headers().map(text)).toEqual(HEADERS);
  });

  it("lets the Club header, which has no hover text, take the focus and move", () => {
    const { header, headers } = renderTable();
    const club = header("Club");
    expect(club).toHaveAttribute("tabindex", "0");
    expect(header("Player")).not.toHaveAttribute("tabindex");
    expect(header("Pos")).not.toHaveAttribute("tabindex");
    club.focus();
    fireEvent.keyDown(club, { key: "ArrowRight", altKey: true });
    expect(headers().map(text)).toEqual(moved("Club", 3));
    expect(document.activeElement).toBe(club);
  });

  it("steps over hidden columns, never past the last shown one", () => {
    // Only the fifteen leading columns and Starts ticked.
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(PICKABLE_KEYS.filter((k) => !LEADING_COLUMNS.includes(k) && k !== "sts")));
    const DEFAULT_HEADERS = HEADERS.slice(0, 15);
    const { header, headers } = renderTable();
    const step = (label: string, key: string) => fireEvent.keyDown(header(label).querySelector(".hint")!, { key, altKey: true });
    expect(headers().map(text)).toEqual([...DEFAULT_HEADERS, "Starts"]);
    step("Points", "ArrowRight");
    expect(headers().map(text)).toEqual([...DEFAULT_HEADERS.slice(0, 14), "Starts", "Points"]);
    step("Points", "ArrowRight");
    expect(headers().map(text)).toEqual([...DEFAULT_HEADERS.slice(0, 14), "Starts", "Points"]);
    step("Starts", "ArrowLeft");
    expect(headers().map(text)).toEqual([...DEFAULT_HEADERS.slice(0, 13), "Starts", "PIR", "Points"]);
  });

  it("tells assistive technology which keys move a header", () => {
    const { header } = renderTable();
    expect(header("PIR")).toHaveAttribute("aria-keyshortcuts", "Alt+ArrowLeft Alt+ArrowRight");
    expect(header("Player")).not.toHaveAttribute("aria-keyshortcuts");
  });
});

describe("the reorder look", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");

  it("marks the drop place with an accent line and dims the header being moved", () => {
    expect(css).toContain('#players-table th[data-drop="before"]{box-shadow:inset 3px 0 0 var(--accent),inset 0 -1px 0 var(--line2)}');
    expect(css).toContain('#players-table th[data-drop="after"]{box-shadow:inset -3px 0 0 var(--accent),inset 0 -1px 0 var(--line2)}');
    expect(css).toContain("#players-table th[data-moving]{opacity:.55}");
    expect(css).toContain(".players-scroll.col-dragging,.players-scroll.col-dragging *{cursor:grabbing}");
  });

  it("hangs the Columns menu under its button, above the table, never wider than the window", () => {
    expect(css).toContain(".colpick{position:relative}");
    expect(css).toContain(".colpick-list{position:absolute;top:calc(100% + 6px);left:0;z-index:20;width:min(440px,calc(100vw - 32px));");
  });
});

describe("the dashboard", () => {
  it("builds the section from the site data with one row per player", () => {
    const html = renderToStaticMarkup(<AllPlayers />);
    const doc = new DOMParser().parseFromString(`<main>${html}</main>`, "text/html");
    expect(doc.querySelector("#all-players h2")?.textContent).toBe("All players");
    // Both views' columns: 36 in the normal view (vs season, hidden on Season, among them) and 11
    // more in the fantasy analysis view (Next 5 is hidden with the predictions).
    expect(doc.querySelectorAll("#players-table thead th")).toHaveLength(47);
    expect(doc.querySelectorAll("#players-table tbody tr")).toHaveLength(sampleRows.length);
  });
});
