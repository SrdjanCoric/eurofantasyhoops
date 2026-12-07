import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import CompareRoute from "@/app/(site)/compare/page";
import MatchRoute from "@/app/(site)/match/[id]/page";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PricesRoute from "@/app/(site)/prices/page";
import ProjectionsRoute from "@/app/(site)/_projections/page";
import RoundRoute from "@/app/(site)/round/[n]/page";
import RoundPreviewRoute from "@/app/(site)/round-preview/page";
import ComparePage from "@/components/ComparePage";
import FoldPage from "@/components/FoldPage";
import type { LockProps } from "@/components/LockedBlock";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import PlayerShotMap from "@/components/PlayerShotMap";
import PlayerShotZones from "@/components/PlayerShotZones";
import PlayerTeammates from "@/components/PlayerTeammates";
import PricesPage from "@/components/PricesPage";
import ProjectionsPage from "@/components/ProjectionsPage";
import { playerPageProps } from "@/lib/player-page";
import { coveredRounds, projectionsIntro } from "@/lib/projections";
import { pricesLead } from "@/lib/prices";
import { image } from "./club-helpers";
import { builtCompare } from "./compare-helpers";
import { builtMatch, FINAL, matchProps, SCHEDULED } from "./match-helpers";
import { lockFor, playerLocks, readPlayerMemberFiles } from "./member-helpers";
import { builtPrices, pricesProps } from "./prices-helpers";
import { builtProjections, projectionsProps } from "./projections-helpers";
import { PICKS_LOCK, props as previewProps } from "./round-preview-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";
import RoundPreviewPage from "@/components/RoundPreviewPage";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const SLUG = "moses-wright";

const built = {
  compare: () => parse(renderToStaticMarkup(CompareRoute())),
  projections: () => parse(renderToStaticMarkup(ProjectionsRoute())),
  prices: () => parse(renderToStaticMarkup(PricesRoute())),
  preview: () => parse(renderToStaticMarkup(RoundPreviewRoute())),
  round: async () => parse(renderToStaticMarkup(await RoundRoute({ params: Promise.resolve({ n: "16" }) }))),
  player: async () => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug: SLUG }) }))),
  match: async (id = SCHEDULED) => parse(renderToStaticMarkup(await MatchRoute({ params: Promise.resolve({ id }) }))),
};

/** What a locked block shows a signed-out visitor: heading, line and the sign-in link back to `path`. */
function lockOf(block: Element | null) {
  const box = block?.querySelector(".locked > .lockmsg > .lockbox");
  return box
    ? [box.querySelector("h3")!.textContent, box.querySelector("p")!.textContent, box.querySelector("a.btn")!.getAttribute("href")]
    : null;
}

describe("the three tool pages as built", () => {
  // Accounts are switched off: the built pages show their numbers to everyone, with no lock.
  it.each([
    ["/compare/", built.compare, "Player comparison", "#slots", []],
    ["/projections/", built.projections, "Expected points", "#proj-table tbody tr", []],
    // The Coaches section follows the price radar; it is public data and was never locked.
    ["/prices/", built.prices, "Price radar", "#price-table tbody tr", ["coaches"]],
  ])("%s shows its heading with no tag, its lead and its numbers open to everyone", (_, page, heading, numbers, after) => {
    const doc = page();
    const main = doc.querySelector("main")!;
    expect(main.querySelector(".pagehead h1")!.textContent).toBe(heading);
    expect(main.querySelector(".pagehead h1 .tag-small")).toBeNull();
    expect(main.querySelector(".pagehead p")!.textContent).not.toBe("");
    expect(main.querySelector("[data-access], .locked")).toBeNull();
    expect([...main.children].map((el) => el.className)).toEqual(["pagehead", "access-open", ...after]);
    expect(main.querySelector(numbers)).not.toBeNull();
    expect(lockOf(main)).toBeNull();
  });

  it.each([
    ["the player comparison", (lock: LockProps) => <ComparePage lock={lock} data={null} />, "compare", "/compare/"],
    ["projections", (lock: LockProps) => <ProjectionsPage lock={lock} intro="x" data={null} />, "projections", "/projections/"],
    ["the price radar", (lock: LockProps) => <PricesPage lock={lock} lead="x" asOf={null} data={null} />, "price-radar", "/prices/"],
  ] as const)("with a lock (accounts on) and no numbers, %s is one locked block with the Login tag and the access marker", (label, page, id, path) => {
    const doc = parse(renderToStaticMarkup(<FoldPage kind="compare">{page(lockFor(id, path))}</FoldPage>));
    expect(doc.querySelector(".pagehead h1 .tag-small")!.textContent).toBe("Login");
    const blocks = doc.querySelectorAll("[data-access]");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].className).toBe("locked");
    expect(blocks[0].getAttribute("data-access")).toBe("member");
    expect(lockOf(doc.body)).toEqual([`Sign in to see ${label}`, "Free account. No payment.", `/login/?next=${encodeURIComponent(path)}`]);
    expect(doc.querySelector(".locked > .content > .card.flush > table")).not.toBeNull();
  });

  it("keeps the lead text of /projections/ and /prices/, worked out from the public data", () => {
    const data = sampleData();
    expect(coveredRounds(data)).toEqual(data.projections.rounds);
    expect(built.projections().querySelector(".pagehead p")!.textContent).toBe(projectionsIntro(data.projections.rounds));
    expect(built.projections().querySelector(".pagehead p")!.textContent).toBe(projectionsProps().intro);
    expect(built.prices().querySelector(".pagehead .lead")!.textContent).toBe(pricesLead(data.prices.after_round));
    expect(built.prices().querySelector(".pagehead .lead")!.textContent).toBe(pricesProps().lead);
    expect(built.prices().querySelector(".pagehead .asof")!.textContent).toBe("Prices as of 4 Dec 2026");
  });

  it("works the covered rounds out as the export does: the first game not played and not yet started, and the two rounds after it that the schedule has", () => {
    const data = sampleData();
    const at = (iso: string) => ({ ...data, meta: { ...data.meta, generated_at: iso } });
    const r16 = data.games.filter((g) => g.round === 16 && g.date !== null).map((g) => g.date!).sort();
    expect(coveredRounds(at(r16[0]))).toEqual([16, 17, 18]);
    // Once round 16's last game has tipped off, round 16 is no longer covered even though it is not played.
    const after = new Date(Date.parse(r16[r16.length - 1]) + 1000).toISOString();
    expect(coveredRounds(at(after))[0]).toBe(17);
    const lastRound = Math.max(...data.games.map((g) => g.round));
    const onlyLast = { ...data, games: data.games.map((g) => (g.round < lastRound ? { ...g, played: true } : g)) };
    expect(coveredRounds({ ...onlyLast, meta: { ...data.meta, generated_at: "2000-01-01T00:00:00Z" } })).toEqual([lastRound]);
    expect(coveredRounds({ ...data, games: data.games.map((g) => ({ ...g, played: true })) })).toEqual([]);
  });
});

describe("the three tool pages handed their numbers", () => {
  it("show their full content inside the marked block, and no lock", () => {
    for (const doc of [builtCompare(), builtProjections(), builtPrices()]) {
      const block = doc.querySelector("[data-access]")!;
      expect(block.className).toBe("access-open");
      expect(block.getAttribute("data-access")).toBe("member");
      expect(doc.querySelector(".locked")).toBeNull();
      expect(doc.querySelector(".pagehead h1 .tag-small")!.textContent).toBe("Login");
    }
    expect(builtCompare().querySelector("[data-access] #slots")).not.toBeNull();
    expect(builtProjections().querySelectorAll("[data-access] #proj-table tbody tr").length).toBeGreaterThan(0);
    expect(builtPrices().querySelectorAll("[data-access] #price-table tbody tr").length).toBeGreaterThan(0);
    expect(builtPrices().querySelector(".pagehead .asof")!.textContent).toBe("Prices as of 4 Dec 2026");
  });

  it("show a paid block's tag as Paid", () => {
    const paid = { access: { level: "paid" as const, label: "projections" }, path: "/projections/" };
    const doc = parse(
      renderToStaticMarkup(
        <FoldPage kind="projections">
          <ProjectionsPage lock={paid} intro="x" data={null} />
        </FoldPage>,
      ),
    );
    expect(doc.querySelector("h1 .tag-small")!.textContent).toBe("Paid");
    expect(doc.querySelector("[data-access]")!.getAttribute("data-access")).toBe("paid");
    expect(lockOf(doc.body)).toEqual(["Sign in to see projections", "Needs a paid plan.", "/login/?next=%2Fprojections%2F"]);
  });
});

describe("the round preview's 'For players' card", () => {
  const card = (doc: Document) => [...doc.querySelectorAll("h2")].find((h) => h.textContent === "For players")!.closest("section")!;

  it("is built open on /round-preview/ and /round/<n>/: its three lists, no tag, no marker and no lock", async () => {
    for (const doc of [built.preview(), await built.round()]) {
      const c = card(doc);
      expect(c.getAttribute("data-access")).toBeNull();
      expect(c.querySelector(".tag-small")).toBeNull();
      expect(lockOf(c)).toBeNull();
      expect(c.querySelectorAll(".picks a.pk")).toHaveLength(9);
    }
  });

  it("with a lock (accounts on) and no picks, is locked with its tag, the marker and a sign-in link back to the page", () => {
    const doc = parse(
      renderToStaticMarkup(
        <FoldPage kind="round" foldAll>
          <RoundPreviewPage {...previewProps()} picks={null} picksLock={PICKS_LOCK} />
        </FoldPage>,
      ),
    );
    const c = card(doc);
    expect(c.getAttribute("data-access")).toBe("member");
    expect(c.querySelector(".ch .tag-small")!.textContent).toBe("Login");
    expect(lockOf(c)).toEqual(["Sign in to see the picks", "Free account. No payment.", "/login/?next=%2Fround-preview%2F"]);
    expect(c.querySelector(".picks, a.pk")).toBeNull();
  });

  it("keeps the public cards of the page with their numbers", () => {
    const doc = built.preview();
    expect(doc.querySelectorAll('[data-fold-id="pv-games"] a.gm')).toHaveLength(10);
    expect(doc.querySelectorAll("#difficulty-table tbody tr")).toHaveLength(20);
    expect(doc.querySelector('[data-fold-id="pv-absences"]')).not.toBeNull();
    expect(doc.querySelector('[data-fold-id="pv-key"]')).not.toBeNull();
  });

  it("shows its three lists when handed the picks, still marked", () => {
    const { container } = render(
      <FoldPage kind="round" foldAll>
        <RoundPreviewPage {...previewProps()} picksLock={PICKS_LOCK} />
      </FoldPage>,
    );
    const c = [...container.querySelectorAll("h2")].find((h) => h.textContent === "For players")!.closest("section")!;
    expect(c.getAttribute("data-access")).toBe("member");
    expect(c.querySelector(".locked")).toBeNull();
    expect(c.querySelectorAll(".picks a.pk")).toHaveLength(9);
  });
});

describe("the player page's three locked cards", () => {
  const CARDS = [
    ["pl-shotmap", "Shot map points by situation Login", "the shot map"],
    ["pl-shotchoice", "Shot choice by zone Login", "shot choice by zone"],
  ] as const;

  it("are built open with their headings and numbers, no tags, markers or locks, and every other card keeps its numbers", async () => {
    const doc = await built.player();
    for (const [id, heading] of [
      ["pl-shotmap", "Shot map points by situation"],
      ["pl-shotchoice", "Shot choice by zone"],
    ]) {
      const c = doc.querySelector(`[data-fold-id="${id}"]`)!;
      expect(c.getAttribute("data-access")).toBeNull();
      expect(c.querySelector(".ch .ct")!.textContent).toBe(heading);
      expect(lockOf(c)).toBeNull();
    }
    expect(doc.querySelector('[data-fold-id="pl-shotmap"] svg.court')).not.toBeNull();
    expect(doc.querySelectorAll('[data-fold-id="pl-shotchoice"] .zone')).toHaveLength(5);
    const teammates = doc.querySelector("section.pl-teammates")!;
    expect(teammates.getAttribute("data-access")).toBeNull();
    expect(teammates.querySelector("h2")!.textContent).toBe("With and without teammates per 40 minutes");
    expect(teammates.querySelector("select")).not.toBeNull();
    expect(doc.querySelectorAll("[data-access], .locked")).toHaveLength(0);
    expect(doc.querySelectorAll("#games-table tbody tr").length).toBeGreaterThan(0);
    expect(doc.querySelector('[data-fold-id="pl-fpts"]')!.textContent).toMatch(/\d/);
  });

  it("with locks (accounts on) and no files, are locked with their headings, tags and markers", () => {
    const props = playerPageProps(sampleData(), SLUG, image, SAMPLE)!;
    const doc = parse(renderToStaticMarkup(<PlayerPage {...props} cards={playerCards(props, playerLocks(SLUG))} />));
    for (const [id, heading, label] of CARDS) {
      const c = doc.querySelector(`[data-fold-id="${id}"]`)!;
      expect(c.getAttribute("data-access")).toBe("member");
      expect(c.querySelector(".ch .ct")!.textContent).toBe(heading);
      expect(lockOf(c)).toEqual([`Sign in to see ${label}`, "Free account. No payment.", "/login/?next=%2Fplayer%2Fmoses-wright%2F"]);
    }
    expect(doc.querySelector('[data-fold-id="pl-shotchoice"] .ch .cs')).toBeNull();
    const teammates = doc.querySelector("section.pl-teammates")!;
    expect(teammates.getAttribute("data-access")).toBe("member");
    expect(teammates.querySelector("h2")!.textContent).toBe("With and without teammates per 40 minutes Login");
    expect(teammates.querySelector("select")).toBeNull();
    expect(lockOf(teammates)).toEqual(["Sign in to see on/off numbers", "Free account. No payment.", "/login/?next=%2Fplayer%2Fmoses-wright%2F"]);
    expect(doc.querySelectorAll("[data-access]")).toHaveLength(3);
  });

  it("show their full content when handed the member files, still marked and tagged", () => {
    const files = readPlayerMemberFiles(SAMPLE, SLUG);
    const props = playerPageProps(sampleData(), SLUG, image, SAMPLE, files)!;
    const { container } = render(<PlayerPage {...props} cards={playerCards(props, playerLocks(SLUG))} />);
    expect(container.querySelector(".locked")).toBeNull();
    expect([...container.querySelectorAll("[data-access]")].map((el) => el.getAttribute("data-access"))).toEqual(["member", "member", "member"]);
    expect(container.querySelector('[data-fold-id="pl-shotmap"] svg.court')).not.toBeNull();
    expect(container.querySelectorAll('[data-fold-id="pl-shotchoice"] .zone')).toHaveLength(5);
    expect(container.querySelectorAll("section.pl-teammates tbody tr").length).toBe(files.onoff!.rows.length);
    expect(container.querySelectorAll(".tag-small")).toHaveLength(3);
  });

  it("each draw the lock without data and the card with it, on their own", () => {
    const lock = lockFor("shot-map", "/player/x/");
    const shots = readPlayerMemberFiles(SAMPLE, SLUG).shots!;
    const inPage = (card: ReactNode) => render(<FoldPage kind="player">{card}</FoldPage>).container;
    const locked = inPage(<PlayerShotMap lock={lock} season="2026-27" data={null} />);
    expect(locked.querySelector(".locked")).not.toBeNull();
    expect(locked.querySelector(".ch .cs")!.textContent).toBe("2026-27");
    for (const node of [
      inPage(<PlayerShotZones lock={lockFor("shot-zones", "/player/x/")} data={null} />),
      render(<PlayerTeammates lock={lockFor("with-without", "/player/x/")} data={null} />).container,
    ]) {
      expect(node.querySelector(".locked")).not.toBeNull();
      expect(node.querySelector("[data-access]")!.getAttribute("data-access")).toBe("member");
    }
    expect(shots.shots.length).toBeGreaterThan(0);
  });
});

describe("the match page's Game projection card", () => {
  it("is built open on an unplayed game, last on the Comparison tab, with its numbers and no tag, marker or lock", async () => {
    const doc = await built.match();
    const tab = [...doc.querySelectorAll("#tab-compare [data-fold-id]")];
    const card = tab[tab.length - 1];
    expect(card.getAttribute("data-fold-id")).toBe("mt-projection");
    expect(card.getAttribute("data-access")).toBeNull();
    expect(card.querySelector(".ct")!.textContent).toBe("Game projection");
    expect(lockOf(card)).toBeNull();
    expect(card.querySelectorAll(".cmp")).toHaveLength(4);
    expect(doc.querySelectorAll("[data-access]")).toHaveLength(0);
    expect(doc.querySelector('[data-fold-id="mt-basics"] .cmp')).not.toBeNull();
    expect(doc.querySelector('[data-fold-id="mt-basics"]')!.textContent).toMatch(/\d/);
  });

  it("with a lock (accounts on) and no numbers, is locked with its tag and marker", () => {
    const props = matchProps(SCHEDULED);
    const doc = builtMatch({ ...props, comparison: { ...props.comparison, projection: { numbers: null } } });
    const card = doc.querySelector('[data-fold-id="mt-projection"]')!;
    expect(card.getAttribute("data-access")).toBe("member");
    expect(card.querySelector(".ct")!.textContent).toBe("Game projection Login");
    expect(lockOf(card)).toEqual(["Sign in to see the game projection", "Free account. No payment.", "/login/?next=%2Fmatch%2FE2026-150%2F"]);
  });

  it("is not on a finished game's page", async () => {
    const doc = await built.match(FINAL);
    expect(doc.querySelector('[data-fold-id="mt-projection"]')).toBeNull();
    expect(doc.querySelector("[data-access]")).toBeNull();
  });

  it("shows the projection when handed the file, still marked", () => {
    const card = builtMatch(matchProps(SCHEDULED)).querySelector('[data-fold-id="mt-projection"]')!;
    expect(card.getAttribute("data-access")).toBe("member");
    expect(card.querySelector(".locked")).toBeNull();
    expect(card.querySelectorAll(".cmp")).toHaveLength(4);
  });
});
