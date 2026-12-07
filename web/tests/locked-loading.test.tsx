import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LockProps } from "@/components/LockedBlock";
import type * as Blocks from "@/components/MemberBlocks";
import { readBoxScore } from "@/lib/box-scores";
import { matchPageProps } from "@/lib/match-page";
import { compareSource, picksSource, playerSources, pricesSource, projectionsSource } from "@/lib/member-context";
import { NO_PICKS } from "@/lib/round-preview-cards";
import { NO_SHOTS_SEASON } from "@/lib/shot-map";
import { readSiteData } from "@/lib/site-data";
import { NO_SHARED_MINUTES } from "@/lib/teammates";
import { image } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { lockFor } from "./member-helpers";
import { SCHEDULED } from "./match-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

const SAMPLE = path.resolve("sample-data");
const PROJECT = "https://testref.supabase.co";
const USER_ID = "8d0f4c1e-2b7a-4f7e-9c3a-5e6d7f8a9b0c";
const SAVED_TOKEN = "saved.jwt.token";
const FRESH_TOKEN = "fresh.jwt.token";
const SLUG = "moses-wright";
const DATA = readSiteData(SAMPLE);
const PLAYER = playerSources(DATA, SLUG, DATA.players.find((p) => p.slug === SLUG)!.surname, image)!;
const member = (file: string) => readFileSync(path.join(SAMPLE, "member", file), "utf8");

/** A saved session as the real auth library stores it after a sign-in, valid for another hour. */
function saveSession() {
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token: SAVED_TOKEN,
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "a@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-05T10:00:00Z" },
  };
  window.localStorage.setItem("sb-testref-auth-token", JSON.stringify(session));
}

type Answer = Response | Error | "hang";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const FRESH_SESSION = () =>
  json({
    access_token: FRESH_TOKEN,
    refresh_token: "refresh-2",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "a@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-05T10:00:00Z" },
  });

type Sent = { url: URL; method: string; authorization: string | null };

/**
 * The network under the real client library and the page: the accounts table answers `plan`, the
 * token refresh `refresh`, and /api/locked/<file> `locked` (given the file and how often it was asked).
 */
function network({
  plan = () => json([{ plan: "free" }]) as Answer,
  refresh = FRESH_SESSION as () => Answer,
  locked = ((file: string) => json(JSON.parse(member(file)))) as (file: string, n: number) => Answer,
} = {}) {
  const sent: Sent[] = [];
  const counts = new Map<string, number>();
  const settle = (answer: Answer, init?: RequestInit): Promise<Response> => {
    if (answer === "hang") return new Promise(() => {});
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve(answer);
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), "https://eurofantasyhoops.com");
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      sent.push({ url, method: (init?.method ?? "GET").toUpperCase(), authorization: headers.get("authorization") });
      if (url.pathname === "/rest/v1/accounts") return settle(plan(), init);
      if (url.pathname === "/auth/v1/token") return settle(refresh(), init);
      if (url.pathname.startsWith("/api/locked/")) {
        const file = url.pathname.slice("/api/locked/".length);
        const n = (counts.get(file) ?? 0) + 1;
        counts.set(file, n);
        return settle(locked(file, n), init);
      }
      return json({});
    }),
  );
  return {
    sent,
    lockedAsks: (file?: string) => sent.filter((s) => s.url.pathname.startsWith("/api/locked/") && (!file || s.url.pathname === `/api/locked/${file}`)),
    planReads: () => sent.filter((s) => s.url.pathname === "/rest/v1/accounts"),
    refreshes: () => sent.filter((s) => s.url.pathname === "/auth/v1/token"),
  };
}

type Kit = { B: typeof Blocks; rtl: typeof import("@testing-library/react"); Fold: typeof import("@/components/FoldPage").default };

/** A fresh page: the modules' once-per-page memory (plan, shared answers) starts empty. */
async function freshPage(): Promise<Kit> {
  vi.resetModules();
  return {
    B: await import("@/components/MemberBlocks"),
    rtl: await import("@testing-library/react"),
    Fold: (await import("@/components/FoldPage")).default,
  };
}

type Spec = {
  id: Parameters<typeof lockFor>[0];
  file: string;
  /** What the block shows when its file is not in the build. */
  empty: string;
  element: (B: typeof Blocks, lock: LockProps) => ReactElement;
  /** True once the block's full content shows. */
  loaded: (root: HTMLElement) => boolean;
};

const has = (selector: string) => (root: HTMLElement) => root.querySelector(selector) !== null;
const COMPARISON = matchPageProps(DATA, SCHEDULED, image, (gid) => readBoxScore(gid, SAMPLE), null)!.comparison;

const SPECS: Spec[] = [
  {
    id: "compare",
    file: "compare.json",
    empty: "No data for this yet.",
    element: (B, lock) => <B.CompareBlock lock={lock} source={compareSource(DATA, image)} />,
    loaded: has(".access-open #slots"),
  },
  {
    id: "projections",
    file: "projections.json",
    empty: "No data for this yet.",
    element: (B, lock) => <B.ProjectionsBlock lock={lock} intro="Intro." source={projectionsSource(DATA, image)} />,
    loaded: has(".access-open table"),
  },
  {
    id: "price-radar",
    file: "prices.json",
    empty: "No data for this yet.",
    element: (B, lock) => <B.PricesBlock lock={lock} lead="Lead." asOf={null} source={pricesSource(DATA, image)} />,
    loaded: has(".access-open table"),
  },
  {
    id: "round-picks",
    file: "round-picks.json",
    empty: NO_PICKS,
    element: (B, lock) => <B.PicksBlock lock={lock} source={picksSource(DATA, image)} />,
    loaded: has(".picks .pk"),
  },
  {
    id: "game-projection",
    file: "game-projections.json",
    empty: "No data for this yet.",
    element: (B, lock) => <B.MatchComparisonBlock comparison={COMPARISON} projectionLock={lock} gameId={SCHEDULED} />,
    loaded: (root) => root.textContent!.includes("A model estimate from the rounds played so far."),
  },
  {
    id: "shot-map",
    file: `shots/${SLUG}.json`,
    empty: NO_SHOTS_SEASON,
    element: (B, lock) => <B.ShotMapBlock lock={lock} source={PLAYER.shots} />,
    loaded: has("svg.court circle"),
  },
  {
    id: "shot-zones",
    file: `shots/${SLUG}.json`,
    empty: NO_SHOTS_SEASON,
    element: (B, lock) => <B.ShotZonesBlock lock={lock} source={PLAYER.shots} />,
    loaded: has(".zone"),
  },
  {
    id: "with-without",
    file: `onoff/${SLUG}.json`,
    empty: NO_SHARED_MINUTES,
    element: (B, lock) => <B.TeammatesBlock lock={lock} source={PLAYER.teammates} />,
    loaded: has(".wo-pick select"),
  },
];

const lockOf = (spec: Spec, level?: "member" | "paid"): LockProps => {
  const lock = lockFor(spec.id, "/somewhere/");
  return level ? { ...lock, access: { ...lock.access, level } } : lock;
};

/** The blocks inside a page, as the routes place them: a collapsible section needs its FoldPage. */
const onPage = (kit: Kit, children: ReactElement) => <kit.Fold kind="player">{children}</kit.Fold>;

async function show(spec: Spec, level?: "member" | "paid") {
  const kit = await freshPage();
  const view = kit.rtl.render(onPage(kit, spec.element(kit.B, lockOf(spec, level))));
  return { ...kit, view, root: view.container };
}

const heading = (root: HTMLElement) => root.querySelector(".lockbox h3")?.textContent ?? null;
const boxText = (root: HTMLElement) => root.querySelector(".lockbox")?.textContent ?? null;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", PROJECT);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  fakeMedia({ width: 1280, reduce: true });
});

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

async function settled(kit: Kit, check: () => void) {
  cleanups.push(kit.rtl.cleanup);
  await kit.rtl.waitFor(check, { timeout: 5000 });
}

describe.each(SPECS)("the $id block", (spec) => {
  const label = () => lockFor(spec.id, "/").access.label;

  it("signed out: the locked block with sign-in, and no request at all", async () => {
    const net = network();
    const page = await show(spec);
    await settled(page, () => expect(heading(page.root)).toBe(`Sign in to see ${label()}`));
    await new Promise((r) => setTimeout(r, 50));
    expect(heading(page.root)).toBe(`Sign in to see ${label()}`);
    expect(page.root.querySelector(".lockbox a.btn")?.getAttribute("href")).toBe("/login/?next=%2Fsomewhere%2F");
    expect(net.lockedAsks()).toEqual([]);
    expect(net.planReads()).toEqual([]);
  });

  it("a saved session while the plan is read: the unblurred frame with Loading…, announced and busy, and no file asked for yet", async () => {
    saveSession();
    const net = network({ plan: () => "hang" });
    const page = await show(spec);
    await settled(page, () => expect(page.rtl.screen.getByRole("status").textContent).toBe("Loading…"));
    const frame = page.root.querySelector(".locked")!;
    expect(frame.className).toBe("locked wait");
    expect(frame.getAttribute("aria-busy")).toBe("true");
    expect(frame.querySelector(".content table")).not.toBeNull();
    expect(page.root.querySelector(".lockbox a")).toBeNull();
    expect(net.lockedAsks()).toEqual([]);
  });

  it("signed in with a plan that does not reach the level: Not included in your plan, and no request for the file", async () => {
    saveSession();
    const net = network();
    const page = await show(spec, "paid");
    await settled(page, () => expect(heading(page.root)).toBe("Not included in your plan"));
    expect(page.root.querySelector(".lockbox a")).toBeNull();
    expect(net.lockedAsks()).toEqual([]);
  });

  it("signed in with no account row: Not included in your plan, and no request for the file", async () => {
    saveSession();
    const net = network({ plan: () => json([]) });
    const page = await show(spec);
    await settled(page, () => expect(heading(page.root)).toBe("Not included in your plan"));
    expect(net.lockedAsks()).toEqual([]);
  });

  it("signed in, the file on its way: Loading… after one request with the session's token", async () => {
    saveSession();
    const net = network({ locked: () => "hang" });
    const page = await show(spec);
    await settled(page, () => expect(net.lockedAsks(spec.file)).toHaveLength(1));
    expect(page.rtl.screen.getByRole("status").textContent).toBe("Loading…");
    expect(net.lockedAsks()[0].authorization).toBe(`Bearer ${SAVED_TOKEN}`);
    expect(net.lockedAsks()[0].method).toBe("GET");
  });

  it("200: the block's full content, and no lock", async () => {
    saveSession();
    const net = network();
    const page = await show(spec);
    await settled(page, () => expect(spec.loaded(page.root)).toBe(true));
    expect(page.root.querySelector(".lockbox")).toBeNull();
    expect(net.lockedAsks()).toHaveLength(1);
  });

  it("401 then 200: the session is refreshed once and the request repeated once with the new token", async () => {
    saveSession();
    const net = network({ locked: (file, n) => (n === 1 ? json({ error: "sign_in_required" }, 401) : json(JSON.parse(member(file)))) });
    const page = await show(spec);
    await settled(page, () => expect(spec.loaded(page.root)).toBe(true));
    expect(net.refreshes()).toHaveLength(1);
    expect(net.lockedAsks().map((s) => s.authorization)).toEqual([`Bearer ${SAVED_TOKEN}`, `Bearer ${FRESH_TOKEN}`]);
  });

  it("401 twice: Your session has ended, with the Sign in button, after one refresh and two requests", async () => {
    saveSession();
    const net = network({ locked: () => json({ error: "sign_in_required" }, 401) });
    const page = await show(spec);
    await settled(page, () => expect(heading(page.root)).toBe("Your session has ended"));
    expect(page.root.querySelector(".lockbox a.btn")?.textContent).toBe("Sign in");
    expect(net.refreshes()).toHaveLength(1);
    expect(net.lockedAsks()).toHaveLength(2);
  });

  it("403: Not included in your plan", async () => {
    saveSession();
    network({ locked: () => json({ error: "plan_required" }, 403) });
    const page = await show(spec);
    await settled(page, () => expect(heading(page.root)).toBe("Not included in your plan"));
    expect(page.root.querySelector(".lockbox a")).toBeNull();
  });

  it("404: the block's own no-data state", async () => {
    saveSession();
    network({ locked: () => json({ error: "not_found" }, 404) });
    const page = await show(spec);
    await settled(page, () => expect(page.root.textContent).toContain(spec.empty));
    expect(page.root.textContent).not.toMatch(/Sign in|Loading…|Couldn't load/);
  });

  it.each<[string, () => Answer]>([
    ["503", () => json({ error: "try_again" }, 503)],
    ["500", () => json({}, 500)],
    ["a network failure", () => new TypeError("Failed to fetch")],
  ])("%s: Couldn't load, with a Try again button that repeats the request", async (_, failure) => {
    saveSession();
    const net = network({ locked: (file, n) => (n === 1 ? failure() : json(JSON.parse(member(file)))) });
    const page = await show(spec);
    await settled(page, () => expect(boxText(page.root)).toBe(`Couldn't load ${label()}.Try again`));
    expect(page.root.querySelector(".locked")!.className).toBe("locked wait");
    expect(page.root.textContent).not.toContain("Sign in");
    page.rtl.fireEvent.click(page.rtl.screen.getByRole("button", { name: "Try again" }));
    await settled(page, () => expect(spec.loaded(page.root)).toBe(true));
    expect(net.lockedAsks(spec.file)).toHaveLength(2);
  });

  it("the plan read failing: Couldn't load and Try again, never the sign-in card", async () => {
    saveSession();
    let reads = 0;
    const net = network({ plan: () => (++reads === 1 ? json({ message: "boom" }, 500) : json([{ plan: "free" }])) });
    const page = await show(spec);
    await settled(page, () => expect(page.rtl.screen.getByRole("button", { name: "Try again" })).toBeTruthy());
    expect(page.root.textContent).not.toContain("Sign in");
    expect(net.lockedAsks()).toEqual([]);
    page.rtl.fireEvent.click(page.rtl.screen.getByRole("button", { name: "Try again" }));
    await settled(page, () => expect(spec.loaded(page.root)).toBe(true));
  });
});

describe("requests", () => {
  it("the shot map and shot choice by zone share one request for the player's shot file, and the plan is read once", async () => {
    saveSession();
    const net = network();
    const kit = await freshPage();
    const map = SPECS.find((s) => s.id === "shot-map")!;
    const zones = SPECS.find((s) => s.id === "shot-zones")!;
    const view = kit.rtl.render(
      onPage(
        kit,
        <>
          {map.element(kit.B, lockOf(map))}
          {zones.element(kit.B, lockOf(zones))}
        </>,
      ),
    );
    await settled(kit, () => {
      expect(map.loaded(view.container)).toBe(true);
      expect(zones.loaded(view.container)).toBe(true);
    });
    expect(net.lockedAsks().map((s) => s.url.pathname)).toEqual([`/api/locked/shots/${SLUG}.json`]);
    expect(net.planReads()).toHaveLength(1);
  });

  it("a block asks only for its own file, and nothing is asked for a block that is not on the page", async () => {
    saveSession();
    const net = network();
    const page = await show(SPECS.find((s) => s.id === "projections")!);
    await settled(page, () => expect(page.root.querySelector(".access-open")).not.toBeNull());
    expect(net.lockedAsks().map((s) => s.url.pathname)).toEqual(["/api/locked/projections.json"]);
  });

  it("a finished game's comparison has no projection card and asks for nothing", async () => {
    saveSession();
    const net = network();
    const kit = await freshPage();
    const lock = lockFor("game-projection", "/match/x/");
    kit.rtl.render(onPage(kit, <kit.B.MatchComparisonBlock comparison={{ ...COMPARISON, projection: null }} projectionLock={lock} gameId={SCHEDULED} />));
    cleanups.push(kit.rtl.cleanup);
    await new Promise((r) => setTimeout(r, 100));
    expect(net.lockedAsks()).toEqual([]);
  });

  it("a game with no entry in the file shows No data for this yet.", async () => {
    saveSession();
    network();
    const kit = await freshPage();
    const view = kit.rtl.render(onPage(kit, <kit.B.MatchComparisonBlock comparison={COMPARISON} projectionLock={lockFor("game-projection", "/m/")} gameId="E2026-999" />));
    await settled(kit, () => expect(view.container.textContent).toContain("No data for this yet."));
  });

  it("without sign-in set up on this build, nothing is asked and the block stays locked", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    saveSession();
    const net = network();
    const spec = SPECS[0];
    const page = await show(spec);
    await new Promise((r) => setTimeout(r, 50));
    expect(heading(page.root)).toBe(`Sign in to see ${lockFor(spec.id, "/").access.label}`);
    cleanups.push(page.rtl.cleanup);
    expect(net.sent).toEqual([]);
  });
});

describe("answers that are not the function's own", () => {
  const spec = SPECS.find((s) => s.id === "projections")!;
  const label = lockFor(spec.id, "/").access.label;

  it("a 404 with an HTML page (no function running) is Couldn't load, not no data", async () => {
    saveSession();
    network({ locked: () => new Response("<html>Not found</html>", { status: 404, headers: { "content-type": "text/html" } }) });
    const page = await show(spec);
    await settled(page, () => expect(boxText(page.root)).toBe(`Couldn't load ${label}.Try again`));
    expect(page.root.textContent).not.toContain(spec.empty);
  });

  it("a saved session that cannot be renewed because Supabase is unreachable: Couldn't load, never the sign-in card", async () => {
    const stub = {
      auth: {
        getSession: async () => ({ data: { session: null }, error: { name: "AuthRetryableFetchError", message: "Failed to fetch" } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
    };
    vi.doMock("@/lib/supabase", () => ({ getSupabase: () => Promise.resolve(stub) }));
    cleanups.push(() => vi.doUnmock("@/lib/supabase"));
    const net = network();
    const page = await show(spec);
    await settled(page, () => expect(boxText(page.root)).toBe(`Couldn't load ${label}.Try again`));
    expect(page.root.textContent).not.toContain("Sign in");
    expect(net.lockedAsks()).toEqual([]);
  });
});

describe("a sign-in while the page is open", () => {
  it("replaces the Sign in card with the block's content, without a reload", async () => {
    const spec = SPECS.find((s) => s.id === "projections")!;
    const net = network();
    const page = await show(spec);
    const label = lockFor(spec.id, "/").access.label;
    await settled(page, () => expect(heading(page.root)).toBe(`Sign in to see ${label}`));
    const { getSupabase } = await import("@/lib/supabase");
    const supabase = await getSupabase()!;
    await new Promise((r) => setTimeout(r, 50));
    await supabase.auth.signInWithPassword({ email: "a@example.com", password: "x" });
    await settled(page, () => expect(spec.loaded(page.root)).toBe(true));
    expect(net.lockedAsks()[0].authorization).toBe(`Bearer ${FRESH_TOKEN}`);
  });
});
