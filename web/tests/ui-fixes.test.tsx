import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import AllPlayersTable from "@/components/AllPlayersTable";
import FoldPage from "@/components/FoldPage";
import RoundPreview from "@/components/RoundPreview";
import SeasonStatus from "@/components/SeasonStatus";
import { COLUMNS_KEY, DEFAULT_COLUMNS, allPlayersProps, type AllPlayersProps } from "@/lib/all-players";
import { injuryCardProps } from "@/lib/injury-card";
import type { InjuryStatus, SiteData } from "@/lib/site-data";
import { valueBoardProps } from "@/lib/value-board";
import { clubProps, renderClub, text } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

// Weekdays are read in the visitor's zone; fix it so "Fri" in a test means Friday in Central Europe.
const before = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Europe/Madrid";
});
afterAll(() => {
  process.env.TZ = before;
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const image = (file: string | null) => (file === null ? null : `/${file}`);
const css = readFileSync(path.resolve("app", "site.css"), "utf8");

/** Gives `code` the injury status `status`, adding an injuries.json entry when he has none. */
function setStatus(d: SiteData, code: string, status: InjuryStatus) {
  const entry = d.injuries.entries.find((e) => e.player_code === code);
  if (entry) {
    entry.status = status;
    return;
  }
  const club = d.players.find((p) => p.code === code)!.club;
  d.injuries.entries.push({ player_code: code, club, status, note: "Test note.", rounds: [15], source: { name: "Test", url: null, kind: "report" } });
}

/** Clears every injury so a test sets only the ones it means. */
const noInjuries = (d: SiteData) => {
  d.injuries.entries = [];
};

describe("the Value board never recommends a player who is Out", () => {
  it("leaves Out players off the board and its phone summary, keeping everyone else in order", () => {
    const sample = sampleData(noInjuries);
    const codes = sample.valueBoard.rows.map((r) => r.player_code);
    const [first, , third] = codes;
    const data = sampleData((d) => {
      noInjuries(d);
      setStatus(d, first, "out");
      setStatus(d, third, "doubtful");
    });
    const props = valueBoardProps(data, image);
    const names = new Map(data.players.map((p) => [p.code, p]));
    expect(props.season.rows.map((r) => r.name)).toEqual(codes.filter((c) => c !== first).map((c) => names.get(c)!.name));
    expect(props.season.summary.startsWith(names.get(codes[1])!.surname)).toBe(true);
  });
});

/** The table from the sample data, with `edit` applied first. */
function tableProps(edit?: (d: SiteData) => void): AllPlayersProps {
  return allPlayersProps(sampleData(edit), image);
}

function renderTable(p: AllPlayersProps, width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <AllPlayersTable {...p} />
    </FoldPage>,
  );
  const section = () => view.container.querySelector("#all-players") as HTMLElement;
  const table = () => section().querySelector("table") as HTMLTableElement;
  const headers = () => [...table().tHead!.rows[0].cells].filter((h) => !h.hidden).map((h) => h.textContent);
  const rowOf = (code: string) => table().querySelector(`tbody tr[data-code="${code}"]`) as HTMLTableRowElement;
  const nameCell = (code: string) => rowOf(code).cells[0];
  const cellUnder = (code: string, label: string) => {
    const cells = [...rowOf(code).cells].filter((c) => !c.hidden);
    return text(cells[headers().indexOf(label)]);
  };
  return { ...view, section, table, headers, rowOf, nameCell, cellUnder };
}

describe("the all-players table's status tags", () => {
  const sample = sampleData();
  const [a, b, c, d] = sample.allPlayers.players.map((r) => r.code);

  it("dims the row of a player who is Out and keeps him in the table", () => {
    const view = renderTable(
      tableProps((data) => {
        noInjuries(data);
        setStatus(data, a, "out");
      }),
    );
    expect(view.rowOf(a)).toHaveClass("out");
    expect(view.rowOf(b)).not.toHaveClass("out");
    expect(css).toMatch(/#players-table tbody tr\.out[^{]*\{[^}]*opacity:/);
  });

  it("shows at most one status tag after the name: Out, Doubtful or Game-time decision from the injury list, or none", () => {
    const view = renderTable(
      tableProps((data) => {
        noInjuries(data);
        setStatus(data, a, "out");
        setStatus(data, b, "doubtful");
        setStatus(data, c, "gtd");
        setStatus(data, d, "expected");
      }),
    );
    const tags = (code: string) => [...view.nameCell(code).querySelectorAll(".who > .pill")].map((el) => el.textContent);
    expect(tags(a)).toEqual(["Out"]);
    expect(tags(b)).toEqual(["Doubtful"]);
    expect(tags(c)).toEqual(["Game-time decision"]);
    expect(tags(d)).toEqual([]);
  });

  it("never shows the consistency or game-day tag in the name cell", () => {
    const view = renderTable(
      tableProps((data) => {
        noInjuries(data);
        setStatus(data, a, "out");
        const row = data.allPlayers.players[0];
        row.consistency = "safe";
        row.small_sample = false;
      }),
    );
    const cell = view.nameCell(a);
    expect(cell.querySelector(".tag, .tag-day")).toBeNull();
    expect(cell.textContent).not.toMatch(/SAFE|BAL|BOOM/);
  });

  it("puts the opponent and day of his club's next game in a Next game column", () => {
    const data = sampleData();
    const row = data.allPlayers.players.find((r) => r.next_tipoff !== null)!;
    const game = data.games
      .filter((g) => !g.played && g.date !== null && (g.home === row.club || g.away === row.club))
      .sort((x, y) => x.date!.localeCompare(y.date!))[0];
    const home = game.home === row.club;
    const opponent = data.clubs.find((club) => club.code === (home ? game.away : game.home))!.fantasy_code;
    const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "Europe/Madrid" }).format(new Date(game.date!));
    const view = renderTable(allPlayersProps(data, image));
    expect(view.cellUnder(row.code, "Next game")).toBe(`${home ? "vs" : "@"} ${opponent} · ${day}`);
  });

  it("writes a dash in Next game when his club has no game left", () => {
    const view = renderTable(
      tableProps((data) => {
        data.games = data.games.filter((g) => g.played || (g.home !== data.allPlayers.players[0].club && g.away !== data.allPlayers.players[0].club));
      }),
    );
    expect(view.cellUnder(a, "Next game")).toBe("–");
  });
});

describe("the club roster's status tag", () => {
  it("shows at most one status tag", () => {
    const base = clubProps("BAS");
    const [first, second, third] = base.roster.rows.map((r) => r.code);
    const props = clubProps("BAS", (data) => {
      noInjuries(data);
      setStatus(data, first, "out");
      setStatus(data, second, "gtd");
    });
    const view = renderClub(props);
    const card = view.section("cl-roster");
    const nameCell = (code: string) => {
      const row = props.roster.rows.find((r) => r.code === code)!;
      return [...card.querySelectorAll("tbody tr")].find((tr) => tr.querySelector("a")?.textContent === row.name)!.children[0];
    };
    const tags = (code: string) => [...nameCell(code).querySelectorAll(".who > .pill")].map((el) => el.textContent);
    expect(tags(first)).toEqual(["Out"]);
    expect(tags(second)).toEqual(["Game-time decision"]);
    expect(tags(third)).toEqual([]);
  });
});

describe("the dashboard injury card's order", () => {
  it("lists Out and Doubtful first, then the rest, each part by ownership with unknown ownership last", () => {
    const data = sampleData((d) => {
      const codes = d.allPlayers.players.slice(0, 6).map((r) => r.code);
      const own = [5, 40, null, 12, 30, 1];
      d.allPlayers.players.slice(0, 6).forEach((r, i) => (r.ownership_pct = own[i]));
      const statuses: InjuryStatus[] = ["out", "gtd", "doubtful", "unknown", "out", "expected"];
      d.injuries.entries = [];
      codes.forEach((code, i) => setStatus(d, code, statuses[i]));
      // One listed player who has no row in all-players.json, so his ownership is unknown.
      const absent = d.players.find((p) => !d.allPlayers.players.some((r) => r.code === p.code))!;
      setStatus(d, absent.code, "out");
    });
    const codes = data.allPlayers.players.slice(0, 6).map((r) => r.code);
    const absent = data.injuries.entries[6].player_code;
    const order = injuryCardProps(data, image).rows.map((r) => r.code);
    // Out/Doubtful: codes[4] 30%, codes[0] 5%, codes[2] unknown, absent unknown (file order among unknowns).
    // The rest: codes[1] 40%, codes[3] 12%, codes[5] 1%.
    expect(order).toEqual([codes[4], codes[0], codes[2], absent, codes[1], codes[3], codes[5]]);
  });
});

describe("the dashboard's fixtures", () => {
  it("lists the next round's games once: in the round preview card, not in a strip under the status bar", () => {
    const data = sampleData();
    const status = renderToStaticMarkup(<SeasonStatus />);
    expect(status).not.toContain("fxstrip");
    const preview = new DOMParser().parseFromString(renderToStaticMarkup(
        <FoldPage kind="dashboard">
          <RoundPreview />
        </FoldPage>,
      ), "text/html");
    const links = [...preview.querySelectorAll(".pvcard a.lr")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(data.status.next_round_games.map((id) => `/match/${id}/`));
  });
});

describe("the all-players table's columns", () => {
  const DEFAULT_HEADERS = ["Player", "Pos", "Club", "Credits", "Fantasy pts", "Last 3", "Last 5", "Fantasy pts/cr", "Own %", "Next game"];

  it("shows ten columns by default", () => {
    const view = renderTable(tableProps());
    expect(view.headers()).toEqual(DEFAULT_HEADERS);
    expect(DEFAULT_COLUMNS).toHaveLength(10);
  });

  it("gives fantasy points and real points different names", () => {
    const view = renderTable(tableProps());
    const all = [...view.table().tHead!.rows[0].cells].map((h) => h.textContent);
    expect(all).toContain("Fantasy pts");
    expect(all).toContain("Points");
    expect(all).not.toContain("Pts");
    expect(all).not.toContain("Pts/cr");
  });

  it("lets the visitor show any other column with the Columns button, and saves the choice in the browser", async () => {
    const user = userEvent.setup();
    const view = renderTable(tableProps());
    const button = within(view.section()).getByRole("button", { name: "Columns" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const pir = within(view.section()).getByRole("checkbox", { name: "PIR" });
    expect(pir).not.toBeChecked();
    expect(within(view.section()).queryByRole("checkbox", { name: "Fantasy pts" })).toBeNull();
    await user.click(pir);
    expect(view.headers()).toEqual([...DEFAULT_HEADERS.slice(0, 10), "PIR"].sort(byTableOrder(view)));
    expect(JSON.parse(localStorage.getItem(COLUMNS_KEY)!)).toEqual(["pir"]);
    view.unmount();

    const again = renderTable(tableProps());
    expect(again.headers()).toContain("PIR");
  });

  it("slides the Columns list left when it would run past the right edge of the window", async () => {
    vi.stubGlobal("innerWidth", 600);
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const left = Number.parseFloat(this.style.left || "0") + 482;
      return this.classList.contains("colpick-list")
        ? ({ left, right: left + 440, width: 440 } as DOMRect)
        : ({ left: 0, right: 0, width: 0 } as DOMRect);
    });
    const user = userEvent.setup();
    const view = renderTable(tableProps());
    await user.click(within(view.section()).getByRole("button", { name: "Columns" }));
    const list = view.section().querySelector<HTMLElement>(".colpick-list")!;
    expect(list.style.left).toBe("-338px");
    rect.mockRestore();
  });

  it("puts the default columns back with Reset", async () => {
    localStorage.setItem(COLUMNS_KEY, JSON.stringify(["pir", "reb"]));
    const user = userEvent.setup();
    const view = renderTable(tableProps());
    expect(view.headers()).toContain("Reb");
    await user.click(within(view.section()).getByRole("button", { name: "Columns" }));
    await user.click(within(view.section()).getByRole("button", { name: "Reset columns" }));
    expect(view.headers()).toEqual(DEFAULT_HEADERS);
    expect(JSON.parse(localStorage.getItem(COLUMNS_KEY)!)).toEqual([]);
  });

  it("ignores a stored choice it cannot read", () => {
    localStorage.setItem(COLUMNS_KEY, "{not json");
    const view = renderTable(tableProps());
    expect(view.headers()).toEqual(DEFAULT_HEADERS);
  });

  it("builds the page with the default columns only", () => {
    const html = renderToStaticMarkup(<AllPlayersTable {...tableProps()} />);
    const doc = new DOMParser().parseFromString(html, "text/html");
    const shown = [...doc.querySelectorAll("#players-table thead th")].filter((h) => !h.hasAttribute("hidden")).map((h) => h.textContent);
    expect(shown).toEqual(DEFAULT_HEADERS);
  });
});

/** Sorts header labels into the table's own left-to-right order. */
function byTableOrder(view: ReturnType<typeof renderTable>) {
  const order = [...view.table().tHead!.rows[0].cells].map((h) => h.textContent ?? "");
  return (x: string, y: string) => order.indexOf(x) - order.indexOf(y);
}

describe("the club page's upcoming games", () => {
  it("wraps a long arena name to a second row, inside a box that ends before the date", () => {
    const view = renderClub(clubProps("BAS"));
    const row = view.section("cl-upcoming").querySelector("a.lr") as HTMLElement;
    expect(row.querySelector(".who2 .mt")).not.toBeNull();
    expect(css).toMatch(/\.up \.who2\{[^}]*flex:1;min-width:0[^}]*\}/);
    expect(css).toMatch(/\n\.up \.who2 \.mt\{[^}]*white-space:normal;overflow-wrap:break-word\}/);
  });
});

describe("the header", () => {
  it("keeps the nav on the header's row on a wide screen and gives it a full row of its own on a tablet", () => {
    const desktop = css.match(/@media \(min-width:721px\)\{([\s\S]*?)\n\}/)![1];
    expect(desktop).toMatch(/\.masthead>\.navpills\{grid-row:1;grid-column:3\}/);
    const tablet = css.match(/@media \(min-width:721px\) and \(max-width:1300px\)\{\n  \.masthead([\s\S]*?)\n\}/)![1];
    expect(tablet).toMatch(/\.masthead>\.navpills\{grid-row:2;grid-column:1\/-1\}/);
  });
});

describe("the dashboard's top cards", () => {
  it("sit two by two up to 1300px, so a laptop at 1280px does not cut the Standings or Round preview card", () => {
    expect(css).toContain("@media (min-width:721px) and (max-width:1300px){.topgrid>.s3{grid-column:span 6}}");
    expect(css).toContain("@media (max-width:1300px){.topgrid .fill{flex:none;max-height:460px}}");
    expect(css).toMatch(/@media \(min-width:1301px\)\{\.topgrid\{grid-template-columns:/);
    expect(css).not.toMatch(/min-width:1101px\)\{\.topgrid/);
  });
});

describe("the pinned Player column on a tablet", () => {
  it("keeps the name beside the photo and lets the tags wrap under it, so rows stay even", () => {
    const tablet = css.match(/@media \(min-width:721px\) and \(max-width:1100px\)\{\n  #players-table td:first-child \.who,([\s\S]*?)\n\}/)![1];
    expect(tablet).toMatch(/max-width:220px/);
    // The name link takes the first line's rest (all but the star, photo and gaps), so it never drops
    // under the photo, and nothing after it (the tags) fits beside it.
    expect(tablet).toMatch(/#players-table td:first-child \.who>a,\.prices #price-table td:first-child \.who>a\{flex:1 1 calc\(100% - 76px\);min-width:0\}/);
  });

  it("does the same in the Fantasy analysis view at every width from 721px, where the column is capped too", () => {
    const desktop = css.match(/@media \(min-width:721px\)\{\n  #players-table\[data-view="analysis"\]([\s\S]*?)\n\}/)![1];
    expect(desktop).toMatch(/#players-table\[data-view="analysis"\] td:first-child \.who>a\{flex:1 1 calc\(100% - 76px\);min-width:0\}/);
  });
});

describe("the match page's Fantasy tables", () => {
  it("stay compact up to a tablet (wrapping headings, tighter cells), so at 768px they fit the card", () => {
    const tablet = [...css.matchAll(/@media \(max-width:1100px\)\{([\s\S]*?)\n\}/g)].map((m) => m[1]).find((b) => b.includes(".match .dt.fan"));
    expect(tablet).toBeDefined();
    expect(tablet).toMatch(/\.match \.dt\.fan th:not\(:first-child\),\.match \.dt\.fan td:not\(:first-child\)\{padding:10px 5px\}/);
    expect(tablet).toMatch(/\.match \.dt\.fan th\{white-space:normal/);
    expect(tablet).toMatch(/\.match \.dt\.fan td\.dvp\{white-space:normal\}/);
  });
});

describe("small coloured text on a tint", () => {
  it("mixes the grade tags and the red Net value in the highlighted club row 15% toward the ink, for 4.5:1", () => {
    expect(css).toMatch(/\.tag-safe\{color:color-mix\(in srgb,var\(--green\) 85%,var\(--ink\)\)/);
    expect(css).toMatch(/\.tag-bal\{color:color-mix\(in srgb,var\(--amber\) 85%,var\(--ink\)\)/);
    expect(css).toMatch(/\.tag-boom\{color:color-mix\(in srgb,var\(--red-ink\) 85%,var\(--ink\)\)/);
    expect(css).toContain(".dt tr.me .dn-t{color:color-mix(in srgb,var(--red-ink) 85%,var(--ink))}");
  });
});

describe("the Not in squad tag", () => {
  it("mixes its text a quarter toward the ink like the other status tags, above 4.5:1 in light theme on either tint", () => {
    expect(css).toMatch(/\n\.st-nis\{color:color-mix\(in srgb,var\(--accent-text\) 75%,var\(--ink\)\);/);
  });
});

describe("the player page's Splits and Against each opponent tables", () => {
  it("use tighter cells at any width, so their last column fits a narrow card instead of hiding under the fade", () => {
    expect(css).toContain("#splits-table th,#splits-table td{padding-inline:3px}");
    expect(css).toContain("#splits-table th:first-child,#splits-table td:first-child{padding-left:2px}");
    expect(css).toContain("#splits-table th:last-child,#splits-table td:last-child{padding-right:2px}");
    expect(css).toContain("#opponents-table th,#opponents-table td{padding-inline:8px}");
  });
});
