import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import AllPlayers from "@/components/AllPlayers";
import AllPlayersTable from "@/components/AllPlayersTable";
import FoldPage from "@/components/FoldPage";
import { allPlayersProps, type AllPlayersProps } from "@/lib/all-players";
import type { AllPlayersRow, SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData, text } from "./standings-helpers";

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
  window.history.replaceState(null, "", "/");
});

const HEADERS = [
  "Player", "Pos", "Club", "Credits", "Pts", "Last 3", "Last 5", "Pts/cr", "Own %", "GP", "Min", "PIR", "Points",
  "Reb", "OReb", "DReb", "Ast", "Stl", "Blk", "TO", "PF", "FD", "PPS", "2PM", "2PA", "2P%", "3PM", "3PA", "3P%",
  "FTM", "FTA", "FT%", "TS%", "eFG%",
];
const PHONE_LEAD = ["Player", "Cr", "Pts", "Last 5", "Pts/cr", "Last 3", "Pos", "Club"];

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

  it("says how many players it lists beside the heading", () => {
    const { section } = renderTable();
    expect(text(section().querySelector(".rowbar .cs")!)).toBe(
      `${sampleRows.length} players · per-game averages · fantasy points = PIR +10% in a win · click a column to sort`,
    );
  });

  it("has the 34 column headers in order, each but Player and Club with its hover text", () => {
    const { headers, header } = renderTable();
    expect(headers().map(text)).toEqual(HEADERS);
    for (const h of headers()) {
      if (["Player", "Club"].includes(text(h))) expect(h).not.toHaveAttribute("title");
      else expect(h.getAttribute("title")).toBeTruthy();
    }
    expect(header("Pts")).toHaveAttribute("title", "Fantasy points per game");
    expect(header("Credits")).toHaveAttribute("title", "Price in the fantasy game");
    expect(header("PF")).toHaveAttribute("title", "Fouls committed per game");
    expect(header("eFG%")).toHaveAttribute("title", "Effective field-goal percentage");
  });

  it("has one row per player of all-players.json, in the file's order, with Pts marked as sorted", () => {
    const { rows, names, header, headers } = renderTable();
    expect(rows()).toHaveLength(sampleRows.length);
    expect(names()).toEqual(sampleNames);
    expect(header("Pts")).toHaveAttribute("aria-sort", "descending");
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

  it("rounds every number for display only, Pts emphasised and PIR in bold", () => {
    const code = sampleRows[0].code;
    const exact: Partial<AllPlayersRow> = {
      position: "F", credits: 20.1, ownership_pct: 52.44, games: 14, fantasy_points: 25.735714, last3: 28.96666,
      last5: 28.7, points_per_credit: 1.2803837, minutes: 27.890476, pir: 23.857142, points: 20.214285,
      rebounds: 6.142857, off_rebounds: 1.357142, def_rebounds: 4.785714, assists: 1.142857, steals: 0.714285,
      blocks: 0.142857, turnovers: 1.0, fouls: 0.857142, fouls_drawn: 3.285714, points_per_shot: 1.327586,
      two_made: 5.357142, two_attempted: 7.5, two_pct: 71.428571, three_made: 1.928571, three_attempted: 4.928571,
      three_pct: 39.130434, ft_made: 3.714285, ft_attempted: 4.357142, ft_pct: 85.245901, true_shooting_pct: 70.54,
      effective_fg_pct: 66.37,
    };
    const { rows } = renderTable(props((d) => Object.assign(rowOf(d, code), exact)));
    const cells = shownCells(rows()[0]).map(text);
    expect(cells.slice(1)).toEqual([
      "F", sample.clubs.find((c) => c.code === sampleRows[0].club)!.fantasy_code, "20.1", "25.7", "29.0", "28.7", "1.28",
      "52.4", "14", "27.9", "23.9", "20.2", "6.1", "1.4", "4.8", "1.1", "0.7", "0.1", "1.0", "0.9", "3.3", "1.33", "5.4",
      "7.5", "71.4", "1.9", "4.9", "39.1", "3.7", "4.4", "85.2", "70.5", "66.4",
    ]);
    expect(shownCells(rows()[0])[4]).toHaveClass("hi");
    expect(shownCells(rows()[0])[11].querySelector("b")).toHaveTextContent(/^23\.9$/);
  });

  it("shows a dash for missing credits, ownership, ratio and position, and 0.0 where nothing was tried", () => {
    const [a, b] = [sampleRows[0].code, sampleRows[1].code];
    const { rows, column } = renderTable(
      props((d) => {
        Object.assign(rowOf(d, a), { fantasy_id: null, credits: null, ownership_pct: null, points_per_credit: null, position: null });
        Object.assign(rowOf(d, b), { credits: 0, points_per_credit: null, three_attempted: 0, three_pct: 0, points_per_shot: 0 });
      }),
    );
    expect([column("Pos")[0], column("Credits")[0], column("Own %")[0], column("Pts/cr")[0]]).toEqual(["–", "–", "–", "–"]);
    expect([column("Credits")[1], column("Pts/cr")[1], column("3P%")[1], column("PPS")[1]]).toEqual(["0.0", "–", "0.0", "0.00"]);
    expect(rows()).toHaveLength(sampleRows.length);
  });
});

describe("the status pill and the day tag", () => {
  const [out, doubtful, none] = [sampleRows[0].code, sampleRows[1].code, sampleRows[2].code];
  const WINTER = "2026-12-03T17:30:00Z"; // Thu 18:30 CET, Fri 02:30 in Tokyo
  const tagged = (d: SiteData) => {
    Object.assign(rowOf(d, out), { status: "out", next_tipoff: WINTER });
    Object.assign(rowOf(d, doubtful), { status: "doubtful", next_tipoff: null });
    Object.assign(rowOf(d, none), { status: null, next_tipoff: WINTER });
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
    expect(tags.slice(-2)).toEqual(["pill st-out", "tag tag-day"]);
  });

  it("shows the weekday in Central European time in the built page", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <AllPlayersTable {...props(tagged)} />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const day = (i: number) => doc.querySelectorAll("tbody tr")[i].querySelector(".tag-day")?.textContent ?? null;
    expect([day(0), day(1), day(2)]).toEqual(["Thu", null, "Thu"]);
  });

  it("shows the weekday in the visitor's own time zone once the page has loaded", () => {
    const { rows } = renderTable(props(tagged));
    const day = (i: number) => rows()[i].querySelector(".tag-day")?.textContent ?? null;
    expect([day(0), day(1), day(2)]).toEqual(["Fri", null, "Fri"]);
  });
});

describe("the consistency tag and the small-sample marker", () => {
  const [safe, bal, boom] = [sampleRows[0].code, sampleRows[1].code, sampleRows[2].code];
  const tagged = (d: SiteData) => {
    Object.assign(rowOf(d, safe), { consistency: "safe", small_sample: true, status: "out", next_tipoff: "2026-12-03T17:30:00Z" });
    Object.assign(rowOf(d, bal), { consistency: "bal", small_sample: false, status: null, next_tipoff: null });
    Object.assign(rowOf(d, boom), { consistency: "boom", small_sample: true, status: null, next_tipoff: null });
  };
  /** The class and text of everything after the name, in order. */
  const after = (row: HTMLTableRowElement) => {
    const parts = [...row.cells[0].querySelector(".who")!.children];
    return parts.slice(parts.findIndex((el) => el.tagName === "A") + 1).map((el) => [el.className, el.textContent]);
  };

  it("shows the tag in its colour after the name, then Small sample when it applies, then the pill and the day", () => {
    const { rows } = renderTable(props(tagged));
    expect(after(rows()[0])).toEqual([
      ["tag tag-safe", "SAFE"],
      ["tag-small", "Small sample"],
      ["pill st-out", "Out"],
      ["tag tag-day", "Fri"], // the visitor's own time zone, Tokyo
    ]);
    expect(after(rows()[1])).toEqual([["tag tag-bal", "BAL"]]);
    expect(after(rows()[2])).toEqual([
      ["tag tag-boom", "BOOM"],
      ["tag-small", "Small sample"],
    ]);
  });

  it("puts a tag on every row of the sample, and Small sample exactly on the rows that carry it", () => {
    const { rows } = renderTable();
    const shown = rows().map((r) => [r.querySelector(".tag:not(.tag-day)")?.textContent, r.querySelector(".tag-small") !== null]);
    expect(shown).toEqual(sampleRows.map((r) => [r.consistency.toUpperCase(), r.small_sample]));
  });

  it("reads <8 GP for Small sample on a phone", () => {
    const { rows } = renderTable(props(tagged), 390);
    expect(after(rows()[2])).toEqual([
      ["tag tag-boom", "BOOM"],
      ["tag-small", "<8 GP"],
    ]);
  });

  it("keeps the tag and the marker in the built page", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <AllPlayersTable {...props(tagged)} />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const first = doc.querySelector("tbody tr")!;
    expect(first.querySelector(".tag-safe")?.textContent).toBe("SAFE");
    expect(first.querySelector(".tag-small")?.textContent).toBe("Small sample");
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
    expect(header("Pts")).not.toHaveAttribute("aria-sort");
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

describe("arriving with ?sort= in the address", () => {
  const cases: [string, string][] = [
    ["pir", "PIR"], ["pts", "Points"], ["reb", "Reb"], ["oreb", "OReb"], ["dreb", "DReb"], ["ast", "Ast"],
    ["stl", "Stl"], ["blk", "Blk"], ["min", "Min"], ["fpt", "Pts"],
  ];

  it.each(cases)("sort=%s sorts by %s high to low and marks it", (key, label) => {
    window.history.replaceState(null, "", `/?sort=${key}`);
    const { header, headers, rows, table } = renderTable();
    expect(header(label)).toHaveAttribute("aria-sort", "descending");
    expect(headers().filter((h) => h.hasAttribute("aria-sort"))).toHaveLength(1);
    const field = ({ pir: "pir", pts: "points", reb: "rebounds", oreb: "off_rebounds", dreb: "def_rebounds", ast: "assists",
      stl: "steals", blk: "blocks", min: "minutes", fpt: "fantasy_points" } as const)[key as "pir"];
    const byName = new Map(sampleRows.map((r) => [nameOf(sample, r.code), r[field]]));
    const values = rows().map((r) => byName.get(r.querySelector("a")!.textContent!)!);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    expect(table()).toBeTruthy();
  });

  it.each(["", "?sort=", "?sort=xyz", "?sort=PIR", "?order=pir"])("%s keeps the first-load order", (search) => {
    window.history.replaceState(null, "", `/${search}`);
    const { header, names } = renderTable();
    expect(header("Pts")).toHaveAttribute("aria-sort", "descending");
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
    expect([...doc.querySelectorAll("tbody tr a")].map((a) => a.textContent)).toEqual(sampleNames);
    expect(doc.querySelector('th[aria-sort="descending"]')?.textContent).toBe("Pts");
  });
});

describe("the table on a phone", () => {
  it("puts the leading columns in phone order, labels Credits Cr, and keeps the rest in the normal order", () => {
    const { headers } = renderTable(props(), 390);
    const labels = headers().map(text);
    expect(labels.slice(0, 8)).toEqual(PHONE_LEAD);
    expect(labels.slice(8)).toEqual(HEADERS.filter((h) => !["Player", "Pos", "Club", "Credits", "Pts", "Last 3", "Last 5", "Pts/cr"].includes(h)));
  });

  it("puts each row's cells in the same order as the headers", () => {
    const { rows, headers } = renderTable(props(), 390);
    const first = sampleRows[0];
    expect(text(rows()[0].cells[1])).toBe(first.credits!.toFixed(1));
    expect(text(rows()[0].cells[6])).toBe(first.position ?? "–");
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

  it("marks unsorted headers with ↕ on a desktop and not on a phone", () => {
    const { table } = renderTable();
    expect(table()).not.toHaveAttribute("data-nosort");
    expect(css).toContain('table.dt:not([data-nosort]) thead tr:last-child th:not([aria-sort]):not(:empty)::after{content:" \\2195"');
    expect(css).toMatch(/@media \(max-width:720px\)\{[^@]*#players-table th:not\(\[aria-sort\]\)::after\{content:""\}/);
  });
});

describe("the dashboard", () => {
  it("builds the section from the site data with one row per player", () => {
    const html = renderToStaticMarkup(<AllPlayers />);
    const doc = new DOMParser().parseFromString(`<main>${html}</main>`, "text/html");
    expect(doc.querySelector("#all-players h2")?.textContent).toBe("All players");
    // Both views' columns: 34 in the normal view and 8 more in the fantasy analysis view (Next 5 is
    // hidden with the predictions).
    expect(doc.querySelectorAll("#players-table thead th")).toHaveLength(42);
    expect(doc.querySelectorAll("#players-table tbody tr")).toHaveLength(sampleRows.length);
  });
});
