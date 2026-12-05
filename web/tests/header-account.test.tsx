import { act, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountButton from "@/components/AccountButton";
import { fakeClient } from "./login-helpers";
import { parse } from "./text-page-helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase")>()),
  getSupabase: () => state.client,
}));

// Accounts are switched off, so the site header leaves this button out; it is kept, and tested here
// inside a bare header, for when they come back.
const Bar = () => (
  <header>
    <AccountButton />
  </header>
);

beforeEach(() => {
  state.client = null;
});

async function header() {
  const view = render(<Bar />);
  await act(async () => {});
  return view.container.querySelector("header")!;
}

const signIn = (el: Element) => {
  const link = el.querySelector<HTMLAnchorElement>(":scope > a.btn")!;
  return [link.getAttribute("aria-label"), link.textContent, link.getAttribute("href")];
};

describe("the sign-in button kept for when accounts come back", () => {
  it("is Sign in in the built HTML, whatever the browser holds", () => {
    state.client = Promise.resolve(fakeClient({ access_token: "t" }));
    const doc = parse(renderToStaticMarkup(<Bar />));
    expect(signIn(doc.querySelector("header")!)).toEqual(["Sign in", "Sign in", "/login/"]);
  });

  it("stays Sign in when sign-in is not set up", async () => {
    expect(signIn(await header())).toEqual(["Sign in", "Sign in", "/login/"]);
  });

  it("stays Sign in for a signed-out visitor", async () => {
    state.client = Promise.resolve(fakeClient(null));
    expect(signIn(await header())).toEqual(["Sign in", "Sign in", "/login/"]);
  });

  it("becomes Account, with the round person icon, once the saved session is found", async () => {
    state.client = Promise.resolve(fakeClient({ access_token: "t" }));
    const el = await header();
    const link = screen.getByRole("link", { name: "Account" });
    expect(link).toHaveAttribute("href", "/account/");
    expect(link).toHaveClass("btn", "ghost", "acct");
    expect(link.querySelector(".acct-av svg")).not.toBeNull();
    expect(link.querySelector(".lbl")).toHaveTextContent("Account");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(el.querySelectorAll(":scope > a.btn")).toHaveLength(1);
  });

  it("follows signing in and out in this browser", async () => {
    const client = fakeClient(null);
    state.client = Promise.resolve(client);
    await header();
    act(() => client.emit("SIGNED_IN", { access_token: "t" }));
    expect(screen.getByRole("link", { name: "Account" })).toBeInTheDocument();
    act(() => client.emit("SIGNED_OUT", null));
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("stops listening when the header goes away", async () => {
    const client = fakeClient(null);
    state.client = Promise.resolve(client);
    const view = render(<Bar />);
    await act(async () => {});
    view.unmount();
    const { subscription } = client.auth.onAuthStateChange.mock.results[0].value.data;
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });

  it("stays Sign in when the sign-in library cannot be loaded", async () => {
    state.client = Promise.reject(new Error("chunk failed"));
    expect(signIn(await header())).toEqual(["Sign in", "Sign in", "/login/"]);
  });
});
