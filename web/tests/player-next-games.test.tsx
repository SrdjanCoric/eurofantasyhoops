import { fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerNextGames from "@/components/PlayerNextGames";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import { rankBand } from "@/lib/defence-vs-position";
import { playerPageProps } from "@/lib/player-page";
import { nextGamesCardProps } from "@/lib/player-next-games";
import type { SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";
import { playerLocks } from "./member-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

// Moses Wright: Milan (MIL), Center, with five games left in the sample data.
const WRIGHT = "012878";
const image = (file: string | null) => (file === null ? null : `/${file}`);
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

const wright = (data: SiteData) => data.players.find((p) => p.code === WRIGHT)!;
const hisFixtures = (data: SiteData) => data.playerDifficulty.players.find((p) => p.code === WRIGHT)!.fixtures;

function card(edit?: (data: SiteData) => void) {
  const props = nextGamesCardProps(sampleData(edit), WRIGHT, image);
  const { container } = render(
    <FoldPage kind="player">
      <PlayerNextGames {...props} />
    </FoldPage>,
  );
  const section = container.querySelector("section")!;
  const rows = [...section.querySelectorAll(".ng")] as HTMLElement[];
  const marks = (row: HTMLElement) =>
    [...row.querySelectorAll(".marks > .fdrcol")].map((m) => {
      const value = m.firstElementChild!;
      return { value: value.textContent, cls: value.className, label: m.textContent!.slice(value.textContent!.length) };
    });
  return { props, section, rows, marks };
}

describe("the Next five games card", () => {
  it("lists his club's next five fixtures in order with round, crest, short name, venue and the four marks", () => {
    const data = sampleData();
    const fixtures = data.difficulty.clubs.MIL.slice(0, 5);
    const clubs = new Map(data.clubs.map((c) => [c.code, c]));
    const ranked = data.defenceVsPosition.clubs.filter((c) => c.centers.rank !== null).length;
    const { section, rows, marks } = card();
    expect(section.querySelector("h2")!.textContent).toBe("Next five games");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("matchup · difficulty · defence vs position · personal");
    expect(rows).toHaveLength(5);
    rows.forEach((row, i) => {
      const f = fixtures[i];
      const opponent = clubs.get(f.opponent)!;
      expect(row.querySelector(".rd")!.textContent).toBe(`R${f.round}`);
      expect(row.querySelector(".crest")).not.toBeNull();
      expect(row.querySelector(".nm")!.textContent).toBe(opponent.short_name);
      expect(row.querySelector(".ha")!.textContent).toBe(f.home ? "(home)" : "(away)");
      const mine = hisFixtures(data).find((p) => p.game_code === f.game_code)!;
      const rank = data.defenceVsPosition.clubs.find((c) => c.club === f.opponent)!.centers.rank!;
      const band = rankBand(rank, ranked);
      const [matchup, team, defence, personal] = marks(row);
      expect(matchup.label).toBe("Matchup");
      expect(team).toEqual({ value: String(f.team.level), cls: `fdr f${f.team.level}`, label: `${Math.round(f.team.win_chance * 100)}% win` });
      expect(defence).toEqual({ value: String(band), cls: `fdr f${band}`, label: "Defence" });
      expect(personal).toEqual({ value: String(mine.level), cls: `fdr f${mine.level}`, label: "Personal" });
    });
    // Bayern at home in round 16: +2.0 points for him, team level 1 at a 72% win chance.
    expect(rows[0].querySelector(".nm")!.textContent).toBe("Bayern");
    expect(marks(rows[0])[0]).toEqual({ value: "+2.0", cls: "delta up", label: "Matchup" });
    expect(marks(rows[0])[1].label).toBe("72% win");
  });

  it("colours Matchup green above 0, red below 0 and in the level-3 colour at 0.0, by its rounded value", () => {
    const { rows, marks } = card((d) => {
      const f = hisFixtures(d);
      f[0].points = -1.44;
      f[1].points = 0.04;
      f[2].points = -0.04;
      f[3].points = 0.06;
    });
    expect(rows.slice(0, 4).map((r) => marks(r)[0])).toEqual([
      { value: "−1.4", cls: "delta dn", label: "Matchup" },
      { value: "0.0", cls: "delta zero", label: "Matchup" },
      { value: "0.0", cls: "delta zero", label: "Matchup" },
      { value: "+0.1", cls: "delta up", label: "Matchup" },
    ]);
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    expect(css).toContain(".delta.up{background:var(--fdr2)}.delta.dn{background:var(--fdr4)}.delta.zero{background:var(--fdr3)}");
  });

  it("shows only as many rows as games are left", () => {
    const { rows } = card((d) => {
      d.difficulty.clubs.MIL = d.difficulty.clubs.MIL.slice(0, 2);
    });
    expect(rows).toHaveLength(2);
  });
});

describe("the Next five games card's dash cases", () => {
  const values = (m: { value: string | null }[]) => m.map((x) => x.value);

  it("shows a Defence dash when his position is not known, the other marks still shown", () => {
    const { rows, marks } = card((d) => {
      wright(d).position = null;
    });
    expect(values(marks(rows[0]))).toEqual(["+2.0", "1", "—", "1"]);
    expect(marks(rows[0])[2].cls).toBe("fdr nd");
  });

  it("shows a Matchup dash when he has too few games (points null), Personal still shown", () => {
    const { rows, marks } = card((d) => {
      d.playerDifficulty.players.find((p) => p.code === WRIGHT)!.average = null;
      for (const f of hisFixtures(d)) f.points = null;
    });
    expect(values(marks(rows[0]))).toEqual(["—", "1", expect.stringMatching(/^[1-5]$/), "1"]);
    expect(marks(rows[0])[0].cls).toBe("delta nd");
  });

  it("shows Matchup and Personal dashes when the opponent has no data yet", () => {
    const { rows, marks } = card((d) => {
      hisFixtures(d)[0].reason = "no_opponent_data";
    });
    expect(values(marks(rows[0]))).toEqual(["—", "1", expect.stringMatching(/^[1-5]$/), "—"]);
    expect(values(marks(rows[1]))[3]).not.toBe("—");
  });

  it("shows Matchup and Personal dashes when he or the fixture is missing from player-difficulty.json", () => {
    const noFixture = card((d) => {
      const f = hisFixtures(d);
      f.splice(0, 1);
    });
    expect(values(noFixture.marks(noFixture.rows[0]))).toEqual(["—", "1", expect.stringMatching(/^[1-5]$/), "—"]);
    expect(values(noFixture.marks(noFixture.rows[1]))[3]).not.toBe("—");
    const noPlayer = card((d) => {
      d.playerDifficulty.players = d.playerDifficulty.players.filter((p) => p.code !== WRIGHT);
    });
    expect(noPlayer.rows.map((r) => [noPlayer.marks(r)[0].value, noPlayer.marks(r)[3].value])).toEqual(Array(5).fill(["—", "—"]));
  });

  it("shows a Defence dash when the opponent has no rank", () => {
    const { rows, marks } = card((d) => {
      const bayern = d.defenceVsPosition.clubs.find((c) => c.club === "MUN")!;
      bayern.centers = { value: null, rank: null };
    });
    expect(values(marks(rows[0]))).toEqual(["+2.0", "1", "—", "1"]);
    expect(values(marks(rows[1]))[2]).not.toBe("—");
  });

  it("shows 'No games left this season.' and no rows when his club has no games or no entry", () => {
    for (const edit of [
      (d: SiteData) => {
        d.difficulty.clubs.MIL = [];
      },
      (d: SiteData) => {
        delete d.difficulty.clubs.MIL;
      },
    ]) {
      const { section, rows, props } = card(edit);
      expect(rows).toHaveLength(0);
      expect(section.querySelector(".empty-line")!.textContent).toBe("No games left this season.");
      expect(props.summary).toBe("No games left this season");
      section.remove();
    }
  });
});

describe("a player who has left his club", () => {
  it("has no next games, no Next line and no marks to explain, only the club he left and when", () => {
    const { section, rows, props } = card((d) => {
      wright(d).left_club_on = "2026-12-03";
    });
    expect(rows).toHaveLength(0);
    expect(props.explanation).toBeNull();
    expect(section.querySelector(".empty-line")!.textContent).toBe("He left Milan on 3 Dec 2026, so he has no games to come.");
    expect(props.summary).toBe("Left Milan on 3 Dec 2026");
  });

  it("shows no fixture, Next line or next-opponent tag on his built page, and the header marks the club he left", async () => {
    // Justin Anderson's Dubai registration ended on 3 December 2026 (players.json `left_club_on`).
    const doc = await route("justin-anderson");
    const next = doc.querySelector('[data-fold-id="pl-next"]')!;
    expect(next.querySelectorAll(".ng")).toHaveLength(0);
    expect(next.textContent).not.toMatch(/Next:/);
    expect(next.textContent).toContain("He left Dubai on 3 Dec 2026, so he has no games to come.");
    expect(doc.querySelector(".nexttag")).toBeNull();
    expect(doc.body.textContent).not.toMatch(/next: /);
    expect(doc.querySelector(".phero .name .club")!.textContent).toMatch(/Dubai Basketballleft$/);
    expect(doc.querySelector(".phero .name .club .left-club")!.textContent).toBe("left");
  });
});

describe("the Next five games explanation", () => {
  it("names his club and is cut to two lines on a phone with a More button that opens it", () => {
    const { section } = card();
    const p = section.querySelector("p.clamp-ph")!;
    expect(p.textContent).toBe(
      "Matchup = fantasy points he gains or loses against this opponent. Difficulty = how strong the " +
        "opponent is, 1 (easy) to 5 (hard), with Milan's win chance. Defence = how well the opponent " +
        "defends his position, 1 to 5. Personal = how hard the game is for him: how many fantasy points this " +
        "opponent gives up compared with an average opponent, 1 to 5.",
    );
    const button = p.nextElementSibling as HTMLButtonElement;
    expect(button.tagName).toBe("BUTTON");
    expect(button.className).toBe("clampbtn only-phone");
    expect(button.textContent).toBe("More");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(p.classList.contains("open")).toBe(false);
    fireEvent.click(button);
    expect(p.classList.contains("open")).toBe(true);
    expect(button.textContent).toBe("Less");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(button);
    expect(p.classList.contains("open")).toBe(false);
    expect(button.textContent).toBe("More");
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    expect(css).toMatch(/@media\(max-width:720px\)\{[^@]*\.clamp-ph:not\(\.open\)\{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden\}/);
  });

  it("uses the short name of another player's club", () => {
    const data = sampleData();
    const other = data.players.find((p) => p.club === "PRS")!;
    const props = nextGamesCardProps(data, other.code, image);
    expect(props.explanation).toContain("with Paris's win chance.");
  });
});

describe("the Next five games and Defence vs position cards on the player page", () => {
  it("sit in row 4, Next five games 5 wide then Defence vs position 3 wide, closed in the built HTML", async () => {
    const doc = await route("moses-wright");
    const next = doc.querySelector('[data-fold-id="pl-next"]')!;
    const dvp = doc.querySelector('[data-fold-id="pl-dvp"]')!;
    expect([next, dvp].map((c) => c.getAttribute("data-fold"))).toEqual(["closed", "closed"]);
    const row = next.closest(".grid")!;
    expect(dvp.closest(".grid")).toBe(row);
    const slots = [...row.children] as HTMLElement[];
    // The role card fills the row's third slot, so the row uses the shared width classes.
    expect(slots.map((s) => s.firstElementChild!.getAttribute("data-fold-id"))).toEqual(["pl-next", "pl-dvp", "pl-role"]);
    expect(slots.map((s) => s.className)).toEqual(["slot s5", "slot s3", "slot s4"]);
    // Row 4: the header band, the two charts, the four small cards, then this row.
    expect(row.previousElementSibling!.querySelector('[data-fold-id="pl-minutes"]')).not.toBeNull();
  });

  it("show the labels and his Personal level and Matchup points in the built HTML", async () => {
    const doc = await route("moses-wright");
    const text = doc.body.textContent!;
    for (const s of ["Next five games", "% win", "Personal", "Easiest (allow the most)", "Toughest (allow the fewest)"]) {
      expect(text).toContain(s);
    }
    const first = doc.querySelector('[data-fold-id="pl-next"] .ng')!;
    const cols = [...first.querySelectorAll(".fdrcol")];
    expect(cols[0].textContent).toBe("+2.0Matchup");
    expect(cols[3].textContent).toBe("1Personal");
  });

  it("start closed on a phone with their summary lines from the live data, and remember the visitor's choice", () => {
    fakeMedia({ width: 390 });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE)!;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    const toggle = (c: HTMLElement, id: string) => c.querySelector(`[data-fold-id="${id}"] .fold-tg`) as HTMLButtonElement;
    expect(["pl-next", "pl-dvp"].map((id) => toggle(first.container, id).getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    const sum = (id: string) => toggle(first.container, id).querySelector(".fold-sum")!.textContent;
    // Levels 1, 3, 3, 3, 2: a mean of 2.4.
    expect(sum("pl-next")).toBe("Next: vs Bayern · avg difficulty 2.4");
    expect(sum("pl-dvp")).toMatch(/^Centers · softest [A-Z]{3} \d+\.\d, toughest [A-Z]{3} \d+\.\d$/);
    toggle(first.container, "pl-next").click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(again.container, "pl-next").getAttribute("aria-expanded")).toBe("true");
  });

  it("says 'at' for an away first game in the summary line", () => {
    const props = nextGamesCardProps(
      sampleData((d) => {
        d.difficulty.clubs.MIL = d.difficulty.clubs.MIL.slice(1, 3);
      }),
      WRIGHT,
      image,
    );
    expect(props.summary).toBe("Next: at Besiktas · avg difficulty 3.0");
  });

  it("put the four marks on their own line spread across the row on a phone, both cards full width", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    expect(css).toMatch(/@media\(max-width:720px\)\{[^@]*\.ng\.marks\{width:100%;margin-left:0;justify-content:space-between;gap:6px\}/);
    expect(css).toContain(".grid.part>.slot{grid-column:1/-1}");
  });
});
