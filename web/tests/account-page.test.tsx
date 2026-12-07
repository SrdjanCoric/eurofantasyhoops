import { rmSync } from "node:fs";
import { createElement } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AccountRoute, { metadata } from "@/app/(site)/_account/page";
import AccountView from "@/components/AccountView";
import AllPlayersTable from "@/components/AllPlayersTable";
import ModeToggle from "@/components/ModeToggle";
import { followPlayers } from "@/lib/account-page";
import { checkHtml } from "@/lib/check-html";
import { forgetFollowSync, UNMERGED_KEY } from "@/lib/follow-sync";
import { sitemapPaths } from "@/lib/sitemap";
import { small } from "./all-players-helpers";
import { sampleData } from "./standings-helpers";
import { calls, followRows, json, network, PROJECT, realClient, saveSession, STORAGE_KEY, USER_ID, type Req, type SessionOptions } from "./supabase-helpers";
import { builtTextPage, layoutHtml, parse, squash } from "./text-page-helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/account/" }));
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/supabase")>();
  return { ...real, getSupabase: () => (real.supabaseSettings() === null ? null : (state.client ??= realClient())) };
});
const left = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("@/lib/login", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/login")>()),
  leavePage: (path: string) => left.to.push(path),
}));

const SITE = "https://eurofantasyhoops.com";
const SIGN_IN = "/login/?next=/account/";
const ACCOUNTS = "/rest/v1/accounts";
const FOLLOWS = "/rest/v1/followed_players";

const dirs: string[] = [];
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", PROJECT);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  left.to = [];
  state.client = null;
  forgetFollowSync();
  window.history.replaceState(null, "", "/account/");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-mode");
  window.history.replaceState(null, "", "/");
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

type Row = { plan: string; created_at: string } | null;

/** The visitor's accounts row (`null`: no row; an Error or a Response: the read fails) and his followed codes. */
function service({ row = { plan: "free", created_at: "2026-10-02T10:00:00+00:00" } as Row | Response | Error, follows = [] as string[] } = {}) {
  return network((req: Req) => {
    if (req.url.pathname === ACCOUNTS) return row instanceof Response || row instanceof Error ? row : json(row === null ? [] : [row]);
    if (req.url.pathname === FOLLOWS && req.method === "GET") return followRows(follows);
    return undefined;
  });
}

const players = () => followPlayers(sampleData(), (file) => (file === null ? null : `/${file}`));

/** The page a signed-in visitor sees, once it has loaded. */
async function signedInPage(options: SessionOptions = {}, answers: Parameters<typeof service>[0] = {}) {
  saveSession(options);
  const requests = service(answers);
  const view = render(createElement(AccountView, { players: players() }));
  // A read that gets no answer is tried again by the client library for a few seconds.
  await screen.findByRole("heading", { name: "Sign-in details" }, { timeout: 15000 });
  return { view, requests };
}

/** A card by its heading. */
const card = (name: string) => screen.getByRole("heading", { name }).closest(".card") as HTMLElement;

/** The Sign-in details card's rows as [label, value, note]. */
const detailRows = () =>
  [...card("Sign-in details").querySelectorAll(".kv")].map((kv) => [
    squash(kv.querySelector(".k")?.textContent),
    squash(kv.querySelector(".v")?.textContent),
    squash(kv.querySelector(".small.muted")?.textContent),
  ]);

describe("the /account/ page as built", () => {
  const page = () => parse(layoutHtml(<AccountRoute />));

  it("has its title, description, canonical address and a do-not-index tag", () => {
    expect(metadata.title).toBe("Your Account | Euro Fantasy Hoops");
    expect(metadata.description).toBe(
      "Your Euro Fantasy Hoops account: sign-in details, followed players, theme, signing out and deleting the account.",
    );
    expect(metadata.alternates?.canonical).toBe(`${SITE}/account/`);
    expect(metadata.robots).toEqual({ index: false });
  });

  it("uses the header without the status bar and the fixtures strip", () => {
    const doc = page();
    expect(doc.querySelector("header.topbar")).not.toBeNull();
    expect(doc.querySelector('.statusbar, [aria-label="Fixtures"], [aria-label="Season status"]')).toBeNull();
  });

  it("shows the page head and one card asking to sign in, and no account details", () => {
    const main = page().querySelector("main")!;
    const head = main.querySelector(".pagehead")!;
    expect(squash(head.querySelector(".eyebrow")?.textContent)).toBe("Account");
    expect(squash(head.querySelector("h1")?.textContent)).toBe("Your account");
    expect(squash(head.querySelector("p")?.textContent)).toBe("Your sign-in details, the players you follow and how the site looks.");
    const cards = main.querySelectorAll(".card");
    expect(cards).toHaveLength(1);
    expect(squash(cards[0].querySelector("p")?.textContent)).toBe("Sign in to see your account.");
    const button = cards[0].querySelector("a")!;
    expect(squash(button.textContent)).toBe("Sign in");
    expect(button.getAttribute("href")).toBe(SIGN_IN);
    expect(squash(main.textContent)).not.toMatch(/@|Sign-in details|Followed players|Delete account/);
  });

  it("is not listed in the sitemap", () => {
    expect(sitemapPaths(sampleData())).not.toContain("/account/");
  });
});

describe("check:html on /account/", () => {
  it("knows the page and passes it", async () => {
    const dir = builtTextPage("/account/", metadata, <AccountRoute />, { listed: false });
    dirs.push(dir);
    expect(await checkHtml(dir)).toEqual([]);
  });

  it("fails it without the do-not-index tag", async () => {
    const dir = builtTextPage("/account/", { ...metadata, robots: undefined }, <AccountRoute />, { listed: false });
    dirs.push(dir);
    expect(await checkHtml(dir)).toEqual([{ file: "account/index.html", rule: "do not index", problem: 'has no "noindex" robots tag' }]);
  });

  it("fails it when the sitemap lists it", async () => {
    const dir = builtTextPage("/account/", metadata, <AccountRoute />);
    dirs.push(dir);
    expect(await checkHtml(dir)).toEqual([{ file: "account/index.html", rule: "sitemap", problem: "is listed in sitemap.xml but must not be" }]);
  });
});

describe("who sees the page once scripts run", () => {
  it("a signed-out visitor is sent to sign in, coming back here", async () => {
    const requests = service();
    render(createElement(AccountView, { players: players() }));
    await waitFor(() => expect(left.to).toEqual([SIGN_IN]));
    expect(calls(requests, ACCOUNTS)).toEqual([]);
    expect(screen.getByText("Sign in to see your account.")).toBeInTheDocument();
  });

  it("with sign-in not set up on this build, the visitor is sent to the sign-in page too", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    render(createElement(AccountView, { players: players() }));
    await waitFor(() => expect(left.to).toEqual([SIGN_IN]));
  });

  it("a signed-in visitor sees the five cards in two columns, left column first", async () => {
    await signedInPage();
    const grid = document.querySelector(".grid")!;
    const columns = [...grid.children];
    expect(columns).toHaveLength(2);
    expect(columns.every((c) => c.classList.contains("s6"))).toBe(true);
    const parts = (column: Element) =>
      [...column.children].map((child) => (child.classList.contains("sep") ? `— ${squash(child.textContent)} —` : squash(child.querySelector("h2")?.textContent)));
    expect(parts(columns[0])).toEqual(["Sign-in details", "Followed players"]);
    expect(parts(columns[1])).toEqual(["Theme", "This device", "— Danger area —", "Delete account"]);
    expect(screen.queryByText("Sign in to see your account.")).toBeNull();
    expect(left.to).toEqual([]);
  });
});

describe("the Sign-in details card", () => {
  it("shows the pill and the four rows for an emailed-link sign-in on the free plan", async () => {
    await signedInPage({ email: "alex.novak@example.com" });
    expect(within(card("Sign-in details")).getByText("Signed in")).toHaveClass("pill", "st-exp");
    expect(detailRows()).toEqual([
      ["Email", "alex.novak@example.com", ""],
      ["Sign-in method", "Email sign-in link", "no password"],
      ["Member since", "2 October 2026", ""],
      ["Plan", "Free", "everything is included"],
    ]);
  });

  it("reads the plan and the date from the visitor's own accounts row", async () => {
    const { requests } = await signedInPage();
    expect(calls(requests, ACCOUNTS)).toEqual([`GET ?select=plan,created_at&user_id=eq.${USER_ID}`]);
  });

  it("names Google when the current session came from Google", async () => {
    await signedInPage({ provider: "google", amr: [{ method: "oauth", timestamp: 1 }] });
    expect(detailRows()[1]).toEqual(["Sign-in method", "Google", "no password"]);
  });

  it("goes by the current session, not the way the account was first made", async () => {
    await signedInPage({ provider: "email", amr: [{ method: "oauth", timestamp: 1 }] });
    expect(detailRows()[1][1]).toBe("Google");
  });

  it("falls back to the account's sign-in provider when the session says nothing readable", async () => {
    window.localStorage.clear();
    saveSession({ provider: "google" });
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stored, access_token: "not.a-token.at-all" }));
    service();
    render(createElement(AccountView, { players: players() }));
    await screen.findByRole("heading", { name: "Sign-in details" });
    expect(detailRows()[1][1]).toBe("Google");
  });

  it("shows Paid with no note for the paid plan", async () => {
    await signedInPage({}, { row: { plan: "paid", created_at: "2026-11-30T23:30:00+00:00" } });
    expect(detailRows()[3]).toEqual(["Plan", "Paid", ""]);
  });

  it.each<[string, Row | Response | Error]>([
    ["the read fails", json({ message: "down" }, 500)],
    ["the read gets no answer", new TypeError("Failed to fetch")],
    ["there is no row", null],
    ["the plan is one the site does not know", { plan: "gold", created_at: "2026-10-02T10:00:00+00:00" }],
  ])("shows a dash for the date and the plan when %s", async (_, row) => {
    await signedInPage({}, { row });
    const rows = detailRows();
    if (row !== null && !(row instanceof Response) && !(row instanceof Error)) {
      expect(rows[2]).toEqual(["Member since", "2 October 2026", ""]);
    } else {
      expect(rows[2]).toEqual(["Member since", "–", ""]);
    }
    expect(rows[3]).toEqual(["Plan", "–", ""]);
  });
});

describe("the Theme card", () => {
  it("has its note, two buttons and the line under them, with Dark pressed by default", async () => {
    await signedInPage();
    const theme = card("Theme");
    expect(squash(theme.querySelector(".ch .cs")?.textContent)).toBe("saved on this device");
    const group = within(theme).getByRole("group", { name: "Theme" });
    expect(within(group).getAllByRole("button").map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["Dark", "true"],
      ["Light", "false"],
    ]);
    expect(squash(theme.querySelector(".foot")?.textContent)).toBe(
      "Dark is the default. You can also switch with the sun button at the top of every page.",
    );
  });

  it("shows the setting the page opened with", async () => {
    document.documentElement.setAttribute("data-mode", "light");
    await signedInPage();
    expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "false");
  });

  it("changes the same setting as the header's button, and follows that button, in both directions", async () => {
    await signedInPage();
    render(createElement(ModeToggle));
    const dark = screen.getByRole("button", { name: "Dark" });
    const light = screen.getByRole("button", { name: "Light" });
    const sun = screen.getByRole("button", { name: "Switch between light and dark" });

    fireEvent.click(light);
    expect(document.documentElement.getAttribute("data-mode")).toBe("light");
    expect(window.localStorage.getItem("efh-mode")).toBe("light");
    await waitFor(() => expect(light).toHaveAttribute("aria-pressed", "true"));
    expect(dark).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(sun);
    expect(window.localStorage.getItem("efh-mode")).toBe("dark");
    await waitFor(() => expect(dark).toHaveAttribute("aria-pressed", "true"));
    expect(light).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(sun);
    await waitFor(() => expect(light).toHaveAttribute("aria-pressed", "true"));

    fireEvent.click(dark);
    expect(document.documentElement.getAttribute("data-mode")).toBe("dark");
    expect(window.localStorage.getItem("efh-mode")).toBe("dark");
    // The header's button reads the page's setting, so its next press goes to light again.
    fireEvent.click(sun);
    expect(document.documentElement.getAttribute("data-mode")).toBe("light");
  });
});

describe("the This device card and signing out", () => {
  it("says the visitor is signed in here and offers Sign out", async () => {
    await signedInPage();
    const device = card("This device");
    expect(squash(device.querySelector(".v")?.textContent)).toBe("You are signed in on this device.");
    expect(within(device).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("ends the session in this browser only, empties the followed list, keeps the theme and goes to /login/", async () => {
    window.localStorage.setItem("efh-follow", JSON.stringify(["003469"]));
    window.localStorage.setItem("efh-mode", "light");
    window.localStorage.setItem(UNMERGED_KEY, "1");
    const { requests } = await signedInPage({}, { follows: ["003469"] });
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(left.to).toEqual(["/login/"]));
    expect(calls(requests, "/auth/v1/logout")).toEqual(["POST ?scope=local"]);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem("efh-follow")).toBeNull();
    expect(window.localStorage.getItem(UNMERGED_KEY)).toBeNull();
    expect(window.localStorage.getItem("efh-mode")).toBe("light");
  });

  it("leaves the dashboard showing Followed (0) afterwards", async () => {
    window.localStorage.setItem("efh-follow", JSON.stringify(["C1", "C2"]));
    const { view } = await signedInPage({}, { follows: ["C1", "C2"] });
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(left.to).toEqual(["/login/"]));
    view.unmount();

    forgetFollowSync();
    state.client = null;
    window.history.replaceState(null, "", "/");
    const props = small(2, (r, i, d) => {
      const p = d.players.find((x) => x.code === r.code)!;
      r.code = p.code = `C${i + 1}`;
    });
    const dashboard = render(createElement(AllPlayersTable, props));
    await waitFor(() => expect(within(dashboard.container).getByRole("button", { name: /Followed \(/ })).toHaveTextContent("Followed (0)"));
  });
});
