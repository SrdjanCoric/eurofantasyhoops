import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canSee } from "@/lib/access";
import { blockAccess, readAccessLevels } from "@/lib/access-levels";
import { answerLocked, type LockedEnv, type Packed } from "@/lib/locked-function";
import { packMemberFiles } from "@/lib/locked-package";

const SAMPLE = path.resolve("sample-data");
const SUPABASE = "https://testref.supabase.co";
const ENV: LockedEnv = { SUPABASE_URL: SUPABASE, SUPABASE_ANON_KEY: "anon-key" };
const SLUG = readdirSync(path.join(SAMPLE, "member", "shots"))[0].replace(/\.json$/, "");
const PROJECTIONS = readFileSync(path.join(SAMPLE, "member", "projections.json"), "utf8");

/** The member files of the sample export as the build packs them, with the committed access-levels.json. */
const SAMPLE_PACK: Packed = packMemberFiles(SAMPLE);

type SupabaseAnswer = Response | Error | "hang";
type Asked = { url: string; headers: Headers };

/** Supabase as the function sees it: every request is kept and gets `answer`. */
function supabase(answer: () => SupabaseAnswer) {
  const asked: Asked[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    asked.push({ url: String(input), headers: new Headers(init?.headers) });
    const reply = answer();
    if (reply === "hang") {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return { asked, fetcher: fetcher as unknown as typeof fetch };
}

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const account = (plan: unknown) => json([{ plan }]);
const NO_ROW = json([]);

function call(
  file: string,
  { method = "GET", token = "good-token" as string | null, headers = {} as Record<string, string>, env = ENV, packed = SAMPLE_PACK, answer = account("free") as () => SupabaseAnswer, query = "" } = {},
) {
  const { asked, fetcher } = supabase(answer);
  const all = new Headers(headers);
  if (token !== null && !all.has("authorization")) all.set("authorization", `Bearer ${token}`);
  const request = new Request(`https://eurofantasyhoops.com/api/locked/${file}${query}`, { method, headers: all });
  return { asked, response: answerLocked(request, env, packed, fetcher) };
}

async function answerOf(response: Promise<Response>) {
  const r = await response;
  return { status: r.status, body: await r.text(), headers: r.headers };
}

function expectHeaders(headers: Headers) {
  expect(headers.get("cache-control")).toBe("private, no-store");
  expect(headers.get("vary")).toBe("Authorization");
  expect(headers.get("x-content-type-options")).toBe("nosniff");
  expect(headers.get("content-type")).toBe("application/json; charset=utf-8");
  expect([...headers.keys()].filter((k) => k.startsWith("access-control-"))).toEqual([]);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the answer table, row by row", () => {
  it.each(["POST", "PUT", "DELETE", "PATCH", "OPTIONS"])("row 1: %s is 405 before anything else, even without a token or with an unknown path", async (method) => {
    for (const [file, token] of [["projections.json", "good-token"], ["nothing.json", null]] as const) {
      const { asked, response } = call(file, { method, token });
      const a = await answerOf(response);
      expect(a.status).toBe(405);
      expect(JSON.parse(a.body)).toEqual({ error: "method_not_allowed" });
      expectHeaders(a.headers);
      expect(asked).toEqual([]);
    }
  });

  it.each([
    ["no Authorization header", {}],
    ["a Basic header", { authorization: "Basic dXNlcjpwYXNz" }],
    ["Bearer with no token", { authorization: "Bearer" }],
    ["Bearer with only spaces", { authorization: "Bearer    " }],
    ["a token with no scheme", { authorization: "good-token" }],
  ])("row 2: %s is 401 sign_in_required and Supabase is never asked", async (_, headers) => {
    const { asked, response } = call("projections.json", { token: null, headers });
    const a = await answerOf(response);
    expect(a.status).toBe(401);
    expect(JSON.parse(a.body)).toEqual({ error: "sign_in_required" });
    expectHeaders(a.headers);
    expect(asked).toEqual([]);
  });

  it("asks Supabase for the caller's own accounts row with his token and the public key, and nothing else", async () => {
    const { asked, response } = call("projections.json", { token: "caller.jwt.token" });
    expect((await response).status).toBe(200);
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe(`${SUPABASE}/rest/v1/accounts?select=plan`);
    expect(asked[0].headers.get("authorization")).toBe("Bearer caller.jwt.token");
    expect(asked[0].headers.get("apikey")).toBe("anon-key");
  });

  it("accepts the scheme in any case, as HTTP allows", async () => {
    const { response } = call("projections.json", { token: null, headers: { authorization: "bearer good-token" } });
    expect((await response).status).toBe(200);
  });

  it.each([401, 403, 400])("row 3: Supabase rejecting the token with %i is 401 sign_in_required", async (status) => {
    const a = await answerOf(call("projections.json", { answer: json({ code: "PGRST301", message: "JWT expired" }, status) }).response);
    expect(a.status).toBe(401);
    expect(JSON.parse(a.body)).toEqual({ error: "sign_in_required" });
    expectHeaders(a.headers);
  });

  it.each([
    ["the network fails", () => new TypeError("fetch failed")],
    ["Supabase answers 500", json({ message: "boom" }, 500)],
    ["Supabase answers 503", json({ message: "down" }, 503)],
    ["Supabase answers something that is not a list of rows", json({ plan: "free" })],
    ["Supabase answers with a body that is not JSON", () => new Response("<html>", { status: 200 })],
  ])("row 4: %s is 503 try_again", async (_, answer) => {
    const a = await answerOf(call("projections.json", { answer: answer as () => SupabaseAnswer }).response);
    expect(a.status).toBe(503);
    expect(JSON.parse(a.body)).toEqual({ error: "try_again" });
    expectHeaders(a.headers);
  });

  it("row 4: Supabase taking longer than 5 seconds is 503 try_again, and the request is given up", async () => {
    vi.useFakeTimers();
    const { asked, response } = call("projections.json", { answer: () => "hang" });
    let settled = false;
    void response.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(4999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const a = await answerOf(response);
    expect(a.status).toBe(503);
    expect(JSON.parse(a.body)).toEqual({ error: "try_again" });
    expect(asked).toHaveLength(1);
  });

  it.each([
    ["SUPABASE_URL", { SUPABASE_ANON_KEY: "anon-key" }],
    ["SUPABASE_ANON_KEY", { SUPABASE_URL: SUPABASE }],
    ["both settings", {}],
    ["a blank SUPABASE_URL", { SUPABASE_URL: "  ", SUPABASE_ANON_KEY: "anon-key" }],
  ])("row 4: without %s every request that gets as far as Supabase is 503, and no request is made", async (_, env) => {
    const { asked, response } = call("projections.json", { env });
    const a = await answerOf(response);
    expect(a.status).toBe(503);
    expect(JSON.parse(a.body)).toEqual({ error: "try_again" });
    expect(asked).toEqual([]);
    const early = await answerOf(call("projections.json", { env, token: null }).response);
    expect(early.status).toBe(401);
  });

  it("row 5: an accepted token with no accounts row is 403 plan_required", async () => {
    const a = await answerOf(call("projections.json", { answer: NO_ROW }).response);
    expect(a.status).toBe(403);
    expect(JSON.parse(a.body)).toEqual({ error: "plan_required" });
    expectHeaders(a.headers);
  });

  it.each([
    "nothing.json",
    "../access-levels.json",
    "../players.json",
    "players.json",
    "member/projections.json",
    "shots/sub/a.json",
    "shots/a.txt",
    "projections.json/",
    "",
  ])("row 6: %j, a path no block claims, is 404 not_found for an account that may see member files", async (file) => {
    const a = await answerOf(call(file).response);
    expect(a.status).toBe(404);
    expect(JSON.parse(a.body)).toEqual({ error: "not_found" });
    expectHeaders(a.headers);
  });

  it("rows 1 to 5 come before any look at the path: an unknown and a known path answer alike", async () => {
    const cases: { opts: Parameters<typeof call>[1] }[] = [
      { opts: { token: null } },
      { opts: { answer: json({}, 401) } },
      { opts: { answer: json({}, 500) } },
      { opts: { answer: NO_ROW } },
      { opts: { env: {} } },
    ];
    for (const { opts } of cases) {
      const known = await answerOf(call("projections.json", opts).response);
      const unknown = await answerOf(call("nothing.json", opts).response);
      const missing = await answerOf(call("shots/nobody-at-all.json", opts).response);
      expect([unknown.status, unknown.body]).toEqual([known.status, known.body]);
      expect([missing.status, missing.body]).toEqual([known.status, known.body]);
    }
  });

  it.each([
    ["an unknown plan", "gold"],
    ["no plan", null],
    ["a plan of the wrong type", 1],
  ])("row 7: %s does not satisfy a member file: 403 plan_required", async (_, plan) => {
    const a = await answerOf(call("projections.json", { answer: account(plan) }).response);
    expect(a.status).toBe(403);
    expect(JSON.parse(a.body)).toEqual({ error: "plan_required" });
  });

  it("row 8: a claimed file that was not in this build is 404 not_found", async () => {
    const a = await answerOf(call("shots/nobody-at-all.json").response);
    expect(a.status).toBe(404);
    expect(JSON.parse(a.body)).toEqual({ error: "not_found" });
    expectHeaders(a.headers);
  });

  it.each([
    ["projections.json", "projections.json"],
    ["compare.json", "compare.json"],
    ["prices.json", "prices.json"],
    ["round-picks.json", "round-picks.json"],
    ["game-projections.json", "game-projections.json"],
    [`shots/${SLUG}.json`, path.join("shots", `${SLUG}.json`)],
    [`onoff/${SLUG}.json`, path.join("onoff", `${SLUG}.json`)],
  ])("row 9: %s is 200 with the file byte for byte as exported", async (file, onDisk) => {
    const a = await answerOf(call(file, { answer: account("free") }).response);
    expect(a.status).toBe(200);
    expect(a.body).toBe(readFileSync(path.join(SAMPLE, "member", onDisk), "utf8"));
    expectHeaders(a.headers);
  });

  it("row 9 for HEAD: 200 with the headers and no body", async () => {
    const a = await answerOf(call("projections.json", { method: "HEAD" }).response);
    expect(a.status).toBe(200);
    expect(a.body).toBe("");
    expectHeaders(a.headers);
  });

  it("a paid plan sees member files", async () => {
    const a = await answerOf(call("projections.json", { answer: account("paid") }).response);
    expect([a.status, a.body]).toEqual([200, PROJECTIONS]);
  });

  it("no answer but row 9 carries any part of a member file", async () => {
    const answers = [
      call("projections.json", { method: "POST" }),
      call("projections.json", { token: null }),
      call("projections.json", { answer: json({}, 401) }),
      call("projections.json", { answer: json({}, 500) }),
      call("projections.json", { answer: NO_ROW }),
      call("nothing.json"),
      call("projections.json", { answer: account("gold") }),
      call("shots/nobody-at-all.json"),
    ];
    for (const { response } of answers) {
      const a = await answerOf(response);
      expect(a.status).not.toBe(200);
      expect(Object.keys(JSON.parse(a.body))).toEqual(["error"]);
      expect(a.body.length).toBeLessThan(40);
    }
  });
});

describe("the plan comes only from Supabase's answer to the caller's token", () => {
  const claims = {
    query: "?plan=paid",
    headers: { cookie: "plan=paid; sb-access-token=x", "x-plan": "paid", referer: "https://eurofantasyhoops.com/account/", "x-forwarded-user": "admin" },
  };

  it("a claimed plan without a valid token is still row 2 or row 3", async () => {
    const noToken = await answerOf(call("projections.json", { token: null, ...claims }).response);
    expect(noToken.status).toBe(401);
    const rejected = await answerOf(call("projections.json", { answer: json({}, 401), ...claims }).response);
    expect(rejected.status).toBe(401);
  });

  it("a claimed plan with Supabase failing is row 4, and with no row is row 5", async () => {
    expect((await call("projections.json", { answer: json({}, 500), ...claims }).response).status).toBe(503);
    expect((await call("projections.json", { answer: NO_ROW, ...claims }).response).status).toBe(403);
  });

  it("a claimed paid plan does not open a paid file when Supabase says free (row 7)", async () => {
    const settings = readAccessLevels();
    settings.blocks.projections.level = "paid";
    const packed = { ...SAMPLE_PACK, blocks: settings.blocks };
    const a = await answerOf(call("projections.json", { packed, answer: account("free"), ...claims }).response);
    expect(a.status).toBe(403);
    expect(JSON.parse(a.body)).toEqual({ error: "plan_required" });
  });

  it("a claimed path through the query string or a second slash is still a lookup of the whole path", async () => {
    expect((await call("projections.json", { query: "?file=onoff/x.json" }).response).status).toBe(200);
    expect((await call("/projections.json").response).status).toBe(404);
    expect((await call("shots%2Fx.json").response).status).toBe(404);
  });
});

describe("the function and the site share one level rule and one access-levels.json", () => {
  it("changing a block's level to paid changes row 7 and the block's state for a free visitor together", async () => {
    const free = { signedIn: true as const, plan: "free" };
    const member = readAccessLevels();
    const paid = readAccessLevels();
    paid.blocks["price-radar"].level = "paid";

    const asMember = await answerOf(call("prices.json", { packed: { ...SAMPLE_PACK, blocks: member.blocks } }).response);
    const asPaid = await answerOf(call("prices.json", { packed: { ...SAMPLE_PACK, blocks: paid.blocks } }).response);
    expect(asMember.status).toBe(200);
    expect(asPaid.status).toBe(403);
    expect(canSee(member.blocks["price-radar"].level, free)).toBe(true);
    expect(canSee(paid.blocks["price-radar"].level, free)).toBe(false);
  });

  it("the packed settings are the committed access-levels.json the pages draw their locks from", () => {
    for (const [id, block] of Object.entries(SAMPLE_PACK.blocks)) {
      expect(block.level).toBe(blockAccess(id as Parameters<typeof blockAccess>[0]).level);
      expect(block.files).toEqual(readAccessLevels().blocks[id].files);
    }
  });
});
