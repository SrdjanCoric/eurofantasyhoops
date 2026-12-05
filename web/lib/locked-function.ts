// The answer of GET /api/locked/<path>: a member file, only to a caller whose account plan allows it.
// Runs inside the Cloudflare function (functions/api/locked/[[path]].ts), so it imports only the
// level rule, which imports nothing. It trusts nothing the caller says about himself: the plan comes
// only from Supabase's answer to his own token. It holds no secret, keeps nothing between requests,
// logs nothing and writes nothing.
import { canSee, claimedLevel, type BlockFiles } from "./access.ts";

/** The function's two settings: the Supabase project's address and its public key. */
export type LockedEnv = { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string };

/** What the build packs into the function: each member file by its path under member/, and the blocks of access-levels.json. */
export type Packed = { files: Record<string, string>; blocks: Record<string, BlockFiles> };

export const PREFIX = "/api/locked/";
export const SUPABASE_TIMEOUT_MS = 5000;

type ErrorCode = "method_not_allowed" | "sign_in_required" | "try_again" | "plan_required" | "not_found";
const STATUS: Record<ErrorCode, number> = { method_not_allowed: 405, sign_in_required: 401, try_again: 503, plan_required: 403, not_found: 404 };

/** Every answer carries these; none carries an Access-Control- header, so no other site's script can read one. */
function headers(): Headers {
  return new Headers({
    "Cache-Control": "private, no-store",
    Vary: "Authorization",
    "X-Content-Type-Options": "nosniff",
    "Content-Type": "application/json; charset=utf-8",
  });
}

const refuse = (code: ErrorCode) => new Response(JSON.stringify({ error: code }), { status: STATUS[code], headers: headers() });

/** The token of an `Authorization: Bearer <token>` header, or null. */
function bearer(request: Request): string | null {
  const match = /^Bearer +(\S+) *$/i.exec(request.headers.get("Authorization") ?? "");
  return match ? match[1] : null;
}

type Account = { kind: "rejected" } | { kind: "unavailable" } | { kind: "none" } | { kind: "plan"; plan: unknown };

/**
 * The caller's own accounts row, as Supabase returns it for his token: the row-level rules let a
 * token read only its own row, and Supabase refuses a forged or expired token. A refusal (any 4xx)
 * is "rejected"; no answer within the time limit, a server error or an answer that is not a list of
 * rows is "unavailable"; anything but exactly one row counts as no account.
 */
async function readAccount(token: string, env: LockedEnv, fetcher: typeof fetch): Promise<Account> {
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return { kind: "unavailable" };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), SUPABASE_TIMEOUT_MS);
  try {
    const answer = await fetcher(`${url.replace(/\/+$/, "")}/rest/v1/accounts?select=plan`, {
      headers: { apikey: key, Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: abort.signal,
    });
    if (answer.status >= 400 && answer.status < 500) return { kind: "rejected" };
    if (answer.status !== 200) return { kind: "unavailable" };
    const rows: unknown = await answer.json();
    if (!Array.isArray(rows)) return { kind: "unavailable" };
    if (rows.length !== 1) return { kind: "none" };
    return { kind: "plan", plan: (rows[0] as { plan?: unknown } | null)?.plan };
  } catch {
    return { kind: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

/** The answer to one request, checked in the order of the answer table in README.md ("Locked data"); the first row that matches decides. */
export async function answerLocked(request: Request, env: LockedEnv, packed: Packed, fetcher: typeof fetch = fetch): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return refuse("method_not_allowed");
  const token = bearer(request);
  if (token === null) return refuse("sign_in_required");
  const account = await readAccount(token, env, fetcher);
  if (account.kind === "rejected") return refuse("sign_in_required");
  if (account.kind === "unavailable") return refuse("try_again");
  if (account.kind === "none") return refuse("plan_required");

  const { pathname } = new URL(request.url);
  const file = pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) : "";
  const level = claimedLevel(`member/${file}`, packed.blocks);
  if (level === null) return refuse("not_found");
  if (!canSee(level, { signedIn: true, plan: account.plan })) return refuse("plan_required");
  if (!Object.hasOwn(packed.files, file)) return refuse("not_found");
  return new Response(request.method === "HEAD" ? null : packed.files[file], { status: 200, headers: headers() });
}
