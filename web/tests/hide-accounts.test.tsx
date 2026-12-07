import { fireEvent, render, waitFor, within } from "@testing-library/react";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import AboutRoute from "@/app/(site)/about/page";
import ClubRoute from "@/app/(site)/club/[code]/page";
import CompareRoute from "@/app/(site)/compare/page";
import InjuriesRoute from "@/app/(site)/injuries/page";
import MatchRoute from "@/app/(site)/match/[id]/page";
import Home from "@/app/(site)/page";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PricesRoute from "@/app/(site)/prices/page";
import PrivacyRoute from "@/app/(site)/privacy/page";
import { GET as robotsGet } from "@/app/robots.txt/route";
import RoundPreviewRoute from "@/app/(site)/round-preview/page";
import AllPlayersTable from "@/components/AllPlayersTable";
import FoldPage from "@/components/FoldPage";
import PlayerShotMap from "@/components/PlayerShotMap";
import PlayerShotZones from "@/components/PlayerShotZones";
import PlayerTeammates from "@/components/PlayerTeammates";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { NO_SHOTS_SEASON } from "@/lib/shot-map";
import { sitemapPaths } from "@/lib/sitemap";
import { NO_SHARED_MINUTES } from "@/lib/teammates";
import { small } from "./all-players-helpers";
import { FINAL, SCHEDULED } from "./match-helpers";
import { sampleData } from "./standings-helpers";
import { layoutHtml } from "./text-page-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

const WEB = path.resolve(".");
const SLUG = "moses-wright";

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const inLayout = (page: React.ReactNode) => parse(layoutHtml(page));
const visible = (doc: Document) => {
  doc.querySelectorAll("script, style, template").forEach((el) => el.remove());
  return (doc.body.textContent ?? "").replace(/\s+/g, " ");
};

/** Every page the build makes, inside the site layout, as its HTML. */
const PAGES: [string, () => Promise<Document> | Document][] = [
  ["the dashboard", () => inLayout(Home())],
  ["the round preview", () => inLayout(RoundPreviewRoute())],
  ["a club page", async () => inLayout(await ClubRoute({ params: Promise.resolve({ code: "bas" }) }))],
  ["a match page before the game", async () => inLayout(await MatchRoute({ params: Promise.resolve({ id: SCHEDULED }) }))],
  ["a match page after the game", async () => inLayout(await MatchRoute({ params: Promise.resolve({ id: FINAL }) }))],
  ["a player page", async () => inLayout(await PlayerRoute({ params: Promise.resolve({ slug: SLUG }) }))],
  ["the player comparison", () => inLayout(CompareRoute())],
  ["the price radar", () => inLayout(PricesRoute())],
  ["the injury report", () => inLayout(InjuriesRoute())],
  ["About the numbers", () => inLayout(AboutRoute())],
  ["Privacy", () => inLayout(PrivacyRoute())],
];

const ACCOUNT_LINK = 'a[href^="/login"], a[href^="/account"]';
const LOCK = '.locked, .lockmsg, .lockbox, [data-access], [href*="/login/?next="]';

/** The small "Login" or "Paid" tags a locked block's heading carried. */
const accessTags = (doc: Document) => [...doc.querySelectorAll(".tag-small")].filter((t) => /^(Login|Paid)$/.test(t.textContent ?? ""));

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("no sign-in or account entry", () => {
  it("the header has no Sign in or Account button", () => {
    const doc = parse(renderToStaticMarkup(<SiteHeader season="E2026" />));
    expect(doc.querySelector(ACCOUNT_LINK)).toBeNull();
    expect(doc.querySelector(".btn.acct, .acct-av")).toBeNull();
    expect(visible(doc)).not.toMatch(/Sign in|Account/);
  });

  it("the footer links to neither the sign-in page nor the account page", () => {
    const doc = parse(renderToStaticMarkup(<SiteFooter />));
    expect(doc.querySelector(ACCOUNT_LINK)).toBeNull();
    expect(visible(doc)).not.toMatch(/Sign in|Your account/);
  });

  it.each(PAGES)("%s links to neither page", async (_, page) => {
    expect((await page()).querySelector(ACCOUNT_LINK)).toBeNull();
  });

  // The privacy page says there are no accounts; tests/privacy-page.test.tsx reads its words.
  it.each(PAGES.filter(([name]) => name !== "Privacy"))("%s never mentions signing in or an account", async (_, page) => {
    expect(visible(await page())).not.toMatch(/sign in|sign-in|log in|free account|account/i);
  });

  it("builds neither /login/ nor /account/, while their code stays in hidden folders", () => {
    for (const route of ["login", "account"]) {
      expect(existsSync(path.join(WEB, "app", "(site)", route))).toBe(false);
      expect(existsSync(path.join(WEB, "app", "(site)", `_${route}`, "page.tsx"))).toBe(true);
    }
  });

  it("lists neither page in the sitemap or in robots.txt", async () => {
    const paths = sitemapPaths(sampleData());
    expect(paths.filter((p) => p.startsWith("/login") || p.startsWith("/account"))).toEqual([]);
    const rules = await robotsGet().text();
    expect(rules).not.toMatch(/login|account/);
  });
});

describe("every stat that was locked is open to everyone", () => {
  it.each(PAGES)("%s has no lock, blur, Login tag or access marker", async (_, page) => {
    const doc = await page();
    expect(doc.querySelector(LOCK)).toBeNull();
    expect(accessTags(doc)).toEqual([]);
    expect(visible(doc)).not.toMatch(/Sign in to see|Not included in your plan|Needs a paid plan/);
  });

  it("the player comparison carries its numbers in the page and shows them for the players in the address", async () => {
    window.history.replaceState(null, "", "/compare/?players=sasha-vezenkov,moses-wright");
    const view = render(CompareRoute());
    await waitFor(() => expect(view.container.querySelectorAll("#compare-table tbody tr").length).toBeGreaterThan(0));
    const cells = [...view.container.querySelectorAll("#compare-table tbody td")].map((td) => td.textContent ?? "");
    expect(cells.some((c) => /\d/.test(c))).toBe(true);
    expect(view.container.querySelector("h1")!.textContent).toBe("Player comparison");
  });

  it("the price radar shows its price table in the built page", () => {
    const doc = parse(renderToStaticMarkup(PricesRoute()));
    expect(doc.querySelectorAll("#price-table tbody tr").length).toBeGreaterThan(0);
    expect(doc.querySelector("h1")!.textContent).toBe("Price radar");
    expect(doc.querySelector(".pagehead .asof")!.textContent).toMatch(/^Prices as of /);
  });

  it("a player page shows the shot map, shot choice by zone and on/off numbers in the built page", async () => {
    const doc = parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug: SLUG }) })));
    const shotMap = doc.querySelector('[data-fold-id="pl-shotmap"]')!;
    expect(shotMap.querySelector(".ch .ct")!.textContent).toBe("Shot map points by situation");
    expect(shotMap.querySelectorAll(".court circle.made, .court circle.miss").length).toBeGreaterThan(0);
    expect(shotMap.querySelectorAll("tbody tr").length).toBeGreaterThan(0);
    const zones = doc.querySelector('[data-fold-id="pl-shotchoice"]')!;
    expect(zones.querySelector(".ch .ct")!.textContent).toBe("Shot choice by zone");
    expect(zones.querySelectorAll(".zone").length).toBeGreaterThan(0);
    const teammates = doc.querySelector("section.pl-teammates")!;
    expect(teammates.querySelector("h2")!.textContent).toBe("With and without teammates per 40 minutes");
    expect(teammates.querySelector("select")).not.toBeNull();
    expect(teammates.querySelectorAll("tbody tr").length).toBeGreaterThan(0);
  });

  it("a card with no file for the player says there is nothing yet, with no lock", () => {
    const doc = parse(
      renderToStaticMarkup(
        <FoldPage kind="player">
          <PlayerShotMap season="2026-27" data={null} />
          <PlayerShotZones data={null} />
          <PlayerTeammates data={null} surname="Wright" />
        </FoldPage>,
      ),
    );
    expect(doc.querySelector(LOCK)).toBeNull();
    expect(doc.querySelector('[data-fold-id="pl-shotmap"] .empty-line')!.textContent).toBe(NO_SHOTS_SEASON);
    expect(doc.querySelector('[data-fold-id="pl-shotchoice"] .empty-line')!.textContent).toBe(NO_SHOTS_SEASON);
    expect(doc.querySelector(".pl-teammates .empty-line")!.textContent).toBe(NO_SHARED_MINUTES);
  });
});

describe("followed players stay in the visitor's browser", () => {
  it("a star press is kept in the browser's list and sends nothing anywhere", async () => {
    const fetched = vi.fn(() => Promise.reject(new Error("no network")));
    vi.stubGlobal("fetch", fetched);
    window.localStorage.setItem("efh-follow", JSON.stringify([]));
    const props = small(3, (r, i, d) => {
      const p = d.players.find((x) => x.code === r.code)!;
      r.code = p.code = `C${i + 1}`;
    });
    const view = render(<AllPlayersTable {...props} />);
    const first = { code: "C1" };
    const star = within(view.container).getByRole("button", { name: "Follow P1" });
    fireEvent.click(star);
    await waitFor(() => expect(star.getAttribute("aria-pressed")).toBe("true"));
    expect(JSON.parse(window.localStorage.getItem("efh-follow")!)).toEqual([first.code]);
    fireEvent.click(star);
    expect(JSON.parse(window.localStorage.getItem("efh-follow")!)).toEqual([]);
    expect(fetched).not.toHaveBeenCalled();
  });
});

/** Modules no built page may reach: the sign-in service, the account sync, the locked-data fetch and the account button. */
const FORBIDDEN_FILES = [
  "lib/supabase.ts",
  "lib/follow-sync.ts",
  "lib/member-file.ts",
  "lib/account-plan.ts",
  "lib/account-actions.ts",
  "lib/login.ts",
  "components/MemberBlocks.tsx",
  "components/AccountButton.tsx",
  "components/FollowSync.tsx",
  "components/LoginCard.tsx",
  "components/AccountView.tsx",
];
const FORBIDDEN_PACKAGES = ["@supabase/supabase-js"];

/** The entry files of every built route: app/ files Next turns into pages, skipping folders whose name starts with "_" (not routed). */
function routeEntries(dir = path.join(WEB, "app")): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name.startsWith("_") ? [] : routeEntries(full);
    return /^(page|layout|not-found|sitemap|robots|route)\.tsx?$/.test(name) ? [full] : [];
  });
}

const IMPORT = /(?:import|export)\s[^"';]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;

function resolve(spec: string, from: string): string | null {
  const base = spec.startsWith("@/") ? path.join(WEB, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (base === null) return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Every local module and package the built routes import, directly or through other modules. */
function importGraph(): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = routeEntries();
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    if (!/\.tsx?$/.test(file)) continue;
    for (const m of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3];
      const local = resolve(spec, file);
      if (local) queue.push(local);
      else if (!spec.startsWith(".") && !spec.startsWith("@/")) packages.add(spec);
    }
  }
  return { files, packages };
}

describe("no page talks to Supabase or the locked-data function", () => {
  it("no built route imports the sign-in service, the account sync, the locked-data fetch or the account parts", () => {
    const { files, packages } = importGraph();
    const reached = [...files].map((f) => path.relative(WEB, f).split(path.sep).join("/"));
    expect(reached).toContain("components/AllPlayersTable.tsx");
    expect(reached).toContain("components/PlayerShotMap.tsx");
    expect(reached.filter((f) => FORBIDDEN_FILES.includes(f) || f.startsWith("functions/"))).toEqual([]);
    expect([...packages].filter((p) => FORBIDDEN_PACKAGES.some((f) => p === f || p.startsWith(`${f}/`)))).toEqual([]);
  });

  it("no module a built route imports names the locked-data address or the sign-in settings", () => {
    const { files } = importGraph();
    const naming = [...files].filter((f) => /\/api\/locked|NEXT_PUBLIC_SUPABASE/.test(readFileSync(f, "utf8")));
    expect(naming.map((f) => path.relative(WEB, f))).toEqual([]);
  });
});
