import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { vi } from "vitest";
import { AUTH_OPTIONS } from "@/lib/supabase";

// The real client library against a stand-in network: tests save a session the way the library
// stores it and answer each request themselves.

export const PROJECT = "https://testref.supabase.co";
export const ANON_KEY = "anon-key";
export const USER_ID = "8d0f4c1e-2b7a-4f7e-9c3a-5e6d7f8a9b0c";
export const STORAGE_KEY = "sb-testref-auth-token";

const base64url = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** An access token whose payload the page can read; the signature is never checked in the browser. */
export const accessToken = (payload: Record<string, unknown>) => `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(payload)}.c2lnbmF0dXJl`;

export type SessionOptions = { email?: string; provider?: string; amr?: { method: string; timestamp: number }[] };

/** A session as the library hands it out after a sign-in, valid for another hour. */
export function session({ email = "a@example.com", provider = "email", amr = [{ method: "otp", timestamp: 1 }] }: SessionOptions = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: accessToken({ sub: USER_ID, role: "authenticated", email, amr }),
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email,
      app_metadata: { provider, providers: [provider] },
      user_metadata: {},
      created_at: "2026-10-02T10:00:00Z",
    },
  };
}

/** A saved session, as the library keeps it in the browser between page loads. */
export function saveSession(options: SessionOptions = {}) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session(options)));
}

export type Req = { url: URL; method: string; body: unknown; prefer: string | null };

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * Stands in for the network under the real client library. Every request is kept; `answer` gives
 * the reply (an Error is a request that never got an answer), and a request it leaves alone gets
 * an empty success.
 */
export function network(answer: (req: Req) => Response | Error | undefined = () => undefined) {
  const requests: Req[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const text = typeof init?.body === "string" ? init.body : null;
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const req = { url, method, body: text === null ? null : JSON.parse(text), prefer: headers.get("prefer") };
    requests.push(req);
    const reply = answer(req);
    if (reply instanceof Error) throw reply;
    if (reply) return reply;
    if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
    return json({});
  });
  vi.stubGlobal("fetch", fetch);
  return requests;
}

/** The requests to one table or function, as "METHOD path?query". */
export const calls = (requests: Req[], path: string) =>
  requests.filter((r) => r.url.pathname === path).map((r) => `${r.method} ${decodeURIComponent(r.url.search)}`);

/** A new real client, made when a page first asks, as the site makes one per page load. */
export const realClient = (): Promise<SupabaseClient> => Promise.resolve(createClient(PROJECT, ANON_KEY, { auth: AUTH_OPTIONS }));

/** The rows the followed_players table holds for the signed-in user, oldest first. */
export const followRows = (codes: string[]) => json(codes.map((player_code) => ({ player_code })));
