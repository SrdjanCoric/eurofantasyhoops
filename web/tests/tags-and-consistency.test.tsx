import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import AboutRoute from "@/app/(site)/about/page";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import AllPlayersTable from "@/components/AllPlayersTable";
import FoldPage from "@/components/FoldPage";
import PlayerConsistency from "@/components/PlayerConsistency";
import { allPlayersProps } from "@/lib/all-players";
import { DASH } from "@/lib/compare";
import { consistencyCardProps, type ConsistencyBlock } from "@/lib/player-cards";
import type { InjuryStatus, SiteData } from "@/lib/site-data";
import { clubProps, renderClub } from "./club-helpers";
import { FOUR, compareProps, editEntry, renderCompare, WRIGHT } from "./compare-helpers";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";
import { layoutHtml, parse, squash } from "./text-page-helpers";
import { noteParts, writtenParts } from "./note-parts";

vi.mock("next/navigation", () => ({ usePathname: () => "/about/" }));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** The made-up category labels, as whole words, and any captain wording. */
const LABELS = /\b(SAFE|BAL|BOOM)\b/;
const CAPTAIN = /captain/i;

const image = (file: string | null) => (file === null ? null : `/${file}`);

/** Gives `code` the injury status `status`, adding an injuries.json entry when he has none. */
function setStatus(d: SiteData, code: string, status: InjuryStatus) {
  const entry = d.injuries.entries.find((e) => e.player_code === code);
  if (entry) {
    entry.status = status;
    return;
  }
  const club = d.players.find((p) => p.code === code)!.club;
  d.injuries.entries.push({ player_code: code, club, status, note: "Test note.", note_parts: writtenParts("Test note.", status), reason: "none", injury_type: null, rounds: [15], source: { name: "Test", url: null, kind: "report" } });
}

/** The text of every element after the linked name in a name cell's `.who`. */
const tagsIn = (cell: Element) => [...cell.querySelectorAll(".who > a ~ :not(.sub)")].map((el) => el.textContent);

describe("the all-players table's name cell", () => {
  const sample = sampleData();
  const [a, b, c, d, e] = sample.allPlayers.players.map((r) => r.code);

  /** a: Out and a small sample; b: Doubtful; c: a small sample only; d: neither; e: Uncertain, coach's decision. */
  function table(width: number) {
    const props = allPlayersProps(
      sampleData((data) => {
        data.injuries.entries = [];
        setStatus(data, a, "out");
        setStatus(data, b, "doubtful");
        setStatus(data, e, "unknown");
        Object.assign(data.injuries.entries.find((x) => x.player_code === e)!, {
          reason: "coach",
          note: "Coach's decision. On the injury report for round 15.",
          note_parts: noteParts("unknown", [15], { reason: { kind: "coach" }, commented: true }),
        });
        data.allPlayers.players.forEach((r) => (r.small_sample = r.code === a || r.code === c));
        for (const r of data.allPlayers.players.slice(0, 4)) r.consistency = "safe";
      }),
      image,
    );
    fakeMedia({ width, reduce: true });
    const view = render(
      <FoldPage kind="dashboard">
        <AllPlayersTable {...props} />
      </FoldPage>,
    );
    const nameCell = (code: string) => view.container.querySelector(`#all-players tbody tr[data-code="${code}"]`)!.children[0];
    return { nameCell };
  }

  it("shows the Small sample tag before the status tag, and nothing else", () => {
    const { nameCell } = table(1280);
    expect(tagsIn(nameCell(a))).toEqual(["Small sample", "Out"]);
    expect(tagsIn(nameCell(b))).toEqual(["Doubtful"]);
    expect(tagsIn(nameCell(c))).toEqual(["Small sample"]);
    expect(tagsIn(nameCell(d))).toEqual([]);
    expect(tagsIn(nameCell(e))).toEqual(["Uncertain"]);
    expect(nameCell(e).querySelector(".pill")).toHaveClass("st-unk");
    expect(nameCell(e).querySelector(".pill")).toHaveAttribute("title", "Coach's decision");
    expect(nameCell(a).querySelector(".pill")).not.toHaveAttribute("title");
    expect(nameCell(a).querySelector(".who > .tag-small")).not.toBeNull();
    for (const code of [a, b, c, d]) expect(nameCell(code).textContent).not.toMatch(LABELS);
  });

  it("keeps the words Small sample on a phone", () => {
    const { nameCell } = table(390);
    expect(tagsIn(nameCell(a))).toEqual(["Small sample", "Out"]);
    expect(tagsIn(nameCell(c))).toEqual(["Small sample"]);
  });
});

describe("the club roster's name cell", () => {
  it("shows the Small sample tag before the status tag, and nothing else", () => {
    const base = clubProps("BAS");
    const [first, second, third, fourth, fifth] = base.roster.rows.map((r) => r.code);
    const props = clubProps("BAS", (data) => {
      data.injuries.entries = [];
      setStatus(data, first, "out");
      setStatus(data, second, "gtd");
      setStatus(data, fifth, "unknown");
      data.clubPages.clubs.BAS.roster.forEach((r) => (r.small_sample = r.player_code === first || r.player_code === third));
    });
    const card = renderClub(props).container.querySelector('[data-fold-id="cl-roster"]')!;
    const nameCell = (code: string) => {
      const name = props.roster.rows.find((r) => r.code === code)!.name;
      return [...card.querySelectorAll("tbody tr")].find((tr) => tr.querySelector("a")?.textContent === name)!.children[0];
    };
    expect(tagsIn(nameCell(first))).toEqual(["Small sample", "Out"]);
    expect(tagsIn(nameCell(second))).toEqual(["Game-time decision"]);
    expect(tagsIn(nameCell(third))).toEqual(["Small sample"]);
    expect(tagsIn(nameCell(fourth))).toEqual([]);
    // Uncertain with no reason from the source: the tag, and no hover text.
    expect(tagsIn(nameCell(fifth))).toEqual(["Uncertain"]);
    expect(nameCell(fifth).querySelector(".pill")).not.toHaveAttribute("title");
  });
});

const CONSISTENCY: ConsistencyBlock = { captain_score: 11.96, min_pir: -2, max_pir: 36, spread: 10.7, above_average_pct: 42.857 };
const FEW: ConsistencyBlock = { captain_score: null, min_pir: 3, max_pir: 12, spread: null, above_average_pct: null };
const NONE: ConsistencyBlock = { captain_score: null, min_pir: null, max_pir: null, spread: null, above_average_pct: null };

function card(node: ReactNode) {
  const { container } = render(<FoldPage kind="player">{node}</FoldPage>);
  const section = container.querySelector("section")!;
  const tiles = [...section.querySelectorAll(".tiles > .tile")].map((t) => `${t.querySelector("span")!.textContent}=${t.querySelector("b")!.textContent}`);
  return { section, tiles };
}

describe("the player page's Consistency card", () => {
  it("is titled Consistency and shows only the four measured tiles, with no tag or note", () => {
    const { section, tiles } = card(<PlayerConsistency {...consistencyCardProps(CONSISTENCY)} />);
    expect(squash(section.querySelector("h2")!.textContent)).toBe("Consistency");
    expect(tiles).toEqual(["Min PIR=−2", "Max PIR=36", "Spread=±10.7", "Above average=43%"]);
    expect(section.querySelector(".ch .tag, .foot")).toBeNull();
    expect(section.textContent).not.toMatch(CAPTAIN);
    expect(section.textContent).not.toMatch(LABELS);
  });

  it("has a summary line built from the measured numbers only", () => {
    expect(consistencyCardProps(CONSISTENCY).summary).toBe("Spread ±10.7 · 43% above average");
    expect(consistencyCardProps(FEW).summary).toBe("Min PIR 3 · max PIR 12");
    expect(consistencyCardProps(NONE).summary).toBe("No games played this season");
  });

  it("shows dashes for the numbers that need 5 games", () => {
    expect(card(<PlayerConsistency {...consistencyCardProps(FEW)} />).tiles).toEqual(["Min PIR=3", "Max PIR=12", "Spread=—", "Above average=—"]);
  });

  it("leaves every label and captain word off the built player page", async () => {
    const doc = parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug: "moses-wright" }) })));
    const section = doc.querySelector('[data-fold-id="pl-consistency"]')!;
    expect(section.querySelector(".fold-sum-pre")!.textContent).toMatch(/^Spread ±\d+\.\d · \d+% above average$/);
    expect(doc.body.textContent).not.toMatch(CAPTAIN);
    expect(doc.body.textContent).not.toMatch(LABELS);
  });
});

describe("the Compare page's consistency row", () => {
  it("shows each player's spread to one decimal, or the table's dash when it is missing", () => {
    const props = compareProps(editEntry(WRIGHT, (e) => (e.spread = null)));
    const view = renderCompare({ players: FOUR, props });
    const spreads = FOUR.map((slug) => props.players.find((p) => p.slug === slug)!.stats.spread);
    expect(view.cells("Consistency")).toEqual(spreads.map((s) => (s === null ? DASH : `±${s.toFixed(1)}`)));
    expect(spreads.filter((s) => s !== null)).toHaveLength(3);
    expect(view.$("#compare-table")!.querySelector(".tag")).toBeNull();
    expect(view.container.textContent).not.toMatch(LABELS);
    expect(view.container.textContent).not.toMatch(CAPTAIN);
  });
});

describe("the About page", () => {
  it("explains the measured consistency numbers and the small-sample tag, with no labels", () => {
    const main = parse(layoutHtml(<AboutRoute />)).querySelector("main")!;
    const formula = [...main.querySelectorAll("[data-formula]")].find((f) => squash(f.querySelector("h3")?.textContent) === "Consistency numbers");
    const text = squash(formula?.textContent);
    for (const phrase of ["Min PIR", "Max PIR", "Spread", "standard deviation", "Above average", "fewer than 5 games", "Small sample", "fewer than 8 games"]) {
      expect(text).toContain(phrase);
    }
    expect(main.textContent).not.toMatch(LABELS);
    expect(main.textContent).not.toMatch(CAPTAIN);
  });
});
