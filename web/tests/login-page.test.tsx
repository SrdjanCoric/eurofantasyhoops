import { rmSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginRoute, { metadata } from "@/app/(site)/_login/page";
import LoginCard from "@/components/LoginCard";
import { checkHtml } from "@/lib/check-html";
import { AUTH_OPTIONS } from "@/lib/supabase";
import { sitemapPaths } from "@/lib/sitemap";
import { apiError, fakeClient, type FakeClient, serverFault, unreachable } from "./login-helpers";
import { sampleData } from "./standings-helpers";
import { builtTextPage, layoutHtml, parse, squash } from "./text-page-helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/login/" }));
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase")>()),
  getSupabase: () => state.client,
}));
const left = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("@/lib/login", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/login")>()),
  leavePage: (path: string) => left.to.push(path),
}));

const SITE = "https://eurofantasyhoops.com";
const SENT = "Check your inbox. Open the link in this browser, or enter the code below.";
const ELSEWHERE =
  "This link only works in the browser where you asked for it. Enter the 6-digit code from the email instead, or ask for a new link here.";

const dirs: string[] = [];
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://testref.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  left.to = [];
  state.client = null;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const page = () => parse(layoutHtml(<LoginRoute />));
const card = () => page().querySelector("main .signin")!;

/** Every piece of text under `node`, pieces separated by a space. */
const words = (node: Node): string => (node.nodeType === Node.TEXT_NODE ? (node.textContent ?? "") : [...node.childNodes].map(words).join(" "));

/** The card's parts in page order, each as [what it is, its text]. */
function parts(doc: Document): [string, string][] {
  const el = doc.querySelector("main .signin")!;
  return [...el.children].map((child) => [child.tagName.toLowerCase() + (child.className ? `.${child.className.split(" ").join(".")}` : ""), squash(words(child))]);
}

describe("the /login/ page as built", () => {
  it("has its title, description and canonical address, and a do-not-index tag", () => {
    expect(metadata.title).toBe("Sign In | Euro Fantasy Hoops");
    expect(metadata.description).toBe("Sign in to Euro Fantasy Hoops with Google or a link sent to your email. Free account, no password.");
    expect(metadata.alternates?.canonical).toBe(`${SITE}/login/`);
    expect(metadata.robots).toEqual({ index: false });
  });

  it("uses the header without the status bar and the fixtures strip", () => {
    const doc = page();
    expect(doc.querySelector("header.topbar")).not.toBeNull();
    expect(doc.querySelector('.statusbar, [aria-label="Fixtures"], [aria-label="Season status"]')).toBeNull();
    expect(doc.querySelector("footer .legal")).not.toBeNull();
  });

  it("shows the seven parts of the card in order, with their wording", () => {
    const doc = page();
    expect(parts(doc)).toEqual([
      ["a.brand", "Euro Fantasy Hoops EuroLeague dashboard"],
      ["div", "Free account Sign in to Euro Fantasy Hoops"],
      ["p.lead", "Free account. No payment. Unlocks comparison, price radar, shot maps and on/off numbers."],
      ["button.btn.ghost.wide", "Continue with Google"],
      ["div.or", "or"],
      ["form", "Email Email me a sign-in link"],
      [
        "p.fine",
        "No password to remember. We keep your email and the players you follow, and nothing else. No ads and no newsletters. You can delete your account at any time. Privacy",
      ],
    ]);
    const el = doc.querySelector("main .signin")!;
    expect(el.querySelector("a.brand")!.getAttribute("href")).toBe("/");
    expect(el.querySelector("a.brand .mark svg")).not.toBeNull();
    expect(squash(el.querySelector(".eyebrow")!.textContent)).toBe("Free account");
    expect([...doc.querySelectorAll("h1")].map((h) => squash(h.textContent))).toEqual(["Sign in to Euro Fantasy Hoops"]);
  });

  it("labels the email field, with its placeholder", () => {
    const field = card().querySelector<HTMLInputElement>("#login-email")!;
    expect(squash(card().querySelector('label[for="login-email"]')!.textContent)).toBe("Email");
    expect(field.getAttribute("type")).toBe("email");
    expect(field.getAttribute("placeholder")).toBe("you@example.com");
    expect(field.getAttribute("autocomplete")).toBe("email");
    expect(field.className).toBe("field");
  });

  it("links Privacy to /privacy/, like the footer", () => {
    const fine = card().querySelector(".fine a")!;
    expect([squash(fine.textContent), fine.getAttribute("href")]).toEqual(["Privacy", "/privacy/"]);
    expect([...page().querySelectorAll("footer a")].filter((a) => a.textContent === "Privacy").map((a) => a.getAttribute("href"))).toEqual(["/privacy/"]);
  });

  it.each([
    ["the address", "NEXT_PUBLIC_SUPABASE_URL"],
    ["the public key", "NEXT_PUBLIC_SUPABASE_ANON_KEY"],
  ])("without %s, shows the not-set-up line in place of the two sign-in controls", (_, name) => {
    vi.stubEnv(name, "");
    const doc = page();
    const text = squash(card().textContent);
    expect(text).toContain("Sign-in is not set up on this build.");
    expect(text).not.toContain("Continue with Google");
    expect(doc.querySelector("main form, main .or, #login-email")).toBeNull();
    expect(parts(doc).map(([what]) => what)).toEqual(["a.brand", "div", "p.lead", "p.unset", "p.fine"]);
  });

  it("is not listed in the sitemap", async () => {
    expect(sitemapPaths(sampleData())).not.toContain("/login/");
  });
});

describe("check:html on /login/", () => {
  it.each([
    ["with the settings", () => {}],
    ["without them", () => vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "")],
  ])("knows the page and passes it %s", async (_, setup) => {
    setup();
    const dir = builtTextPage("/login/", metadata, <LoginRoute />, { listed: false });
    dirs.push(dir);
    expect(await checkHtml(dir)).toEqual([]);
  });

  it("fails it without the do-not-index tag", async () => {
    const dir = builtTextPage("/login/", { ...metadata, robots: undefined }, <LoginRoute />, { listed: false });
    dirs.push(dir);
    expect(await checkHtml(dir)).toEqual([{ file: "login/index.html", rule: "do not index", problem: 'has no "noindex" robots tag' }]);
  });

  it("fails it when the sitemap lists it", async () => {
    const dir = builtTextPage("/login/", metadata, <LoginRoute />);
    dirs.push(dir);
    expect(await checkHtml(dir)).toEqual([{ file: "login/index.html", rule: "sitemap", problem: "is listed in sitemap.xml but must not be" }]);
  });
});

/** Renders the card at `address` with `client` behind getSupabase, and lets its start-up work finish. */
async function open(address: string, client: unknown) {
  window.history.replaceState(null, "", address);
  state.client = client === null ? null : Promise.resolve(client);
  const view = render(<LoginCard configured={client !== null} />);
  await act(async () => {});
  return view;
}

const typeEmail = (value: string) => fireEvent.change(screen.getByLabelText("Email"), { target: { value } });
const send = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
  await act(async () => {});
};
const typeCode = (value: string) => fireEvent.change(screen.getByLabelText("Code"), { target: { value } });
const signInWithCode = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Sign in with code" }));
  await act(async () => {});
};

describe("what each control does", () => {
  let client: FakeClient;
  beforeEach(() => {
    client = fakeClient();
  });

  it("Continue with Google starts the Google trip", async () => {
    await open("/login/", client);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await act(async () => {});
    expect(client.auth.signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(client.auth.signInWithOAuth.mock.calls[0][0]).toMatchObject({ provider: "google" });
  });

  it("Continue with Google shows the Google line when the sign-in library could not load", async () => {
    await open("/login/", client);
    const failed = Promise.reject(new Error("chunk failed"));
    failed.catch(() => {});
    state.client = failed;
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await act(async () => {});
    expect(await screen.findByText("Google sign-in did not finish. Try again.")).toBeInTheDocument();
  });

  it("a valid address sends one email, shows the note and the code step, and blocks a second press meanwhile", async () => {
    let finish = () => {};
    client.auth.signInWithOtp.mockImplementationOnce(() => new Promise((done) => (finish = () => done({ data: {}, error: null }))));
    await open("/login/", client);
    typeEmail("fan@example.com");
    await send();
    const button = screen.getByRole("button", { name: "Email me a sign-in link" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    await act(async () => finish());
    expect(client.auth.signInWithOtp).toHaveBeenCalledTimes(1);
    expect(screen.getByText(SENT)).toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).toBeNull();
    expect(screen.queryByRole("button", { name: "Email me a sign-in link" })).toBeNull();
    expect(screen.getByText("Opened the email on another device? Enter the 6-digit code from it.")).toBeInTheDocument();
    const code = screen.getByLabelText("Code");
    expect(code).toHaveAttribute("inputmode", "numeric");
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveClass("field");
    expect(screen.getByRole("button", { name: "Sign in with code" })).toHaveClass("btn", "wide");
    expect(screen.getByRole("link", { name: "Use another email" })).toBeInTheDocument();
  });

  it.each(["", "   ", "fan", "fan@", "@example.com", "fan@example", "fan @example.com", "fan@exa mple.com"])(
    "an empty or malformed address (%j) shows the line under the field and sends nothing",
    async (value) => {
      await open("/login/", client);
      typeEmail(value);
      await send();
      expect(client.auth.signInWithOtp).not.toHaveBeenCalled();
      const error = screen.getByText("Enter a valid email address.");
      const field = screen.getByLabelText("Email");
      expect(field.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(field).toHaveAttribute("aria-invalid", "true");
    },
  );

  it("too many tries: the refusal line", async () => {
    client.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: apiError(429, "over_email_send_rate_limit") });
    await open("/login/", client);
    typeEmail("fan@example.com");
    await send();
    expect(screen.getByText("Too many tries. Wait a minute and try again.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });

  it.each([
    ["cannot be reached", () => unreachable()],
    ["answers with a server fault", () => serverFault()],
    ["answers with another refusal", () => apiError(400, "email_address_not_authorized")],
  ])("the service %s: could not send", async (_, error) => {
    client.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: error() });
    await open("/login/", client);
    typeEmail("fan@example.com");
    await send();
    expect(screen.getByText("Could not send the link. Try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Email me a sign-in link" })).toBeEnabled();
  });

  describe("the code step", () => {
    beforeEach(async () => {
      await open("/login/?next=/prices/", client);
      typeEmail("fan@example.com");
      await send();
    });

    it("the six digits from the email sign in and send the visitor on", async () => {
      typeCode("123456");
      await signInWithCode();
      expect(client.auth.verifyOtp).toHaveBeenCalledWith({ email: "fan@example.com", token: "123456", type: "email" });
      expect(left.to).toEqual(["/prices/"]);
    });

    it.each(["12345", "1234567", "12a456", "", "١٢٣٤٥٦"])("a code that is not six digits (%j) shows the line and sends nothing", async (value) => {
      typeCode(value);
      await signInWithCode();
      expect(client.auth.verifyOtp).not.toHaveBeenCalled();
      expect(screen.getByText("Enter the 6-digit code from the email.")).toBeInTheDocument();
      expect(left.to).toEqual([]);
    });

    it("a wrong, expired or used code shows the wrong-or-expired line", async () => {
      client.auth.verifyOtp.mockResolvedValueOnce({ data: { session: null }, error: apiError(403, "otp_expired") });
      typeCode("123456");
      await signInWithCode();
      expect(screen.getByText("That code is wrong or has expired. Check the email or ask for a new one.")).toBeInTheDocument();
      expect(left.to).toEqual([]);
    });

    it("too many tries on the code: the refusal line", async () => {
      client.auth.verifyOtp.mockResolvedValueOnce({ data: { session: null }, error: apiError(429, "over_request_rate_limit") });
      typeCode("123456");
      await signInWithCode();
      expect(screen.getByText("Too many tries. Wait a minute and try again.")).toBeInTheDocument();
    });

    it("blocks a second press while the code is being checked", async () => {
      let finish = () => {};
      client.auth.verifyOtp.mockImplementationOnce(() => new Promise((done) => (finish = () => done({ data: { session: null }, error: apiError(403, "otp_expired") }))));
      typeCode("123456");
      await signInWithCode();
      const button = screen.getByRole("button", { name: "Sign in with code" });
      expect(button).toBeDisabled();
      fireEvent.click(button);
      await act(async () => finish());
      expect(client.auth.verifyOtp).toHaveBeenCalledTimes(1);
    });

    it("Use another email brings back the email field", async () => {
      fireEvent.click(screen.getByRole("link", { name: "Use another email" }));
      expect(screen.getByLabelText("Email")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Email me a sign-in link" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Code")).toBeNull();
      expect(screen.queryByText(SENT)).toBeNull();
    });
  });

  it("a signed-in visitor is sent on at once", async () => {
    await open("/login/?next=/compare/", fakeClient({ access_token: "t" }));
    expect(left.to).toEqual(["/compare/"]);
  });

  it("without the settings shows the not-set-up line and asks nothing of the service", async () => {
    await open("/login/", null);
    expect(screen.getByText("Sign-in is not set up on this build.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
    expect(screen.queryByLabelText("Email")).toBeNull();
  });
});

/**
 * The real client library with the site's own settings, talking to a pretend Supabase: requests
 * are recorded and answered here, the browser's storage is jsdom's.
 */
function pretendSupabase() {
  const calls: { url: URL; body: Record<string, unknown> }[] = [];
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
      if (url.pathname === "/auth/v1/otp") return answer(200, {});
      if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
        const user = { id: "u1", aud: "authenticated", email: "fan@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-05T00:00:00Z" };
        return answer(200, { access_token: "a", refresh_token: "r", expires_in: 3600, token_type: "bearer", user });
      }
      return answer(404, { code: "not_found" });
    }),
  );
  /** A page load at `address`: the library reads the address as it starts. */
  const openAt = (address: string) => {
    window.history.replaceState(null, "", address);
    return open(address, createClient("https://testref.supabase.co", "anon-key", { auth: AUTH_OPTIONS }));
  };
  return { calls, openAt };
}

describe("what /login/ does with the address it comes back to", () => {
  it("a one-time code with this browser's kept secret: signs in, clears the address and sends the visitor on", async () => {
    const supabase = pretendSupabase();
    const asked = await supabase.openAt("/login/?next=/projections/");
    typeEmail("fan@example.com");
    await send();
    await screen.findByLabelText("Code");
    const otp = supabase.calls.find((c) => c.url.pathname === "/auth/v1/otp")!;
    expect(otp.body.code_challenge).toBeTruthy();
    asked.unmount();

    // Supabase sends the visitor back to the address it was given, with a one-time code added.
    const back = new URL(otp.url.searchParams.get("redirect_to")!);
    back.searchParams.set("code", "one-time-code");
    expect(back.pathname + "?next=" + back.searchParams.get("next")).toBe("/login/?next=/projections/");
    await supabase.openAt(back.pathname + back.search);
    await waitFor(() => expect(left.to).toEqual(["/projections/"]));

    const exchange = supabase.calls.find((c) => c.url.pathname === "/auth/v1/token")!;
    expect(exchange.body.auth_code).toBe("one-time-code");
    expect(left.to).toEqual(["/projections/"]);
    expect(window.location.search).not.toMatch(/code=|sb_flow_id=/);
    expect(new URLSearchParams(window.location.search).get("next")).toBe("/projections/");
  });

  it("a one-time code with no kept secret (link opened elsewhere): clears the code and shows the only-here line", async () => {
    const supabase = pretendSupabase();
    await supabase.openAt("/login/?next=/projections/&code=one-time-code&sb_flow_id=00000000-0000-4000-8000-000000000000");
    expect(supabase.calls.filter((c) => c.url.pathname === "/auth/v1/token")).toEqual([]);
    expect(left.to).toEqual([]);
    expect(await screen.findByText(ELSEWHERE)).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(window.location.search).toBe("?next=%2Fprojections%2F");
  });

  it("a one-time code from another sign-in, in a browser that kept a secret of its own: shows the only-here line", async () => {
    const supabase = pretendSupabase();
    const asked = await supabase.openAt("/login/?next=/projections/");
    typeEmail("fan@example.com");
    await send();
    await screen.findByLabelText("Code");
    asked.unmount();

    await supabase.openAt("/login/?next=/projections/&code=one-time-code&sb_flow_id=11111111-1111-4111-8111-111111111111");
    expect(supabase.calls.filter((c) => c.url.pathname === "/auth/v1/token")).toEqual([]);
    expect(left.to).toEqual([]);
    expect(await screen.findByText(ELSEWHERE)).toBeInTheDocument();
    expect(window.location.search).toBe("?next=%2Fprojections%2F");
  });

  it.each([
    [
      "the error for an expired or used link",
      "?next=/x/&error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=",
      "That sign-in link has expired or was already used. Ask for a new one.",
    ],
    [
      "an error from the Google trip (cancelled or refused)",
      "?next=/x/&error=access_denied&error_description=The+user+denied+access#error=access_denied&error_description=The+user+denied+access&sb=",
      "Google sign-in did not finish. Try again.",
    ],
    [
      "any other error",
      "?next=/x/&error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+parameter+missing#error=invalid_request&error_code=bad_oauth_state&sb=",
      "Sign-in did not finish. Try again.",
    ],
  ])("%s: shows its line and signs nothing in", async (_, returned, line) => {
    const supabase = pretendSupabase();
    await supabase.openAt(`/login/${returned}`);
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(left.to).toEqual([]);
    expect(supabase.calls).toEqual([]);
  });

  it("nothing: the normal page", async () => {
    const supabase = pretendSupabase();
    const { container } = await supabase.openAt("/login/?next=/x/");
    expect(within(container).queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
    expect(left.to).toEqual([]);
  });
});
