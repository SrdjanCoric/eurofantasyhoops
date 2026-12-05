import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const WEB = path.resolve(__dirname, "..");
const PROJECT = "https://testref.supabase.co";
const USER_ID = "8d0f4c1e-2b7a-4f7e-9c3a-5e6d7f8a9b0c";

/** A saved session as the real auth library stores it after a sign-in, valid for another hour. */
function saveSession() {
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token: "header.payload.signature",
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "a@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-05T10:00:00Z" },
  };
  window.localStorage.setItem("sb-testref-auth-token", JSON.stringify(session));
}

type Answer = Response | Error;

/**
 * Stands in for the network under the real client library. Every request is kept; a request to the
 * accounts table gets `answer`, anything else an empty success.
 */
function network(answer: () => Answer) {
  const requests: { url: URL; method: string }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    requests.push({ url, method });
    if (url.pathname === "/rest/v1/accounts") {
      const reply = answer();
      if (reply instanceof Error) throw reply;
      return reply;
    }
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetch);
  return requests;
}

const reply = (body: unknown, status = 200) => () =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const rows = (body: unknown[]) => reply(body);

const accountReads = (requests: { url: URL; method: string }[]) => requests.filter((r) => r.url.pathname === "/rest/v1/accounts");

/** A fresh page: the module's once-per-page memory starts empty. */
async function freshPage() {
  vi.resetModules();
  return (await import("@/lib/account-plan")).visitorPlan;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", PROJECT);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("the signed-in visitor's plan", () => {
  it("is no plan when signed out, and the accounts table is not asked", async () => {
    const requests = network(rows([{ plan: "free" }]));
    expect(await (await freshPage())()).toBeNull();
    expect(accountReads(requests)).toEqual([]);
  });

  it("is no plan when sign-in is not set up on this build", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    saveSession();
    const requests = network(rows([{ plan: "free" }]));
    expect(await (await freshPage())()).toBeNull();
    expect(requests).toEqual([]);
  });

  it.each(["free", "paid"])("is the row's plan (%s) when signed in and the row is read", async (plan) => {
    saveSession();
    const requests = network(rows([{ plan }]));
    expect(await (await freshPage())()).toBe(plan);
    const [read] = accountReads(requests);
    expect(read.method).toBe("GET");
    expect(read.url.searchParams.get("select")).toBe("plan");
    expect(read.url.searchParams.get("user_id")).toBe(`eq.${USER_ID}`);
  });

  it.each<[string, () => Answer]>([
    ["no row", rows([])],
    ["the read refused (permission denied)", reply({ code: "42501", message: "permission denied for table accounts" }, 403)],
    ["a server fault", () => new Response("upstream", { status: 500 })],
    // 503 is the one answer the client library retries; Retry-After: 0 keeps its retries instant.
    ["the database not ready", () => new Response("", { status: 503, headers: { "Retry-After": "0" } })],
    ["no answer at all", () => new TypeError("Failed to fetch")],
  ])("is no plan when signed in with %s", async (_, answer) => {
    saveSession();
    const requests = network(answer);
    // The library retries an unanswered read after 1, 2 and 4 seconds; the fake clock skips the wait.
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const plan = (await freshPage())();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await plan).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    expect(accountReads(requests).length).toBeGreaterThan(0);
  });

  it("is asked once per page load, however many blocks ask", async () => {
    saveSession();
    const requests = network(rows([{ plan: "free" }]));
    const visitorPlan = await freshPage();
    const answers = await Promise.all([visitorPlan(), visitorPlan(), visitorPlan()]);
    expect(answers).toEqual(["free", "free", "free"]);
    expect(await visitorPlan()).toBe("free");
    expect(accountReads(requests)).toHaveLength(1);
  });
});

describe("the site and the accounts table", () => {
  it("only ever reads it: every request the plan read makes is a GET", async () => {
    saveSession();
    const requests = network(rows([{ plan: "free" }]));
    await (await freshPage())();
    const rest = requests.filter((r) => r.url.pathname.startsWith("/rest/"));
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.map((r) => r.method)).toEqual(rest.map(() => "GET"));
  });

  it("has no code that adds, changes or deletes an accounts row; the only writes are followed players and deleting one's own account", () => {
    const files = ["app", "components", "lib"].flatMap((dir) =>
      readdirSync(path.join(WEB, dir), { recursive: true, encoding: "utf8" })
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => path.join(WEB, dir, f)),
    );
    const uses = files.flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/\.from\(\s*["'`](\w+)["'`]\s*\)\s*\.(\w+)\(/g)].map((m) => `${path.relative(WEB, f)}: ${m[1]}.${m[2]}`),
    );
    expect(uses.sort()).toEqual([
      "lib/account-actions.ts: accounts.select",
      "lib/account-plan.ts: accounts.select",
      "lib/follow-sync.ts: followed_players.delete",
      "lib/follow-sync.ts: followed_players.select",
      "lib/follow-sync.ts: followed_players.upsert",
    ]);
    const writes = files.filter((f) => /\.(insert|upsert|rpc)\(/.test(readFileSync(f, "utf8")));
    expect(writes.map((f) => path.relative(WEB, f)).sort()).toEqual(["lib/account-actions.ts", "lib/follow-sync.ts"]);
    const rpcs = files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\.rpc\(([^)]*)\)/g)].map((m) => m[1]));
    expect(rpcs).toEqual(['"delete_my_account"']);
  });
});
