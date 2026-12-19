import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import Home from "@/app/(site)/page";
import AboutRoute from "@/app/(site)/about/page";
import ClubRoute, { generateStaticParams as clubParams } from "@/app/(site)/club/[code]/page";
import CompareRoute from "@/app/(site)/compare/page";
import InjuriesRoute from "@/app/(site)/injuries/page";
import MatchRoute, { generateStaticParams as matchParams } from "@/app/(site)/match/[id]/page";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PricesRoute from "@/app/(site)/prices/page";
import RoundRoute, { generateStaticParams as roundParams } from "@/app/(site)/round/[n]/page";
import RoundPreviewRoute from "@/app/(site)/round-preview/page";
import { pickedLine } from "@/lib/teammates";
import { t } from "@/lib/text";
import { FOUR, renderCompare } from "./compare-helpers";
import { hintText } from "./hint-helpers";
import { layoutHtml, parse, squash } from "./text-page-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

/**
 * A page note: a paragraph or note block in the page's main element that explains something. Table
 * cells, list rows, injury and news entries, and the status definitions list are content, not notes.
 */
const NOTE = "main p, main .anote";
const NOT_A_NOTE = "table, li, .defs, .ir, .lr";

/** "One short sentence" in the owner's style ("Per game. Rank 1 = highest."): one line on desktop, at most two stops. */
const MAX_NOTE_LENGTH = 80;
const stops = (text: string) => (text.match(/[.!?](\s|$)/g) ?? []).length;

function notes(doc: Document): string[] {
  return [...doc.querySelectorAll(NOTE)].filter((el) => !el.closest(NOT_A_NOTE)).map((el) => squash(el.textContent)).filter((t) => t !== "");
}

/** Players whose notes take every variant: unplaced shots, a game left out of the teammates numbers, no teammate rows. */
const PLAYERS = ["moses-wright", "sasha-vezenkov", "luca-vildoza", "aliou-diarra", "abdu-kone"];

const pages = new Map<string, Document>();
const page = (name: string) => pages.get(name)!;
const pagesNamed = (prefix: string) => [...pages].filter(([name]) => name.startsWith(prefix)).map(([, doc]) => doc);
let about: Document;

beforeAll(async () => {
  const html = (node: React.ReactNode) => parse(renderToStaticMarkup(node));
  pages.set("home", html(<Home />));
  pages.set("prices", html(PricesRoute()));
  pages.set("injuries", html(InjuriesRoute()));
  pages.set("compare", html(CompareRoute()));
  pages.set("round-preview", html(RoundPreviewRoute()));
  for (const p of await clubParams()) pages.set(`club ${p.code}`, html(await ClubRoute({ params: Promise.resolve(p) })));
  for (const p of await matchParams()) pages.set(`match ${p.id}`, html(await MatchRoute({ params: Promise.resolve(p) })));
  for (const p of await roundParams()) pages.set(`round ${p.n}`, html(await RoundRoute({ params: Promise.resolve(p) })));
  for (const slug of PLAYERS) pages.set(`player ${slug}`, html(await PlayerRoute({ params: Promise.resolve({ slug }) })));
  about = parse(layoutHtml(<AboutRoute />));
  // Every page is rendered while the other full-site files (English and Serbian) run beside it.
}, 300000);

describe("every page note is one short sentence", () => {
  it("keeps every note on every page to one line, at most two stops", () => {
    const long = [...pages].flatMap(([name, doc]) =>
      notes(doc)
        .filter((t) => t.length > MAX_NOTE_LENGTH || stops(t) > 2)
        .map((t) => `${name}: ${t}`),
    );
    expect([...new Set(long)]).toEqual([]);
  });

  it("keeps the comparison table's note and the teammate line short once players are picked", () => {
    const view = renderCompare({ players: FOUR });
    const foot = [...view.container.querySelectorAll("p.foot")].map((p) => squash(p.textContent));
    expect(foot).toContain(t("compare.tableNote"));
    for (const t of foot) expect(t.length).toBeLessThanOrEqual(MAX_NOTE_LENGTH);
    const option = { code: "x", name: "Tornike Shengelia", label: "", missed: 12, hasRow: false };
    for (const o of [option, { ...option, hasRow: true }, { ...option, missed: 0 }]) {
      expect(`${o.name} ${pickedLine(o)}`.length).toBeLessThanOrEqual(MAX_NOTE_LENGTH);
    }
  });
  // Renders every page of the site once; GitHub's runners are slower than a laptop.
}, 300_000);

describe("the owner's decided notes", () => {
  it("1: the dashboard's defence vs position table says only PIR allowed per game, and which games it counts", () => {
    expect(notes(page("home"))).toContain("PIR allowed per game · all games this season");
    expect(squash(page("home").body.textContent)).not.toContain("PIR scored is what");
  });

  it("2: the price table has no note above it, and its column is still Break-even", () => {
    expect(page("prices").querySelector("#pr-note")).toBeNull();
    expect(notes(page("prices")).filter((t) => t.includes("Break-even ="))).toEqual([]);
    expect([...page("prices").querySelectorAll("#price-table th")].map((th) => squash(th.textContent))).toContain("Break-even");
  });

  it("3: absences on the round preview and match pages have no status key and no link for it", () => {
    for (const doc of [page("round-preview"), ...pagesNamed("match ")]) {
      expect(doc.querySelector(".status-key")).toBeNull();
      expect(squash(doc.body.textContent)).not.toContain("Expected to play, but not confirmed");
      for (const card of doc.querySelectorAll('[data-fold-id="mt-absences"], [data-fold-id="pv-absences"]')) {
        expect(card.querySelector('a[href^="/about/"]')).toBeNull();
      }
    }
  });

  it("5: the player's seasons table note is per-game averages and the dot key", () => {
    expect(notes(page("player moses-wright"))).toContain("Per-game averages. ● = current season.");
  });

  it("6: the club's Team PIR card says per game and which way the rank runs", () => {
    for (const doc of pagesNamed("club ")) expect(notes(doc)).toContain("Per game. Rank 1 = highest.");
  });

  it("7: the club's team factors have no key paragraph, a hover on every column heading and one link to About", () => {
    const club = pagesNamed("club ")[0];
    const card = club.querySelector('[data-fold-id="cl-factors"]')!;
    expect(squash(card.textContent)).not.toContain("eFG% = shooting percentage");
    const headings = [...card.querySelectorAll("#factors-table th")].slice(1);
    expect(headings.length).toBeGreaterThan(5);
    for (const th of headings) expect(hintText(th), squash(th.textContent)).toBeTruthy();
    const links = [...card.querySelectorAll("a")].filter((a) => squash(a.textContent) === "What these mean →");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/about/#team-factors"]);
  });

  it("8: the match's advanced stats have no key paragraph, a hover on every row heading and one link to About", () => {
    const card = pagesNamed("match ")[0].querySelector('[data-fold-id="mt-advanced"]')!;
    expect(squash(card.textContent)).not.toContain("Ratings are points per 100 possessions");
    const labels = [...card.querySelectorAll(".cmp .c")];
    expect(labels.length).toBeGreaterThan(5);
    for (const label of labels) expect(hintText(label), squash(label.textContent)).toBeTruthy();
    const links = [...card.querySelectorAll("a")].filter((a) => squash(a.textContent) === "What these mean →");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/about/#match-advanced"]);
  });

  it("7 and 8: both links land on an About section of their own", () => {
    for (const id of ["team-factors", "match-advanced"]) {
      const section = about.getElementById(id);
      expect(section, id).not.toBeNull();
      expect(section!.querySelector("h3")).not.toBeNull();
    }
  });

  it("9: the match's defence vs position card says fantasy points allowed and which way the rank runs", () => {
    expect(notes(pagesNamed("match ")[0])).toContain("Fantasy points allowed per game. Rank 1 = weakest defence.");
  });
});

describe("other notes and column keys", () => {
  it("explains the columns of the keyed tables on hover instead of in a paragraph", () => {
    const hinted = (doc: Document, table: string, labels: string[]) => {
      const ths = [...doc.querySelectorAll(`${table} th`)];
      for (const label of labels) {
        const th = ths.find((h) => squash(h.textContent) === label);
        expect(th, `${table} ${label}`).toBeDefined();
        expect(hintText(th!), `${table} ${label}`).toBeTruthy();
      }
    };
    hinted(page("home"), "#dvp-table", ["PIR scored", "PIR allowed", "vs Guards", "vs Forwards", "vs Centers"]);
    hinted(pagesNamed("club ")[0], "#roster-table", ["GP", "TS%"]);
    hinted(page("injuries"), "#inj-table", ["Price", "Next game", "Return", "Misses"]);
    hinted(page("prices"), "#price-table", ["Last-4 average"]);
    const final = pagesNamed("match ").find((doc) => doc.querySelector("table.box"))!;
    expect(hintText([...final.querySelectorAll("table.box th")].find((th) => squash(th.textContent) === "Fantasy pts")!)).toBeTruthy();
  });
});

describe("injury report on narrow screens", () => {
  it("explains Misses and Next game on the player card's own labels, as the headings are hidden there", () => {
    const labels = [...page("injuries").querySelectorAll("#inj-table tr[data-row] .card-label")];
    for (const name of ["Misses", "Next game"]) {
      const label = labels.find((l) => squash(l.textContent) === name);
      expect(label, name).toBeDefined();
      expect(hintText(label!), name).toBeTruthy();
    }
  });
});

/** Every sentence cut from a page note that defines a term, a formula, a rank direction or an edge case. */
const MOVED = [
  "PIR per game from the games played.",
  "PIR scored is what the club's own players make; PIR allowed is what all its opponents make, and the vs columns what opposing guards, forwards and centers make.",
  "Rank 1 is the highest, so in PIR allowed and the vs columns it is the weakest defence.",
  "Rank 1 allows the most PIR to that position, the weakest defence.",
  "Club totals per game, from the games played.",
  "Numbers are per-game averages unless it says otherwise.",
  "Break-even = the fantasy points he needs in his next game to hold his price.",
  "Score more and the price goes up.",
  "Score less and it goes down.",
  "Any = he is at the lowest price, 4.0 credits, so he holds it whatever he does.",
  "Last-4 average = his average fantasy points over his last four games.",
  "— in Break-even = he is out or his club has no game next round, so there is no break-even.",
  "Expected: Expected to play, but not confirmed.",
  "Game-time decision: The call is made just before the game.",
  "Not in squad: Was not in the squad for the last round played. The reason is unknown. This is not injury information.",
  "Doubtful: Unlikely to play, but there is a chance.",
  "Out: Will not play.",
  "Collected from club announcements and press reports.",
  "Likely to miss next round and the Next round view count Out, Doubtful and Not in squad.",
  "Questionable counts Expected and Game-time decision.",
  "Price is in credits.",
  "Next game shows the opponent, home (H) or away (A).",
  "Return and Misses count only from what the linked source says.",
  'Misses is the number of rounds the player is expected to sit out; a range such as 3–5 comes from a source that gives a range, "5+" means at least 5, and "?" means the source gives no return date or round.',
  "A player who is fit is not on it.",
  "The status is shown as the source reported it.",
  '"Not in squad" only means the player was left out of the squad in the last round played.',
  "A season with two clubs gets one row per club.",
  "The season with a dot is still being played, so its row will change.",
  "PIR its players make, PIR all its opponents make, and PIR opposing guards, forwards and centers make, per game played.",
  "Rank 1 is the highest: for what it allows, the weakest defence.",
  "Offence and defence are points per game with overtime included.",
  "Pace is the number of possessions per game, calculated from the official team totals of the box scores.",
  "GP = games played.",
  "TS% = true shooting, which counts twos, threes and free throws together.",
  "eFG% = shooting percentage that gives extra weight to threes.",
  "TOV% = share of possessions that end in a turnover.",
  "OREB% and DREB% = share of available offensive and defensive rebounds the team gets.",
  "FT rate = free throws attempted per field-goal attempt.",
  '"Opp." = what opponents do against the team.',
  "Ratings are points per 100 possessions.",
  "eFG% gives extra weight to threes.",
  "TOV% is the share of possessions lost to turnovers.",
  "OREB% and DREB% are the share of available rebounds taken.",
  "Club totals per game: everything opposing guards, forwards and centers score.",
  "Rank 1 allows the most, the weakest defence, as in the defence-vs-position table.",
  "Team is the league's team total: it also counts rebounds and turnovers credited to the team and fouls on the bench.",
  "Fantasy pts are the fantasy game's own scores.",
  "Fantasy pts: the fantasy game's own scores this season.",
  "Earlier seasons have none, so their points are worked out from the box score with the game's rule: PIR, plus 10% in a win.",
  "GP = games played against this opponent.",
  "Fantasy pts = fantasy points per game.",
  "Defence vs position: fantasy points the opponent allows to that position (#1 is the weakest defence).",
  "Fantasy points in the round for each credit of his price at its start; players with 15 or more minutes.",
  "Free throws are left out.",
  "Shots with no court position recorded are in no zone.",
  "The big number is points per shot from that zone.",
  "The bars rank him (0–100) against players with 20 or more shots from there.",
  "Payoff ranks are pulled toward the league average when the sample is small.",
  "One basket can count in two rows (a fast break after a steal, say), so the rows add up to more than his total.",
  "A player's numbers per 40 minutes, split by whether each teammate was on the court with him.",
  "A game is left out when its play-by-play record is incomplete.",
  "A teammate appears here after 40 minutes on the court with him and 40 without.",
  "The meanings are our reading of the box scores, not official rules.",
  "The best value in each row is highlighted.",
  "For credits and turnovers, lower is better.",
  "Consistency = how far his PIR swings from game to game (±, its standard deviation); it needs 5 games.",
];

describe("every removed sentence is on About", () => {
  it("has each one in About's main text", () => {
    const text = squash(about.querySelector("main")!.textContent);
    expect(MOVED.filter((s) => !text.includes(s))).toEqual([]);
  });

  it("puts each page's moved sentences in a section with an id", () => {
    const sections = [...about.querySelectorAll("#page-notes [id]")];
    expect(sections.length).toBeGreaterThan(10);
    for (const s of sections) expect(s.querySelector("h3"), s.id).not.toBeNull();
  });

  it("no longer has them in any page note, except the awards' meaning line on the round page", () => {
    const still = [...pages].flatMap(([name, doc]) =>
      notes(doc).flatMap((t) => MOVED.filter((s) => t.includes(s) && s !== "The meanings are our reading of the box scores, not official rules.").map((s) => `${name}: ${s}`)),
    );
    expect([...new Set(still)]).toEqual([]);
  });
});
