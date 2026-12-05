import { act, createElement } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AllPlayersTable from "@/components/AllPlayersTable";
import FollowSync from "@/components/FollowSync";
import LoginCard from "@/components/LoginCard";
import { ACCOUNT_SYNC, forgetFollowSync, saveFollow, syncFollowed, UNMERGED_KEY } from "@/lib/follow-sync";
import { SAVE_ERROR_MS } from "@/lib/use-followed";
import { small } from "./all-players-helpers";
import { calls, followRows, json, network, PROJECT, realClient, saveSession, session, STORAGE_KEY, USER_ID, type Req } from "./supabase-helpers";

const state = vi.hoisted(() => ({ client: null as unknown, made: 0 }));
vi.mock("@/lib/supabase", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/supabase")>();
  return {
    ...real,
    getSupabase: () => {
      if (real.supabaseSettings() === null) return null;
      state.made += 1;
      state.client ??= realClient();
      return state.client;
    },
  };
});
const left = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("@/lib/login", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/login")>()),
  leavePage: (path: string) => left.to.push(path),
}));

const FOLLOWS = "/rest/v1/followed_players";
const UPSERT = 'POST ?on_conflict=user_id,player_code&columns="user_id","player_code"';
const READ = `GET ?select=player_code&user_id=eq.${USER_ID}&order=added_at.asc,player_code.asc`;
const stored = () => JSON.parse(window.localStorage.getItem("efh-follow") ?? "null");
const store = (codes: string[]) => window.localStorage.setItem("efh-follow", JSON.stringify(codes));
const marked = () => window.localStorage.getItem(UNMERGED_KEY) !== null;

/** The account's list, as the followed_players table answers a read; writes succeed unless `write` says otherwise. */
function account(codes: string[], { read, write }: { read?: () => Response | Error; write?: () => Response | Error } = {}) {
  return network((req: Req) => {
    if (req.url.pathname !== FOLLOWS) return undefined;
    if (req.method === "GET") return read ? read() : followRows(codes);
    return write ? write() : new Response(null, { status: 201 });
  });
}

/** A new page load: the module's once-per-page memory and the page's client start empty. */
function newPageLoad(path = "/") {
  forgetFollowSync();
  state.client = null;
  window.history.replaceState(null, "", path);
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", PROJECT);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  left.to = [];
  state.made = 0;
  newPageLoad();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

/** Four table rows P1–P4 with the league codes C1–C4, their stars kept in step with the account as when accounts are on. */
function renderTable() {
  const props = small(4, (r, i, d) => {
    const p = d.players.find((x) => x.code === r.code)!;
    r.code = p.code = `C${i + 1}`;
  });
  const view = render(createElement(AllPlayersTable, { ...props, followSyncer: ACCOUNT_SYNC }));
  const star = (name: string) => within(view.container).getByRole("button", { name: `Follow ${name}` });
  const pressed = () => ["P1", "P2", "P3", "P4"].filter((n) => star(n).getAttribute("aria-pressed") === "true");
  const followedButton = () => within(view.container).getByRole("button", { name: /Followed \(/ });
  return { ...view, star, pressed, followedButton };
}

describe("signed out", () => {
  it("keeps the list in the browser only: nothing is read or written on the account", async () => {
    store(["C1"]);
    const requests = account(["C9"]);
    await syncFollowed();
    expect(stored()).toEqual(["C1"]);
    expect(await saveFollow("C2", true)).toBe(true);
    expect(calls(requests, FOLLOWS)).toEqual([]);
  });

  it("the table's stars read and write efh-follow as before", async () => {
    store(["C1"]);
    account([]);
    const view = renderTable();
    await waitFor(() => expect(view.pressed()).toEqual(["P1"]));
    fireEvent.click(view.star("P3"));
    expect(view.pressed()).toEqual(["P1", "P3"]);
    expect(stored()).toEqual(["C1", "C3"]);
  });

  it("does nothing when sign-in is not set up on this build", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    saveSession();
    store(["C1"]);
    const requests = account(["C9"]);
    await syncFollowed();
    expect(stored()).toEqual(["C1"]);
    expect(requests).toEqual([]);
  });
});

describe("a sign-in completing on /login/", () => {
  /** The visitor comes back from Google or the emailed link with a one-time code this browser can exchange. */
  function returnWithCode(next = "/account/") {
    newPageLoad(`/login/?next=${encodeURIComponent(next)}&code=one-time`);
    window.localStorage.setItem(`${STORAGE_KEY}-code-verifier`, JSON.stringify("kept-secret"));
  }
  const exchange = (req: Req) => (req.url.pathname === "/auth/v1/token" ? json(session()) : undefined);

  it("adds every browser code to the account once, then replaces the browser list with the account's, then sends the visitor on", async () => {
    returnWithCode();
    store(["C1", "C2"]);
    const order: string[] = [];
    const requests = network((req) => {
      if (req.url.pathname === FOLLOWS) order.push(req.method);
      if (req.url.pathname === FOLLOWS && req.method === "GET") return followRows(["C2", "C3", "C1"]);
      if (req.url.pathname === FOLLOWS) return new Response(null, { status: 201 });
      return exchange(req);
    });
    render(createElement(LoginCard, { configured: true }));
    await waitFor(() => expect(left.to).toEqual(["/account/"]));
    const writes = requests.filter((r) => r.url.pathname === FOLLOWS && r.method === "POST");
    expect(writes).toHaveLength(1);
    expect(writes[0].body).toEqual([
      { user_id: USER_ID, player_code: "C1" },
      { user_id: USER_ID, player_code: "C2" },
    ]);
    // Codes already on the account are skipped by the database, never changed or removed.
    expect(writes[0].prefer).toContain("resolution=ignore-duplicates");
    expect(writes[0].url.searchParams.get("on_conflict")).toBe("user_id,player_code");
    expect(order).toEqual(["POST", "GET"]);
    expect(stored()).toEqual(["C2", "C3", "C1"]);
    expect(marked()).toBe(false);
    expect(calls(requests, FOLLOWS).filter((c) => c.startsWith("DELETE"))).toEqual([]);
  });

  it("with nothing in the browser, writes nothing and takes the account's list", async () => {
    returnWithCode();
    const requests = network((req) => (req.url.pathname === FOLLOWS ? followRows(["C4"]) : exchange(req)));
    render(createElement(LoginCard, { configured: true }));
    await waitFor(() => expect(left.to).toEqual(["/account/"]));
    expect(calls(requests, FOLLOWS)).toEqual([READ]);
    expect(stored()).toEqual(["C4"]);
  });

  it("also merges after a sign-in with the 6-digit code", async () => {
    newPageLoad("/login/?next=%2Fprojections%2F");
    store(["C1"]);
    const requests = network((req) => {
      if (req.url.pathname === "/auth/v1/verify") return json(session());
      if (req.url.pathname === FOLLOWS && req.method === "GET") return followRows(["C1", "C5"]);
      return undefined;
    });
    render(createElement(LoginCard, { configured: true }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    fireEvent.change(await screen.findByLabelText("Code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in with code" }));
    await waitFor(() => expect(left.to).toEqual(["/projections/"]));
    expect(calls(requests, FOLLOWS)).toEqual([UPSERT, READ]);
    expect(stored()).toEqual(["C1", "C5"]);
  });

  it("when the merge cannot be written, still sends the visitor on, leaves the browser list and marks it not merged", async () => {
    returnWithCode("/");
    store(["C1", "C2"]);
    network((req) => (req.url.pathname === FOLLOWS ? json({ message: "down" }, 503) : exchange(req)));
    render(createElement(LoginCard, { configured: true }));
    await waitFor(() => expect(left.to).toEqual(["/"]));
    expect(stored()).toEqual(["C1", "C2"]);
    expect(marked()).toBe(true);
  });

  it("when the merge gets no answer at all, still sends the visitor on and marks it not merged", async () => {
    returnWithCode("/");
    store(["C1"]);
    network((req) => (req.url.pathname === FOLLOWS ? new TypeError("Failed to fetch") : exchange(req)));
    render(createElement(LoginCard, { configured: true }));
    await waitFor(() => expect(left.to).toEqual(["/"]));
    expect(stored()).toEqual(["C1"]);
    expect(marked()).toBe(true);
  });

  it("the next page load does the merge instead of the replace, and removes the mark once it succeeds", async () => {
    saveSession();
    store(["C1", "C2"]);
    window.localStorage.setItem(UNMERGED_KEY, "1");
    const requests = account(["C2", "C3", "C1"]);
    await syncFollowed();
    const writes = requests.filter((r) => r.url.pathname === FOLLOWS && r.method === "POST");
    expect(writes.map((w) => w.body)).toEqual([
      [
        { user_id: USER_ID, player_code: "C1" },
        { user_id: USER_ID, player_code: "C2" },
      ],
    ]);
    expect(stored()).toEqual(["C2", "C3", "C1"]);
    expect(marked()).toBe(false);
  });

  it("past the cap, adds as many browser codes as fit, in stored order, and loses none of the account's", async () => {
    saveSession();
    const held = Array.from({ length: 80 }, (_, i) => `A${i}`);
    const extra = Array.from({ length: 30 }, (_, i) => `B${i}`);
    store(extra);
    window.localStorage.setItem(UNMERGED_KEY, "1");
    let accepted: string[] = [];
    const requests = network((req) => {
      if (req.url.pathname !== FOLLOWS) return undefined;
      if (req.method === "GET") return followRows([...held, ...accepted]);
      const rows = req.body as { player_code: string }[];
      if (held.length + rows.length > 100) return json({ code: "54000", message: "You can follow up to 100 players." }, 400);
      accepted = rows.map((r) => r.player_code);
      return new Response(null, { status: 201 });
    });
    await syncFollowed();
    expect(requests.some((r) => r.method === "POST")).toBe(true);
    expect(accepted).toEqual(extra.slice(0, 20));
    expect(stored()).toEqual([...held, ...extra.slice(0, 20)]);
    expect(marked()).toBe(false);
  });

  it("a merge that fails again on a page load keeps the mark and the browser list for the load after", async () => {
    saveSession();
    store(["C1"]);
    window.localStorage.setItem(UNMERGED_KEY, "1");
    account(["C9"], { write: () => json({ message: "down" }, 500) });
    await syncFollowed();
    expect(stored()).toEqual(["C1"]);
    expect(marked()).toBe(true);
  });
});

describe("a saved session restored on a page load", () => {
  it("is never merged: on /login/ the visitor is sent on and nothing is written", async () => {
    newPageLoad("/login/?next=%2Fprices%2F");
    saveSession();
    store(["C1"]);
    const requests = account(["C2"]);
    render(createElement(LoginCard, { configured: true }));
    await waitFor(() => expect(left.to).toEqual(["/prices/"]));
    expect(calls(requests, FOLLOWS)).toEqual([]);
    expect(stored()).toEqual(["C1"]);
  });

  it("is not synced on /login/ at all, so a sign-in completing there merges first", async () => {
    newPageLoad("/login/");
    saveSession();
    store(["C1"]);
    const requests = account(["C2"]);
    await syncFollowed();
    expect(calls(requests, FOLLOWS)).toEqual([]);
    expect(stored()).toEqual(["C1"]);
  });

  it("replaces the browser list with the account's on every other page: the account wins", async () => {
    saveSession();
    store(["C1", "C2"]);
    const requests = account(["C2", "C3"]);
    await syncFollowed();
    expect(calls(requests, FOLLOWS)).toEqual([READ]);
    expect(stored()).toEqual(["C2", "C3"]);
  });

  it("runs on every page load, also on a page without stars, from the site's layout", async () => {
    saveSession();
    store(["C1"]);
    account(["C4"]);
    render(createElement(FollowSync));
    await waitFor(() => expect(stored()).toEqual(["C4"]));
  });

  it("reads the account once per page load, however many parts of the page ask", async () => {
    saveSession();
    const requests = account(["C2"]);
    await Promise.all([syncFollowed(), syncFollowed()]);
    await syncFollowed();
    expect(calls(requests, FOLLOWS)).toEqual([READ]);
    newPageLoad();
    await syncFollowed();
    expect(calls(requests, FOLLOWS)).toEqual([READ, READ]);
  });

  it("the table's stars show the account's list once it is read", async () => {
    saveSession();
    store(["C1"]);
    account(["C2", "C4"]);
    const view = renderTable();
    await waitFor(() => expect(view.pressed()).toEqual(["P2", "P4"]));
    expect(view.followedButton()).toHaveTextContent("Followed (2)");
  });

  it("when the account's list cannot be read, the browser's last list shows and stars still work; the next load tries again", async () => {
    saveSession();
    store(["C1"]);
    let down = true;
    const requests = account([], { read: () => (down ? json({ message: "down" }, 500) : followRows(["C3"])) });
    const view = renderTable();
    await waitFor(() => expect(calls(requests, FOLLOWS)).toEqual([READ]));
    expect(view.pressed()).toEqual(["P1"]);
    fireEvent.click(view.star("P2"));
    await waitFor(() => expect(calls(requests, FOLLOWS)).toEqual([READ, UPSERT]));
    expect(view.pressed()).toEqual(["P1", "P2"]);
    expect(stored()).toEqual(["C1", "C2"]);
    view.unmount();

    down = false;
    newPageLoad();
    await syncFollowed();
    expect(stored()).toEqual(["C3"]);
  });
});

describe("a star pressed while signed in", () => {
  async function signedInTable(codes: string[], write?: () => Response | Error) {
    saveSession();
    store(codes);
    const requests = account(codes, { write });
    const view = renderTable();
    await waitFor(() => expect(calls(requests, FOLLOWS)).toEqual([READ]));
    return { view, requests };
  }

  it("shows at once and writes to the account and to the browser list", async () => {
    const { view, requests } = await signedInTable(["C1"]);
    fireEvent.click(view.star("P3"));
    expect(view.pressed()).toEqual(["P1", "P3"]);
    expect(stored()).toEqual(["C1", "C3"]);
    fireEvent.click(view.star("P1"));
    expect(view.pressed()).toEqual(["P3"]);
    expect(stored()).toEqual(["C3"]);
    await waitFor(() =>
      expect(calls(requests, FOLLOWS).slice(1)).toEqual([
        UPSERT,
        `DELETE ?user_id=eq.${USER_ID}&player_code=eq.C1`,
      ]),
    );
    const add = requests.find((r) => r.method === "POST")!;
    expect(add.body).toEqual([{ user_id: USER_ID, player_code: "C3" }]);
  });

  it("keeps a star pressed before the page-load read is answered", async () => {
    saveSession();
    store(["C1"]);
    const requests = account(["C1"]);
    const plain = globalThis.fetch;
    let release!: () => void;
    let readSent = false;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      if (url.pathname === FOLLOWS && method === "GET") {
        readSent = true;
        await gate;
      }
      return plain(input, init);
    });
    const view = renderTable();
    await waitFor(() => expect(readSent).toBe(true));
    fireEvent.click(view.star("P2"));
    fireEvent.click(view.star("P1"));
    await waitFor(() => expect(calls(requests, FOLLOWS)).toHaveLength(2));
    release();
    await act(async () => {
      await syncFollowed();
    });
    expect(view.pressed()).toEqual(["P2"]);
    expect(stored()).toEqual(["C2"]);
  });

  it("when the write fails, the star goes back and 'Could not save. Try again.' shows for a few seconds", async () => {
    const { view } = await signedInTable(["C1"], () => json({ message: "down" }, 500));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(view.star("P2"));
    expect(view.pressed()).toEqual(["P1", "P2"]);
    expect(await screen.findByRole("alert")).toHaveTextContent(/^Could not save\. Try again\.$/);
    expect(view.pressed()).toEqual(["P1"]);
    expect(stored()).toEqual(["C1"]);

    fireEvent.click(view.star("P1"));
    await waitFor(() => expect(view.pressed()).toEqual(["P1"]));
    expect(stored()).toEqual(["C1"]);
    act(() => vi.advanceTimersByTime(SAVE_ERROR_MS + 100));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("when the account is full, the star goes back and 'You can follow up to 100 players.' shows", async () => {
    const { view } = await signedInTable(["C1"], () => json({ code: "54000", message: "You can follow up to 100 players." }, 400));
    fireEvent.click(view.star("P2"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^You can follow up to 100 players\.$/);
    expect(view.pressed()).toEqual(["P1"]);
    expect(stored()).toEqual(["C1"]);
  });

  it("when the write gets no answer, the star goes back too", async () => {
    const { view } = await signedInTable([], () => new TypeError("Failed to fetch"));
    fireEvent.click(view.star("P4"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save. Try again.");
    expect(view.pressed()).toEqual([]);
    expect(stored()).toEqual([]);
  });
});

describe("the same account on another device", () => {
  it("shows a change made there on the next page load here", async () => {
    saveSession();
    const remote = ["C1", "C2", "C3"];
    network((req) => (req.url.pathname === FOLLOWS && req.method === "GET" ? followRows(remote) : undefined));
    await syncFollowed();
    expect(stored()).toEqual(["C1", "C2", "C3"]);
    remote.splice(0, 1);
    await syncFollowed();
    expect(stored()).toEqual(["C1", "C2", "C3"]);
    newPageLoad();
    await syncFollowed();
    expect(stored()).toEqual(["C2", "C3"]);
  });
});
