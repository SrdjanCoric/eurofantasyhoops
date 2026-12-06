import { render } from "@testing-library/react";
import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AboutRoute from "@/app/(site)/about/page";
import ClubRoute from "@/app/(site)/club/[code]/page";
import InjuriesRoute from "@/app/(site)/injuries/page";
import MatchRoute from "@/app/(site)/match/[id]/page";
import Home from "@/app/(site)/page";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PricesRoute from "@/app/(site)/prices/page";
import RoundPreviewRoute from "@/app/(site)/round-preview/page";
import sitemap from "@/app/sitemap";
import CompareTable from "@/components/CompareTable";
import LoginCard from "@/components/LoginCard";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { allPlayersProps } from "@/lib/all-players";
import { GLOSSARY, GLOSSARY_OWN } from "@/lib/glossary";
import { PHONE_SORTS, sortValue } from "@/lib/injury-filters";
import { COLUMNS, FOOTNOTE, injuryPageProps } from "@/lib/injury-page";
import { quickRead, shownPlayers, slotsFromAddress } from "@/lib/compare";
import { clubMeta, PRICES, roundMeta } from "@/lib/page-meta";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { clubProps, image } from "./club-helpers";
import { compareProps, FOUR } from "./compare-helpers";
import { FINAL, matchProps, SCHEDULED } from "./match-helpers";
import { props as previewProps } from "./round-preview-helpers";
import { builtPrices, pricesProps, renderPrices, text } from "./prices-helpers";
import { sampleData } from "./standings-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

/** Words that only a prediction uses. "Expected" alone stays: it is also an injury status. */
const FORECAST =
  /win chance|difficult|projected|projection|expected (change|margin|points|fantasy|possessions|next|price)|likely (risers|fallers|to cost)|round picks|game projection|\bpicks\b/i;

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const visible = (doc: Document) => {
  doc.querySelectorAll("script, style, template").forEach((el) => el.remove());
  return (doc.body.textContent ?? "").replace(/\s+/g, " ");
};
/** Every title attribute on the page: hover texts are read too. */
const titles = (doc: Document) => [...doc.querySelectorAll("[title]")].map((el) => el.getAttribute("title")).join(" | ");

const built = {
  home: () => parse(renderToStaticMarkup(Home())),
  preview: () => parse(renderToStaticMarkup(RoundPreviewRoute())),
  club: async (code = "bas") => parse(renderToStaticMarkup(await ClubRoute({ params: Promise.resolve({ code }) }))),
  match: async (id = SCHEDULED) => parse(renderToStaticMarkup(await MatchRoute({ params: Promise.resolve({ id }) }))),
  player: async (slug = "moses-wright") => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) }))),
  prices: () => parse(renderToStaticMarkup(PricesRoute())),
  injuries: () => parse(renderToStaticMarkup(InjuriesRoute())),
  about: () => parse(renderToStaticMarkup(AboutRoute())),
};

describe("predictions are switched off", () => {
  it("by the one switch, which stays in the code so they can come back", () => {
    expect(SHOW_PREDICTIONS).toBe(false);
  });
});

describe("no page shows a prediction", () => {
  it.each([
    ["the dashboard", built.home],
    ["the round preview", built.preview],
    ["a club page", () => built.club()],
    ["a match page before the game", () => built.match()],
    ["a match page after the game", () => built.match(FINAL)],
    ["a player page", () => built.player()],
    ["the price radar as built", built.prices],
    ["the injury report", built.injuries],
    ["About the numbers", built.about],
  ])("%s has no win chance, difficulty, projection, pick list or expected change", async (_, page) => {
    const doc = await page();
    expect(visible(doc)).not.toMatch(FORECAST);
    expect(titles(doc)).not.toMatch(FORECAST);
  });

  it("the dashboard round preview card says what it now holds", () => {
    const card = built.home().querySelector('[data-fold-id="dash-preview"] .pv-sub')!;
    expect(card.textContent).toBe("Tip-off times for every game of the round");
  });

  it("the all-players table has no Next 5 column, no note about it and no glossary entry for it", () => {
    const doc = built.home();
    const headings = [...doc.querySelectorAll("#players-table thead th")].map((th) => th.textContent);
    expect(headings).not.toContain("Next 5");
    expect(doc.querySelector("#players-table .n5")).toBeNull();
    expect(doc.querySelector(".anote")).toBeNull();
    expect(GLOSSARY.flatMap((g) => g.entries.map((e) => e.name))).not.toContain("Next 5");
    expect(GLOSSARY_OWN).not.toMatch(/difficulty/);
    expect(visible(doc)).not.toMatch(/schedule, form and value/);
  });

  it("the injury report's next game shows the opponent and venue with no difficulty chip", () => {
    const doc = built.injuries();
    const nextCells = [...doc.querySelectorAll("#inj-table tbody td a[href^='/match/']")];
    expect(nextCells.length).toBeGreaterThan(0);
    expect(doc.querySelector("#inj-table .fdr")).toBeNull();
    expect(FOOTNOTE).toBe(
      'Price is in credits. Next game shows the opponent, home (H) or away (A). Return and Misses count only from what the linked source says. Misses is the number of rounds the player is expected to sit out; a range such as 3–5 comes from a source that gives a range, "5+" means at least 5, and "?" means the source gives no return date or round. Click a column heading to sort.',
    );
  });

  it("the injury report sorts Next game by tip-off, soonest first, not by difficulty", () => {
    const data = sampleData();
    const rows = injuryPageProps(data, image).main.flatMap((c) => c.rows);
    const withNext = rows.filter((r) => r.next !== null);
    const dates = new Map(data.games.map((g) => [g.id, g.date]));
    for (const row of withNext) expect(sortValue(row, COLUMNS.indexOf("Next game"))).toBe(dates.get(row.next!.href.split("/")[2]) ?? null);
    expect(PHONE_SORTS.map((s) => s.label)).toContain("Sort: next game, soonest first");
    expect(PHONE_SORTS.map((s) => s.label)).not.toContain("Sort: easiest next game");
  });

  it("the round preview keeps the title, the games and the absences, and drops difficulty, picks and key games", () => {
    const doc = built.preview();
    const ids = [...doc.querySelectorAll("[data-fold-id]")].map((el) => el.getAttribute("data-fold-id"));
    expect(ids.filter((id) => !id!.startsWith("pv-abs-"))).toEqual(["pv-games", "pv-absences"]);
    expect(doc.querySelector("#difficulty-table")).toBeNull();
    expect(doc.querySelector("[data-access]")).toBeNull();
    expect(doc.querySelectorAll('[data-fold-id="pv-games"] a.gm').length).toBeGreaterThan(0);
  });

  it("a club page lists upcoming games with no difficulty chip or legend, and no schedule strength card", async () => {
    const doc = await built.club();
    const upcoming = doc.querySelector('[data-fold-id="cl-upcoming"]')!;
    expect(upcoming.querySelectorAll("a.lr").length).toBeGreaterThan(0);
    expect(upcoming.querySelector(".fdr")).toBeNull();
    expect(upcoming.querySelector(".legend")).toBeNull();
    expect(doc.querySelector('[data-fold-id="cl-schedule"]')).toBeNull();
    expect(doc.querySelector('[data-fold-id="cl-team-ratings"]')).not.toBeNull();
  });

  it("a match page before the game has no difficulty card, no game projection, no player difficulty column and no coach win chance", async () => {
    const doc = await built.match();
    const ids = [...doc.querySelectorAll("[data-fold-id]")].map((el) => el.getAttribute("data-fold-id"));
    expect(ids).not.toContain("mt-difficulty");
    expect(ids).not.toContain("mt-projection");
    expect(ids).toContain("mt-before");
    expect(ids).toContain("mt-absences");
    expect(doc.querySelector("[data-access]")).toBeNull();
    const headings = [...doc.querySelectorAll("table th")].map((th) => th.textContent);
    expect(headings).not.toContain("Player difficulty");
    expect(headings).toContain("Defence vs position");
    expect(doc.querySelector(".coach")?.textContent ?? "").not.toMatch(/win chance|margin/);
  });

  it("a player page's next games keep the round, opponent, home or away and the tip-off, with no marks", async () => {
    const doc = await built.player();
    const card = doc.querySelector('[data-fold-id="pl-next"]')!;
    // "dates" lets the shorter rows share the card's height, so no gap is left under them.
    expect(card.className).toBe("card pl-next dates");
    expect(card.querySelector(".ch .cs")).toBeNull();
    expect(card.querySelector(".foot")).toBeNull();
    const rows = [...card.querySelectorAll(".ng")];
    expect(rows).toHaveLength(5);
    const data = sampleData();
    const fixtures = data.difficulty.clubs.MIL.slice(0, 5);
    rows.forEach((row, i) => {
      expect(row.querySelector(".rd")!.textContent).toBe(`R${fixtures[i].round}`);
      expect(row.querySelector(".ha")!.textContent).toBe(fixtures[i].home ? "(home)" : "(away)");
      expect(row.querySelector(".when")!.textContent).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} \w{3} \d{2}:\d{2}$|^TBC$/);
      expect(row.querySelector(".marks")).toBeNull();
      expect(row.querySelector(".fdr")).toBeNull();
    });
    const summary = card.getAttribute("data-summary") ?? card.querySelector(".fsum")?.textContent ?? "";
    expect(summary).not.toMatch(/difficulty/);
  });

  it("the comparison table shows the next opponent with no difficulty chip or highlight, and no 'easiest next opponent' tile", () => {
    const props = compareProps();
    const shown = shownPlayers(slotsFromAddress(`?players=${FOUR.join(",")}`, props.players), props.players);
    const { container } = render(<CompareTable shown={shown} season="2026-27" />);
    const row = [...container.querySelectorAll("#compare-table tbody tr")].find((tr) => tr.firstElementChild!.textContent === "Next opponent")!;
    expect(row.querySelector(".fdr")).toBeNull();
    expect(row.querySelector(".hi")).toBeNull();
    expect(container.textContent).not.toMatch(/Difficulty/);
    expect(quickRead(shown).map((t) => t.label)).not.toContain("Easiest next opponent");
  });

  it("the sign-in card does not offer projections or round picks", () => {
    const { container } = render(<LoginCard configured />);
    expect(container.textContent).not.toMatch(/projections|round picks/i);
  });

  it("About the numbers keeps the measured rules and the break-even, and drops every prediction section", () => {
    const doc = built.about();
    const sections = [...doc.querySelectorAll("[data-formula] h3")].map((h) => h.textContent);
    expect(sections).toEqual([
      "Defence vs position",
      "Player roles",
      "Consistency numbers",
      "Round awards",
      "Price radar: break-even",
      "Team advanced numbers",
    ]);
    expect(visible(doc)).toMatch(/break-even/);
    expect(visible(doc)).not.toMatch(/estimate/i);
  });

  it("page descriptions no longer promise difficulty, picks or likely price moves", () => {
    expect(PRICES.description).not.toMatch(FORECAST);
    expect(roundMeta(sampleData()).description).not.toMatch(FORECAST);
    expect(roundMeta(sampleData((d) => (d.roundPreview.round = null))).description).not.toMatch(FORECAST);
    expect(clubMeta(sampleData(), "BAS")!.description).not.toMatch(FORECAST);
  });
});

describe("no prediction reaches the page's data either", () => {
  it("hands the browser no win chance, difficulty, pick or key game in the props of client components", () => {
    const match = matchProps(SCHEDULED);
    expect(match.overview.state === "scheduled" && match.overview.outlook).toBeNull();
    expect(match.comparison.projection).toBeNull();
    for (const card of [match.fantasy!.home, match.fantasy!.away]) {
      expect(card.rows.every((r) => r.difficulty === null)).toBe(true);
      expect(card.coach === null || (card.coach.winChance === null && card.coach.margin === null)).toBe(true);
    }
    const preview = previewProps();
    expect(preview.difficulty).toEqual([]);
    expect(preview.keyGames).toEqual([]);
    expect(preview.picks).toBeNull();
    expect(clubProps("BAS").upcoming.every((r) => r.level === null)).toBe(true);
    expect(allPlayersProps(sampleData(), image).rows.every((r) => r.next5.length === 0)).toBe(true);
  });
});

describe("the projections page is gone", () => {
  it("has no route, so the build makes no projections/index.html", () => {
    expect(existsSync("app/(site)/projections/page.tsx")).toBe(false);
    expect(existsSync("app/(site)/_projections/page.tsx")).toBe(true);
  });

  it("has no nav pill and no footer link", () => {
    const header = parse(renderToStaticMarkup(<SiteHeader season="2026-27" />));
    const footer = parse(renderToStaticMarkup(<SiteFooter />));
    for (const doc of [header, footer]) {
      expect(doc.querySelector('a[href="/projections/"]')).toBeNull();
      expect(doc.body.textContent).not.toMatch(/Projections/);
    }
  });

  it("is not in the sitemap", () => {
    expect(sitemap().map((e) => e.url)).not.toContain("https://eurofantasyhoops.com/projections/");
  });

  it("is linked from no built page", async () => {
    for (const doc of [built.home(), built.preview(), await built.club(), await built.match(), await built.player(), built.prices(), built.about()]) {
      expect(doc.querySelector('a[href^="/projections"]')).toBeNull();
    }
  });
});

describe("the price radar shows only measured prices and the break-even", () => {
  it("has a lead about measured prices", () => {
    const doc = built.prices();
    expect(doc.querySelector(".pagehead p")!.textContent).toBe(
      "Credits now, the real price changes so far this season, and the break-even: the fantasy points each player needs in his next game to hold his price.",
    );
  });

  it("shows no risers, fallers or featured player, and a table of credits, real changes, last-4 average and break-even", () => {
    const view = renderPrices();
    expect(view.$('[data-fold-id="pr-risers"]')).toBeNull();
    expect(view.$('[data-fold-id="pr-fallers"]')).toBeNull();
    expect(view.$('[data-fold-id="pr-history"]')).toBeNull();
    expect(view.$('[data-fold-id="pr-numbers"]')).toBeNull();
    expect(view.$("#pr-notice")).toBeNull();
    expect(view.headers()).toEqual(["Player", "Credits now", "This season", "Last change", "Last-4 average", "Break-even"]);
    expect(view.header("Credits now")).toHaveAttribute("aria-sort", "descending");
    expect(text(view.cell("Moses Wright", "Break-even"))).toBe("15.7");
    expect(view.$("#price-table .st-out")).toBeNull();
    expect(text(view.$("#pr-note"))).not.toMatch(FORECAST);
    expect(text(view.$("#pr-note"))).toMatch(/^Break-even = the fantasy points he needs in his next game to hold his price\./);
    expect(view.container.textContent).not.toMatch(FORECAST);
  });

  it("explains a missing break-even without talking about an estimate", () => {
    const view = renderPrices({ props: pricesProps((d) => Object.assign(d.prices.model, { available: false, reason: "too_few_moves" })) });
    expect(text(view.$("#pr-notice"))).toBe("Not enough price changes yet to work out break-even scores.");
    expect(view.container.textContent).not.toMatch(/estimate/i);
  });

  it("keeps the table's headings in the signed-out backdrop free of a forecast column", () => {
    const doc = builtPrices();
    expect(doc.body.textContent).not.toMatch(/Expected next/);
    expect(visible(built.prices())).not.toMatch(/Expected next/);
  });
});
