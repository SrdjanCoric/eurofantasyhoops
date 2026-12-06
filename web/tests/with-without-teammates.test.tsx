import { fireEvent, render } from "@testing-library/react";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PlayerTeammates from "@/components/PlayerTeammates";
import { playerPageProps } from "@/lib/player-page";
import { checkSiteData, type OnOffFile, type SiteData } from "@/lib/site-data";
import { teammatesProps } from "@/lib/teammates";
import { lockFor, readPlayerMemberFiles } from "./member-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

const image = (file: string | null) => (file === null ? null : `/${file}`);
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

/** Four Milan players of the sample: the page is Wright's, the others his teammates. */
function cast(data: SiteData) {
  const milan = data.players.filter((p) => p.club === "MIL");
  const wright = data.players.find((p) => p.slug === "moses-wright")!;
  const [a, b, c, d, e] = milan.filter((p) => p.code !== wright.code);
  return { wright, a, b, c, d, e };
}

const side = (points: number, rebounds: number, assists: number, pir: number) => ({ points, rebounds, assists, pir });

function file(data: SiteData, edit?: (f: OnOffFile) => void): OnOffFile {
  const { wright, a, b, c, d, e } = cast(data);
  const f: OnOffFile = {
    player_code: wright.code,
    season: "E2026",
    games_used: 15,
    games_excluded: 0,
    rows: [
      { player_code: b.code, minutes_together: 243, together: side(23, 10, 2, 29.3), minutes_without: 85, without: side(22, 9.8, 1.4, 25.3), pir_change: 4 },
      { player_code: a.code, minutes_together: 197, together: side(21.7, 11.1, 1.6, 26.6), minutes_without: 131, without: side(24.4, 8.2, 2.1, 29.7), pir_change: -3.1 },
      { player_code: c.code, minutes_together: 84, together: side(25.4, 7.2, 1.4, 21.1), minutes_without: 245, without: side(21.9, 10.9, 2, 21.1), pir_change: 0 },
    ],
    teammates: [
      { player_code: a.code, games_missed: 1 },
      { player_code: b.code, games_missed: 0 },
      { player_code: c.code, games_missed: 2 },
      { player_code: d.code, games_missed: 13 },
      { player_code: e.code, games_missed: 1 },
    ],
  };
  edit?.(f);
  return f;
}

function card(edit?: (f: OnOffFile) => void) {
  const data = sampleData();
  const props = teammatesProps(file(data, edit), data, "Wright", image);
  const { container } = render(<PlayerTeammates lock={lockFor("with-without", "/player/moses-wright/")} data={props} />);
  const section = container.querySelector("section")!;
  const rows = () => [...section.querySelectorAll("table tbody tr")];
  const cells = (tr: Element) => [...tr.children].map((td) => td.textContent);
  const select = section.querySelector("select")!;
  const note = () => section.querySelector("[aria-live]")!;
  const marked = () => rows().filter((tr) => tr.classList.contains("pick")).map((tr) => tr.querySelector("a")!.textContent);
  const pick = (code: string) => fireEvent.change(select, { target: { value: code } });
  return { data, section, rows, cells, select, note, marked, pick, ...cast(data) };
}

describe("the With and without teammates card", () => {
  it("has the heading, the picker labelled 'When injured:' and the count line", () => {
    const { section } = card();
    expect(section.querySelector("h2")!.textContent).toBe("With and without teammates per 40 minutes Login");
    expect(section.querySelector("label")!.textContent).toMatch(/^When injured:/);
    expect(section.querySelector("label select")).not.toBeNull();
    expect(section.querySelector("h2 .tag-small")!.textContent).toBe("Login");
    expect([...section.querySelectorAll(".inline-meta")][0].textContent).toBe("3 teammates · season 2026-27");
  });

  it("groups the columns 'On court together' and 'Without him' over five each, then PIR change", () => {
    const { section } = card();
    const [groups, heads] = [...section.querySelectorAll("thead tr")];
    expect([...groups.children].map((td) => [td.textContent, (td as HTMLTableCellElement).colSpan])).toEqual([
      ["", 1],
      ["On court together", 5],
      ["Without him", 5],
      ["", 1],
    ]);
    expect([...heads.children].map((th) => th.textContent)).toEqual([
      "Teammate", "Min", "PTS", "REB", "AST", "PIR", "Min", "PTS", "REB", "AST", "PIR", "PIR change",
    ]);
  });

  it("lists the rows in the file's order, each teammate's photo or initials and name linking to his page", () => {
    const { rows, cells, a, b, c } = card();
    expect(rows().map((tr) => tr.querySelector("a")!.getAttribute("href"))).toEqual([b, a, c].map((p) => `/player/${p.slug}/`));
    expect(rows().map((tr) => tr.querySelector("a")!.textContent)).toEqual([b.name, a.name, c.name]);
    for (const tr of rows()) expect(tr.querySelector("td:first-child .who .av")).not.toBeNull();
    expect(cells(rows()[0]).slice(1)).toEqual(["243", "23.0", "10.0", "2.0", "29.3", "85", "22.0", "9.8", "1.4", "25.3", "+4.0"]);
  });

  it("signs PIR change: above zero in the up colour, below zero in the down colour, exactly zero plain", () => {
    const { rows } = card();
    const change = (i: number) => rows()[i].lastElementChild!.querySelector("b")!;
    expect([change(0).textContent, change(0).className]).toEqual(["+4.0", "up-t"]);
    expect([change(1).textContent, change(1).className]).toEqual(["−3.1", "dn-t"]);
    expect([change(2).textContent, change(2).className]).toEqual(["0.0", ""]);
  });

  it("ends with the footnote, adding the left-out sentence only when games were left out", () => {
    const foot = (edit?: (f: OnOffFile) => void) => [...card(edit).section.querySelectorAll(".foot")].map((p) => p.textContent);
    const base = "Wright's numbers per 40 minutes, split by whether each teammate was on the court with him. Worked out from the play-by-play record.";
    expect(foot()).toEqual([base]);
    expect(foot((f) => (f.games_excluded = 1))).toEqual([`${base} 1 game left out because the play-by-play record is incomplete.`]);
    expect(foot((f) => (f.games_excluded = 3))).toEqual([`${base} 3 games left out because the play-by-play record is incomplete.`]);
  });

  it("replaces the table with the empty-state sentence when there are no rows", () => {
    const { section } = card((f) => (f.rows = []));
    expect(section.querySelector("table")).toBeNull();
    expect(section.textContent).toContain(
      "Not enough shared minutes yet. A teammate appears here after 40 minutes on the court with Wright and 40 without.",
    );
    expect([...section.querySelectorAll(".inline-meta")][0].textContent).toBe("0 teammates · season 2026-27");
    expect(section.querySelector("select")).not.toBeNull();
  });

  it("says '1 teammate' for a single row", () => {
    const { section } = card((f) => (f.rows = f.rows.slice(0, 1)));
    expect([...section.querySelectorAll(".inline-meta")][0].textContent).toBe("1 teammate · season 2026-27");
  });
});

describe("the With and without table's width", () => {
  it("writes each teammate's name word by word and keeps the cells tight, so it fits the card at any width", () => {
    const { rows } = card();
    for (const tr of rows()) expect(tr.querySelectorAll("td:first-child a .nw").length).toBeGreaterThan(0);
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toContain(".pl-teammates .dt th,.pl-teammates .dt td{padding-inline:6px}");
    expect(css).toMatch(/\.pl-teammates \.dt th:last-child\{white-space:normal;/);
    expect(css).toContain(".pl-teammates td:first-child .who>a{min-width:0;white-space:normal;line-height:1.25}");
    expect(css).not.toMatch(/\.pl-teammates td:first-child \.who>a\{[^}]*ellipsis/);
  });
});

describe("the When injured picker", () => {
  it("lists 'Pick a teammate', then every teammate with his missed count, by minutes together and the rest by name", () => {
    const { select, a, b, c, d, e } = card();
    const rest = [d, e].sort((x, y) => x.name.localeCompare(y.name, "en", { sensitivity: "base" }));
    const missed = new Map([[a.code, 1], [b.code, 0], [c.code, 2], [d.code, 13], [e.code, 1]]);
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "Pick a teammate",
      ...[b, a, c, ...rest].map((p) => `${p.name} (${missed.get(p.code)} missed)`),
    ]);
    expect(select.value).toBe("");
  });

  it("orders teammates without a row by name, ignoring case and accents", () => {
    const data = sampleData();
    const { d, e } = cast(data);
    const props = teammatesProps(file(data), data, "Wright", image);
    const names = props.options.slice(3).map((o) => o.name);
    expect(names).toEqual([d.name, e.name].sort((x, y) => x.localeCompare(y, "en", { sensitivity: "base" })));
  });

  it("shows nothing and marks no row before a teammate is picked, and again after 'Pick a teammate'", () => {
    const { note, marked, pick, b } = card();
    expect(note().textContent).toBe("");
    expect(marked()).toEqual([]);
    pick(b.code);
    pick("");
    expect(note().textContent).toBe("");
    expect(marked()).toEqual([]);
  });

  it("for a teammate who has not missed a game, says so and marks his row", () => {
    const { note, marked, pick, b } = card();
    pick(b.code);
    expect(note().innerHTML).toBe(`<b>${b.name}</b> has not missed a game through injury or illness this season, so there is nothing to compare yet.`);
    expect(marked()).toEqual([b.name]);
  });

  it("for a teammate who missed games and has a row, counts them and marks his row; 'game' is singular for 1", () => {
    const { note, marked, pick, a, c } = card();
    pick(a.code);
    expect(note().innerHTML).toBe(`<b>${a.name}</b> has missed 1 game through injury or illness this season. His row is marked below where he shares the court with Wright.`);
    expect(marked()).toEqual([a.name]);
    pick(c.code);
    expect(note().innerHTML).toBe(`<b>${c.name}</b> has missed 2 games through injury or illness this season. His row is marked below where he shares the court with Wright.`);
    expect(marked()).toEqual([c.name]);
  });

  it("for a teammate who missed games and has no row, says he has not shared enough minutes and marks no row", () => {
    const { note, marked, pick, d, e } = card();
    pick(d.code);
    expect(note().innerHTML).toBe(`<b>${d.name}</b> has missed 13 games through injury or illness this season. He has not shared enough minutes with Wright to show a row.`);
    expect(marked()).toEqual([]);
    pick(e.code);
    expect(note().innerHTML).toBe(`<b>${e.name}</b> has missed 1 game through injury or illness this season. He has not shared enough minutes with Wright to show a row.`);
  });

  it("for a teammate with no missed game and no row, gives the not-missed line and marks no row", () => {
    const { note, marked, pick, d } = card((f) => (f.teammates.find((t) => t.player_code === cast(sampleData()).d.code)!.games_missed = 0));
    pick(d.code);
    expect(note().innerHTML).toBe(`<b>${d.name}</b> has not missed a game through injury or illness this season, so there is nothing to compare yet.`);
    expect(marked()).toEqual([]);
  });

  it("announces the line to screen readers", () => {
    const { note } = card();
    expect(note().getAttribute("aria-live")).toBe("polite");
  });
});

describe("the card on the built player page", () => {
  it("is the last card, built open (accounts are off), and shows the sample player's rows from member/onoff/<slug>.json", async () => {
    const doc = await route("moses-wright");
    const slots = [...doc.querySelectorAll("main .grid > .slot")];
    const last = slots[slots.length - 1].querySelector("section")!;
    expect(last.querySelector("h2")!.textContent).toBe("With and without teammates per 40 minutes");
    expect(last.querySelector(".locked")).toBeNull();
    expect(last.querySelectorAll("tbody tr").length).toBeGreaterThan(0);

    const sample = JSON.parse(readFileSync(path.join(SAMPLE, "member", "onoff", "moses-wright.json"), "utf8")) as OnOffFile;
    const data = sampleData();
    const props = playerPageProps(data, "moses-wright", image, SAMPLE, readPlayerMemberFiles(SAMPLE, "moses-wright"))!;
    expect(props.teammates).toEqual(teammatesProps(sample, data, "Wright", image));
  });
});

describe("checking member/onoff files", () => {
  it("accepts the sample's files and rejects one that does not match member/onoff.schema.json", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "efh-onoff-"));
    cpSync(SAMPLE, dir, { recursive: true });
    expect(checkSiteData(dir)).toEqual([]);
    const target = path.join(dir, "member", "onoff", "moses-wright.json");
    const doc = JSON.parse(readFileSync(target, "utf8"));
    doc.rows[0].minutes_together = 84.5;
    writeFileSync(target, JSON.stringify(doc));
    expect(checkSiteData(dir)).toEqual(["member/onoff/moses-wright.json: at /rows/0/minutes_together must be integer"]);
  });
});
