import { createElement } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AccountView from "@/components/AccountView";
import LoginCard from "@/components/LoginCard";
import { followPlayers } from "@/lib/account-page";
import { forgetFollowSync, UNMERGED_KEY } from "@/lib/follow-sync";
import { sampleData } from "./standings-helpers";
import { calls, followRows, json, network, PROJECT, realClient, saveSession, STORAGE_KEY, type Req } from "./supabase-helpers";
import { squash } from "./text-page-helpers";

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

const RPC = "/rest/v1/rpc/delete_my_account";
const FAILED = "Could not delete the account. Try again.";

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
  window.history.replaceState(null, "", "/");
});

/** The signed-in account page; `remove` answers the delete call (by default it succeeds). */
async function page(remove: () => Response | Error | Promise<Response> = () => new Response(null, { status: 204 })) {
  saveSession();
  window.localStorage.setItem("efh-follow", JSON.stringify(["003469"]));
  window.localStorage.setItem("efh-mode", "light");
  const requests = network((req: Req) => {
    if (req.url.pathname === "/rest/v1/accounts") return json([{ plan: "free", created_at: "2026-10-02T10:00:00+00:00" }]);
    if (req.url.pathname === "/rest/v1/followed_players") return followRows(["003469"]);
    if (req.url.pathname === RPC) return remove() as Response | Error;
    return undefined;
  });
  render(createElement(AccountView, { players: followPlayers(sampleData(), () => null) }));
  await screen.findByRole("heading", { name: "Delete account" });
  const deleteCard = () => screen.getByRole("heading", { name: "Delete account" }).closest(".card") as HTMLElement;
  const box = () => within(deleteCard()).getByRole("checkbox", { name: "I understand this cannot be undone" });
  const button = () => within(deleteCard()).getByRole("button", { name: /^(Delete account|Deleting…)$/ });
  return { requests, deleteCard, box, button };
}

describe("the Delete account card", () => {
  it("sits under the Danger area divider, with its note, sentence, tick box and button", async () => {
    const { deleteCard } = await page();
    const card = deleteCard();
    expect(squash(card.previousElementSibling?.textContent)).toBe("Danger area");
    expect(card.previousElementSibling).toHaveClass("sep");
    expect(card).toHaveClass("danger");
    expect(squash(card.querySelector(".ch .cs")?.textContent)).toBe("cannot be undone");
    expect(squash(card.querySelector("p")?.textContent)).toBe("This deletes your email, your followed players and your settings for good.");
  });

  it("cannot be pressed until the box is ticked, and again once it is unticked", async () => {
    const { box, button } = await page();
    expect(box()).not.toBeChecked();
    expect(button()).toBeDisabled();
    fireEvent.click(box());
    expect(button()).toBeEnabled();
    fireEvent.click(box());
    expect(button()).toBeDisabled();
  });
});

describe("deleting", () => {
  it("shows 'Deleting…' and cannot be pressed again while it runs", async () => {
    let finish: (r: Response) => void = () => {};
    const { box, button, requests } = await page(() => new Promise<Response>((resolve) => (finish = resolve)));
    fireEvent.click(box());
    fireEvent.click(button());
    await waitFor(() => expect(button()).toHaveTextContent("Deleting…"));
    expect(button()).toBeDisabled();
    fireEvent.click(button());
    finish(new Response(null, { status: 204 }));
    await waitFor(() => expect(left.to).toEqual(["/login/?deleted=1"]));
    expect(calls(requests, RPC)).toHaveLength(1);
  });

  it("on success, asks the database to delete the caller with no user id, clears this browser and lands on /login/?deleted=1", async () => {
    window.localStorage.setItem(UNMERGED_KEY, "1");
    const { box, button, requests } = await page();
    fireEvent.click(box());
    fireEvent.click(button());
    await waitFor(() => expect(left.to).toEqual(["/login/?deleted=1"]));
    const call = requests.find((r) => r.url.pathname === RPC)!;
    expect(call.method).toBe("POST");
    expect(call.url.search).toBe("");
    expect(call.body ?? {}).toEqual({});
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem("efh-follow")).toBeNull();
    expect(window.localStorage.getItem("efh-mode")).toBeNull();
    expect(window.localStorage.getItem(UNMERGED_KEY)).toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it.each<[string, () => Response | Error]>([
    ["is refused", () => json({ message: "permission denied" }, 403)],
    ["fails on the server", () => json({ message: "down" }, 500)],
    ["gets no answer", () => new TypeError("Failed to fetch")],
  ])("when the call %s, nothing is cleared, he stays signed in and the failure shows under the button", async (_, answer) => {
    const { box, button, deleteCard } = await page(answer);
    fireEvent.click(box());
    fireEvent.click(button());
    const line = await within(deleteCard()).findByText(FAILED);
    expect(line).toHaveAttribute("role", "alert");
    expect(button().compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button()).toHaveTextContent("Delete account");
    expect(button()).toBeEnabled();
    expect(left.to).toEqual([]);
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(window.localStorage.getItem("efh-follow")).toBe(JSON.stringify(["003469"]));
    expect(window.localStorage.getItem("efh-mode")).toBe("light");
  });
});

describe("/login/ after a deletion", () => {
  const top = () => document.querySelector(".signin")!.firstElementChild;

  it("shows 'Your account was deleted.' at the top of the card, above the heading, when the address carries deleted=1", async () => {
    window.history.replaceState(null, "", "/login/?deleted=1");
    network();
    render(createElement(LoginCard, { configured: true }));
    const line = await screen.findByText("Your account was deleted.");
    expect(top()).toBe(line);
    expect(line.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(["/login/", "/login/?deleted=0", "/login/?deleted=true", "/login/?next=%2Faccount%2F"])("does not show the line on %s", async (address) => {
    window.history.replaceState(null, "", address);
    network();
    render(createElement(LoginCard, { configured: true }));
    await waitFor(() => expect(top()).toHaveClass("brand"));
    expect(screen.queryByText("Your account was deleted.")).toBeNull();
  });
});
