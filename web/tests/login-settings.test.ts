import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_OPTIONS, getSupabase, supabaseSettings } from "@/lib/supabase";

const WEB = path.resolve(__dirname, "..");
const REPO = path.resolve(WEB, "..");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("the two settings", () => {
  it("are read from NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://testref.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    expect(supabaseSettings()).toEqual({ url: "https://testref.supabase.co", anonKey: "anon-key" });
  });

  it.each([
    ["no address", "", "anon-key"],
    ["no public key", "https://testref.supabase.co", ""],
    ["neither", "", ""],
  ])("with %s, sign-in is not set up and no client is made", (_, url, key) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", key);
    expect(supabaseSettings()).toBeNull();
    expect(getSupabase()).toBeNull();
  });

  it("are named literally in the code, so the build can put them into the site's scripts", () => {
    const source = readFileSync(path.join(WEB, "lib/supabase.ts"), "utf8");
    expect(source).toContain("process.env.NEXT_PUBLIC_SUPABASE_URL");
    expect(source).toContain("process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY");
  });
});

describe("the Supabase client", () => {
  it("uses the PKCE flow and keeps the session in this browser", () => {
    expect(AUTH_OPTIONS).toMatchObject({ flowType: "pkce", persistSession: true, autoRefreshToken: true });
  });

  it("is made once, with the settings and those options", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://testref.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const first = getSupabase();
    expect(first).not.toBeNull();
    expect(getSupabase()).toBe(first);
    const client = await first!;
    expect((client.auth as unknown as { flowType: string }).flowType).toBe("pkce");
  });

  it("never takes a session from the address, even one handed over in the old implicit way", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    window.history.replaceState(null, "", "/login/#access_token=stolen&refresh_token=r&expires_in=3600&token_type=bearer");
    const client = createClient("https://testref.supabase.co", "anon-key", { auth: AUTH_OPTIONS });
    const { error } = await client.auth.initialize();
    expect(error?.message).toBe("Not a valid PKCE flow url.");
    expect((await client.auth.getSession()).data.session).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("no site code hands the library a session or token of its own", () => {
    const files = ["app", "components", "lib"].flatMap((dir) =>
      readdirSync(path.join(WEB, dir), { recursive: true, encoding: "utf8" })
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => path.join(WEB, dir, f)),
    );
    const offenders = files.filter((f) => /\b(setSession|refresh_token|getSessionFromUrl|exchangeCodeForSession)\b/.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => path.relative(WEB, f))).toEqual([]);
    // Only the member-file fetch reads the session's token, to send it to /api/locked/ as its Authorization header.
    const tokenReaders = files.filter((f) => /\baccess_token\b/.test(readFileSync(f, "utf8")));
    expect(tokenReaders.map((f) => path.relative(WEB, f))).toEqual(["lib/member-file.ts"]);
    expect(readFileSync(path.join(WEB, "lib", "member-file.ts"), "utf8").match(/\baccess_token\b[^\n]*/g)).toEqual([
      "access_token);",
      "access_token);",
    ]);
  });
});

describe("keeping secrets out", () => {
  it("git-ignores web/.env.local in the committed ignore file", () => {
    const lines = readFileSync(path.join(WEB, ".gitignore"), "utf8").split("\n").map((l) => l.trim());
    expect(lines).toContain(".env.local");
  });

  // The service role's name, and the shapes of a Supabase secret key and a Google client secret (the
  // client library itself names the bare "sb_secret_" prefix). Built from parts so this file does
  // not match itself.
  const SECRET_MARKS = ["service" + "_role", "sb_" + "secret_[A-Za-z0-9_-]{8,}", "GOC" + "SPX-[A-Za-z0-9_-]{8,}"];
  const SECRET = new RegExp(SECRET_MARKS.join("|"));

  it("has no secret-key marker in any tracked file", () => {
    let tracked = "";
    try {
      tracked = execFileSync("git", ["-C", REPO, "grep", "-I", "-l", "-E", SECRET_MARKS.join("|")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      // git grep exits with 1 when nothing matches.
      if ((error as { status?: number }).status !== 1) throw error;
    }
    expect(tracked).toBe("");
  });

  it.skipIf(!existsSync(path.join(WEB, "out")))("has no secret-key marker in the built site", () => {
    const hits = readdirSync(path.join(WEB, "out"), { recursive: true, encoding: "utf8" })
      .map((f) => path.join(WEB, "out", f))
      .filter((f) => /\.(html|js|txt|json|css)$/.test(f) && SECRET.test(readFileSync(f, "utf8")));
    expect(hits.map((f) => path.relative(WEB, f))).toEqual([]);
  });
});
